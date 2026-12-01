import { TMDB_API_KEY, TMDB_API_URL } from '@/config/config';

export interface TeamSelectionTrailer {
  key: string;
  name: string;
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

const cache = new Map<string, { value: TeamSelectionTrailer | null; expiresAt: number }>();
const pending = new Map<string, Promise<TeamSelectionTrailer | null>>();
const POSITIVE_TTL = 6 * 60 * 60 * 1000;
const EMPTY_TTL = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

function chooseTrailer(payload: unknown, preferredLanguages: string[]): TeamSelectionTrailer | null {
  if (!payload || typeof payload !== 'object' || !('results' in payload) || !Array.isArray(payload.results)) return null;

  const videos = (payload.results as TmdbVideo[])
    .filter((v) => v?.site === 'YouTube'
      && (v.type === 'Trailer' || v.type === 'Teaser')
      && typeof v.key === 'string'
      && /^[A-Za-z0-9_-]{11}$/.test(v.key))
    .sort((a, b) => {
      const rank = (v: TmdbVideo) => {
        const languageIndex = preferredLanguages.indexOf(
          typeof v.iso_639_1 === 'string' ? v.iso_639_1 : '',
        );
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
  } : null;
}

function languagePreferences(language: string): { requested: string; codes: string[] } {
  const requested = language.trim() || 'fr-FR';
  const primary = requested.split('-')[0].toLowerCase();
  return { requested, codes: [...new Set([primary, 'en'])] };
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

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  try {
    const request = fetch(url.toString(), controller ? { signal: controller.signal } : undefined)
      .then((response) => {
        if (!response.ok) throw new Error(`TMDB videos request failed (${response.status})`);
        return response.json();
      });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller?.abort();
        reject(new Error('TMDB videos request timed out'));
      }, REQUEST_TIMEOUT_MS);
    });
    return await Promise.race([request, timeoutPromise]);
  } finally {
    if (timeout !== null) clearTimeout(timeout);
  }
}

export function getTeamSelectionTrailer(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  language: string,
): Promise<TeamSelectionTrailer | null> {
  if (!TMDB_API_KEY || !Number.isSafeInteger(tmdbId) || tmdbId < 1) return Promise.resolve(null);
  const { requested, codes } = languagePreferences(language);
  const id = `${mediaType}:${tmdbId}:${requested}`;
  const cached = cache.get(id);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  cache.delete(id);
  const existing = pending.get(id);
  if (existing) return existing;

  const request = (async () => {
    try {
      // Try the selected interface language first, including English and language-neutral videos.
      const attempts: Array<{ language: string | null; include: string[]; preference: string[] }> = [
        { language: requested, include: [...codes, 'null'], preference: codes },
        { language: 'en-US', include: ['en', 'null'], preference: ['en', ...codes] },
        { language: null, include: [], preference: codes },
      ];

      for (const attempt of attempts) {
        try {
          const payload = await fetchVideos(mediaType, tmdbId, attempt.language, attempt.include);
          const trailer = chooseTrailer(payload, attempt.preference);
          if (trailer) {
            cache.set(id, { value: trailer, expiresAt: Date.now() + POSITIVE_TTL });
            while (cache.size > 100) cache.delete(cache.keys().next().value as string);
            return trailer;
          }
        } catch {
          // A failure for one language must not prevent trying the next TMDB fallback.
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
