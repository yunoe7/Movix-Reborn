// Analyse complète des 63 sagas : détection TMDB, qualité des médias et historique.
// Ce script ne modifie jamais les définitions du catalogue public.
import fs from 'node:fs/promises';
import path from 'node:path';

import { VERIFIED_SAGA_DEFINITIONS } from '../src/services/sagaAssociation.ts';
import {
  pickBestTmdbLogo,
  pickVerifiedLogo,
} from '../src/services/sagaQualityReviewService.ts';
import {
  assertMaintenanceBaseline,
  candidateFromTmdb,
  classifySagaSuggestion,
  createMaintenanceContext,
  createEmptySnapshot,
  detectMediaIssues,
  detectMissingWorks,
  mergeMaintenanceSnapshots,
} from '../src/services/sagaMaintenanceService.ts';

const root = process.cwd();
const outputPath = process.env.SAGA_MAINTENANCE_OUTPUT
  || path.join(root, 'API/Mainapi/config/saga-maintenance-snapshot.json');
const apiKey = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY || '';
if (!apiKey) throw new Error('TMDB_API_KEY est obligatoire pour lancer une analyse en ligne.');

const ttlMs = Math.max(60_000, Number(process.env.SAGA_MAINTENANCE_CACHE_TTL_MS) || 7 * 24 * 3600_000);
const concurrency = Math.max(1, Math.min(6, Number(process.env.SAGA_MAINTENANCE_CONCURRENCY) || 3));
const nowIso = () => new Date().toISOString();
const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const cacheIsFresh = (entry) => Boolean(entry?.checkedAt)
  && Date.now() - new Date(entry.checkedAt).getTime() < ttlMs;

let snapshot;
try {
  snapshot = mergeMaintenanceSnapshots(createEmptySnapshot(), await readJson(outputPath));
} catch {
  snapshot = createEmptySnapshot();
}

const limiter = (() => {
  let active = 0;
  const queue = [];
  const drain = () => {
    while (active < concurrency && queue.length) {
      const job = queue.shift();
      active += 1;
      Promise.resolve().then(job.run).then(job.resolve, job.reject).finally(() => {
        active -= 1;
        drain();
      });
    }
  };
  return (run) => new Promise((resolve, reject) => {
    queue.push({ run, resolve, reject });
    drain();
  });
})();

const cached = async (key, run) => {
  const previous = snapshot.caches[key];
  if (cacheIsFresh(previous)) return previous.value;
  return limiter(async () => {
    try {
      const value = await run();
      snapshot.caches[key] = { checkedAt: nowIso(), value };
      return value;
    } catch (error) {
      snapshot.history.push({
        at: nowIso(),
        message: `Requête TMDB ignorée (${error.message}) : ${key}`,
        kind: 'error',
      });
      return previous?.value ?? null;
    }
  });
};

const tmdb = async (resource, params = {}) => {
  const url = new URL(`https://api.themoviedb.org/3${resource}`);
  url.searchParams.set('api_key', apiKey);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  });
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`TMDB ${response.status}`);
  return response.json();
};

const workUrl = (type, id, suffix = '') => `https://www.themoviedb.org/${type}/${id}${suffix}`;
const imageMetadata = (type, id) => cached(`images:${type}:${id}`, () => tmdb(
  `/${type}/${id}/images`,
  { include_image_language: 'fr,en,ja,null' },
));

