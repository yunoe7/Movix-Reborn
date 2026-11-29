import axios from 'axios';
import { getTmdbLanguage } from '../i18n';
import {
  asNumber, isAnimeResult, matchesAliases, mergeMediaItems, normalizeMedia, mediaReleaseSort, updateGroupArtwork,
  COLLECTION_SEEDS, FRANCHISE_SEARCH_SEEDS, ANIME_SEARCH_SEEDS,
  type CollectionSeed, type SearchGroupSeed, type SagaGroup, type SagaMediaItem,
} from './sagaCatalogCore';

export { SAGA_CATEGORY_META, getDailySagaRotation, getSagaSlugForTitle, getSagaCounts, sortSagaItems } from './sagaCatalogCore';
export type { SagaCategory, SagaGroup, SagaMediaItem, SagaOrder } from './sagaCatalogCore';

const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY || '';
const CACHE_KEY = 'movix_saga_franchise_index_v2_' + getTmdbLanguage().toLowerCase();
const POSTER_CACHE_KEY = CACHE_KEY + '_poster_artwork';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;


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

function safeReadCache(cacheKey = CACHE_KEY): SagaGroup[] | null {
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timestamp?: number; groups?: SagaGroup[] };
    if (!parsed || Date.now() - asNumber(parsed.timestamp) > CACHE_TTL_MS || !Array.isArray(parsed.groups)) return null;
    return parsed.groups;
  } catch {
    return null;
  }
}

function safeWriteCache(groups: SagaGroup[], cacheKey = CACHE_KEY): void {
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), groups }));
  } catch {
    // Le cache est facultatif : le catalogue reste fonctionnel si le stockage est plein.
  }
}

