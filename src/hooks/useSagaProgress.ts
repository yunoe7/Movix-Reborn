// Projection de la progression d'une saga UNIQUEMENT depuis les clés déjà
// synchronisées par le profil : watchlist_*, watched_*, favorite_*, progress_*
// et le statut optionnel saga_status_<slug> ajouté au contrat partagé.
// Aucun stockage parallèle, aucun écriture au montage.

import { useEffect, useMemo, useState } from 'react';
import type { SagaGroup, SagaMediaItem } from '../services/sagaDiscoveryService';

export type SagaStatus = 'planned' | 'in_progress' | 'completed' | 'dropped' | 'rewatch';

export const SAGA_STATUSES: SagaStatus[] = ['planned', 'in_progress', 'completed', 'dropped', 'rewatch'];

export const SAGA_STATUS_KEY_PREFIX = 'saga_status_';
export const SAGA_FAVORITE_KEY_PREFIX = 'saga_favorite_';
/** Événement local : évite d'attendre la sync serveur pour un clic dans la même page. */
export const SAGA_LIBRARY_EVENT = 'saga_library_updated';

export function notifySagaLibraryUpdated(): void {
  window.dispatchEvent(new Event(SAGA_LIBRARY_EVENT));
}

export type SagaWorkProgress = {
  watched: boolean;
  watchlist: boolean;
  favorite: boolean;
  progress: number | null;
};

export type SagaProgressSnapshot = {
  explicitStatus: SagaStatus | null;
  derivedStatus: SagaStatus | null;
  status: SagaStatus | null;
  watchedCount: number;
  inProgressCount: number;
  plannedCount: number;
  favoriteCount: number;
  total: number;
  percent: number;
  hasActivity: boolean;
  nextItem: SagaMediaItem | null;
  workStates: Map<string, SagaWorkProgress>;
};

export type SagaProgressMapEntry = Pick<
  SagaProgressSnapshot,
  'explicitStatus' | 'derivedStatus' | 'status' | 'watchedCount' | 'total' | 'percent' | 'hasActivity'
>;

type LibrarySnapshot = {
  watched: Set<string>;
  watchlist: Set<string>;
  favorites: Set<string>;
  progress: Map<string, number>;
  statuses: Map<string, SagaStatus>;
};

const workKey = (item: Pick<SagaMediaItem, 'media_type' | 'id'>) => item.media_type + ':' + item.id;

function readJsonIds(key: string, mediaType: 'movie' | 'tv'): Set<string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed
      .map((entry) => {
        if (typeof entry === 'number' || typeof entry === 'string') return String(entry);
        if (entry && typeof entry === 'object' && 'id' in entry) return String((entry as { id: unknown }).id);
        return null;
      })
      .filter((value): value is string => Boolean(value && value !== 'undefined' && value !== 'null'))
      // Les identifiants TMDB ne sont uniques que par type de média : sans ce
      // préfixe, un film 668 marquerait la série 668 comme vue dans une autre saga.
      .map((value) => mediaType + ':' + value));
  } catch {
    return new Set();
  }
}

function readPercent(raw: string | null): number | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { position?: unknown; duration?: unknown };
    const position = Number(parsed?.position);
    const duration = Number(parsed?.duration);
    if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return null;
    return Math.max(0, Math.min(100, Math.round((position / duration) * 100)));
  } catch {
    return null;
  }
}

function readLibrarySnapshot(): LibrarySnapshot {
  const watched = new Set([...readJsonIds('watched_movie', 'movie'), ...readJsonIds('watched_tv', 'tv')]);
  const watchlist = new Set([...readJsonIds('watchlist_movie', 'movie'), ...readJsonIds('watchlist_tv', 'tv')]);
  const favorites = new Set([...readJsonIds('favorite_movie', 'movie'), ...readJsonIds('favorites_tv', 'tv')]);
  const progress = new Map<string, number>();
  const statuses = new Map<string, SagaStatus>();

  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key) continue;
      if (key.startsWith('progress_')) {
        const percent = readPercent(localStorage.getItem(key));
        if (percent === null) continue;
        if (key.startsWith('progress_tv_')) {
          const match = key.match(/^progress_tv_(\d+)_s\d+_e\d+$/);
          if (match) {
            const id = 'tv:' + match[1];
            progress.set(id, Math.max(progress.get(id) || 0, percent));
          }
        } else {
          const match = key.match(/^progress_(\d+)$/);
          if (match) progress.set('movie:' + match[1], Math.max(progress.get('movie:' + match[1]) || 0, percent));
        }
      } else if (key.startsWith(SAGA_STATUS_KEY_PREFIX)) {
        const value = localStorage.getItem(key);
        if (SAGA_STATUSES.includes(value as SagaStatus)) {
          statuses.set(key.slice(SAGA_STATUS_KEY_PREFIX.length), value as SagaStatus);
        }
      }
    }
  } catch {
    // Stockage indisponible : la saga reste affichée sans progression.
  }

  return { watched, watchlist, favorites, progress, statuses };
}