const scanSaga = async (definition) => {
  const context = createMaintenanceContext(definition);
  const suggestions = [];
  const mediaIssues = [];
  const aliases = (definition.aliases || []).slice(0, 3);

  const items = await Promise.all(definition.members.map(async (member) => {
    const details = await cached(`work:${member.media_type}:${member.id}`, () => tmdb(
      `/${member.media_type}/${member.id}`,
      { language: 'fr-FR' },
    ));
    return {
      ...member,
      ...details,
      id: member.id,
      media_type: member.media_type,
      title: String(details?.title || details?.name || member.title),
      detailsChecked: Boolean(details),
    };
  }));
  const present = new Set(items.map((item) => `${item.media_type}:${item.id}`));

  const collectionResults = await Promise.all(definition.collectionIds.map(async (collectionId) => {
    const payload = await cached(`collection:${collectionId}`, () => tmdb(
      `/collection/${collectionId}`,
      { language: 'en-US' },
    ));
    return { collectionId, parts: Array.isArray(payload?.parts) ? payload.parts : [] };
  }));
  const collectionParts = collectionResults.flatMap(({ collectionId, parts }) => parts.map((part) => ({
    id: Number(part.id),
    title: String(part.title || part.name || ''),
    mediaType: 'movie',
    releaseDate: String(part.release_date || ''),
    collectionId,
    raw: part,
  }))).filter((part) => part.id > 0 && part.title);

  for (const part of collectionParts) {
    const key = `movie:${part.id}`;
    if (present.has(key)) continue;
    const candidate = candidateFromTmdb(
      part.raw,
      'movie',
      context,
      workUrl('collection', part.collectionId),
      'Pièce d’une collection TMDB curatée absente du catalogue',
      { collection: true },
    );
    if (!candidate) continue;
    suggestions.push(classifySagaSuggestion(candidate, context));
  }

  const searchTasks = [];
  for (const alias of aliases) {
    if (alias.length < 3) continue;
    for (const mediaType of definition.allowedMediaTypes) {
      const resource = mediaType === 'movie' ? '/search/movie' : '/search/tv';
      searchTasks.push(cached(
        `search:${mediaType}:${definition.slug}:${alias.toLowerCase()}`,
        async () => {
          const payload = await tmdb(resource, {
            query: alias, page: 1, include_adult: 'false', language: 'en-US',
          });
          return Array.isArray(payload?.results) ? payload.results.slice(0, 8) : [];
        },
      ));
    }
  }
  const currentYear = new Date().getUTCFullYear();
  for (const raw of (await Promise.all(searchTasks)).flat().filter(Boolean)) {
    const mediaType = raw.first_air_date ? 'tv' : 'movie';
    if (!definition.allowedMediaTypes.includes(mediaType)) continue;
    const year = Number(String(raw.release_date || raw.first_air_date || '').slice(0, 4));
    if (year && year < currentYear - 2) continue;
    const candidate = candidateFromTmdb(
      raw,
      mediaType,
      context,
      workUrl(mediaType, Number(raw.id)),
      'Nouvelle sortie détectée par recherche TMDB',
    );
    if (!candidate || present.has(`${mediaType}:${candidate.id}`)) continue;
    suggestions.push(classifySagaSuggestion(candidate, context));
  }

  for (const member of definition.members.filter((entry) => entry.media_type === 'tv')) {
    const previous = snapshot.caches[`season-count:${member.id}`]?.value;
    const details = await cached(`work:tv:${member.id}`, () => tmdb(`/tv/${member.id}`, { language: 'en-US' }));
    const seasons = Number(details?.number_of_seasons) || 0;
    snapshot.caches[`season-count:${member.id}`] = { checkedAt: nowIso(), value: seasons };
    if (typeof previous === 'number' && seasons > previous) {
      suggestions.push({
        key: `tv:${member.id}`,
        slug: definition.slug,
        title: String(details?.name || member.title),
        tmdbId: member.id,
        mediaType: 'tv',
        reason: `Nouvelle saison détectée (${previous} → ${seasons})`,
        relationType: 'season',
        source: workUrl('tv', member.id, '/seasons'),
        confidence: 0.7,
        status: 'review',
        evidenceKind: 'curated',
        priority: 'medium',
        lastCheckedAt: nowIso(),
        isPrimary: false,
      });
    }
  }

  const missingWorks = detectMissingWorks({
    definitions: [definition],
    groups: [{ slug: definition.slug, items }],
    collectionParts: { [definition.slug]: collectionParts },
    now: nowIso(),
  });

  const posterOwners = new Map();
  for (const item of items) {
    if (!item.poster_path) continue;
    const owners = posterOwners.get(item.poster_path) || [];
    owners.push(`${item.media_type}:${item.id}`);
    posterOwners.set(item.poster_path, owners);
  }

  const imagePayloads = new Map();
  const logoCandidates = [];
  for (const item of items) {
    if (!item.detailsChecked) continue;
    const key = `${item.media_type}:${item.id}`;
    const payload = await imageMetadata(item.media_type, item.id);
    imagePayloads.set(key, payload);
    for (const logo of (Array.isArray(payload?.logos) ? payload.logos : [])) {
      if (!logo.file_path) continue;
      logoCandidates.push({
        slug: definition.slug,
        path: logo.file_path,
        file_path: logo.file_path,
        work: key,
        language: logo.iso_639_1 || null,
        iso_639_1: logo.iso_639_1 || null,
        width: Number(logo.width) || 0,
        height: Number(logo.height) || 0,
        score: Number(logo.vote_average) || 0,
        vote_average: Number(logo.vote_average) || 0,
        source: `tmdb:${key}`,
        valid: true,
      });
    }
  }
  const rankedLogo = pickBestTmdbLogo(logoCandidates, 'fr');
  const verifiedLogo = rankedLogo ? pickVerifiedLogo([rankedLogo], definition.slug) : null;
  const logoPath = verifiedLogo?.path || null;

  const brokenPaths = new Set();
  const uniquePaths = new Set([
    ...items.flatMap((item) => [item.poster_path, item.backdrop_path]).filter(Boolean),
    logoPath,
  ].filter(Boolean));
  await Promise.all([...uniquePaths].map(async (imagePath) => {
    const ok = await cached(`image:${imagePath}`, async () => {
      const response = await fetch(`https://image.tmdb.org/t/p/w500${imagePath}`, {
        method: 'HEAD',
        signal: AbortSignal.timeout(12_000),
      });
      return response.ok;
    });
    if (ok === false) brokenPaths.add(imagePath);
  }));

  for (const item of items) {
    if (!item.detailsChecked) continue;
    const payload = imagePayloads.get(`${item.media_type}:${item.id}`);
    const match = Array.isArray(payload?.posters)
      ? payload.posters.find((candidate) => candidate.file_path === item.poster_path)
      : null;
    const poster = match ? {
      width: Number(match.width) || 0,
      height: Number(match.height) || 0,
      language: match.iso_639_1 || undefined,
      availableLanguages: (payload.posters || []).map((candidate) => candidate.iso_639_1 || 'null'),
    } : undefined;
    detectMediaIssues({
      slug: definition.slug,
      key: `${item.media_type}:${item.id}`,
      posterPath: item.poster_path,
      backdropPath: item.backdrop_path,
      brokenPaths: [...brokenPaths],
      duplicatePosterKeys: item.poster_path ? posterOwners.get(item.poster_path) || [] : [],
      poster,
      expectedPosterLanguage: 'fr',
      checkLogo: false,
      checkedAt: nowIso(),
    }).forEach((issue) => mediaIssues.push(issue));
  }

  // Un logo TMDB est une piste de contrôle, pas une publication : on ne
  // remplace jamais le logo public depuis ce rapport.
  detectMediaIssues({
    slug: definition.slug,
    key: `saga:${definition.slug}`,
    logoPath,
    brokenPaths: [...brokenPaths],
    checkPoster: false,
    checkedAt: nowIso(),
  }).forEach((issue) => mediaIssues.push(issue));

  return {
    version: 1,
    startedAt: nowIso(),
    updatedAt: nowIso(),
    completedSlugs: [definition.slug],
    suggestions,
    mediaIssues,
    missingWorks,
    history: [{
      at: nowIso(),
      slug: definition.slug,
      message: `${suggestions.length} suggestions, ${missingWorks.length} manquantes, ${mediaIssues.length} anomalies média`,
      kind: 'scan',
    }],
    caches: {},
  };
};

