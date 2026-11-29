import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import axios from 'axios';
import { PrefetchLink as Link } from '@/routing/PrefetchLink';
import { Info, Star, Loader2, History, Flame, Users, Sparkles, Target } from '../components/icons/Icons8';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import CatalogSkeleton from '../components/skeletons/CatalogSkeleton';

import TelegramPromotion from '../components/TelegramPromotion';
import HeroSlider from '../components/HeroSlider';
import EmblaCarousel from '../components/EmblaCarousel';
import InlineStreamingCatalog from '../components/InlineStreamingCatalog';
import StreamingPlatformSelector from '../components/StreamingPlatformSelector';
import { useWrappedTracker } from '../hooks/useWrappedTracker';
import LazySection from '../components/LazySection';
import { SquareBackground } from '../components/ui/square-background';
import { SITE_URL } from '../config/runtime';
import { getTmdbLanguage } from '../i18n';

import { getPersonalizedRecommendations, isRecommendationsEnabled, PersonalizedRecommendations } from '../services/recommendationService';
import { fetchContinueWatching, hideAllContinueWatching, hideContinueWatching, toHomeItem, type HomeContinueItem } from '../services/historyService';
import CarouselTitle from '../components/CarouselTitle';
import ConfirmDialog from '../components/ui/confirm-dialog';
import ContentRowSkeleton from '../components/skeletons/ContentRowSkeleton';
import { readLocalStorage } from '../utils/browserStorage';
import { useProfile } from '../context/ProfileContext';
import { isHalloweenSeason } from '../hooks/useHalloweenTheme';
import { getPublicTeamSelection, type TeamSelectionSettings } from '../services/heroPromoService';

// Rangée « Spécial Halloween » : téléchargée seulement quand elle s'affiche
// (en octobre, ou thème actif). Un échec réseau laisse simplement l'accueil
// sans elle.
const HalloweenSpecialRow = lazy(async () => {
  try {
    return await import('../components/halloween/HalloweenSpecialRow');
  } catch {
    return { default: (_props: { language: string }) => null };
  }
});

// Nombre de sections à charger immédiatement (les premières sont prioritaires)
const IMMEDIATE_LOAD_COUNT = 3;

// Rechargement de « Reprendre » après une synchro : au plus une fois par 30 s.
const CONTINUE_WATCHING_RELOAD_MS = 30 * 1000;

const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY || '';

// Cache mémoire pour les détails TMDB (movie/tv par id) — persiste entre les navigations SPA,
// hydraté depuis sessionStorage pour survivre aux rechargements (F5) — perf
const tmdbDetailsCache = new Map<string, { data: any; ts: number }>();
const TMDB_CACHE_TTL = 15 * 60 * 1000; // 15 minutes
const TMDB_DETAILS_STORAGE_KEY = 'movix_tmdb_details_cache_v1';
const TMDB_DETAILS_MAX_ENTRIES = 300;
let tmdbCacheHydrated = false;
let tmdbCachePersistTimer: ReturnType<typeof setTimeout> | null = null;

const setTmdbDetailsCacheEntry = (key: string, value: { data: unknown; ts: number }) => {
  // Map sert de LRU : une fiche relue ou réécrite repasse en fin. La limite
  // doit s'appliquer au heap, pas uniquement au JSON persisté.
  tmdbDetailsCache.delete(key);
  tmdbDetailsCache.set(key, value);
  while (tmdbDetailsCache.size > TMDB_DETAILS_MAX_ENTRIES) {
    const oldestKey = tmdbDetailsCache.keys().next().value as string | undefined;
    if (oldestKey === undefined) break;
    tmdbDetailsCache.delete(oldestKey);
  }
};

const getHomeCacheKeys = (language: string) => {
  const suffix = language.toLowerCase();
  return {
    data: `movix_home_data_${suffix}`,
    timestamp: `movix_home_data_${suffix}_timestamp`,
  };
};

const hydrateTmdbDetailsCache = () => {
  if (tmdbCacheHydrated) return;
  tmdbCacheHydrated = true;
  try {
    const raw = sessionStorage.getItem(TMDB_DETAILS_STORAGE_KEY);
    if (!raw) return;
    const entries: [string, { data: unknown; ts: number }][] = JSON.parse(raw);
    const now = Date.now();
    entries.slice(-TMDB_DETAILS_MAX_ENTRIES).forEach(([key, value]) => {
      if (value && now - value.ts < TMDB_CACHE_TTL) {
        setTmdbDetailsCacheEntry(key, value);
      }
    });
  } catch {
    // Cache best-effort : une entrée corrompue ne doit pas casser la Home
  }
};

