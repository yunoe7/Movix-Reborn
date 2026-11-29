import axios from 'axios';
import { getTmdbLanguage } from '../i18n';
import {
  ANIME_SEARCH_SEEDS, COLLECTION_SEEDS, FRANCHISE_SEARCH_SEEDS,
  SAGA_CATALOG_CACHE_PREFIX, asNumber, isAnimeResult, isLegacySagaCacheKey,
  isValidCachedCatalog, mergeMediaItems, normalizeMedia,
  mediaReleaseSort, updateGroupArtwork, type SagaGroup, type SagaMediaItem,
} from './sagaCatalogCore.ts';
import {
  VERIFIED_SAGA_DEFINITIONS, filterVerifiedCollectionParts, getCuratedCollectionIdentity,
  isVerifiedCollection, resolveSagaWork, validateSagaGroup,
  type SagaAssociationDefinition, type SagaRelation, type SagaWork,
} from './sagaAssociation.ts';

export {
  SAGA_CATEGORY_META, filterSagaGroups, findGroupForCollection, getDailySagaRotation,
  getSagaSlugForTitle, getSagaCounts, pickSagaPoster, searchSagaQuery, sortSagaItems,
} from './sagaCatalogCore.ts';
export {
  PENDING_SAGA_SLUGS, VERIFIED_SAGA_DEFINITIONS, getCuratedCollectionIdentity,
} from './sagaAssociation.ts';
export type { SagaCategory, SagaGroup, SagaMediaItem, SagaOrder } from './sagaCatalogCore.ts';

const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY || '';
const CACHE_KEY = SAGA_CATALOG_CACHE_PREFIX + getTmdbLanguage().toLowerCase();
const POSTER_CACHE_KEY = CACHE_KEY + '_poster_artwork';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;
const catalogRequests = new Map<string, Promise<SagaGroup[]>>();
let legacyCachesCleared = false;

const DEFINITIONS_BY_SLUG = new Map(VERIFIED_SAGA_DEFINITIONS.map((definition) => [definition.slug, definition]));
// Plusieurs familles de graines partagent un slug : les repères narratifs
// curatés ne doivent jamais être écrasés par une graine de recherche sans
// chronologie (sinon le mode chronologique disparaît après rechargement).
const CHRONOLOGY_HINTS_BY_SLUG = new Map<string, string[]>();
[...COLLECTION_SEEDS, ...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS].forEach((seed) => {
  if (seed.chronologicalHints?.length && !CHRONOLOGY_HINTS_BY_SLUG.has(seed.slug)) {
    CHRONOLOGY_HINTS_BY_SLUG.set(seed.slug, seed.chronologicalHints);
  }
  (seed.ids || []).forEach((id) => {
    const key = 'collection-' + id;
    if (seed.chronologicalHints?.length && !CHRONOLOGY_HINTS_BY_SLUG.has(key)) {
      CHRONOLOGY_HINTS_BY_SLUG.set(key, seed.chronologicalHints);
    }
  });
});

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= values.length) return;
      try {
        results[index] = await mapper(values[index]);
      } catch {
        results[index] = undefined as R;
      }
    }
  });
  await Promise.all(workers);
  return results;
}

function clearLegacySagaCaches(): void {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key && isLegacySagaCacheKey(key)) localStorage.removeItem(key);
    }
  } catch {
    // Le nettoyage est facultatif : la clé versionnée suffit à ignorer l'ancien cache.
  }
}

function safeReadCache(cacheKey: string): SagaGroup[] | null {
  if (!legacyCachesCleared) {
    legacyCachesCleared = true;
    clearLegacySagaCaches();
  }
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timestamp?: number; groups?: unknown };
    if (!isValidCachedCatalog(parsed, Date.now(), CACHE_TTL_MS)) return null;
    if (!Array.isArray(parsed.groups)) return null;

    const validated: SagaGroup[] = [];
    for (const candidate of parsed.groups) {
      const definition = DEFINITIONS_BY_SLUG.get((candidate as { slug?: string }).slug || '');
      if (!definition) return null;
      // Le cache respecte le même niveau de confiance que la construction :
      // les sagas sans membre explicite reposent légitimement sur leur
      // collection vérifiée et ne doivent pas être invalidées à chaque reload.
      const result = validateSagaGroup(definition, candidate as SagaGroup, {
        trustCollectionParts: definition.trustCollectionParts,
      });
      if (result.rejected.length > 0) return null;
      validated.push({ ...(candidate as SagaGroup), items: result.accepted });
    }
    return validated;
  } catch {
    return null;
  }
}