const maxSagas = Math.max(0, Number(process.env.SAGA_MAINTENANCE_MAX_SAGAS) || 0);
const definitions = maxSagas ? VERIFIED_SAGA_DEFINITIONS.slice(0, maxSagas) : VERIFIED_SAGA_DEFINITIONS;
for (const definition of definitions) {
  const partial = await scanSaga(definition);
  const previousSuggestions = snapshot.suggestions.filter((item) => item.slug === definition.slug);
  const previousMissing = snapshot.missingWorks.filter((item) => item.slug === definition.slug);
  const preserveDecision = (fresh, previous) => {
    const prior = previous.find((item) => item.key === fresh.key);
    return prior ? { ...fresh, status: prior.status } : fresh;
  };
  partial.suggestions = partial.suggestions.map((item) => preserveDecision(item, previousSuggestions));
  partial.missingWorks = partial.missingWorks.map((item) => preserveDecision(item, previousMissing));
  // Une nouvelle analyse remplace les constats de la saga analysée, mais conserve
  // les décisions humaines sur les entrées toujours détectées.
  snapshot = {
    ...snapshot,
    suggestions: snapshot.suggestions.filter((item) => item.slug !== definition.slug),
    missingWorks: snapshot.missingWorks.filter((item) => item.slug !== definition.slug),
    mediaIssues: snapshot.mediaIssues.filter((item) => item.slug !== definition.slug),
  };
  snapshot = mergeMaintenanceSnapshots(snapshot, partial);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  process.stdout.write(`saga ${definition.slug}: ${partial.suggestions.length} suggestions, ${partial.mediaIssues.length} anomalies\n`);
}

const groupsForBaseline = VERIFIED_SAGA_DEFINITIONS.map((definition) => ({
  slug: definition.slug,
  items: definition.members.map((member) => ({ id: member.id, media_type: member.media_type })),
}));
const baselineIssues = assertMaintenanceBaseline({
  definitions: VERIFIED_SAGA_DEFINITIONS,
  groups: groupsForBaseline,
  // « Confirmée » est une décision de revue, pas une publication catalogue.
  // La baseline ne doit donc pas exiger que cette suggestion soit déjà membre.
  suggestions: snapshot.suggestions.map((item) => (
    item.status === 'confirmed' ? { ...item, status: 'review' } : item
  )),
});
if (baselineIssues.length) {
  snapshot.history.push({
    at: nowIso(),
    message: `ÉCHEC DE PROTECTION DE LA BASE : ${baselineIssues.join(' ; ')}`,
    kind: 'error',
  });
  await fs.writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  process.stderr.write(`${baselineIssues.join('\n')}\n`);
  process.exitCode = 2;
} else {
  process.stdout.write(`${JSON.stringify({
    output: outputPath,
    sagas: snapshot.completedSlugs.length,
    suggestions: snapshot.suggestions.length,
    missing: snapshot.missingWorks.length,
    mediaIssues: snapshot.mediaIssues.length,
    baselineProtected: true,
  }, null, 2)}\n`);
}