// Persistance débouncée pour éviter un JSON.stringify complet à chaque entrée ajoutée
const scheduleTmdbCachePersist = () => {
  if (tmdbCachePersistTimer) clearTimeout(tmdbCachePersistTimer);
  tmdbCachePersistTimer = setTimeout(() => {
    tmdbCachePersistTimer = null;
    try {
      const entries = Array.from(tmdbDetailsCache.entries()).slice(-TMDB_DETAILS_MAX_ENTRIES);
      sessionStorage.setItem(TMDB_DETAILS_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Quota plein : cache best-effort
    }
  }, 500);
};

const fetchTMDBDetails = async (
  mediaType: string,
  id: number,
  params?: any,
  language = getTmdbLanguage(),
): Promise<any> => {
  hydrateTmdbDetailsCache();
  const key = `${language}_${mediaType}_${id}`;
  const cached = tmdbDetailsCache.get(key);
  if (cached && Date.now() - cached.ts < TMDB_CACHE_TTL) {
    setTmdbDetailsCacheEntry(key, cached);
    return cached.data;
  }
  const endpoint = `https://api.themoviedb.org/3/${mediaType}/${id}`;
  const response = await axios.get(endpoint, {
    params: { api_key: TMDB_API_KEY, language, ...params }
  });
  setTmdbDetailsCacheEntry(key, { data: response.data, ts: Date.now() });
  scheduleTmdbCachePersist();
  return response.data;
};

// Styles nécessaires aux EmblaCarousel rendus dans Home
const homeStyles = `
/* ── Rythme vertical des rangées ────────────────────────────────────────────
   Un seul écart, défini une seule fois.

   Avant, chaque section empilait ses propres \`mt-16\` / \`mb-16\` par-dessus
   les marges de \`.content-row-container\` — comptées deux fois, la rangée
   interne d'EmblaCarousel portant la même classe que son conteneur — le tout
   rattrapé par une marge négative de -30px. Selon la section, l'écart réel
   allait de quelques pixels à plus de deux cents, d'où les séparations tantôt
   inexistantes tantôt énormes. Désormais \`.content-row-container\` n'a plus
   aucun espacement vertical : tout passe par \`.home-section\`.            */
.home-section {
  /* L'écart réel entre deux rangées vaut cette marge PLUS le \`mb-4\` (16px) de
     la rangée d'EmblaCarousel, soit 64px : les deux ne fusionnent pas, parce
     que LazySection pose \`contain: layout\` et coupe donc la fusion des marges
     entre la rangée et son conteneur. Les écarts allaient de 54 à 152px avant,
     64 reste dans cette fourchette sans rien resserrer brutalement. */
  margin-top: 3rem;
}

/* Un écart lu sur un écran de bureau et sur un téléphone n'a pas le même
   poids : 48px valent 4 % de la hauteur d'une fenêtre de 1080px, mais 7 % des
   ~670px utiles d'un mobile une fois les barres du navigateur déduites. Sur
   une page qui n'est qu'une pile de rangées, l'écart se paie donc en contenu
   visible. L'échelle descend par paliers plutôt que de garder la valeur du
   bureau.

   Rien que des \`@media (max-width)\` sur \`margin\` : ni \`clamp()\`, ni requêtes
   de conteneur, ni \`dvh\` — les anciens WebKit d'iOS et les WebView Android
   d'origine les interprètent tous. Un moteur qui ignorerait ces blocs
   retomberait simplement sur les 3rem du bureau, jamais sur une page cassée. */
@media (max-width: 900px) {
  .home-section {
    margin-top: 2.25rem;
  }
}

@media (max-width: 640px) {
  .home-section {
    margin-top: 1rem;
  }

  /* La rangée d'EmblaCarousel porte \`mb-4\` (16px) qui s'ajoute à la marge
     ci-dessus — \`contain: layout\` sur LazySection empêche les deux de
     fusionner. Les resserrer ensemble donne 24px d'écart réel au lieu de 48,
     soit la moitié, sans toucher au \`mb-4\` d'origine : la règle est portée
     par \`.home-section\`, donc Films, Animés et les pages fournisseur, qui
     réutilisent le même carrousel, gardent leur espacement.

     24px reste au-dessus des 16px qui séparent deux cartes voisines dans une
     rangée : en descendant plus bas, l'écart entre deux rangées deviendrait
     plus petit que l'écart à l'intérieur d'une rangée, et la page se lirait
     comme une grille continue plutôt que comme des sections. */
  .home-section .content-row-container {
    margin-bottom: 0.5rem;
  }
}

/* Ne reste ici que le rôle structurel : laisser les cartes déborder (ombres,
   agrandissement au survol) sans que le conteneur les rogne. */
.content-row-container {
  overflow: visible !important;
  position: relative;
  z-index: 1;
}

.section-title {
  font-size: 1.5rem;
  font-weight: 700;
  position: relative;
  background: linear-gradient(90deg, #ffffff, #e2e2e2);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  text-shadow: 0px 2px 4px rgba(0, 0, 0, 0.3);
  letter-spacing: 0.5px;
  padding-bottom: 0.5rem;
  text-transform: uppercase;
  display: inline-block;
  animation: homeFadeInTitle 0.8s ease-out forwards;
  /* Ciblé plutôt que \`all\` : le dégradé de fond n'a rien à faire dans une
     transition — il est découpé sur le texte et son interpolation coûte un
     repaint à chaque frame. */
  transition: transform 0.3s ease, text-shadow 0.3s ease;
}

.section-title:hover {
  background: linear-gradient(90deg, #ff3333, #ff9999);
  -webkit-background-clip: text;
  background-clip: text;
  transform: translateY(-2px);
  text-shadow: 0px 4px 8px rgba(255, 51, 51, 0.4);
}

.section-title::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: 0;
  width: 40px;
  height: 3px;
  background: linear-gradient(90deg, #f11 0%, #f66 100%);
  border-radius: 3px;
  transform-origin: left;
  /* \`backwards\` et non \`forwards\`. Une valeur figée par une animation
     l'emporte sur toute règle normale, survol compris : le trait restait
     bloqué à 40px une fois l'animation finie, mais s'étirait si on passait la
     souris pendant le délai de 0.3s. D'où un comportement qui dépendait du
     moment. \`backwards\` ne tient que l'état de départ pendant le délai,
     puis rend la main aux règles CSS.                                      */
  animation: homeExpandWidth 0.6s ease-out 0.3s backwards;
  transition: width 0.3s ease, background 0.3s ease;
}

.section-title:hover::after {
  /* Le trait court jusqu'au bout du titre, comme sur les pages Films,
     Séries et Animes. */
  width: 100%;
  background: linear-gradient(90deg, #ff3333, #ff9999);
}

@keyframes homeFadeInTitle {
  0% { opacity: 0; transform: translateY(10px); }
  100% { opacity: 1; transform: translateY(0); }
}

@keyframes homeExpandWidth {
  0% { width: 0; }
  100% { width: 40px; }
}
`;


interface Media {
  id: number;
  title?: string;
  name?: string;
  poster_path: string;
  backdrop_path: string;
  overview: string;
  vote_average: number;
  release_date?: string;
  first_air_date?: string;
  media_type: 'movie' | 'tv';
  genre_ids?: number[];
}

const SCHEDULED_HOME_MOVIE_ID = 1744462;
// Visible jusqu'au 28 août 2026 inclus, heure de Paris.
const SCHEDULED_HOME_MOVIE_END_AT = Date.parse('2026-08-29T00:00:00+02:00');

const getHomeHeroItems = (items: Media[], announcement: string): Media[] => {
  const regularItems = items.filter(
    item => !(item.id === SCHEDULED_HOME_MOVIE_ID && item.media_type === 'movie')
  );

  if (Date.now() >= SCHEDULED_HOME_MOVIE_END_AT) {
    return regularItems.slice(0, 5);
  }

  const scheduledMovie: Media = {
    id: SCHEDULED_HOME_MOVIE_ID,
    title: 'Grand Theft Auto VI: An Extended Look',
    poster_path: '/nNYOsrgnIuoZcxXprHJRh5l7y5g.jpg',
    backdrop_path: '/oDp9Yvvi2mRHXxPh6E2wi9ybhtK.jpg',
    overview: announcement,
    vote_average: 0,
    release_date: '2026-08-27',
    media_type: 'movie',
  };

  return [scheduledMovie, ...regularItems].slice(0, 5);
};

interface Category {
  id: string;
  title: string;
  items: Media[];
}






interface ContinueWatching {
  id: number;
  title?: string;
  name?: string;
  poster_path: string;
  media_type: 'movie' | 'tv';
  progress?: number;
  lastAccessed: string; // Changed from lastWatched to lastAccessed
  overview?: string;
  backdrop_path?: string;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  currentEpisode?: {
    season: number;
    episode: number;
  };
}

type ContinueWatchingRemoval = { type: 'item'; itemId: number; mediaType: 'movie' | 'tv' };

const inferHomeMediaType = (item: any): 'tv' | 'movie' =>
  item.media_type || item.mediaType || (item.first_air_date ? 'tv' : 'movie');

const normalizeHomeItem = (item: any) => ({
  ...item,
  media_type: inferHomeMediaType(item),
  poster_path: item.poster_path || item.posterPath || '',
  backdrop_path: item.backdrop_path || item.backdropPath || '',
  overview: item.overview || '',
  title: item.title || item.name || '',
});

const normalizeHomeCategory = (category: Category): Category => ({
  ...category,
  items: category.items.map(normalizeHomeItem) as any,
});

const normalizePersonalizedReco = (reco: PersonalizedRecommendations | null): PersonalizedRecommendations | null => {
  if (!reco) return reco;
  return {
    ...reco,
    becauseYouWatched: (reco.becauseYouWatched || []).map((g: any) => ({
      ...g,
      items: (g.items || []).map(normalizeHomeItem),
    })),
    topGenres: (reco.topGenres || []).map((g: any) => ({
      ...g,
      items: (g.items || []).map(normalizeHomeItem),
    })),
    usersAlsoWatched: (reco.usersAlsoWatched || []).map(normalizeHomeItem),
    trendingForYou: (reco.trendingForYou || []).map(normalizeHomeItem),
  } as any;
};

const Home: React.FC = () => {
  const { t } = useTranslation();
  const { currentProfile } = useProfile();
  const tmdbLanguage = getTmdbLanguage();
  // « Spécial Halloween » : en octobre seulement, pour tout le monde, thème
  // allumé ou non.
  const showHalloweenRow = isHalloweenSeason();
  const [loading, setLoading] = useState(true);
  const [homeLoadError, setHomeLoadError] = useState(false);
  const [heroItems, setHeroItems] = useState<Media[]>([]);
  const [trending, setTrending] = useState<Media[]>([]);
  const [popularMovies, setPopularMovies] = useState<Media[]>([]);
  const [topContent, setTopContent] = useState<Media[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sagaCollections, setSagaCollections] = useState<any[]>([]);
  const [featuredSeries, setFeaturedSeries] = useState<any>(null);
  const [featuredSelection, setFeaturedSelection] = useState<TeamSelectionSettings | null>(null);
  const [streamingPlatformsHidden, setStreamingPlatformsHidden] = useState(() => {
    return readLocalStorage('settings_hide_streaming_platforms') === 'true';
  });
  const [selectedStreamingProvider, setSelectedStreamingProvider] = useState(8);

  const [continueWatching, setContinueWatching] = useState<ContinueWatching[]>([]);
  const [continueWatchingRemoval, setContinueWatchingRemoval] = useState<ContinueWatchingRemoval | null>(null);
  const [recommendations, setRecommendations] = useState<Media[]>([]);
  const [personalizedReco, setPersonalizedReco] = useState<PersonalizedRecommendations | null>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);

  // Track page visit for Movix Wrapped
  useWrappedTracker({
    mode: 'page',
    pageData: { pageName: 'home' },
  });

  useEffect(() => {
    const syncStreamingPlatformsVisibility = () => {
      setStreamingPlatformsHidden(readLocalStorage('settings_hide_streaming_platforms') === 'true');
    };
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === 'settings_hide_streaming_platforms' || event.key === null) {
        syncStreamingPlatformsVisibility();
      }
    };

    window.addEventListener('streaming_platforms_visibility_changed', syncStreamingPlatformsVisibility);
    window.addEventListener('sync_storage_updated', syncStreamingPlatformsVisibility);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('streaming_platforms_visibility_changed', syncStreamingPlatformsVisibility);
      window.removeEventListener('sync_storage_updated', syncStreamingPlatformsVisibility);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);





  const fetchRecommendations = async (watchHistory: ContinueWatching[]) => {
    if (!isRecommendationsEnabled()) {
      setRecommendations([]);
      setPersonalizedReco(null);
      return;
    }

    const token = readLocalStorage('auth_token');
    // Les recommandations sont liées au profil Movix actif, pas à l'identifiant
    // du compte OAuth/Discord stocké dans l'objet "auth".
    const profileId = currentProfile?.id || null;

    if (token && profileId) {
      const lang = getTmdbLanguage();
      const reco = await getPersonalizedRecommendations(profileId, lang);
      const normalizedReco = normalizePersonalizedReco(reco);
      setPersonalizedReco(normalizedReco);
      setRecommendations((normalizedReco?.trendingForYou || []) as any[]);
    } else {
      setRecommendations([]);
      setPersonalizedReco(null);
    }
  };

  const fetchData = async () => {
    fetchControllerRef.current?.abort();
    const controller = new AbortController();
    fetchControllerRef.current = controller;

    try {
      setLoading(true);
      setHomeLoadError(false);

      // Check for cached data first — localStorage pour survivre aux F5/nouveaux onglets (perf)
      const homeCacheKeys = getHomeCacheKeys(tmdbLanguage);
      const cachedData = readLocalStorage(homeCacheKeys.data);
      const cacheTimestamp = readLocalStorage(homeCacheKeys.timestamp);

      // Use cache if it exists and is less than 15 minutes old. A corrupted
      // or partially written entry must never prevent the live API fallback.
      if (cachedData && cacheTimestamp) {
        const timestamp = Number(cacheTimestamp);
        const cacheAge = Date.now() - timestamp;
        const isRecent = Number.isFinite(timestamp) && timestamp > 0
          && cacheAge >= 0 && cacheAge < 15 * 60 * 1000;

        if (isRecent) {
          try {
            const parsedData = JSON.parse(cachedData);
            if (
              parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)
              && ['heroItems', 'trending', 'popularMovies', 'topContent', 'allItems']
                .some((key) => Array.isArray(parsedData[key]) && parsedData[key].length > 0)
            ) {
              const cachedHeroItems = Array.isArray(parsedData.heroItems) ? parsedData.heroItems : [];
              const cachedTrending = Array.isArray(parsedData.trending) ? parsedData.trending : [];
              const cachedPopularMovies = Array.isArray(parsedData.popularMovies) ? parsedData.popularMovies : [];
              const cachedTopContent = Array.isArray(parsedData.topContent) ? parsedData.topContent : [];
              const cachedAllItems = Array.isArray(parsedData.allItems) ? parsedData.allItems : [];

              setHeroItems(getHomeHeroItems(
                cachedHeroItems,
                t('home.hero.specialEventAnnouncement'),
              ));
              setTrending(cachedTrending);
              setPopularMovies(cachedPopularMovies);

              // Set topContent from cache or use trending as fallback
              const topContentFromCache = cachedTopContent.length > 0
                ? cachedTopContent
                : cachedTrending.filter((item: Media) => item.poster_path && item.overview).slice(0, 10);
              setTopContent(topContentFromCache.map(normalizeHomeItem) as any);

              organizeContentByCategories(cachedAllItems);
              setLoading(false);

              // Recommendations are fetched by loadContinueWatching
              return;
            }
          } catch (cacheError) {
            console.warn('Ignoring invalid Movix home cache; refreshing from TMDB.', cacheError);
          }
        }
      }

      // Split API requests into batches to prevent overwhelming the browser
      const batch1 = [
        { url: 'https://api.themoviedb.org/3/trending/all/day', params: { api_key: TMDB_API_KEY, language: tmdbLanguage } },
        { url: 'https://api.themoviedb.org/3/movie/popular', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, page: 1 } },
        { url: 'https://api.themoviedb.org/3/tv/popular', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, page: 1 } },
      ];

      const batch2 = [
        { url: 'https://api.themoviedb.org/3/movie/upcoming', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, page: 1 } },
        { url: 'https://api.themoviedb.org/3/movie/top_rated', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, page: 1 } },
        { url: 'https://api.themoviedb.org/3/tv/top_rated', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, page: 1 } },
      ];

      const batch3 = [
        { url: 'https://api.themoviedb.org/3/discover/movie', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, with_genres: '28', page: 1 } }, // Action Movies
        { url: 'https://api.themoviedb.org/3/discover/tv', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, with_genres: '10759', page: 1 } }, // Action & Adventure TV
      ];

      const batch4 = [
        { url: 'https://api.themoviedb.org/3/discover/movie', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, with_genres: '16', page: 1 } }, // Animation Movies
        { url: 'https://api.themoviedb.org/3/discover/tv', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, with_genres: '16', page: 1 } }, // Animation TV
      ];

      const batch5 = [
        { url: 'https://api.themoviedb.org/3/discover/movie', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, with_genres: '35', page: 1 } }, // Comedy Movies
        { url: 'https://api.themoviedb.org/3/discover/tv', params: { api_key: TMDB_API_KEY, language: tmdbLanguage, with_genres: '35', page: 1 } }, // Comedy TV
      ];

      // Helper function to process batch
      const processBatch = async (batch: { url: string; params: any }[]) => {
        try {
          if (controller.signal.aborted) return [];

          const responses = await Promise.all(
            batch.map(req =>
              axios.get(req.url, { params: req.params, signal: controller.signal })
                .catch(error => {
                  if (axios.isCancel(error)) {
                    console.log('Request canceled:', error.message);
                  } else {
                    console.error(`Error fetching ${req.url}:`, error);
                  }
                  return null;
                })
            )
          );

          // Keep the original request positions. Filtering failures here shifts
          // indices and can label popular movies as trending (or upcoming as top-rated).
          return responses;
        } catch (error) {
          console.error('Error processing batch:', error);
          return [];
        }
      };

      // Tous les batches partent en parallèle (perf : supprime le waterfall batch1 → batch2-5) ;
      // batch1 est traité dès qu'il arrive pour la mise à jour progressive du hero/trending.
      const batch1Promise = processBatch(batch1);
      const remainingBatchesPromise = Promise.all([
        processBatch(batch2),
        processBatch(batch3),
        processBatch(batch4),
        processBatch(batch5)
      ]);

      const batch1Responses = await batch1Promise;
      if (controller.signal.aborted) return;
      if (batch1Responses.every((response) => response === null)) {
        // If TMDB is temporarily unavailable, prefer slightly stale content to
        // a completely empty home screen. The cache is language-scoped and is
        // only used here after the live request has failed.
        if (cachedData) {
          try {
            const staleData = JSON.parse(cachedData);
            if (
              staleData && typeof staleData === 'object' && !Array.isArray(staleData)
              && ['heroItems', 'trending', 'popularMovies', 'topContent', 'allItems']
                .some((key) => Array.isArray(staleData[key]) && staleData[key].length > 0)
            ) {
              const staleHeroItems = Array.isArray(staleData.heroItems) ? staleData.heroItems : [];
              const staleTrending = Array.isArray(staleData.trending) ? staleData.trending : [];
              const stalePopularMovies = Array.isArray(staleData.popularMovies) ? staleData.popularMovies : [];
              const staleTopItems = Array.isArray(staleData.topContent) ? staleData.topContent : [];
              const staleAllItems = Array.isArray(staleData.allItems) ? staleData.allItems : [];

              setHeroItems(getHomeHeroItems(
                staleHeroItems,
                t('home.hero.specialEventAnnouncement'),
              ));
              setTrending(staleTrending);
              setPopularMovies(stalePopularMovies);
              const staleTopContent = staleTopItems.length > 0
                ? staleTopItems
                : staleTrending.filter((item: Media) => item.poster_path && item.overview).slice(0, 10);
              setTopContent(staleTopContent.map(normalizeHomeItem) as any);
              organizeContentByCategories(staleAllItems);
              setLoading(false);
              return;
            }
          } catch (cacheError) {
            console.warn('Unable to restore stale Movix home cache.', cacheError);
          }
        }
        setHomeLoadError(true);
        setLoading(false);
        return;
      }

      // Set initial data from first batch to improve perceived performance
      const processTMDBResponses = (responses: any[], mediaType: 'movie' | 'tv' | 'all') => {
        return responses.flatMap(response =>
          response.data.results
            .filter((item: any) =>
              item.poster_path &&
              item.overview &&
              item.overview.trim() !== ''
            )
            .map((item: any) => ({
              ...item,
              media_type: mediaType === 'all' ? item.media_type || (item.first_air_date ? 'tv' : 'movie') : mediaType
            }))
        );
      };

      const trendingItems = processTMDBResponses(batch1Responses[0] ? [batch1Responses[0]] : [], 'all');
      const popularMovies = processTMDBResponses(batch1Responses[1] ? [batch1Responses[1]] : [], 'movie');
      const popularTV = processTMDBResponses(batch1Responses[2] ? [batch1Responses[2]] : [], 'tv');

      // Update UI with initial data
      setTrending(trendingItems);
      setPopularMovies(popularMovies);
      setHeroItems(getHomeHeroItems(
        trendingItems,
        t('home.hero.specialEventAnnouncement'),
      ));

      // Les batches restants ont été lancés en même temps que batch1
      const [batch2Responses, batch3Responses, batch4Responses, batch5Responses] = await remainingBatchesPromise;
      if (controller.signal.aborted) return;

      // Process all responses
      const upcomingMovies = batch2Responses[0] ? processTMDBResponses([batch2Responses[0]], 'movie') : [];
      const topRatedMovies = batch2Responses[1] ? processTMDBResponses([batch2Responses[1]], 'movie') : [];
      const topRatedTV = batch2Responses[2] ? processTMDBResponses([batch2Responses[2]], 'tv') : [];

      const actionMovies = batch3Responses[0] ? processTMDBResponses([batch3Responses[0]], 'movie') : [];
      const actionTV = batch3Responses[1] ? processTMDBResponses([batch3Responses[1]], 'tv') : [];

      const animationMovies = batch4Responses[0] ? processTMDBResponses([batch4Responses[0]], 'movie') : [];
      const animationTV = batch4Responses[1] ? processTMDBResponses([batch4Responses[1]], 'tv') : [];

      const comedyMovies = batch5Responses[0] ? processTMDBResponses([batch5Responses[0]], 'movie') : [];
      const comedyTV = batch5Responses[1] ? processTMDBResponses([batch5Responses[1]], 'tv') : [];

      // Combine and deduplicate all items
      const allItems = [
        ...trendingItems,
        ...popularMovies,
        ...popularTV,
        ...upcomingMovies,
        ...topRatedMovies,
        ...topRatedTV,
        ...actionMovies,
        ...actionTV,
        ...animationMovies,
        ...animationTV,
        ...comedyMovies,
        ...comedyTV
      ];

      // Déduplication en O(n) via Map (l'ancien reduce + find était O(n²)) — perf
      const uniqueItemsMap = new Map<string, Media>();
      for (const current of allItems) {
        const key = `${current.media_type}_${current.id}`;
        if (!uniqueItemsMap.has(key)) {
          uniqueItemsMap.set(key, current);
        }
      }
      const uniqueItems = Array.from(uniqueItemsMap.values());

      // Filter items with overview and poster_path for categories
      const filteredItems = uniqueItems.filter((item: Media) => item.overview && item.poster_path);

      // Update state with all data
      const homeHeroItems = getHomeHeroItems(
        filteredItems,
        t('home.hero.specialEventAnnouncement'),
      );
      setHeroItems(homeHeroItems);
      setTrending(filteredItems.slice(5));
      setPopularMovies(popularMovies);

      // Set topContent - use upcomingMovies if available, otherwise use trending as fallback
      const topContentData = upcomingMovies.length > 0
        ? upcomingMovies.slice(0, 10)
        : trendingItems.filter((item: Media) => item.poster_path && item.overview).slice(0, 10);
      setTopContent((topContentData || []).map(normalizeHomeItem) as any);
      console.log('Top content loaded:', topContentData.length, 'items');

      // Cache the data
      const cacheData = {
        heroItems: filteredItems.slice(0, 5),
        trending: filteredItems.slice(5),
        popularMovies,
        topRatedMovies,
        topRatedTVShows: topRatedTV,
        popularTVShows: popularTV,
        topContent: upcomingMovies.length > 0
          ? upcomingMovies.slice(0, 10)
          : trendingItems.filter((item: Media) => item.poster_path && item.overview).slice(0, 10),
        allItems: filteredItems
      };

      // Écriture du cache différée à l'idle : le JSON.stringify d'un gros corpus est synchrone
      // et n'a pas besoin de bloquer l'affichage du contenu (perf)
      const persistHomeCache = () => {
        try {
          localStorage.setItem(homeCacheKeys.data, JSON.stringify(cacheData));
          localStorage.setItem(homeCacheKeys.timestamp, Date.now().toString());
        } catch {
          // Quota plein : cache best-effort, la page fonctionne sans
        }
      };
      if ('requestIdleCallback' in window) {
        (window as Window & { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(persistHomeCache);
      } else {
        setTimeout(persistHomeCache, 200);
      }

      // Organize content into categories
      organizeContentByCategories(filteredItems);

      // Recommendations are fetched by loadContinueWatching

    } catch (error) {
      if (axios.isCancel(error)) {
        console.log('Data fetching canceled:', error.message);
      } else {
        console.error('Error fetching data:', error);
        setHomeLoadError(true);
      }
    } finally {
      if (fetchControllerRef.current === controller) setLoading(false);
    }
  };

  // Fetch curated TMDB collections for the "Les sagas incontournables" section
  // Déclenché par le LazySection de la section (onLoad) et non plus au mount de Home :
  // ça retire 20 requêtes TMDB du chargement initial (perf)
  const fetchSagaCollections = useCallback(async () => {
    try {
      const cacheKey = `movix_sagas_data_${tmdbLanguage.toLowerCase()}`;
      const cacheTsKey = `movix_sagas_data_${tmdbLanguage.toLowerCase()}_ts`;
      const cached = readLocalStorage(cacheKey);
      const cachedTs = readLocalStorage(cacheTsKey);
      const oneDayMs = 24 * 60 * 60 * 1000;
      if (cached && cachedTs && (Date.now() - parseInt(cachedTs)) < oneDayMs) {
        setSagaCollections(JSON.parse(cached));
        return;
      }

      const popularCollectionIds = [
        10,      // Star Wars
        1241,    // Harry Potter
        531241,  // Spider-Man (Avengers)
        623,     // X-Men
        2344,    // The Matrix
        8091,    // Alien
        8250,    // Fast & Furious
        9485,    // The Fast and the Furious
        86311,   // The Avengers
        131295,  // Iron Man
        131296,  // Thor
        131292,  // Captain America
        748,     // The Lord of the Rings
        121938,  // The Hobbit
        1570,    // Die Hard
        528,     // The Terminator
        945,     // Jurassic Park
        295,     // Pirates of the Caribbean
        87359,   // Mission: Impossible
        8917     // Shrek
      ];

      const responses = await Promise.all(
        popularCollectionIds.map(id =>
          axios.get(`https://api.themoviedb.org/3/collection/${id}`, {
            params: { api_key: TMDB_API_KEY, language: tmdbLanguage }
          }).then(r => r.data).catch(() => null)
        )
      );

      const mapped = responses
        .filter(Boolean)
        .map((c: any) => {
          const poster = c.poster_path || (c.parts?.find((p: any) => p.poster_path)?.poster_path) || null;
          if (!poster) return null;
          const avg = c.parts && c.parts.length > 0
            ? Number((c.parts.reduce((s: number, m: any) => s + (m.vote_average || 0), 0) / c.parts.length).toFixed(1))
            : undefined;
          return {
            id: c.id,
            title: c.name,
            name: c.name,
            poster_path: poster,
            backdrop_path: c.backdrop_path || (c.parts?.[0]?.backdrop_path || null),
            overview: c.overview || '',
            vote_average: avg,
            media_type: 'collection'
          };
        })
        .filter(Boolean)
        .slice(0, 20);

      setSagaCollections(mapped as any[]);
      try {
        localStorage.setItem(cacheKey, JSON.stringify(mapped));
        localStorage.setItem(cacheTsKey, Date.now().toString());
      } catch {
        // Quota plein : cache best-effort
      }
    } catch (e) {
      // Fail silently; the rest of the home page still works
    }
  }, [tmdbLanguage]);

  useEffect(() => {
    fetchData();

    // Cleanup function to cancel request on component unmount
    return () => {
      fetchControllerRef.current?.abort();
      fetchControllerRef.current = null;
    };
  }, [tmdbLanguage]);

  useEffect(() => {
    const remainingTime = SCHEDULED_HOME_MOVIE_END_AT - Date.now();
    if (remainingTime <= 0) return;

    const expirationTimer = window.setTimeout(() => {
      setHeroItems(currentItems => getHomeHeroItems(
        currentItems,
        t('home.hero.specialEventAnnouncement'),
      ));
    }, remainingTime);

    return () => window.clearTimeout(expirationTimer);
  }, [t]);

  // Fetch featured series (team selection) — différé via le LazySection de la section (perf)
  const fetchFeaturedSeries = useCallback(async () => {
    try {
      const selection = await getPublicTeamSelection();
      setFeaturedSelection(selection);
      if (!selection.enabled) {
        setFeaturedSeries(null);
        return;
      }
      const data = await fetchTMDBDetails(
        selection.mediaType,
        selection.tmdbId,
        { append_to_response: 'content_ratings' },
        tmdbLanguage,
      );
      setFeaturedSeries(data);
    } catch (error) {
      console.error('Error fetching team selection:', error);
      setFeaturedSeries(null);
    }
  }, [tmdbLanguage]);

  useEffect(() => {
    let cancelled = false;

    // Rangée lue sur le serveur ; null (invité, import pas fini, API
    // injoignable ou pas encore déployée) → ancienne logique localStorage.
    const loadServerContinueWatching = async (): Promise<ContinueWatching[] | null> => {
      const serverItems = await fetchContinueWatching(tmdbLanguage);
      if (!serverItems) return null;
      return serverItems
        .map(toHomeItem)
        .filter((item): item is HomeContinueItem => item !== null)
        .filter((item) => item.poster_path.trim() !== '');
    };

    const loadLocalContinueWatching = async (): Promise<ContinueWatching[]> => {
      try {
        const savedItems = readLocalStorage('continueWatching');
        if (savedItems) {
          // Check if we need to migrate from old format to new format
          let migratedData: { movies: any[], tv: any[] };

          try {
            const parsedData = JSON.parse(savedItems);

            // Check if old format (array) vs new format (object with movies/tv properties)
            if (Array.isArray(parsedData)) {
              migratedData = { movies: [], tv: [] };
              parsedData.forEach((item: any) => {
                if (item.media_type === 'movie') {
                  migratedData.movies.push({ id: item.id, lastAccessed: new Date().toISOString() });
                } else if (item.media_type === 'tv') {
                  migratedData.tv.push({ id: item.id, currentEpisode: item.currentEpisode, lastAccessed: new Date().toISOString() });
                }
              });
              localStorage.setItem('continueWatching', JSON.stringify(migratedData));
            } else {
              migratedData = parsedData;

              // Migrate old format movies to new format
              if (migratedData.movies && Array.isArray(migratedData.movies)) {
                let needsUpdate = false;
                const updatedMovies = migratedData.movies.map((movieItem: any, index: number) => {
                  if (typeof movieItem === 'number') {
                    needsUpdate = true;
                    const now = new Date();
                    const olderTime = new Date(now.getTime() - (index * 60000));
                    return { id: movieItem, lastAccessed: olderTime.toISOString() };
                  }
                  return movieItem;
                });

                if (needsUpdate) {
                  migratedData.movies = updatedMovies;
                  localStorage.setItem('continueWatching', JSON.stringify(migratedData));
                }
              }
            }
          } catch (error) {
            console.error('Error parsing continueWatching data:', error);
            migratedData = { movies: [], tv: [] };
            localStorage.setItem('continueWatching', JSON.stringify(migratedData));
          }

          // Process with the new data structure
          const data = migratedData;
          const allItems: any[] = [];

          if (data.movies && Array.isArray(data.movies)) {
            for (const movieItem of data.movies) {
              allItems.push({ id: movieItem.id, media_type: 'movie', lastAccessed: movieItem.lastAccessed });
            }
          }

          if (data.tv && Array.isArray(data.tv)) {
            for (const tvShow of data.tv) {
              const lastAccessed = tvShow.lastAccessed || '1970-01-01T00:00:00.000Z';
              allItems.push({ id: tvShow.id, media_type: 'tv', currentEpisode: tvShow.currentEpisode, lastAccessed });
            }
          }

          // Sort by lastAccessed timestamp (most recent first)
          const ts = (d: any) => {
            const t = Date.parse(d || '');
            return Number.isFinite(t) ? t : 0;
          };
          allItems.sort((a, b) => ts(b.lastAccessed) - ts(a.lastAccessed));

          // Fetch TMDB data for each item (uses in-memory cache)
          const enrichedItems = await Promise.all(
            allItems.map(async (item: any) => {
              try {
                const tmdbData = await fetchTMDBDetails(item.media_type, item.id);

                const enrichedItem: ContinueWatching = {
                  id: item.id,
                  media_type: item.media_type,
                  title: tmdbData.title || tmdbData.name || undefined,
                  name: tmdbData.name || undefined,
                  poster_path: tmdbData.poster_path || '',
                  backdrop_path: tmdbData.backdrop_path || undefined,
                  overview: tmdbData.overview || undefined,
                  vote_average: tmdbData.vote_average || undefined,
                  release_date: tmdbData.release_date || undefined,
                  first_air_date: tmdbData.first_air_date || undefined,
                  currentEpisode: item.currentEpisode,
                  lastAccessed: item.lastAccessed
                };
                return enrichedItem;
              } catch (error) {
                console.error(`Error fetching TMDB data for ${item.media_type} ${item.id}:`, error);
                return null;
              }
            })
          );

          // Filter out failed items and items without poster_path
          return enrichedItems
            .filter((item): item is ContinueWatching => item !== null)
            .filter((item) => item.poster_path && typeof item.poster_path === 'string' && item.poster_path.trim() !== '');
        }
        return [];
      } catch (error) {
        console.error('Error loading continue watching items:', error);
        return [];
      }
    };

    // Les recommandations ne sont demandées qu'au premier chargement : une
    // simple synchro ne doit pas les redemander.
    const loadContinueWatching = async (withRecommendations: boolean) => {
      const validItems = (await loadServerContinueWatching()) ?? (await loadLocalContinueWatching());
      if (cancelled) return;
      setContinueWatching(validItems.map(normalizeHomeItem) as any);

      if (withRecommendations && validItems.length > 0) {
        await fetchRecommendations(validItems);
      }
    };

    loadContinueWatching(true);

    // Une synchro (autre appareil, changement de profil) peut changer la
    // rangée : rechargement au plus une fois toutes les 30 s, le dernier
    // évènement reçu pendant l'attente n'est pas perdu.
    let lastReloadAt = Date.now();
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    const handleSyncStorageUpdated = () => {
      if (reloadTimer) return;
      const wait = Math.max(0, CONTINUE_WATCHING_RELOAD_MS - (Date.now() - lastReloadAt));
      reloadTimer = setTimeout(() => {
        reloadTimer = null;
        lastReloadAt = Date.now();
        void loadContinueWatching(false);
      }, wait);
    };
    window.addEventListener('sync_storage_updated', handleSyncStorageUpdated);

    return () => {
      cancelled = true;
      if (reloadTimer) clearTimeout(reloadTimer);
      window.removeEventListener('sync_storage_updated', handleSyncStorageUpdated);
    };
    // Home n'est monté que sur "/" : un changement de route le démonte de toute façon,
    // donc dépendre de location.pathname ne faisait que risquer des relances inutiles (perf)
  }, [tmdbLanguage, currentProfile?.id]);

  // NOTE perf : l'ancien setInterval de rotation du hero a été supprimé — il pilotait un state
  // (currentHeroIndex) utilisé nulle part et re-rendait tout Home toutes les 6s.
  // HeroSlider gère déjà son propre autoplay en interne.



  // Organize content by genres
  const organizeContentByCategories = (items: Media[]) => {
    const categoriesMap: { [key: string]: Media[] } = {};
    // Set d'ids par genre pour une déduplication en O(1) (l'ancien .some() était O(n²)) — perf
    const seenIdsByGenre: { [key: string]: Set<number> } = {};

    // 1. Group by genre
    items.forEach(item => {
      if (item.genre_ids && item.genre_ids.length > 0) {
        item.genre_ids.forEach(genreId => {
          if (!categoriesMap[genreId]) {
            categoriesMap[genreId] = [];
            seenIdsByGenre[genreId] = new Set();
          }
          // Only add if not already in the array
          if (!seenIdsByGenre[genreId].has(item.id)) {
            seenIdsByGenre[genreId].add(item.id);
            categoriesMap[genreId].push(item);
          }
        });
      }
    });

    // 2. Convert map to Category array, filter, sort, and limit
    const newCategories: Category[] = Object.entries(categoriesMap)
      .map(([genreId, items]) => ({
        id: genreId,
        title: t(`genres.id_${genreId}`, { defaultValue: `Category ${genreId}` }),
        items: items.slice(0, 15) // Réduit de 20 à 15 items par catégorie pour de meilleures performances
      }))
      .filter(category => category.items.length >= 5) // Only keep categories with at least 5 items
      .sort((a, b) => b.items.length - a.items.length) // Sort by number of items
      .slice(0, 8); // Réduit de 10 à 8 catégories pour de meilleures performances

    // 3. Add dynamic categories (e.g., recently added, top rated)
    const recentMovies = items
      .filter(item => item.media_type === 'movie' && item.release_date)
      .sort((a, b) => {
        const dateA = a.release_date ? new Date(a.release_date).getTime() : 0;
        const dateB = b.release_date ? new Date(b.release_date).getTime() : 0;
        return dateB - dateA;
      })
      .slice(0, 15); // Réduit de 20 à 15 pour de meilleures performances

    const recentTVShows = items
      .filter(item => item.media_type === 'tv' && item.first_air_date)
      .sort((a, b) => {
        const dateA = a.first_air_date ? new Date(a.first_air_date).getTime() : 0;
        const dateB = b.first_air_date ? new Date(b.first_air_date).getTime() : 0;
        return dateB - dateA;
      })
      .slice(0, 15); // Réduit de 20 à 15 pour de meilleures performances

    if (recentMovies.length >= 5) {
      newCategories.unshift({
        id: 'recent-movies',
        title: t('home.recentMovies'),
        items: recentMovies
      });
    }

    if (recentTVShows.length >= 5) {
      newCategories.unshift({
        id: 'recent-tv',
        title: t('home.recentShows'),
        items: recentTVShows
      });
    }

    const topRated = [...items]
      .sort((a, b) => b.vote_average - a.vote_average)
      .slice(0, 15); // Réduit de 20 à 15 pour de meilleures performances

    if (topRated.length >= 5) {
      newCategories.push({ id: 'top-rated', title: t('home.bestRated'), items: topRated });
    }

    // Limit total categories
    setCategories(newCategories.slice(0, 10).map(normalizeHomeCategory)); // Réduit de 12 à 10 catégories max
  };

  const deleteContinueWatchingItem = useCallback((itemId: number, mediaType: 'movie' | 'tv') => {
    const storedContinueWatching = JSON.parse(localStorage.getItem('continueWatching') || '{"movies": [], "tv": []}');

    // Ensure structure exists
    if (!storedContinueWatching.movies) storedContinueWatching.movies = [];
    if (!storedContinueWatching.tv) storedContinueWatching.tv = [];

    if (mediaType === 'movie') {
      // Handle both old format (number) and new format (object)
      storedContinueWatching.movies = storedContinueWatching.movies.filter((item: any) => {
        const movieId = typeof item === 'number' ? item : item.id;
        return movieId !== itemId;
      });
    } else {
      storedContinueWatching.tv = storedContinueWatching.tv.filter((tvShow: any) => tvShow.id !== itemId);
    }

    localStorage.setItem('continueWatching', JSON.stringify(storedContinueWatching));
    setContinueWatching(prev => prev.filter(item => !(item.id === itemId && item.media_type === mediaType)));
    // Retrait aussi côté serveur, au mieux : un échec laisse le retrait local.
    void hideContinueWatching(mediaType, itemId);
  }, []);

  const removeFromContinueWatching = useCallback((itemId: number, mediaType: string) => {
    if (mediaType !== 'movie' && mediaType !== 'tv') return;
    setContinueWatchingRemoval({ type: 'item', itemId, mediaType });
  }, []);

  // « Tout supprimer » vide immédiatement la rangée, sans confirmation.
  // Le retrait local est instantané ; le serveur reçoit ensuite une seule
  // requête qui masque les titres retirés pour éviter leur réapparition.
  const removeAllContinueWatching = useCallback(() => {
    const displayed = continueWatching.map((item) => ({ mediaType: item.media_type, id: item.id }));
    localStorage.setItem('continueWatching', JSON.stringify({ movies: [], tv: [] }));
    setContinueWatching([]);
    setContinueWatchingRemoval(null);
    void hideAllContinueWatching(displayed);
  }, [continueWatching]);

  // La confirmation reste réservée à la suppression d'un seul titre.
  const confirmContinueWatchingRemoval = useCallback(() => {
    if (!continueWatchingRemoval) return;
    deleteContinueWatchingItem(continueWatchingRemoval.itemId, continueWatchingRemoval.mediaType);
    setContinueWatchingRemoval(null);
  }, [continueWatchingRemoval, deleteContinueWatchingItem]);

  useEffect(() => {
    // Simple title for homepage
    document.title = `${t('nav.home')} - Movix`;

    // Add or update structured data for a WebSite
    const structuredData = {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "name": "Movix",
      "url": SITE_URL,
      "potentialAction": {
        "@type": "SearchAction",
        "target": `${SITE_URL}/search?q={search_term_string}`,
        "query-input": "required name=search_term_string"
      },
      "description": "Movix - Plateforme de streaming gratuite proposant des films et séries en français. Regardez en ligne sans inscription."
    };

    // Add structured data to head
    let scriptElement = document.querySelector('#home-structured-data');
    if (!scriptElement) {
      scriptElement = document.createElement('script');
      scriptElement.id = 'home-structured-data';
      (scriptElement as HTMLScriptElement).type = 'application/ld+json';
      document.head.appendChild(scriptElement);
    }
    scriptElement.textContent = JSON.stringify(structuredData);

    // Cleanup function
    return () => {
      const scriptElement = document.querySelector('#home-structured-data');
      if (scriptElement) {
        scriptElement.remove();
      }
    };
  }, []);

  // Removed the visibility change handler that was causing unnecessary logo refreshes

  // Memoized carousel titles — must be before any early return (Rules of Hooks)
  const yourHistoryTitle = useMemo(
    () => <CarouselTitle icon={History} iconClass="text-blue-500" label={t('home.yourHistory')} />,
    [t]
  );

  const trendingTodayTitle = useMemo(
    () => <CarouselTitle icon={Flame} iconClass="text-red-600" label={t('home.trendingToday')} />,
    [t]
  );

  const usersAlsoWatchedTitle = useMemo(
    () => <CarouselTitle icon={Users} iconClass="text-green-500" label={t('home.usersAlsoWatched')} />,
    [t]
  );

  const becauseYouWatchedTitles = useMemo(
    () => (personalizedReco?.becauseYouWatched || []).map((group) =>
      <CarouselTitle icon={Sparkles} iconClass="text-purple-500" label={t('home.becauseYouWatched', { title: group.title })} />
    ),
    [personalizedReco?.becauseYouWatched, t]
  );

  const topGenresTitles = useMemo(
    () => (personalizedReco?.topGenres || []).map((group) =>
      <CarouselTitle icon={Target} iconClass="text-yellow-500" label={t('home.popularInGenre', { genre: group.genreName })} />
    ),
    [personalizedReco?.topGenres, t]
  );

  const trendingCustomTitle = useMemo(
    () => <span className="text-white relative z-20">{t('home.trending')}</span>,
    [t]
  );

  const platformsItems = useMemo(() => [
    { id: 8, name: "Netflix", logo: '/platforms/logos/netflix.svg', alt: "Netflix", route: "/provider/8", label: t('home.filmsAndSeries', { count: 2817 }) },
    { id: 119, name: "Prime Video", logo: '/platforms/logos/prime-video.svg', alt: "Prime Video", route: "/provider/119", label: t('home.filmsAndSeries', { count: 2799 }) },
    { id: 531, name: "Paramount+", logo: '/platforms/logos/paramount-plus.svg', alt: "Paramount+", route: "/provider/531", label: t('home.filmsAndSeries', { count: 502 }) },
    { id: 337, name: "Disney+", logo: '/platforms/logos/disney-plus.svg', alt: "Disney+", route: "/provider/337", label: t('home.filmsAndSeries', { count: 1152 }) },
    { id: 1899, name: "HBO Max", logo: '/platforms/logos/hbo-max.svg', alt: "HBO Max", route: "/provider/1899", label: t('home.filmsAndSeries', { count: 2047 }) },
    { id: 338, name: "Marvel Studios", logo: '/platforms/logos/marvel-studios.svg', alt: "Marvel Studios", route: "/provider/338", label: t('home.filmsAndSeries', { count: 65 }) },
    { id: 350, name: "Apple TV+", logo: '/platforms/logos/apple-tv-plus.svg', alt: "Apple TV+", route: "/provider/350", label: t('home.filmsAndSeries', { count: 138 }) },
    { id: 355, name: "Warner Bros", logo: '/platforms/logos/warner-bros.svg', alt: "Warner Bros", route: "/provider/355", label: t('home.filmsAndSeries', { count: 645 }) },
    { id: 356, name: "DC Comics", logo: '/platforms/logos/dc-comics.svg', alt: "DC Comics", route: "/provider/356", label: t('home.filmsAndSeries', { count: 98 }) },
  ], [t]);

  if (loading) {
    return (
      <SquareBackground squareSize={48} borderColor="rgba(239, 68, 68, 0.10)" className="w-full min-h-screen bg-black text-white">
        <style dangerouslySetInnerHTML={{ __html: homeStyles }} />
        <CatalogSkeleton variant="home" showPlatforms={!streamingPlatformsHidden} />
      </SquareBackground>
    );
  }

  return (
    <SquareBackground squareSize={48} borderColor="rgba(239, 68, 68, 0.10)" className="w-full min-h-screen bg-black text-white">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="w-full overflow-hidden content-wrapper relative z-10"
      >
        <style dangerouslySetInnerHTML={{ __html: homeStyles }} />
        {homeLoadError && heroItems.length === 0 && trending.length === 0 && categories.length === 0 && (
          <div role="alert" className="mx-auto flex min-h-[38vh] w-full max-w-3xl flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/65">
              <Info className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold text-white">{t('home.loadErrorTitle', 'Impossible de charger Movix')}</h1>
              <p className="max-w-md text-sm leading-6 text-white/60">{t('home.loadErrorDescription', 'Le catalogue est momentanément indisponible. Vérifie ta connexion puis réessaie.')}</p>
            </div>
            <button
              type="button"
              onClick={() => { void fetchData(); }}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-red-400/40 bg-red-500/15 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:border-red-300/60 hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            >
              {t('common.retry', 'Réessayer')}
            </button>
          </div>
        )}
        {loading ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-center justify-center min-h-screen"
          >
            <Loader2 className="w-12 h-12 text-red-600 animate-spin" />
          </motion.div>
        ) : (
          <>
            {heroItems.length > 0 && (
              <div className="relative w-full">
                <HeroSlider items={heroItems} promoPage="home" />
              </div>
            )}

            {!streamingPlatformsHidden && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="home-section w-full relative z-0 px-4 md:px-8"
              >
                <div className="w-full overflow-hidden">
                  <div className="flex items-center justify-between gap-4 mb-4">
                    <h2 data-seasonal-typography="sectionTitle" className="catalog-section-title">{t('home.streamingPlatforms')}</h2>
                  </div>
                  <StreamingPlatformSelector
                    platforms={platformsItems}
                    selectedId={selectedStreamingProvider}
                    onSelect={setSelectedStreamingProvider}
                  />
                  <div className="mt-2">
                    <InlineStreamingCatalog
                      key={selectedStreamingProvider}
                      providerId={selectedStreamingProvider}
                      providerName={platformsItems.find((platform) => platform.id === selectedStreamingProvider)?.alt || 'Streaming'}
                    />
                  </div>
                </div>
              </motion.div>
            )}

            <div>
              {/* Section "Reprendre votre lecture" - Section prioritaire (index 0) */}
              {continueWatching.length > 0 && (
                <div className="home-section content-row-container px-4 md:px-8">
                  <LazySection index={0} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                    <EmblaCarousel
                      title={yourHistoryTitle}
                      items={continueWatching as any[]}
                      mediaType="history"
                      isHistory={true}
                      onRemoveItem={removeFromContinueWatching}
                      onRemoveAll={removeAllContinueWatching}
                    />
                  </LazySection>
                </div>
              )}

              {/* Spécial Halloween, juste après la reprise. */}
              {showHalloweenRow && (
                <div className="home-section content-row-container px-4 md:px-8">
                  <LazySection index={1} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                    <Suspense fallback={<ContentRowSkeleton />}>
                      <HalloweenSpecialRow language={tmdbLanguage} />
                    </Suspense>
                  </LazySection>
                </div>
              )}

              {/* Personalized: "Because you watched X" */}
              {personalizedReco?.becauseYouWatched?.map((group, idx) => (
                <div key={`byw-${group.sourceId}`} className="home-section content-row-container px-4 md:px-8">
                  <LazySection index={idx + 2} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                    <EmblaCarousel
                      title={becauseYouWatchedTitles[idx]}
                      items={group.items as any}
                      mediaType="mixed"
                    />
                  </LazySection>
                </div>
              ))}

              {/* Personalized: "Popular in [genre]" */}
              {personalizedReco?.topGenres?.map((group, idx) => (
                <div key={`genre-${group.genreId}`} className="home-section content-row-container px-4 md:px-8">
                  <LazySection index={idx + 5} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                    <EmblaCarousel
                      title={topGenresTitles[idx]}
                      items={group.items as any}
                      mediaType="mixed"
                    />
                  </LazySection>
                </div>
              ))}

              {/* Personalized: "Users also watched" (collaborative filtering) */}
              {personalizedReco?.usersAlsoWatched && personalizedReco.usersAlsoWatched.length > 0 && (
                <div className="home-section content-row-container px-4 md:px-8">
                  <LazySection index={8} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                    <EmblaCarousel
                      title={usersAlsoWatchedTitle}
                      items={personalizedReco.usersAlsoWatched as any}
                      mediaType="mixed"
                    />
                  </LazySection>
                </div>
              )}

              {/* Section "Tendances du jour" - Section prioritaire (index 1) */}
              {topContent.length > 0 && (
                <div className="home-section content-row-container px-4 md:px-8">
                  <LazySection index={1} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                    <EmblaCarousel
                      title={trendingTodayTitle}
                      items={topContent}
                      mediaType="top10"
                      showRanking={true}
                    />
                  </LazySection>
                </div>
              )}
            </div>

            {/* Recommandations - Section prioritaire (index 2).
                `px-4 md:px-8` comme les autres rangées : c'était la seule
                sans retrait horizontal, donc décalée de 2rem. */}
            {!personalizedReco && recommendations.length > 0 && (
              <div className="home-section px-4 md:px-8">
                <LazySection index={2} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                  <EmblaCarousel
                    title={t('home.recommendationsForYou')}
                    items={recommendations}
                    mediaType="recommendations"
                  />
                </LazySection>
              </div>
            )}

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.8 }}
              className="relative pb-16"
            >
              {!loading && (
                <div>
                  <div className="home-section">
                    <TelegramPromotion />
                  </div>

                  {/* Tendances - Lazy loaded (index 3) */}
                  <div className="home-section px-4 md:px-8">
                    <LazySection index={3} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                      <EmblaCarousel
                        title={trendingCustomTitle}
                        items={trending}
                        mediaType="trending"
                      />
                    </LazySection>
                  </div>

                  {/* Sagas - Lazy loaded (index 4) — le fetch des 20 collections TMDB est
                      déclenché par onLoad à l'approche du viewport, plus au mount de Home (perf) */}
                  <div className="home-section px-4 md:px-8">
                    <LazySection
                      key={`sagas-${tmdbLanguage}`}
                      index={4}
                      immediateLoadCount={IMMEDIATE_LOAD_COUNT}
                      onLoad={fetchSagaCollections}
                      showLoadingDuringFetch={true}
                    >
                      {sagaCollections.length > 0 && (
                        <EmblaCarousel
                          title={t('home.legendaryCollections')}
                          items={sagaCollections as any}
                          mediaType="collections"
                        />
                      )}
                    </LazySection>
                  </div>

                  {/* Sélection de l’équipe — réglée depuis l’administration. */}
                  <LazySection
                    key={`featured-${tmdbLanguage}`}
                    index={5}
                    immediateLoadCount={IMMEDIATE_LOAD_COUNT}
                    onLoad={fetchFeaturedSeries}
                    showLoadingDuringFetch={true}
                  >
                  {featuredSeries && featuredSelection?.enabled && (
                    <motion.div
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.6 }}
                      className="home-section w-full relative px-4 md:px-6"
                      style={{ zIndex: 11 }}
                    >
                      <div
                        className="w-full min-h-[460px] h-[75svh] max-h-[820px] relative rounded-3xl overflow-hidden border border-white/10 shadow-2xl bg-[#080808]"
                      >
                        {/* Image en pleine largeur, sans bandes latérales ; hauteur augmentée pour limiter le recadrage vertical. */}
                        <img
                          src={featuredSelection.backdropUrl}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 z-[1] h-full w-full object-cover object-center"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 pointer-events-none z-10 bg-gradient-to-b from-black/55 via-transparent to-black/85"></div>
                        <div
                          className="absolute inset-0 z-[2] pointer-events-none"
                          style={{
                            backgroundImage: `linear-gradient(
                              to right,
                              rgba(15, 23, 42, 0.92) 0%,
                              rgba(15, 23, 42, 0.58) 28%,
                              rgba(15, 23, 42, 0.10) 56%,
                              rgba(15, 23, 42, 0.40) 78%,
                              rgba(15, 23, 42, 0.84) 100%
                            )`,
                          }}
                        ></div>
                        <div className="flex items-start justify-center flex-col h-full z-20 relative gap-5 px-6 md:px-12 py-10">
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-white/95 text-xs sm:text-sm font-bold uppercase tracking-wide shadow-sm">
                            {featuredSelection.badge}
                          </span>
                          <span className="text-white text-4xl sm:text-5xl font-bold leading-tight">
                            {featuredSelection.title || featuredSeries.name || featuredSeries.title}
                          </span>
                          <div className="flex flex-row gap-2 items-center flex-wrap">
                            {featuredSelection.ageRating && <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 border border-white/20 text-white/90 text-xs font-medium">{featuredSelection.ageRating}</span>}
                            {featuredSelection.rating && <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-500/15 border border-yellow-500/30 text-yellow-300 text-xs font-semibold"><Star className="w-3 h-3 fill-current" />{featuredSelection.rating}</span>}
                            {featuredSelection.genres.split(',').map((genre) => genre.trim()).filter(Boolean).map((genre) => (
                              <span key={genre} className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 border border-white/10 text-white/80 text-xs font-medium">{genre}</span>
                            ))}
                            {featuredSelection.duration && <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 border border-white/10 text-white/80 text-xs font-medium">{featuredSelection.duration}</span>}
                          </div>
                          <p className="text-white/80 my-0 w-full lg:w-2/3 xl:w-1/2 line-clamp-4 leading-relaxed">
                            {featuredSelection.description || featuredSeries.overview}
                          </p>
                          <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
                            <Link
                              to={featuredSelection.detailsUrl}
                              className="inline-flex items-center gap-2 bg-white hover:bg-white/90 text-black px-6 md:px-7 py-3 rounded-2xl font-semibold transition-colors shadow-lg"
                            >
                              <Info className="w-5 h-5" />
                              {t('home.viewDetails')}
                            </Link>
                          </motion.div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                  </LazySection>

                  {/* Films Populaires - Lazy loaded (index 5) */}
                  <div className="home-section px-4 md:px-8">
                    <LazySection index={5} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                      <EmblaCarousel
                        title={t('home.popularMovies')}
                        items={popularMovies}
                        mediaType="popularMovies"
                      />
                    </LazySection>
                  </div>

                  {/* Category Genre Rows - Lazy loaded (index 6+) */}
                  {categories.map((category, catIndex) => (
                    <div key={category.id} className="home-section px-4 md:px-8">
                      <LazySection index={6 + catIndex} immediateLoadCount={IMMEDIATE_LOAD_COUNT}>
                        <EmblaCarousel
                          title={category.title}
                          items={category.items}
                          mediaType={category.id}
                        />
                      </LazySection>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </>
        )}
      </motion.div>
      <ConfirmDialog
        isOpen={continueWatchingRemoval?.type === 'item'}
        title={t('common.delete')}
        message={t('home.confirmRemoveItem')}
        confirmLabel={t('common.delete')}
        variant="destructive"
        onConfirm={confirmContinueWatchingRemoval}
        onCancel={() => setContinueWatchingRemoval(null)}
      />
    </SquareBackground>
  );
};

export default Home;
