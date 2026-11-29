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
  type SagaAssociationDefinition, type SagaWork,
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
const SEEDS_BY_SLUG = new Map(
  [...COLLECTION_SEEDS, ...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS].map((seed) => [seed.slug, seed]),
);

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
      // Le cache ne peut jamais réintroduire une pièce de collection non curatée.
      const result = validateSagaGroup(definition, candidate as SagaGroup, { trustCollectionParts: false });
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
  const seed = SEEDS_BY_SLUG.get(definition.slug);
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
    chronologicalHints: seed?.chronologicalHints,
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