function safeWriteCache(groups: SagaGroup[], cacheKey: string): void {
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), groups }));
  } catch {
    // Le cache est facultatif : le catalogue reste fonctionnel si le stockage est plein.
  }
}

function createGroup(definition: SagaAssociationDefinition): SagaGroup {
  return {
    slug: definition.slug,
    name: definition.name,
    description: definition.description,
    category: definition.category,
    studios: [...definition.studios],
    poster_path: null,
    backdrop_path: null,
    overview: '',
    items: [],
    source: definition.collectionIds.length > 0 ? 'tmdb-collection' : 'franchise-search',
    collectionIds: [...definition.collectionIds],
    featured: definition.featured,
    chronologicalHints: CHRONOLOGY_HINTS_BY_SLUG.get(definition.slug),
    isAnime: definition.category === 'anime',
  };
}

async function tmdbGet<T>(path: string, params: Record<string, unknown> = {}): Promise<T | null> {
  if (!TMDB_API_KEY) return null;
  try {
    const response = await axios.get<T>(TMDB_API + path, {
      params: { api_key: TMDB_API_KEY, language: getTmdbLanguage(), ...params },
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.data;
  } catch {
    return null;
  }
}

const releaseYear = (item: { release_date: string | null }): number => Number((item.release_date || '').slice(0, 4));

async function resolveVerifiedWork(
  definition: SagaAssociationDefinition,
  member: SagaWork,
): Promise<SagaMediaItem | null> {
  const path = '/' + member.media_type + '/' + member.id;
  const raw = await tmdbGet<Record<string, unknown> & { media_type?: string }>(path);
  if (!raw || !resolveSagaWork(
    definition,
    raw as { id?: unknown; title?: unknown; name?: unknown },
    member.media_type,
  )) return null;
  if (definition.category === 'anime' && !isAnimeResult(raw)) return null;
  const item = normalizeMedia(raw, member.media_type);
  if (!item) return null;
  if (member.year && item.release_date && releaseYear(item) !== member.year) return null;
  return item;
}

async function discoverCollectionDefinition(
  definition: SagaAssociationDefinition,
): Promise<SagaGroup | null> {
  if (definition.collectionIds.length === 0) return null;
  const collections = await mapWithConcurrency(definition.collectionIds.slice(0, 6), 4, async (id) => {
    const collection = await tmdbGet<Record<string, unknown> & { name?: string; parts?: unknown[] }>('/collection/' + id);
    return isVerifiedCollection(definition, collection as never) ? collection : null;
  });

  const group = createGroup(definition);
  group.collectionIds = [];
  collections.forEach((collection) => {
    if (!collection) return;
    const parts = Array.isArray(collection.parts) ? collection.parts as Array<Record<string, unknown>> : [];
    const verifiedParts = filterVerifiedCollectionParts(definition, parts);
    if (verifiedParts.length < 2) return;
    const items = verifiedParts
      .map((part) => normalizeMedia(part as never, 'movie'))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (items.length < 2) return;
    const id = asNumber(collection.id);
    if (id && !group.collectionIds.includes(id)) group.collectionIds.push(id);
    mergeMediaItems(group, items);
    updateGroupArtwork(group, collection as never);
  });

  return group.items.length >= 2 ? group : null;
}

async function discoverVerifiedMembers(
  definition: SagaAssociationDefinition,
): Promise<SagaGroup | null> {
  if (definition.members.length === 0) return null;
  const resolved = await mapWithConcurrency(definition.members, 4, (member) => resolveVerifiedWork(definition, member));
  const items = resolved.filter((item): item is NonNullable<typeof item> => Boolean(item));
  if (items.length < 2) return null;

  const group = createGroup(definition);
  group.collectionIds = [];
  mergeMediaItems(group, items);
  updateGroupArtwork(group);
  return group;
}

type PosterCache = { timestamp: number; paths: Record<string, string | null> };

function readPosterCache(): Record<string, string | null> {
  try {
    const raw = localStorage.getItem(POSTER_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PosterCache;
    if (!parsed || Date.now() - asNumber(parsed.timestamp) > CACHE_TTL_MS || !parsed.paths) return {};
    return parsed.paths;
  } catch {
    return {};
  }
}

function writePosterCache(paths: Record<string, string | null>): void {
  try {
    localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), paths }));
  } catch {
    // Le cache d'images reste facultatif.
  }
}

