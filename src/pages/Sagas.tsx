import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownUp, ArrowLeft, ChevronLeft, ChevronRight, Clapperboard, Film, Heart, Layers3, Search, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { useSagaFavorites, useSagaProgressMap, type SagaProgressMapEntry, type SagaStatus } from '../hooks/useSagaProgress';
import {
  fetchSagaCatalog, filterSagaGroups, getDailySagaRotation, getSagaCounts, getSagaRelated,
  pickSagaPoster, SAGA_CATEGORY_META,
  type SagaCategory, type SagaGroup,
} from '../services/sagaDiscoveryService';
import { getStudioLogo } from '../services/sagaStudioIdentity';
import { surfaceEnter } from '../utils/motion';

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/';


const imageUrl = (path: string | null | undefined, size = 'w500'): string | undefined =>
  path ? TMDB_IMAGE + size + path : undefined;

const countLabel = (group: SagaGroup, t: (key: string, fallback: string) => string): string => {
  const counts = getSagaCounts(group);
  const parts: string[] = [];
  if (counts.movies) parts.push(counts.movies + ' ' + (counts.movies > 1 ? t('sagas.movies', 'films') : t('sagas.movie', 'film')));
  if (counts.series) parts.push(counts.series + ' ' + (counts.series > 1 ? t('sagas.series', 'séries') : t('sagas.seriesOne', 'série')));
  return parts.join(' · ') || counts.total + ' ' + t('sagas.titles', 'titres');
};

const latestReleaseTime = (group: SagaGroup): number => group.items.reduce((latest, item) => {
  if (!item.release_date) return latest;
  const parsed = Date.parse(item.release_date);
  return Number.isFinite(parsed) ? Math.max(latest, parsed) : latest;
}, 0);

const STATUS_LABELS: Record<SagaStatus, { key: string; fallback: string }> = {
  planned: { key: 'sagas.statusPlanned', fallback: 'À voir' },
  in_progress: { key: 'sagas.statusInProgress', fallback: 'En cours' },
  completed: { key: 'sagas.statusCompleted', fallback: 'Vu' },
  dropped: { key: 'sagas.statusDropped', fallback: 'Abandonné' },
  rewatch: { key: 'sagas.statusRewatch', fallback: 'À revoir' },
};

type SagaSort = 'featured' | 'az' | 'recent' | 'progress';

const StudioLogoTile: React.FC<{ studio: string; logo?: string; active: boolean }> = ({ studio, logo, active }) => {
  const [failed, setFailed] = useState(false);
  const initials = studio
    .replace(/[^\\p{L}\\p{N}]+/gu, ' ')
    .trim()
    .split(/\\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join('')
    .toUpperCase() || 'ST';

  return (
    <span className={'relative flex h-[116px] w-full items-center justify-center overflow-hidden rounded-2xl border px-5 py-4 transition duration-200 group-hover:-translate-y-0.5 ' + (active ? 'border-emerald-300/80 ring-2 ring-emerald-300/35 shadow-[0_0_22px_rgba(52,211,153,.12)]' : 'border-white/[0.09] shadow-sm')}>
      <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_42%,rgba(36,92,67,.28),rgba(12,24,19,.98)_76%)]" aria-hidden="true" />
      {logo && !failed ? (
        <img
          src={logo}
          alt={studio}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="relative z-10 max-h-[76px] max-w-full object-contain"
        />
      ) : (
        <span className="relative z-10 flex h-[76px] w-full flex-col items-center justify-center gap-1.5" aria-label={'Logo indisponible pour ' + studio}>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-200/20 bg-emerald-100/[0.07] text-lg font-black tracking-[0.12em] text-emerald-100 shadow-[inset_0_1px_0_rgba(255,255,255,.08)]">
            {initials}
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-[0.24em] text-emerald-100/45">Studio</span>
        </span>
      )}
    </span>
  );
};