function createGroup(seed: CollectionSeed | SearchGroupSeed): SagaGroup {
  return {
    slug: seed.slug,
    name: seed.name,
    description: seed.description,
    category: seed.category,
    studios: [...seed.studios],
    poster_path: null,
    backdrop_path: null,
    overview: '',
    items: [],
    source: 'tmdb-collection',
    collectionIds: [],
    featured: Boolean(seed.featured),
    chronologicalHints: seed.chronologicalHints,
    isAnime: seed.category === 'anime',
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

async function discoverCollectionSeed(seed: CollectionSeed): Promise<{ collections: any[]; seed: CollectionSeed }> {
  // Les IDs explicites sont des raccourcis, jamais une preuve d'appartenance.
  // On recherche aussi par nom, puis on revalide le vrai nom de chaque collection.
  const ids = new Set<number>(seed.ids || []);
  const searches = await mapWithConcurrency(seed.queries.slice(0, 2), 2, async (query) => {
    const response = await tmdbGet<{ results?: any[] }>('/search/collection', { query, include_adult: false, page: 1 });
    return Array.isArray(response?.results) ? response.results.slice(0, 5) : [];
  });
  searches.flat().forEach((collection: any) => {
    const id = asNumber(collection?.id);
    if (!id || !matchesAliases(collection, seed.aliases || [seed.name])) return;
    ids.add(id);
  });

  const details = await mapWithConcurrency(Array.from(ids).slice(0, 6), 4, async (id) => {
    return tmdbGet<any>('/collection/' + id);
  });
  const verified = details.filter((collection: any) =>
    collection
    && matchesAliases(collection, seed.aliases || [seed.name])
    && Array.isArray(collection.parts)
    && collection.parts.length >= 2
  );
  return { collections: verified, seed };
}

async function discoverSearchGroup(seed: SearchGroupSeed): Promise<{ seed: SearchGroupSeed; items: SagaMediaItem[] }> {
  const searchQueries = seed.queries.slice(0, seed.animeOnly ? 3 : 2);
  const responses = await mapWithConcurrency(searchQueries, 3, async (query) => {
    const response = await tmdbGet<{ results?: any[] }>('/search/multi', {
      query,
      include_adult: false,
      page: 1,
    });
    return Array.isArray(response?.results) ? response.results : [];
  });

  const items: SagaMediaItem[] = [];
  responses.flat().forEach((raw: any) => {
    if (raw?.media_type !== 'movie' && raw?.media_type !== 'tv') return;
    if (!matchesAliases(raw, seed.aliases)) return;
    if (seed.slug === 'avatar' && raw.media_type !== 'movie') return;
    if (seed.animeOnly && !isAnimeResult(raw)) return;
    const item = normalizeMedia(raw, raw.media_type);
    if (item) items.push(item);
  });
  return { seed, items };
}

function toCollectionMedia(parts: any[]): SagaMediaItem[] {
  return parts
    .map((part) => normalizeMedia(part, 'movie'))
    .filter((item): item is SagaMediaItem => Boolean(item))
    .sort(mediaReleaseSort);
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

async function fetchMissingPoster(item: SagaMediaItem): Promise<string | null> {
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
  const uniqueItems = new Map<string, SagaMediaItem>();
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
  collectionSeeds: CollectionSeed[],
  searchSeeds: SearchGroupSeed[],
  cacheKey: string,
  forceRefresh: boolean,
): Promise<SagaGroup[]> {
  if (!forceRefresh) {
    const cached = safeReadCache(cacheKey);
    if (cached) {
      // Hydratation progressive : les premières images manquantes sont récupérées
      // au premier passage, puis les suivantes lors des ouvertures ultérieures.
      await hydrateMissingPosters(cached);
      cached.forEach((group) => updateGroupArtwork(group));
      safeWriteCache(cached, cacheKey);
      return cached;
    }
  }
  if (!TMDB_API_KEY) return [];

  const groups = new Map<string, SagaGroup>();
  const collectionResults = await mapWithConcurrency(collectionSeeds, 4, discoverCollectionSeed);

  collectionResults.forEach(({ collections, seed }) => {
    const group = groups.get(seed.slug) || createGroup(seed);
    collections.forEach((collection) => {
      const parts = Array.isArray(collection?.parts) ? collection.parts : [];
      const items = toCollectionMedia(parts);
      if (items.length < 2) return;
      const id = asNumber(collection.id);
      if (id && !group.collectionIds.includes(id)) group.collectionIds.push(id);
      mergeMediaItems(group, items);
      updateGroupArtwork(group, collection);
    });
    if (group.items.length >= 2) groups.set(seed.slug, group);
  });

  const searchResults = await mapWithConcurrency(searchSeeds, 4, discoverSearchGroup);
  searchResults.forEach(({ seed, items }) => {
    if (items.length < 2) return;
    const group = groups.get(seed.slug) || createGroup(seed);
    group.source = group.items.length > 0 ? 'mixed' : 'franchise-search';
    group.isAnime = group.isAnime || Boolean(seed.animeOnly);
    if (group.items.length === 0) group.description = seed.description;
    mergeMediaItems(group, items);
    if (seed.studios.length > 0) group.studios = Array.from(new Set([...group.studios, ...seed.studios]));
    if (seed.chronologicalHints?.length) group.chronologicalHints = seed.chronologicalHints;
    if (seed.featured) group.featured = true;
    updateGroupArtwork(group);
    if (group.items.length >= 2) groups.set(seed.slug, group);
  });

  const result = Array.from(groups.values())
    .filter((group) => group.items.length >= 2)
    .map((group) => ({
      ...group,
      items: [...group.items].sort(mediaReleaseSort),
      collectionIds: [...new Set(group.collectionIds)],
    }))
    .sort((a, b) => Number(b.featured) - Number(a.featured)
      || b.items.length - a.items.length
      || a.name.localeCompare(b.name));

  // Complète les affiches manquantes depuis TMDB, sans bloquer plus de 48 images
  // par index. Les chemins trouvés sont mis en cache et réutilisés partout.
  await hydrateMissingPosters(result);
  result.forEach((group) => updateGroupArtwork(group));
  safeWriteCache(result, cacheKey);
  return result;
}

export async function fetchSagaCatalog(forceRefresh = false): Promise<SagaGroup[]> {
  return buildSagaCatalog(
    COLLECTION_SEEDS,
    [...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS],
    CACHE_KEY,
    forceRefresh,
  );
}

/** Lightweight set used by the home hero: only featured franchises are resolved. */
export async function fetchFeaturedSagaCatalog(forceRefresh = false): Promise<SagaGroup[]> {
  const featuredCollectionSeeds = COLLECTION_SEEDS.filter((seed) => seed.featured);
  const featuredSlugs = new Set(featuredCollectionSeeds.map((seed) => seed.slug));
  const featuredSearchSeeds = [...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS].filter(
    (seed) => seed.featured || featuredSlugs.has(seed.slug),
  );
  return buildSagaCatalog(
    featuredCollectionSeeds,
    featuredSearchSeeds,
    CACHE_KEY + '_featured',
    forceRefresh,
  );
}



/** Fetch one exact TMDB collection even when its search term is not in the discovery seed list. */
export async function fetchSagaCollection(collectionId: number): Promise<SagaGroup | null> {
  if (!Number.isFinite(collectionId) || collectionId <= 0) return null;
  const collection = await tmdbGet<any>('/collection/' + collectionId);
  if (!collection || !Array.isArray(collection.parts)) return null;
  const items = toCollectionMedia(collection.parts);
  if (items.length < 2) return null;
  const name = String(collection.name || 'Collection');
  const animeItems = items.filter((item) => item.genre_ids?.includes(16)
    && (item.original_language === 'ja'
      || (item.original_language === 'zh' && (item.origin_country?.includes('CN') || item.origin_country?.includes('TW')))));
  const isAnime = animeItems.length >= Math.ceil(items.length / 2);
  const group: SagaGroup = {
    slug: 'collection-' + collectionId,
    name,
    description: String(collection.overview || 'Les films réunis dans cette collection.'),
    category: isAnime ? 'anime' : 'adventure',
    studios: isAnime ? ['Anime'] : [],
    poster_path: collection.poster_path || items.find((item) => item.poster_path)?.poster_path || null,
    backdrop_path: collection.backdrop_path || items.find((item) => item.backdrop_path)?.backdrop_path || null,
    overview: String(collection.overview || ''),
    items,
    source: 'tmdb-collection',
    collectionIds: [collectionId],
    featured: false,
    isAnime,
  };
  await hydrateMissingPosters([group]);
  updateGroupArtwork(group, collection);
  return group;
}