async function fetchMissingPoster(item: { id: number; media_type: 'movie' | 'tv' }): Promise<string | null> {
  const endpoint = item.media_type === 'movie' ? '/movie/' : '/tv/';
  const language = getTmdbLanguage().split('-')[0];
  const images = await tmdbGet<{ posters?: Array<{ file_path?: string; iso_639_1?: string | null; vote_average?: number }> }>(
    endpoint + item.id + '/images',
    { include_image_language: language + ',en,null' },
  );
  const posters = Array.isArray(images?.posters) ? images.posters.filter((poster) => poster.file_path) : [];
  posters.sort((left, right) => {
    const rank = (poster: { iso_639_1?: string | null; vote_average?: number }) =>
      poster.iso_639_1 === language ? 0 : poster.iso_639_1 === 'en' ? 1 : poster.iso_639_1 == null ? 2 : 3;
    return rank(left) - rank(right) || asNumber(right.vote_average) - asNumber(left.vote_average);
  });
  return posters[0]?.file_path || null;
}

async function hydrateMissingPosters(groups: SagaGroup[]): Promise<void> {
  const posterCache = readPosterCache();
  const uniqueItems = new Map<string, { id: number; media_type: 'movie' | 'tv'; popularity: number; poster_path: string | null }>();
  groups.forEach((group) => group.items.forEach((item) => {
    if (!item.poster_path) uniqueItems.set(item.media_type + ':' + item.id, item);
  }));

  const pending = Array.from(uniqueItems.entries())
    .filter(([key]) => !(key in posterCache))
    .sort((left, right) => right[1].popularity - left[1].popularity)
    .slice(0, 48);

  const resolved = await mapWithConcurrency(pending, 3, async ([key, item]) => ({
    key,
    path: await fetchMissingPoster(item),
  }));
  resolved.forEach(({ key, path }) => { posterCache[key] = path; });

  groups.forEach((group) => group.items.forEach((item) => {
    const path = posterCache[item.media_type + ':' + item.id];
    if (!item.poster_path && path) item.poster_path = path;
  }));

  if (pending.length > 0) writePosterCache(posterCache);
}

async function buildSagaCatalog(
  definitions: SagaAssociationDefinition[],
  cacheKey: string,
  forceRefresh: boolean,
): Promise<SagaGroup[]> {
  if (!forceRefresh) {
    const cached = safeReadCache(cacheKey);
    if (cached) {
      await hydrateMissingPosters(cached);
      cached.forEach((group) => updateGroupArtwork(group));
      safeWriteCache(cached, cacheKey);
      return cached;
    }
  }
  if (!TMDB_API_KEY) return [];

  const discovered = await mapWithConcurrency(definitions, 4, async (definition) => {
    // Les œuvres explicitement vérifiées priment toujours sur les pièces d'une
    // collection : une collection peut contenir des films non curatés.
    const fromMembers = await discoverVerifiedMembers(definition);
    return fromMembers || discoverCollectionDefinition(definition);
  });

  const result = discovered
    .filter((group): group is SagaGroup => group !== null && group.items.length >= 2)
    .map((group) => ({
      ...group,
      items: [...group.items].sort(mediaReleaseSort),
      collectionIds: [...new Set(group.collectionIds)],
    }))
    .sort((a, b) => Number(b.featured) - Number(a.featured)
      || b.items.length - a.items.length
      || a.name.localeCompare(b.name));

  await hydrateMissingPosters(result);
  result.forEach((group) => updateGroupArtwork(group));
  safeWriteCache(result, cacheKey);
  return result;
}

function loadCatalogOnce(
  cacheKey: string,
  forceRefresh: boolean,
  build: () => Promise<SagaGroup[]>,
): Promise<SagaGroup[]> {
  const requestKey = `${cacheKey}:${forceRefresh ? 'force' : 'cached'}`;
  const inflight = catalogRequests.get(requestKey);
  if (inflight) return inflight;

  const request = build().finally(() => {
    catalogRequests.delete(requestKey);
  });
  catalogRequests.set(requestKey, request);
  return request;
}

export async function fetchSagaCatalog(forceRefresh = false): Promise<SagaGroup[]> {
  return loadCatalogOnce(CACHE_KEY, forceRefresh,
    () => buildSagaCatalog(VERIFIED_SAGA_DEFINITIONS, CACHE_KEY, forceRefresh));
}

