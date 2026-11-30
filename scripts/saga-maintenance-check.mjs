// Contrôle manuel de maintenance des Sagas.
//
// Il produit un artefact JSON lu par la console admin via une route isAdmin.
// Aucune suggestion n'est publiée dans le catalogue : la baseline 63/603 est
// vérifiée avant écriture finale.
import fs from 'node:fs/promises';
import path from 'node:path';

import { VERIFIED_SAGA_DEFINITIONS } from '../src/services/sagaAssociation.ts';
import {
  SAGA_MAINTENANCE_BASELINE,
} from '../src/services/sagaMaintenanceBaseline.ts';
import { pickVerifiedLogo } from '../src/services/sagaQualityReviewService.ts';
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
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const outputPath = process.env.SAGA_MAINTENANCE_OUTPUT
  || path.join(root, 'docs/saga-universe/audit/saga-maintenance-snapshot.json');
const dumpPath = path.join(root, 'docs/saga-universe/audit/saga-audit-dump-after.json');
const logosPath = path.join(root, 'docs/saga-universe/audit/logos.json');
const logoIndexPath = path.join(root, 'docs/saga-universe/audit/saga-logo-index.json');
const envPath = path.join(root, '.env.local');
const ttlMs = Math.max(60_000, Number(process.env.SAGA_MAINTENANCE_CACHE_TTL_MS) || 7 * 24 * 3600_000);
const concurrency = Math.max(1, Math.min(6, Number(process.env.SAGA_MAINTENANCE_CONCURRENCY) || 3));
const maxSagas = Math.max(0, Number(process.env.SAGA_MAINTENANCE_MAX_SAGAS) || 0);

