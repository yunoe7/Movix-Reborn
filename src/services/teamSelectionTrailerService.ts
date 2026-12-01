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
}

const cache = new Map<string, { value: TeamSelectionTrailer | null; expiresAt: number }>();
const pending = new Map<string, Promise<TeamSelectionTrailer | null>>();
const POSITIVE_TTL = 6 * 60 * 60 * 1000;
const EMPTY_TTL = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

function chooseTrailer(payload: unknown): TeamSelectionTrailer | null {
  if (!payload || typeof payload !== 'object' || !('results' in payload) || !Array.isArray(payload.results)) return null;
  const videos = (payload.results as TmdbVideo[])
    .filter((v) => v?.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')
      && typeof v.key === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v.key))
    .sort((a, b) => {
      const rank = (v: TmdbVideo) => v.type === 'Trailer' && v.official === true ? 0
        : v.type === 'Trailer' ? 1 : v.official === true ? 2 : 3;
      return rank(a) - rank(b);
    });
  const selected = videos[0];
  return selected ? { key: selected.key as string, name: typeof selected.name === 'string' ? selected.name : '' } : null;
}

export function getTeamSelectionTrailer(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  language: string,
): Promise<TeamSelectionTrailer | null> {
  if (!TMDB_API_KEY || !Number.isSafeInteger(tmdbId) || tmdbId < 1) return Promise.resolve(null);
  const lang = language.trim() || 'fr-FR';
  const id = `${mediaType}:${tmdbId}:${lang}`;
  const cached = cache.get(id);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  cache.delete(id);
  const existing = pending.get(id);
  if (existing) return existing;

  const request = (async () => {
    try {
      const url = new URL(`${TMDB_API_URL}/${mediaType}/${tmdbId}/videos`);
      url.searchParams.set('api_key', TMDB_API_KEY);
      url.searchParams.set('language', lang);
      let trailer: TeamSelectionTrailer | null = null;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      let timeout: ReturnType<typeof setTimeout> | null = null;
      try {
        const request = (async () => {
          const response = await fetch(
            url.toString(),
            controller ? { signal: controller.signal } : undefined,
          );
          if (!response.ok) throw new Error(`TMDB videos request failed (${response.status})`);
          return chooseTrailer(await response.json());
        })();
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            controller?.abort();
            reject(new Error('TMDB videos request timed out'));
          }, REQUEST_TIMEOUT_MS);
        });
        trailer = await Promise.race([request, timeoutPromise]);
      } finally {
        if (timeout !== null) clearTimeout(timeout);
      }
      cache.set(id, { value: trailer, expiresAt: Date.now() + (trailer ? POSITIVE_TTL : EMPTY_TTL) });
      while (cache.size > 100) cache.delete(cache.keys().next().value as string);
      return trailer;
    } catch {
      return null;
    } finally {
      pending.delete(id);
    }
  })();
  pending.set(id, request);
  return request;
}