/** Hydrate only featured groups for the home hero. */
export async function fetchFeaturedSagaCatalog(forceRefresh = false): Promise<SagaGroup[]> {
  const featured = VERIFIED_SAGA_DEFINITIONS.filter((definition) => definition.featured);
  const cacheKey = CACHE_KEY + '_featured';
  return loadCatalogOnce(cacheKey, forceRefresh,
    () => buildSagaCatalog(featured, cacheKey, forceRefresh));
}

/** Fetch one curated TMDB collection without building the whole catalog. */
export async function fetchSagaCollection(collectionId: number): Promise<SagaGroup | null> {
  const definition = getCuratedCollectionIdentity(collectionId);
  if (!definition) return null;
  const collection = await tmdbGet<Record<string, unknown> & { name?: string; parts?: unknown[] }>('/collection/' + collectionId);
  if (!isVerifiedCollection(definition, collection as never) || !collection) return null;

  const parts = Array.isArray(collection.parts) ? collection.parts as Array<Record<string, unknown>> : [];
  const items = filterVerifiedCollectionParts(definition, parts)
    .map((part) => normalizeMedia(part as never, 'movie'))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  if (items.length < 2) return null;

  const group = createGroup(definition);
  group.collectionIds = [collectionId];
  mergeMediaItems(group, items);
  await hydrateMissingPosters([group]);
  updateGroupArtwork(group, collection as never);
  return group;
}

function definitionForSlug(slug: string): SagaAssociationDefinition | undefined {
  const direct = DEFINITIONS_BY_SLUG.get(slug);
  if (direct) return direct;
  const collectionMatch = slug.match(/^collection-(\d+)$/);
  if (!collectionMatch) return undefined;
  return getCuratedCollectionIdentity(Number(collectionMatch[1])) || undefined;
}

/** Repères narratifs curatés, également disponibles pour les groupes déjà mis en cache. */
export function getSagaChronologicalHints(slug: string): string[] | undefined {
  const seeded = CHRONOLOGY_HINTS_BY_SLUG.get(slug);
  if (seeded?.length) return seeded;
  const definition = definitionForSlug(slug);
  if (!definition) return undefined;
  for (const collectionId of definition.collectionIds) {
    const hints = CHRONOLOGY_HINTS_BY_SLUG.get('collection-' + collectionId);
    if (hints?.length) return hints;
  }
  // Plusieurs franchises partagent leurs collections : on retrouve aussi la
  // graine par le slug curaté attaché à la première œuvre vérifiée.
  return CHRONOLOGY_HINTS_BY_SLUG.get(definition.slug);
}

/** Relations vérifiées entre univers ; aucune relation n'est déduite d'un simple genre. */
export function getSagaRelated(slug: string): SagaRelation[] {
  return definitionForSlug(slug)?.related || [];
}

export type SagaWorkMeta = { continuity: string; evidence?: string };

const WORK_META = new Map<string, SagaWorkMeta>();
VERIFIED_SAGA_DEFINITIONS.forEach((definition) => {
  definition.members.forEach((member) => {
    const key = member.media_type + ':' + member.id;
    if (!WORK_META.has(key) && (member.continuity || member.evidence)) {
      WORK_META.set(key, { continuity: member.continuity, evidence: member.evidence });
    }
  });
});

/** Métadonnées vérifiées d'une œuvre, sans appel réseau supplémentaire. */
export function getSagaWorkMeta(mediaType: 'movie' | 'tv', id: number): SagaWorkMeta | undefined {
  return WORK_META.get(mediaType + ':' + id);
}

export function getSagaPrimaryWork(slug: string): SagaWork | undefined {
  return definitionForSlug(slug)?.members[0];
}

const logoRequests = new Map<string, Promise<string | null>>();

type LogoWork = { media_type: 'movie' | 'tv'; id: number };

/**
 * Candidats au logo d'une saga : œuvres vérifiées d'abord, puis œuvres du
 * catalogue déjà chargé. Cela couvre les sagas sans membre curaté et celles
 * dont la première fiche TMDB n'a aucun logo, sans interroger tout le catalogue.
 */