const readEnvKey = async () => {
  const raw = await fs.readFile(envPath, 'utf8');
  const match = raw.match(/^\s*VITE_TMDB_API_KEY\s*=\s*(.+?)\s*$/m);
  return match ? match[1].replace(/^['"]|['"]$/g, '') : '';
};

const apiKey = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY || await readEnvKey().catch(() => '');
const offline = !apiKey || args.has('--offline');

const readJson = async (filePath) => JSON.parse(await fs.readFile(filePath, 'utf8'));
const dump = await readJson(dumpPath);
const logos = await readJson(logosPath).catch(() => []);
const logoIndex = await readJson(logoIndexPath).catch(() => ({ entries: [] }));
const groups = new Map(dump.cache.map((group) => [group.slug, group]));
const baselineKeys = new Map(SAGA_MAINTENANCE_BASELINE);
const logoBySlug = new Map(logos.map((entry) => [entry.slug, entry]));
const verifiedLogoBySlug = new Map(logoIndex.entries
  .filter((entry) => entry.logo)
  .map((entry) => [entry.slug, pickVerifiedLogo([{
    ...entry.logo,
    slug: entry.slug,
    score: entry.logo.score ?? entry.logo.voteAverage ?? 0,
    source: 'saga-logo-index',
    valid: true,
  }], entry.slug)]));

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
      Promise.resolve()
        .then(job.run)
        .then(job.resolve, job.reject)
        .finally(() => {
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

const nowIso = () => new Date().toISOString();
const cacheIsFresh = (entry) => Boolean(entry)
  && Date.now() - new Date(entry.checkedAt).getTime() < ttlMs;

const cached = async (key, run) => {
  const entry = snapshot.caches[key];
  if (!force && cacheIsFresh(entry)) return entry.value;
  if (offline) return entry?.value ?? null;
  return limiter(async () => {
    try {
      const value = await run();
      snapshot.caches[key] = { checkedAt: nowIso(), value };
      return value;
    } catch (error) {
      snapshot.history.push({
        at: nowIso(),
        message: `Requête ignorée (${error.message}) : ${key}`,
        kind: 'error',
      });
      return entry?.value ?? null;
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

const headImage = async (posterPath) => cached(`image:${posterPath}`, async () => {
  const response = await fetch(`https://image.tmdb.org/t/p/w500${posterPath}`, {
    method: 'HEAD',
    signal: AbortSignal.timeout(12_000),
  });
  return response.ok;
});

const imageMetadata = async (mediaType, id) => cached(`images:${mediaType}:${id}`, () => tmdb(
  `/${mediaType}/${id}/images`,
  { include_image_language: 'fr,en,ja,null' },
));

const workUrl = (mediaType, id, suffix = '') =>
  `https://www.themoviedb.org/${mediaType}/${id}${suffix}`;

const scanSaga = async (definition) => {
  const context = createMaintenanceContext(definition);
  const group = groups.get(definition.slug);
  const items = group?.items || [];
  const present = baselineKeys.get(definition.slug) || [];
  const presentSet = new Set(present);
  const suggestions = [];
  const mediaIssues = [];
  const aliases = definition.aliases.slice(0, 3);

  const collectionTasks = definition.collectionIds.map(async (collectionId) => {
    const payload = await cached(`collection:${collectionId}`, () => tmdb(
      `/collection/${collectionId}`,
      { language: 'en-US' },
    ));
    return { collectionId, parts: Array.isArray(payload?.parts) ? payload.parts : [] };
  });
  const collectionResults = await Promise.all(collectionTasks);
  const collectionParts = collectionResults.flatMap(({ collectionId, parts }) => parts.map((part) => ({
    id: Number(part.id),
    title: String(part.title || part.name || ''),
    mediaType: 'movie',
    releaseDate: String(part.release_date || ''),
    collectionId,
    raw: part,
  })));
  const collectionPartsBySlug = { [definition.slug]: collectionParts.filter((part) => part.id > 0 && part.title) };

  for (const part of collectionPartsBySlug[definition.slug]) {
    const key = `movie:${part.id}`;
    if (presentSet.has(key)) continue;
    const candidate = candidateFromTmdb(
      part.raw,
      'movie',
      context,
      workUrl('collection', part.collectionId),
      'Pièce d’une collection TMDB curatée absente du catalogue',
      { collection: true },
    );
    if (!candidate) continue;
    if (context.members.some((member) => member.id === candidate.id && member.media_type === candidate.mediaType)) continue;
    suggestions.push(classifySagaSuggestion(candidate, context));
  }

  const searchTasks = [];
  for (const alias of aliases) {
    if (alias.length < 3) continue;
    for (const mediaType of definition.allowedMediaTypes) {
      const resource = mediaType === 'movie' ? '/search/movie' : '/search/tv';
      searchTasks.push((async () => {
        const payload = await cached(`search:${mediaType}:${definition.slug}:${alias.toLowerCase()}`, () => tmdb(
          resource,
          { query: alias, page: 1, include_adult: 'false', language: 'en-US' },
        ));
        return Array.isArray(payload?.results) ? payload.results.slice(0, 8) : [];
      })());
    }
  }
  const searchResults = (await Promise.all(searchTasks)).flat();
  const currentYear = new Date().getUTCFullYear();
  for (const raw of searchResults) {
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
    if (!candidate || presentSet.has(candidate.key)) continue;
    if (context.members.some((member) => member.id === candidate.id && member.media_type === candidate.mediaType)) continue;
    suggestions.push(classifySagaSuggestion(candidate, context));
  }

  const tvMembers = definition.members.filter((member) => member.media_type === 'tv');
  for (const member of tvMembers) {
    const previous = snapshot.caches[`season:${member.id}`]?.value;
    const details = await cached(`tv:${member.id}`, () => tmdb(`/tv/${member.id}`, { language: 'en-US' }));
    const seasons = Number(details?.number_of_seasons) || 0;
    snapshot.caches[`season:${member.id}`] = { checkedAt: nowIso(), value: seasons };
    if (typeof previous === 'number' && seasons > previous) {
      suggestions.push({
        key: `tv:${member.id}`,
        slug: definition.slug,
        title: String(details?.name || member.title),
        tmdbId: member.id,
        mediaType: 'tv',
        reason: `Nouvelle saison détectée sur une série déjà validée (${previous} → ${seasons})`,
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
    collectionParts: collectionPartsBySlug,
    now: nowIso(),
  });

  const posterOwners = new Map();
  items.forEach((item) => {
    if (item.poster_path) {
      const list = posterOwners.get(item.poster_path) || [];
      list.push(`${item.media_type}:${item.id}`);
      posterOwners.set(item.poster_path, list);
    }
  });
  const verifiedLogo = verifiedLogoBySlug.get(definition.slug);
  const legacyLogo = logoBySlug.get(definition.slug)?.found;
  const logoPath = verifiedLogo?.path || legacyLogo?.path || null;
  const logoOwnerKey = verifiedLogo?.work || legacyLogo?.work || '';
  const groupKeys = new Set(items.map((item) => `${item.media_type}:${item.id}`));
  const knownLogoOwners = {};
  if (logoPath) {
    const foundKey = String(logoOwnerKey).split(':').slice(0, 2).join(':');
    knownLogoOwners[logoPath] = foundKey && groupKeys.has(foundKey)
      ? definition.slug
      : `autre:${foundKey || 'inconnu'}`;
  }
  const brokenPaths = new Set();
  const uniqueImagePaths = new Set([
    ...items.map((item) => item.poster_path).filter(Boolean),
    ...items.map((item) => item.backdrop_path).filter(Boolean),
    logoPath,
  ].filter(Boolean));
  await Promise.all([...uniqueImagePaths].map(async (imagePath) => {
    const ok = await headImage(imagePath);
    if (ok === false) brokenPaths.add(imagePath);
  }));

  for (const item of items) {
    const key = `${item.media_type}:${item.id}`;
    let poster;
    if (item.poster_path) {
      const payload = await imageMetadata(item.media_type, item.id);
      const match = Array.isArray(payload?.posters)
        ? payload.posters.find((candidate) => candidate.file_path === item.poster_path)
        : null;
      if (match) {
        poster = {
          width: Number(match.width) || 0,
          height: Number(match.height) || 0,
          language: match.iso_639_1 || undefined,
          availableLanguages: (Array.isArray(payload?.posters) ? payload.posters : [])
            .map((candidate) => candidate.iso_639_1 || 'null'),
        };
      }
    }
    detectMediaIssues({
      slug: definition.slug,
      key,
      posterPath: item.poster_path,
      backdropPath: item.backdrop_path,
      logoPath: null,
      knownLogoOwners: {},
      checkLogo: false,
      duplicatePosterKeys: item.poster_path ? posterOwners.get(item.poster_path) || [] : [],
      brokenPaths: [...brokenPaths],
      poster,
      // Le cache public est localisé en français : une affiche FR n'est pas
      // une anomalie sur une saga anime. Une variante étrangère n'est signalée
      // que si une version FR existe réellement pour cette œuvre.
      expectedPosterLanguage: 'fr',
      checkedAt: nowIso(),
    }).forEach((issue) => mediaIssues.push(issue));
  }

  // Le logo est une propriété de la saga, pas de chaque œuvre : un seul signal.
  detectMediaIssues({
    slug: definition.slug,
    key: `saga:${definition.slug}`,
    logoPath,
    knownLogoOwners,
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

const definitions = maxSagas ? VERIFIED_SAGA_DEFINITIONS.slice(0, maxSagas) : VERIFIED_SAGA_DEFINITIONS;
for (const definition of definitions) {
  const partial = await scanSaga(definition);
  snapshot = mergeMaintenanceSnapshots(snapshot, partial);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  process.stdout.write(`saga ${definition.slug}: ${partial.suggestions.length} suggestions, ${partial.mediaIssues.length} anomalies\n`);
}

const groupsForBaseline = dump.cache.map((group) => ({
  slug: group.slug,
  items: group.items.map((item) => ({ id: item.id, media_type: item.media_type })),
}));
const baselineIssues = assertMaintenanceBaseline({
  definitions: VERIFIED_SAGA_DEFINITIONS,
  groups: groupsForBaseline,
  suggestions: snapshot.suggestions,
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
    offline,
    baselineProtected: true,
  }, null, 2)}\n`);
}