function buildSnapshot(items: SagaMediaItem[], slug: string, library: LibrarySnapshot): SagaProgressSnapshot {
  const workStates = new Map<string, SagaWorkProgress>();
  let watchedCount = 0;
  let inProgressCount = 0;
  let plannedCount = 0;
  let favoriteCount = 0;

  items.forEach((item) => {
    const key = workKey(item);
    const percent = library.progress.get(key) ?? null;
    const isWatched = library.watched.has(key)
      || (item.media_type === 'movie' && percent !== null && percent >= 95);
    const isWatchlist = library.watchlist.has(key);
    const isFavorite = library.favorites.has(key);
    if (isWatched) watchedCount += 1;
    else if (percent !== null && percent >= 5) inProgressCount += 1;
    else if (isWatchlist) plannedCount += 1;
    if (isFavorite) favoriteCount += 1;
    workStates.set(key, { watched: isWatched, watchlist: isWatchlist, favorite: isFavorite, progress: percent });
  });

  const total = items.length;
  let derivedStatus: SagaStatus | null = null;
  if (total > 0 && watchedCount === total) derivedStatus = 'completed';
  else if (inProgressCount > 0) derivedStatus = 'in_progress';
  else if (watchedCount > 0) derivedStatus = 'in_progress';
  else if (plannedCount > 0) derivedStatus = 'planned';

  const explicitStatus = library.statuses.get(slug) || null;
  const hasActivity = watchedCount > 0 || inProgressCount > 0 || plannedCount > 0 || favoriteCount > 0 || Boolean(explicitStatus);

  return {
    explicitStatus,
    derivedStatus,
    status: explicitStatus || derivedStatus,
    watchedCount,
    inProgressCount,
    plannedCount,
    favoriteCount,
    total,
    percent: total > 0 ? Math.round((watchedCount / total) * 100) : 0,
    hasActivity,
    nextItem: items.find((item) => !workStates.get(workKey(item))?.watched) || null,
    workStates,
  };
}

function useLibraryGeneration(): number {
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setGeneration((value) => value + 1), 80);
    };
    const onAuth = () => setGeneration((value) => value + 1);
    window.addEventListener('storage', refresh);
    window.addEventListener('sync_storage_updated', refresh);
    window.addEventListener(SAGA_LIBRARY_EVENT, refresh);
    window.addEventListener('auth_changed', onAuth);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('sync_storage_updated', refresh);
      window.removeEventListener(SAGA_LIBRARY_EVENT, refresh);
      window.removeEventListener('auth_changed', onAuth);
    };
  }, []);
  return generation;
}

export function useSagaProgress(slug: string, items: SagaMediaItem[]): SagaProgressSnapshot & {
  setStatus: (status: SagaStatus) => void;
  clearStatus: () => void;
} {
  const generation = useLibraryGeneration();
  const snapshot = useMemo(
    () => buildSnapshot(items, slug, readLibrarySnapshot()),
    // generation relit les clés synchronisées après un changement de profil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, slug, generation],
  );

  return {
    ...snapshot,
    setStatus: (status: SagaStatus) => {
      try {
        localStorage.setItem(SAGA_STATUS_KEY_PREFIX + slug, status);
        notifySagaLibraryUpdated();
      } catch {
        // Le hook observe l'événement storage ; une écriture refusée ne doit pas
        // laisser croire que le statut a été enregistré.
      }
    },
    clearStatus: () => {
      try {
        localStorage.removeItem(SAGA_STATUS_KEY_PREFIX + slug);
        notifySagaLibraryUpdated();
      } catch {
        // Voir ci-dessus.
      }
    },
  };
}

export function useSagaProgressMap(groups: SagaGroup[]): Map<string, SagaProgressMapEntry> {
  const generation = useLibraryGeneration();
  return useMemo(() => {
    const library = readLibrarySnapshot();
    const map = new Map<string, SagaProgressMapEntry>();
    groups.forEach((group) => {
      const full = buildSnapshot(group.items, group.slug, library);
      map.set(group.slug, {
        explicitStatus: full.explicitStatus,
        derivedStatus: full.derivedStatus,
        status: full.status,
        watchedCount: full.watchedCount,
        total: full.total,
        percent: full.percent,
        hasActivity: full.hasActivity,
      });
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, generation]);
}

/** Favoris saga : clé syncable dédiée, sans second stockage ni contexte. */
export function useSagaFavorites(): { favorites: Set<string>; toggle: (slug: string) => void } {
  const generation = useLibraryGeneration();
  const favorites = useMemo(() => {
    const values = new Set<string>();
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key?.startsWith(SAGA_FAVORITE_KEY_PREFIX) && localStorage.getItem(key)) {
          values.add(key.slice(SAGA_FAVORITE_KEY_PREFIX.length));
        }
      }
    } catch {
      // Stockage indisponible : aucun favori affiché.
    }
    return values;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);

  return {
    favorites,
    toggle: (slug: string) => {
      try {
        const key = SAGA_FAVORITE_KEY_PREFIX + slug;
        if (favorites.has(slug)) localStorage.removeItem(key);
        else localStorage.setItem(key, '1');
        notifySagaLibraryUpdated();
      } catch {
        // Le hook observe l'événement storage ; une écriture refusée reste sans effet.
      }
    },
  };
}