function logoWorkCandidates(slug: string): LogoWork[] {
  const definition = definitionForSlug(slug);
  if (!definition) return [];
  const curated = definition.members.map((member) => ({ media_type: member.media_type, id: member.id }));
  const group = safeReadCache(CACHE_KEY)?.find((candidate) => candidate.slug === slug);
  const seen = new Set(curated.map((work) => work.media_type + ':' + work.id));
  const fromCatalog = (group?.items || [])
    .map((item) => ({ media_type: item.media_type, id: item.id }))
    .filter((work) => !seen.has(work.media_type + ':' + work.id));
  return [...curated, ...fromCatalog].slice(0, 5);
}

async function logoForWork(work: LogoWork): Promise<string | null> {
  const data = await tmdbGet<{
    logos?: Array<{ file_path?: string; iso_639_1?: string | null; vote_average?: number }>;
  }>('/' + work.media_type + '/' + work.id + '/images');
  const logos = (data?.logos || []).filter((logo) => Boolean(logo.file_path));
  const language = getTmdbLanguage().split('-')[0];
  const rank = (logo: { iso_639_1?: string | null }) => {
    if (logo.iso_639_1 === language) return 0;
    if (logo.iso_639_1 === 'en') return 1;
    if (logo.iso_639_1 == null) return 2;
    return 3;
  };
  logos.sort((left, right) => rank(left) - rank(right)
    || asNumber(right.vote_average) - asNumber(left.vote_average));
  return logos[0]?.file_path || null;
}

/** Logo officiel TMDB d'une saga, chargé une seule fois par slug. */
export function fetchSagaLogo(slug: string): Promise<string | null> {
  // Le choix du logo dépend de la langue de l'interface : la clé mémoire doit
  // en tenir compte pour ne pas figer un logo anglais après un changement FR.
  const key = getTmdbLanguage() + ':' + slug;
  const cached = logoRequests.get(key);
  if (cached) return cached;

  const request = (async () => {
    if (!TMDB_API_KEY) return null;
    const works = logoWorkCandidates(slug);
    for (let index = 0; index < works.length; index += 1) {
      // La première œuvre est tentée seule ; les suivantes sont parallélisées
      // pour garder une fiche rapide quand le logo n'existe pas sur TMDB.
      const batch = index === 0 ? works.slice(0, 1) : works.slice(index, index + 4);
      const paths = await mapWithConcurrency(batch, 4, logoForWork);
      const found = paths.find((path) => Boolean(path));
      if (found) return found;
      index += batch.length - 1;
    }
    return null;
  })();

  logoRequests.set(key, request);
  return request;
}

export type SagaCredit = {
  id: number;
  name: string;
  role: string;
  group: 'cast' | 'crew';
  profilePath: string | null;
};

const creditRequests = new Map<string, Promise<SagaCredit[]>>();

/** Distribution et création TMDB, avec une seule requête par œuvre. */
export function fetchSagaCredits(mediaType: 'movie' | 'tv', id: number): Promise<SagaCredit[]> {
  const key = getTmdbLanguage() + ':' + mediaType + ':' + id;
  const cached = creditRequests.get(key);
  if (cached) return cached;

  const request = (async () => {
    if (!TMDB_API_KEY) return [];
    const data = await tmdbGet<{
      cast?: Array<{ id?: unknown; name?: unknown; character?: unknown; profile_path?: unknown }>;
      crew?: Array<{ id?: unknown; name?: unknown; job?: unknown; profile_path?: unknown }>;
    }>('/' + mediaType + '/' + id + '/credits');
    const focusJobs = new Set(['Director', 'Creator', 'Writer', 'Screenplay']);
    const seen = new Set<number>();
    const credits: SagaCredit[] = [];
    const push = (person: { id?: unknown; name?: unknown; role?: unknown; profile_path?: unknown }, group: 'cast' | 'crew') => {
      const personId = asNumber(person.id);
      const name = String(person.name || '').trim();
      if (!personId || !name || seen.has(personId)) return;
      seen.add(personId);
      credits.push({
        id: personId,
        name,
        role: String(person.role || '').trim(),
        group,
        profilePath: typeof person.profile_path === 'string' ? person.profile_path : null,
      });
    };
    (data?.cast || []).slice(0, 6).forEach((person) => push({
      id: person.id, name: person.name, role: person.character, profile_path: person.profile_path,
    }, 'cast'));
    (data?.crew || []).filter((person) => focusJobs.has(String(person.job || '')))
      .slice(0, 4)
      .forEach((person) => push({
        id: person.id, name: person.name, role: person.job, profile_path: person.profile_path,
      }, 'crew'));
    return credits.slice(0, 10);
  })();

  creditRequests.set(key, request);
  return request;
}
