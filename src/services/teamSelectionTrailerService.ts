import { TMDB_API_KEY, TMDB_API_URL } from '@/config/config';

export interface TeamSelectionTrailer {
  key: string;
  name: string;
  language: string;
}

interface TmdbVideo {
  key?: unknown;
  name?: unknown;
  site?: unknown;
  type?: unknown;
  official?: unknown;
  iso_639_1?: unknown;
  published_at?: unknown;
}

interface TmdbDetails {
  original_language?: unknown;
}

const cache = new Map<string, { value: TeamSelectionTrailer | null; expiresAt: number }>();
const pending = new Map<string, Promise<TeamSelectionTrailer | null>>();
const POSITIVE_TTL = 6 * 60 * 60 * 1000;
const EMPTY_TTL = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

function validLanguage(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z]{2}$/i.test(value);
}

function chooseTrailer(payload: unknown, preferredLanguages: string[]): TeamSelectionTrailer | null {
  if (!payload || typeof payload !== 'object' || !('results' in payload) || !Array.isArray(payload.results)) return null;

  const videos = (payload.results as TmdbVideo[])
    .filter((v) => v?.site === 'YouTube'
      && (v.type === 'Trailer' || v.type === 'Teaser')
      && typeof v.key === 'string'
      && /^[A-Za-z0-9_-]{11}$/.test(v.key))
    .sort((a, b) => {
      const rank = (v: TmdbVideo) => {
        const videoLanguage = validLanguage(v.iso_639_1) ? v.iso_639_1.toLowerCase() : '';
        const languageIndex = preferredLanguages.indexOf(videoLanguage);
        const languageRank = languageIndex < 0 ? preferredLanguages.length : languageIndex;
        const typeRank = v.type === 'Trailer' ? 0 : 2;
        const officialRank = v.official === true ? 0 : 1;
        return languageRank * 10 + typeRank + officialRank;
      };
      return rank(a) - rank(b)
        || String(b.published_at || '').localeCompare(String(a.published_at || ''));
    });

  const selected = videos[0];
  return selected ? {
    key: selected.key as string,
    name: typeof selected.name === 'string' ? selected.name : '',
    language: validLanguage(selected.iso_639_1) ? selected.iso_639_1.toLowerCase() : 'und',
  } : null;
}

function languagePreferences(language: string): { requested: string; userLanguage: string } {
  const requested = language.trim() || 'fr-FR';
  return { requested, userLanguage: requested.split('-')[0].toLowerCase() };
}

async function fetchJson(url: URL): Promise<unknown> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  try {
    const request = fetch(url.toString(), controller ? { signal: controller.signal } : undefined)
      .then((response) => {
        if (!response.ok) throw new Error(`TMDB request failed (${response.status})`);
        return response.json();
      });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller?.abort();
        reject(new Error('TMDB request timed out'));
      }, REQUEST_TIMEOUT_MS);
    });
    return await Promise.race([request, timeoutPromise]);
  } finally {
    if (timeout !== null) clearTimeout(timeout);
  }
}

async function fetchOriginalLanguage(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  language: string,
): Promise<string | null> {
  const url = new URL(`${TMDB_API_URL}/${mediaType}/${tmdbId}`);
  url.searchParams.set('api_key', TMDB_API_KEY);
  url.searchParams.set('language', language);
  const details = await fetchJson(url) as TmdbDetails;
  return validLanguage(details?.original_language) ? details.original_language.toLowerCase() : null;
}

async function fetchVideos(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  language: string | null,
  includeLanguages: string[],
): Promise<unknown> {
  const url = new URL(`${TMDB_API_URL}/${mediaType}/${tmdbId}/videos`);
  url.searchParams.set('api_key', TMDB_API_KEY);
  if (language) url.searchParams.set('language', language);
  if (includeLanguages.length) url.searchParams.set('include_video_language', includeLanguages.join(','));
  return fetchJson(url);
}

export function getTeamSelectionTrailer(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  language: string,
): Promise<TeamSelectionTrailer | null> {
  if (!TMDB_API_KEY || !Number.isSafeInteger(tmdbId) || tmdbId < 1) return Promise.resolve(null);
  const { requested, userLanguage } = languagePreferences(language);
  const id = `${mediaType}:${tmdbId}:${requested}`;
  const cached = cache.get(id);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  cache.delete(id);
  const existing = pending.get(id);
  if (existing) return existing;

  const request = (async () => {
    try {
      let originalLanguage: string | null = null;
      try {
        originalLanguage = await fetchOriginalLanguage(mediaType, tmdbId, requested);
      } catch {
        // The trailer lookup can still succeed if the details endpoint is unavailable.
      }

      const preferredLanguages = [...new Set([
        ...(originalLanguage ? [originalLanguage] : []),
        userLanguage,
        'en',
      ])];

      // First ask TMDB for the original audio language, then the user's language,
      // then English, and finally inspect the complete video list.
      const attempts: Array<{ language: string | null; include: string[] }> = [
        ...(originalLanguage ? [{ language: `${originalLanguage}-${originalLanguage.toUpperCase()}`, include: [originalLanguage, userLanguage, 'en', 'null'] }] : []),
        { language: requested, include: [userLanguage, 'en', 'null'] },
        { language: 'en-US', include: ['en', userLanguage, 'null'] },
        { language: null, include: [] },
      ];

      for (const attempt of attempts) {
        try {
          const payload = await fetchVideos(mediaType, tmdbId, attempt.language, attempt.include);
          const trailer = chooseTrailer(payload, preferredLanguages);
          if (trailer) {
            cache.set(id, { value: trailer, expiresAt: Date.now() + POSITIVE_TTL });
            while (cache.size > 100) cache.delete(cache.keys().next().value as string);
            return trailer;
          }
        } catch {
          // A failed language-specific request must not block other fallbacks.
        }
      }

      cache.set(id, { value: null, expiresAt: Date.now() + EMPTY_TTL });
      while (cache.size > 100) cache.delete(cache.keys().next().value as string);
      return null;
    } finally {
      pending.delete(id);
    }
  })();
  pending.set(id, request);
  return request;
}