const SagaCard: React.FC<{
  group: SagaGroup;
  t: (key: string, fallback: string) => string;
  progress?: SagaProgressMapEntry;
  isFavorite?: boolean;
}> = ({ group, t, progress, isFavorite }) => (
  <Link
    to={'/sagas/' + group.slug}
    className="movix-media-card group relative block w-[164px] flex-none overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101713] shadow-[0_12px_30px_rgba(0,0,0,.22)] hover:border-emerald-300/35 hover:shadow-[0_18px_40px_rgba(0,0,0,.38)] sm:w-[184px]"
  >
    <div className="relative aspect-[2/3] overflow-hidden bg-[#101713]">
      {group.poster_path ? (
        <img
          src={imageUrl(group.poster_path, 'w500')}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full items-center justify-center bg-gradient-to-br from-emerald-950 via-slate-950 to-black px-4 text-center">
          <Layers3 className="h-10 w-10 text-emerald-200/50" />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/10 to-black/5" />
      <span className="absolute left-3 top-3 rounded-full border border-emerald-100/20 bg-emerald-400/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#07120d] shadow-sm">
        {group.isAnime ? t('sagas.animeBadge', 'ANIME') : t('sagas.badge', 'SAGA')}
      </span>
      <div className="absolute right-3 top-3 flex flex-col items-end gap-1.5">
        {isFavorite && (
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-rose-200/30 bg-rose-400/90 text-[#1a0710] shadow-sm">
            <Heart className="h-3.5 w-3.5 fill-current" />
          </span>
        )}
        {progress && progress.total > 0 && progress.hasActivity && (
          <span className="rounded-full border border-white/20 bg-black/65 px-2 py-1 text-[10px] font-bold tabular-nums text-white backdrop-blur-sm">
            {progress.watchedCount}/{progress.total}
          </span>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 p-3">
        <h3 className="line-clamp-2 text-[15px] font-extrabold leading-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,.9)]">
          {group.name}
        </h3>
        <p className="mt-1.5 text-xs font-medium text-white/75">{countLabel(group, t)}</p>
        {progress?.status && (
          <span className="mt-1.5 inline-flex rounded-full border border-emerald-200/25 bg-emerald-300/15 px-2 py-0.5 text-[10px] font-bold text-emerald-100">
            {t(STATUS_LABELS[progress.status].key, STATUS_LABELS[progress.status].fallback)}
          </span>
        )}
      </div>
    </div>
  </Link>
);

const SagaRail: React.FC<{
  title: string;
  subtitle?: string;
  groups: SagaGroup[];
  t: (key: string, fallback: string) => string;
  progressMap?: Map<string, SagaProgressMapEntry>;
  favorites?: Set<string>;
}> = ({ title, subtitle, groups, t, progressMap, favorites }) => {
  const railRef = useRef<HTMLDivElement>(null);
  const scroll = (direction: -1 | 1) => {
    const node = railRef.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(300, node.clientWidth * 0.78), behavior: 'smooth' });
  };

  if (groups.length === 0) return null;
  return (
    <section className="mb-9 sm:mb-12">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="relative pl-4 text-xl font-extrabold tracking-tight text-white before:absolute before:bottom-1 before:left-0 before:top-1 before:w-1 before:rounded-full before:bg-gradient-to-b before:from-emerald-300 before:to-emerald-700 sm:text-2xl">
            {title}
          </h2>
          {subtitle && <p className="mt-1 pl-4 text-xs text-slate-400 sm:text-sm">{subtitle}</p>}
        </div>
        <div className="hidden shrink-0 gap-2 sm:flex">
          <button type="button" onClick={() => scroll(-1)} aria-label={t('sagas.previous', 'Défiler vers la gauche')} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/75 transition hover:border-emerald-300/40 hover:bg-emerald-300/10 hover:text-white">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label={t('sagas.next', 'Défiler vers la droite')} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/75 transition hover:border-emerald-300/40 hover:bg-emerald-300/10 hover:text-white">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div ref={railRef} className="flex snap-x snap-mandatory gap-3 overflow-x-auto overflow-y-hidden pb-3 pr-2 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,.18)_transparent] sm:gap-4">
        {groups.map((group) => (
          <div key={group.slug} className="snap-start">
            <SagaCard
              group={group}
              t={t}
              progress={progressMap?.get(group.slug)}
              isFavorite={favorites?.has(group.slug)}
            />
          </div>
        ))}
      </div>
    </section>
  );
};

const Sagas: React.FC = () => {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<SagaGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | SagaCategory>('all');
  const [activeStudio, setActiveStudio] = useState('all');
  const [activeStatus, setActiveStatus] = useState<'all' | SagaStatus>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState<SagaSort>('featured');
  const studioRailRef = useRef<HTMLDivElement | null>(null);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const activeRef = useRef(true);
  const progressMap = useSagaProgressMap(groups);
  const sagaFavorites = useSagaFavorites();

  const loadCatalog = useCallback(async (force = false) => {
    activeRef.current = true;
    setLoading(true);
    setError(false);
    try {
      const result = await fetchSagaCatalog(force);
      if (!activeRef.current) return;
      setGroups(result);
      setFeaturedIndex(0);
      if (result.length === 0) setError(true);
    } catch {
      if (activeRef.current) setError(true);
    } finally {
      if (activeRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    activeRef.current = true;
    void loadCatalog();
    return () => { activeRef.current = false; };
  }, [loadCatalog]);

  const featuredGroups = useMemo(
    () => groups.filter((group) => group.featured).concat(groups.filter((group) => !group.featured)).slice(0, 12),
    [groups],
  );
  const featured = featuredGroups.length > 0 ? featuredGroups[featuredIndex % featuredGroups.length] : null;
  const featuredPoster = featured
    ? pickSagaPoster(featured.items.find((item) => item.poster_path), featured.poster_path)
    : null;

  const studios = useMemo(() => Array.from(new Set(groups.flatMap((group) => group.studios))).sort((a, b) => a.localeCompare(b)), [groups]);

  const filteredGroups = useMemo(() => {
    const searched = filterSagaGroups(groups, { query: search, category: activeCategory, studio: activeStudio });
    const filtered = searched.filter((group) => {
      if (activeStatus !== 'all' && progressMap.get(group.slug)?.status !== activeStatus) return false;
      if (favoritesOnly && !sagaFavorites.favorites.has(group.slug)) return false;
      return true;
    });
    if (sort === 'az') return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'recent') return [...filtered].sort((a, b) => latestReleaseTime(b) - latestReleaseTime(a) || a.name.localeCompare(b.name));
    if (sort === 'progress') return [...filtered].sort((a, b) =>
      (progressMap.get(b.slug)?.percent || 0) - (progressMap.get(a.slug)?.percent || 0) || a.name.localeCompare(b.name));
    return filtered;
  }, [groups, search, activeCategory, activeStudio, activeStatus, favoritesOnly, sort, progressMap, sagaFavorites.favorites]);

  const hasFilters = search.trim().length > 0 || activeCategory !== 'all' || activeStudio !== 'all'
    || activeStatus !== 'all' || favoritesOnly || sort !== 'featured';

  const categoryGroups = useMemo(() => SAGA_CATEGORY_META.map((category) => ({
    ...category,
    groups: filteredGroups.filter((group) => group.category === category.id),
  })).filter((category) => category.groups.length > 0), [filteredGroups]);

  const suggestions = useMemo(() => {
    const bySlug = new Map(groups.map((group) => [group.slug, group]));
    const relatedSlugs = new Set<string>();
    groups.forEach((group) => getSagaRelated(group.slug).forEach((relation) => {
      if (bySlug.has(relation.slug)) relatedSlugs.add(relation.slug);
    }));
    const relatedGroups = [...relatedSlugs].map((slug) => bySlug.get(slug)!).filter(Boolean).slice(0, 8);
    if (relatedGroups.length > 0) return { groups: relatedGroups, verified: true };
    return { groups: getDailySagaRotation(groups).slice(0, 8), verified: false };
  }, [groups]);

  const catalogStats = useMemo(() => {
    let watched = 0;
    let inProgress = 0;
    let planned = 0;
    let completedSagas = 0;
    groups.forEach((group) => {
      const state = progressMap.get(group.slug);
      watched += state?.watchedCount || 0;
      inProgress += state && state.status === 'in_progress' ? 1 : 0;
      planned += state && state.status === 'planned' ? 1 : 0;
      if (state?.status === 'completed') completedSagas += 1;
    });
    return { watched, inProgress, planned, completedSagas, favorites: sagaFavorites.favorites.size };
  }, [groups, progressMap, sagaFavorites.favorites]);

  const nextFeatured = (step: number) => {
    if (featuredGroups.length < 2) return;
    setFeaturedIndex((current) => (current + step + featuredGroups.length) % featuredGroups.length);
  };

  return (
    <div className="min-h-screen w-full bg-[#07100c] text-white">
      <main className="mx-auto w-full max-w-[1720px] px-4 pb-20 pt-6 sm:px-7 lg:px-10">
        <div className="mb-7 flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-3.5 py-2 text-sm font-semibold text-slate-300 transition hover:border-emerald-300/30 hover:bg-white/[0.08] hover:text-white">
            <ArrowLeft className="h-4 w-4" />
            {t('common.back', 'Retour')}
          </Link>
          <span className="hidden items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300 sm:inline-flex">
            <Sparkles className="h-4 w-4" />
            {t('sagas.eyebrow', 'Univers à explorer')}
          </span>
        </div>

        <header className="mb-8 text-center sm:mb-10">
          <span className="text-[11px] font-bold uppercase tracking-[0.26em] text-emerald-300">{t('sagas.eyebrow', 'Sagas & franchises')}</span>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl md:text-5xl">
            {t('sagas.title', 'Sagas & franchises')}
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
            {t('sagas.subtitle', 'Retrouve les films, séries et animés qui appartiennent aux mêmes univers.')}
          </p>
        </header>

        {loading && !hasFilters && (
          // Réserve la même grille que la bannière à venir : sur mobile/tablette
          // les deux colonnes s'empilent, donc une hauteur fixe de 350 px ne
          // suffit pas et la recherche saute quand le catalogue arrive.
          <section
            aria-hidden="true"
            className="full-bleed-media relative mb-10 min-h-[350px] overflow-hidden bg-white/[0.035] sm:mb-12 lg:min-h-[390px]"
          >
            <div className="relative grid min-h-[350px] items-center gap-8 px-6 py-8 sm:px-10 lg:min-h-[390px] lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)] lg:px-12">
              <div className="relative z-10 max-w-2xl">
                <div className="mb-3 h-3 w-32 animate-pulse rounded bg-white/[0.08]" />
                <div className="h-9 w-3/4 animate-pulse rounded bg-white/[0.08] sm:h-12" />
                <div className="mt-3 h-4 w-40 animate-pulse rounded bg-white/[0.08]" />
                <div className="mt-3 space-y-2">
                  <div className="h-4 w-full animate-pulse rounded bg-white/[0.06]" />
                  <div className="h-4 w-2/3 animate-pulse rounded bg-white/[0.06]" />
                </div>
                <div className="mt-5 h-11 w-48 animate-pulse rounded-full bg-white/[0.08]" />
              </div>
              <div className="relative mx-auto flex h-[240px] w-full max-w-[410px] items-center justify-center sm:h-[275px] lg:h-[300px]">
                <div className="absolute left-1/2 top-1/2 h-[190px] w-[128px] -translate-x-1/2 -translate-y-1/2 -rotate-6 animate-pulse rounded-xl border border-white/[0.05] bg-white/[0.04] sm:h-[220px] sm:w-[148px]" />
                <div className="absolute left-1/2 top-1/2 h-[218px] w-[146px] -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-2xl border border-white/[0.08] bg-white/[0.06] sm:h-[250px] sm:w-[168px]" />
              </div>
            </div>
          </section>
        )}

        {featured && !hasFilters && (
          <section className="full-bleed-media relative mb-10 min-h-[350px] overflow-hidden bg-[#0b1210] sm:mb-12 lg:min-h-[390px]">
            <AnimatePresence initial={false}>
              {featured.backdrop_path && (
                <motion.img
                  key={featured.slug + '-backdrop'}
                  src={imageUrl(featured.backdrop_path, 'w1280')}
                  alt=""
                  aria-hidden="true"
                  initial={{ opacity: 0, scale: 1.035 }}
                  animate={{ opacity: 0.55, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.015 }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
              )}
            </AnimatePresence>
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,11,10,.98)_0%,rgba(5,11,10,.87)_35%,rgba(5,11,10,.34)_72%,rgba(5,11,10,.55)_100%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_48%,rgba(34,197,94,.22),transparent_35%)]" />
            <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={featured.slug + '-feature'}
              initial={{ opacity: 0, y: 12, scale: 0.995 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 1.004 }}
              transition={surfaceEnter}
              className="relative grid min-h-[350px] items-center gap-8 px-6 py-8 sm:px-10 lg:min-h-[390px] lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)] lg:px-12"
            >
              <div className="relative z-10 max-w-2xl">
                <p className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.2em] text-emerald-300">{t('sagas.featured', 'Sagas & franchises')}</p>
                <h2 className="text-3xl font-black tracking-tight text-white drop-shadow-lg sm:text-4xl lg:text-5xl">{featured.name}</h2>
                <p className="mt-3 text-sm font-bold text-emerald-300">{countLabel(featured, t as (key: string, fallback: string) => string)}</p>
                <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300 sm:text-base">{featured.description || featured.overview}</p>
                <Link to={'/sagas/' + featured.slug} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-slate-50 px-6 py-3 text-sm font-extrabold text-slate-950 shadow-lg transition hover:-translate-y-0.5 hover:bg-white">
                  <Clapperboard className="h-4 w-4" />
                  {t('sagas.explore', 'Explorer cette saga')}
                </Link>
              </div>

              <div className="relative mx-auto flex h-[240px] w-full max-w-[410px] items-center justify-center sm:h-[275px] lg:h-[300px]">
                <div className="pointer-events-none absolute inset-0 rounded-full bg-emerald-400/10 blur-3xl" />
                {featured.items.slice(1, 5).map((item, index) => (
                  <div
                    key={item.media_type + '-' + item.id}
                    className="absolute left-1/2 top-1/2 h-[190px] w-[128px] overflow-hidden rounded-xl border border-white/10 bg-black/50 shadow-2xl sm:h-[220px] sm:w-[148px]"
                    style={{
                      transform: 'translate(-50%, -50%) translateX(' + ((index - 1.5) * 34) + 'px) rotate(' + ((index - 1.5) * 7) + 'deg) scale(' + (0.82 + (index === 1 || index === 2 ? 0.06 : 0)) + ')',
                      opacity: 0.5 + (index * 0.08),
                      zIndex: index + 1,
                    }}
                  >
                    {(item.poster_path || featured.poster_path) && <img src={imageUrl(item.poster_path || featured.poster_path, 'w342')} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                ))}
                <div className="absolute left-1/2 top-1/2 z-10 h-[218px] w-[146px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-emerald-300/50 bg-black shadow-[0_22px_55px_rgba(0,0,0,.65)] sm:h-[250px] sm:w-[168px]">
                  {featuredPoster && (
                    <img
                      src={imageUrl(featuredPoster, 'w500')}
                      alt={featured.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  )}
                  <span className="absolute right-2 top-2 rounded-full bg-emerald-400 px-2 py-1 text-[10px] font-black text-slate-950">{getSagaCounts(featured).total}</span>
                </div>
                {featuredGroups.length > 1 && (
                  <>
                    <button type="button" onClick={() => nextFeatured(-1)} aria-label={t('sagas.previousFeatured', 'Saga précédente')} className="absolute left-0 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition hover:border-emerald-300/50 hover:bg-black/80">
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button type="button" onClick={() => nextFeatured(1)} aria-label={t('sagas.nextFeatured', 'Saga suivante')} className="absolute right-0 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition hover:border-emerald-300/50 hover:bg-black/80">
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>
            </motion.div>
            </AnimatePresence>
          </section>
        )}

        {!loading && groups.length > 0 && (
          <section data-testid="saga-catalog-stats" aria-label={t('sagas.statsTitle', 'Chiffres de tes univers')} className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            <div className="rounded-2xl border border-emerald-300/15 bg-emerald-300/[0.055] p-3 sm:p-4">
              <p className="text-xl font-black tabular-nums text-white sm:text-2xl">{catalogStats.watched}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.statsWatchedWorks', 'Œuvres vues')}</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-3 sm:p-4">
              <p className="text-xl font-black tabular-nums text-white sm:text-2xl">{catalogStats.completedSagas}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.statsCompletedSagas', 'Sagas terminées')}</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-3 sm:p-4">
              <p className="text-xl font-black tabular-nums text-white sm:text-2xl">{catalogStats.inProgress}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.statsInProgress', 'En cours')}</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-3 sm:p-4">
              <p className="text-xl font-black tabular-nums text-white sm:text-2xl">{catalogStats.favorites}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.statsFavorites', 'Favoris')}</p>
            </div>
          </section>
        )}

        <section className="mx-auto mb-8 max-w-3xl">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('sagas.searchPlaceholder', 'Rechercher une saga, un film, une série ou un animé…')}
              className="h-12 w-full rounded-2xl border border-white/10 bg-[#101b15] pl-12 pr-4 text-sm text-white shadow-inner outline-none transition placeholder:text-slate-500 focus:border-emerald-300/45 focus:ring-4 focus:ring-emerald-400/10"
            />
          </label>
        </section>

        {!loading && groups.length > 0 && (
          <section aria-label={t('sagas.refineTitle', 'Affiner les univers')} className="mb-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Sparkles className="h-4 w-4 text-emerald-300" />
                {t('sagas.refineTitle', 'Affiner les univers')}
              </div>
              <label className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-[#101b15] px-3 py-2 text-xs font-semibold text-slate-300">
                <ArrowDownUp className="h-3.5 w-3.5 flex-none text-emerald-300" />
                <span className="sr-only">{t('sagas.sortLabel', 'Trier')}</span>
                <select
                  data-testid="saga-sort"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SagaSort)}
                  className="max-w-full bg-transparent text-xs text-white outline-none [&>option]:bg-[#101b15]"
                >
                  <option value="featured">{t('sagas.sortFeatured', 'Sélection')}</option>
                  <option value="az">{t('sagas.sortAz', 'A → Z')}</option>
                  <option value="recent">{t('sagas.sortRecent', 'Plus récents')}</option>
                  <option value="progress">{t('sagas.sortProgress', 'Ma progression')}</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('sagas.statusFilterLabel', 'Filtrer par suivi')}>
              <button
                type="button"
                data-testid="saga-status-filter"
                data-status="all"
                aria-pressed={activeStatus === 'all'}
                onClick={() => setActiveStatus('all')}
                className={'inline-flex min-h-9 items-center rounded-full border px-3.5 text-xs font-bold transition ' + (activeStatus === 'all' ? 'border-emerald-300/50 bg-emerald-300/15 text-emerald-100' : 'border-white/10 bg-white/[0.035] text-slate-400 hover:border-white/20 hover:text-white')}
              >
                {t('sagas.all', 'Tout')}
              </button>
              {(['planned', 'in_progress', 'completed', 'dropped', 'rewatch'] as SagaStatus[]).map((status) => (
                <button
                  key={status}
                  type="button"
                  data-testid="saga-status-filter"
                  data-status={status}
                  aria-pressed={activeStatus === status}
                  onClick={() => setActiveStatus(status)}
                  className={'inline-flex min-h-9 items-center rounded-full border px-3.5 text-xs font-bold transition ' + (activeStatus === status ? 'border-emerald-300/50 bg-emerald-300/15 text-emerald-100' : 'border-white/10 bg-white/[0.035] text-slate-400 hover:border-white/20 hover:text-white')}
                >
                  {t(STATUS_LABELS[status].key, STATUS_LABELS[status].fallback)}
                </button>
              ))}
              <button
                type="button"
                data-testid="saga-favorites-filter"
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly((value) => !value)}
                className={'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition ' + (favoritesOnly ? 'border-rose-300/45 bg-rose-300/15 text-rose-100' : 'border-white/10 bg-white/[0.035] text-slate-400 hover:border-white/20 hover:text-white')}
              >
                <Heart className={'h-3.5 w-3.5 ' + (favoritesOnly ? 'fill-current' : '')} />
                {t('sagas.favoritesOnly', 'Favoris')}
              </button>
            </div>
          </section>
        )}

        {!loading && groups.length > 0 && (
          <>
            <section className="mb-8">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                <Layers3 className="h-4 w-4 text-emerald-300" />
                {t('sagas.filterByCategory', 'Explorer par catégorie')}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setActiveCategory('all')} className={'rounded-full border px-4 py-2 text-xs font-bold transition ' + (activeCategory === 'all' ? 'border-emerald-300/50 bg-emerald-400/15 text-emerald-100' : 'border-white/10 bg-white/[0.035] text-slate-400 hover:border-white/20 hover:text-white')}>
                  {t('sagas.all', 'Tout')}
                </button>
                {SAGA_CATEGORY_META.filter((category) => groups.some((group) => group.category === category.id)).map((category) => (
                  <button key={category.id} type="button" onClick={() => setActiveCategory(category.id)} className={'rounded-full border px-4 py-2 text-xs font-bold transition ' + (activeCategory === category.id ? 'border-emerald-300/50 bg-emerald-400/15 text-emerald-100' : 'border-white/10 bg-white/[0.035] text-slate-400 hover:border-white/20 hover:text-white')}>
                    {t('sagas.category.' + category.id, category.label)}
                  </button>
                ))}
              </div>
            </section>

            {studios.length > 0 && (
              <section className="mb-9">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <Film className="h-4 w-4 text-slate-400" />
                    {t('sagas.filterByStudio', 'Studios & univers')}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={t('sagas.scrollStudiosLeft', 'Défiler les studios vers la gauche')}
                      onClick={() => studioRailRef.current?.scrollBy({ left: -620, behavior: 'smooth' })}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#151515] text-white transition hover:border-white/35 hover:bg-[#242424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('sagas.scrollStudiosRight', 'Défiler les studios vers la droite')}
                      onClick={() => studioRailRef.current?.scrollBy({ left: 620, behavior: 'smooth' })}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#151515] text-white transition hover:border-white/35 hover:bg-[#242424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div
                  ref={studioRailRef}
                  className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <button
                    type="button"
                    onClick={() => setActiveStudio('all')}
                    aria-pressed={activeStudio === 'all'}
                    className="group w-[176px] flex-none snap-start text-left"
                  >
                    <span className={'flex h-[116px] w-full items-center justify-center rounded-2xl border bg-[#f0f0f0] px-5 py-4 transition duration-200 group-hover:-translate-y-0.5 group-hover:bg-white ' + (activeStudio === 'all' ? 'border-white ring-1 ring-white/80' : 'border-black/10')}>
                      <Layers3 className="h-12 w-12 text-[#242424]" />
                    </span>
                    <span className="mt-2 block text-sm font-semibold text-white">{t('sagas.allStudios', 'Tous les univers')}</span>
                    <span className="mt-0.5 block text-xs text-slate-400">{studios.length} {t('sagas.universCount', 'univers')}</span>
                  </button>
                  {studios.map((studio) => {
                    const logo = getStudioLogo(studio);
                    return (
                      <button
                        key={studio}
                        type="button"
                        onClick={() => setActiveStudio(studio)}
                        aria-pressed={activeStudio === studio}
                        className="group w-[176px] flex-none snap-start text-left"
                      >
                        <StudioLogoTile studio={studio} logo={logo} active={activeStudio === studio} />
                        <span className="mt-2 block truncate text-sm font-semibold text-white">{studio}</span>
                        <span className="mt-0.5 block text-xs text-slate-400">{groups.filter((group) => group.studios?.includes(studio)).length} {t('sagas.titlesCount', 'titres')}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}

        {loading && (
          <div className="space-y-9" aria-live="polite">
            <div className="h-[330px] animate-pulse rounded-[26px] border border-white/5 bg-white/[0.035]" />
            {[1, 2, 3].map((row) => (
              <div key={row}>
                <div className="mb-4 h-6 w-48 animate-pulse rounded bg-white/[0.06]" />
                <div className="flex gap-4 overflow-hidden">
                  {[1, 2, 3, 4, 5, 6].map((card) => <div key={card} className="h-[250px] w-[164px] flex-none animate-pulse rounded-2xl bg-white/[0.045]" />)}
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && hasFilters && (
          <section>
            <div className="mb-4 flex items-end justify-between">
              <h2 className="text-xl font-extrabold text-white">{t('sagas.results', 'Résultats')}</h2>
              <span className="text-xs text-slate-500">{filteredGroups.length} {t('sagas.sagasCount', 'sagas')}</span>
            </div>
            {filteredGroups.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
                {filteredGroups.map((group) => (
                  <SagaCard
                    key={group.slug}
                    group={group}
                    t={t as (key: string, fallback: string) => string}
                    progress={progressMap.get(group.slug)}
                    isFavorite={sagaFavorites.favorites.has(group.slug)}
                  />
                ))}
              </div>
            ) : (
              <p className="rounded-2xl border border-white/[0.08] bg-white/[0.025] px-5 py-10 text-center text-sm text-slate-400">{t('sagas.noResults', 'Aucune saga ne correspond à ta recherche.')}</p>
            )}
          </section>
        )}

        {!loading && !hasFilters && groups.length > 0 && (
          <div>
            <SagaRail
              title={t(suggestions.verified ? 'sagas.suggestionsTitle' : 'sagas.discoverTitle', suggestions.verified ? 'Connexions vérifiées' : 'À découvrir')}
              subtitle={t(suggestions.verified ? 'sagas.suggestionsDesc' : 'sagas.discoverDesc', suggestions.verified ? 'Univers liés par des appartenances confirmées.' : 'Sélection déterministe du jour, sans donnée inventée.')}
              groups={suggestions.groups}
              t={t as (key: string, fallback: string) => string}
              progressMap={progressMap}
              favorites={sagaFavorites.favorites}
            />
            {categoryGroups.map((category) => (
              <SagaRail
                key={category.id}
                title={t('sagas.category.' + category.id, category.label)}
                subtitle={t('sagas.categoryDescription.' + category.id, category.description)}
                groups={category.groups}
                t={t as (key: string, fallback: string) => string}
                progressMap={progressMap}
                favorites={sagaFavorites.favorites}
              />
            ))}
            <section className="mt-8 rounded-2xl border border-emerald-400/20 bg-[linear-gradient(115deg,rgba(16,54,38,.68),rgba(12,21,17,.92))] p-5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-6">
              <div>
                <h2 className="text-lg font-extrabold text-white">{t('sagas.catalogNoteTitle', 'Ton catalogue reste intact')}</h2>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">{t('sagas.catalogNote', 'Les sagas sont un raccourci supplémentaire. Chaque film, série et animé reste aussi accessible depuis son catalogue habituel.')}</p>
              </div>
              <div className="mt-4 flex shrink-0 flex-wrap gap-2 sm:mt-0">
                <Link to="/movies" className="rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-bold text-white transition hover:bg-white/10">{t('nav.movies', 'Films')}</Link>
                <Link to="/tv-shows" className="rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-bold text-white transition hover:bg-white/10">{t('nav.tvShows', 'Séries')}</Link>
              </div>
            </section>
          </div>
        )}

        {!loading && error && (
          <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-white/[0.035] p-7 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-emerald-300/15 bg-emerald-300/[0.07] text-emerald-200">
              <Layers3 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-white">{t('sagas.unavailableTitle', 'Les sagas ne sont pas disponibles')}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">{t('sagas.unavailable', 'Impossible de récupérer les collections pour le moment. Réessaie dans un instant.')}</p>
            <button type="button" onClick={() => loadCatalog(true)} className="mt-5 rounded-full bg-emerald-300 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-200">{t('common.retry', 'Réessayer')}</button>
          </div>
        )}
      </main>
    </div>
  );
};

export default Sagas;
