import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Clapperboard, Film, Layers3, Search, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { SquareBackground } from '../components/ui/square-background';
import { fetchSagaCatalog, getSagaCounts, SAGA_CATEGORY_META, type SagaCategory, type SagaGroup } from '../services/sagaDiscoveryService';

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/';

const STUDIO_LOGOS: Array<{ match: string[]; src: string }> = [
  { match: ['20th century studios', '20th century', '20th television'], src: 'https://cdn.brandfetch.io/id80eyhRc1/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['a-1 pictures', 'cloverworks', 'wit studio'], src: 'https://cdn.brandfetch.io/id0944pKEt/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['8bit', 'mappa'], src: 'https://cdn.brandfetch.io/idquVsEJmS/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['amc'], src: 'https://cdn.brandfetch.io/id3Yt2Btzp/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['anime', 'ufotable'], src: 'https://cdn.brandfetch.io/id0XKwSDEq/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['bones', 'madhouse'], src: 'https://cdn.brandfetch.io/idY88OQtJw/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['dc'], src: 'https://cdn.brandfetch.io/idRU-HiA-s/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['disney'], src: 'https://cdn.brandfetch.io/idxASqzkm_/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['dreamworks'], src: 'https://cdn.brandfetch.io/idj7QnEvUG/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['illumination'], src: 'https://cdn.brandfetch.io/idDf1_1RKB/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['lionsgate'], src: 'https://cdn.brandfetch.io/id8GSjDuDU/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['lucasfilm'], src: 'https://cdn.brandfetch.io/idd0qGZlK5/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['marvel'], src: 'https://cdn.brandfetch.io/idaI8wwJGu/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['metro-goldwyn-mayer', 'mgm'], src: 'https://cdn.brandfetch.io/idLI5gJfl8/w/161/h/86/theme/dark/logo.png?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['new line cinema'], src: 'https://cdn.brandfetch.io/idTzC5o569/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['nickelodeon'], src: 'https://cdn.brandfetch.io/idtGMJi0aZ/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['paramount'], src: 'https://cdn.brandfetch.io/idrAEeTLeo/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['pierrot', 'toei animation'], src: 'https://cdn.brandfetch.io/ideuaYIk4G/w/820/h/113/theme/dark/logo.png?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['pixar'], src: 'https://cdn.brandfetch.io/idYVybSjsA/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['sony pictures'], src: 'https://cdn.brandfetch.io/idIBgcvFOi/w/820/h/63/theme/light/logo.png?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['studio ghibli'], src: 'https://cdn.brandfetch.io/iddRJ8RbCx/w/435/h/196/theme/light/logo.png?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['universal pictures'], src: 'https://cdn.brandfetch.io/id4AnmmNSk/theme/light/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['warner bros'], src: 'https://cdn.brandfetch.io/idTzC5o569/theme/light/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
  { match: ['crunchyroll'], src: 'https://cdn.brandfetch.io/id0XKwSDEq/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ' },
];

const getStudioLogo = (studio: string): string | undefined => {
  const name = studio.toLocaleLowerCase();
  return STUDIO_LOGOS.find((entry) => entry.match.some((match) => name.includes(match)))?.src;
};

const getStudioMonogram = (studio: string): string => {
  const cleaned = studio.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.slice(0, 2).map((word) => word.slice(0, 1)).join('').toUpperCase();
  return (words[0] || studio).slice(0, 3).toUpperCase();
};

const imageUrl = (path: string | null | undefined, size = 'w500'): string | undefined =>
  path ? TMDB_IMAGE + size + path : undefined;

const countLabel = (group: SagaGroup, t: (key: string, fallback: string) => string): string => {
  const counts = getSagaCounts(group);
  const parts: string[] = [];
  if (counts.movies) parts.push(counts.movies + ' ' + (counts.movies > 1 ? t('sagas.movies', 'films') : t('sagas.movie', 'film')));
  if (counts.series) parts.push(counts.series + ' ' + (counts.series > 1 ? t('sagas.series', 'séries') : t('sagas.seriesOne', 'série')));
  return parts.join(' · ') || counts.total + ' ' + t('sagas.titles', 'titres');
};

const SagaCard: React.FC<{
  group: SagaGroup;
  t: (key: string, fallback: string) => string;
}> = ({ group, t }) => (
  <Link
    to={'/sagas/' + group.slug}
    className="group relative block w-[164px] flex-none overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101713] shadow-[0_12px_30px_rgba(0,0,0,.22)] transition-all duration-300 hover:-translate-y-1 hover:border-emerald-300/35 hover:shadow-[0_18px_40px_rgba(0,0,0,.38)] sm:w-[184px]"
  >
    <div className="relative aspect-[2/3] overflow-hidden bg-[#101713]">
      {group.poster_path ? (
        <img
          src={imageUrl(group.poster_path, 'w500')}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.045]"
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
      <div className="absolute inset-x-0 bottom-0 p-3">
        <h3 className="line-clamp-2 text-[15px] font-extrabold leading-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,.9)]">
          {group.name}
        </h3>
        <p className="mt-1.5 text-xs font-medium text-white/75">{countLabel(group, t)}</p>
      </div>
    </div>
  </Link>
);

const SagaRail: React.FC<{
  title: string;
  subtitle?: string;
  groups: SagaGroup[];
  t: (key: string, fallback: string) => string;
}> = ({ title, subtitle, groups, t }) => {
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
        {groups.map((group) => <div key={group.slug} className="snap-start"><SagaCard group={group} t={t} /></div>)}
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
  const studioRailRef = useRef<HTMLDivElement | null>(null);
  const [featuredIndex, setFeaturedIndex] = useState(0);

  const loadCatalog = useCallback(async (force = false) => {
    setLoading(true);
    setError(false);
    try {
      const result = await fetchSagaCatalog(force);
      setGroups(result);
      setFeaturedIndex(0);
      if (result.length === 0) setError(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchSagaCatalog().then((result) => {
      if (!active) return;
      setGroups(result);
      setError(result.length === 0);
    }).catch(() => {
      if (active) setError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const featuredGroups = useMemo(
    () => groups.filter((group) => group.featured).concat(groups.filter((group) => !group.featured)).slice(0, 12),
    [groups],
  );
  const featured = featuredGroups.length > 0 ? featuredGroups[featuredIndex % featuredGroups.length] : null;

  const studios = useMemo(() => Array.from(new Set(groups.flatMap((group) => group.studios))).sort((a, b) => a.localeCompare(b)), [groups]);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return groups.filter((group) => {
      if (activeCategory !== 'all' && group.category !== activeCategory) return false;
      if (activeStudio !== 'all' && !group.studios.includes(activeStudio)) return false;
      if (!query) return true;
      const searchable = [group.name, group.description, ...group.studios, ...group.items.map((item) => item.title)].join(' ').toLocaleLowerCase();
      return searchable.includes(query);
    });
  }, [groups, search, activeCategory, activeStudio]);

  const hasFilters = search.trim().length > 0 || activeCategory !== 'all' || activeStudio !== 'all';

  const categoryGroups = useMemo(() => SAGA_CATEGORY_META.map((category) => ({
    ...category,
    groups: groups.filter((group) => group.category === category.id),
  })).filter((category) => category.groups.length > 0), [groups]);

  const nextFeatured = (step: number) => {
    if (featuredGroups.length < 2) return;
    setFeaturedIndex((current) => (current + step + featuredGroups.length) % featuredGroups.length);
  };

  return (
    <SquareBackground squareSize={48} borderColor="rgba(52, 211, 153, 0.055)" className="min-h-screen w-full bg-[#07100c] text-white">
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

        {featured && !hasFilters && (
          <section className="relative mb-10 min-h-[350px] overflow-hidden rounded-[26px] border border-white/10 bg-[#0b1210] shadow-[0_24px_70px_rgba(0,0,0,.35)] sm:mb-12 lg:min-h-[390px]">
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
              initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -8, filter: 'blur(3px)' }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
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
                  {(featured.poster_path || featured.items.find((item) => item.poster_path)?.poster_path || featured.items.find((item) => item.backdrop_path)?.backdrop_path) && (
                    <img
                      src={imageUrl(featured.poster_path || featured.items.find((item) => item.poster_path)?.poster_path || featured.items.find((item) => item.backdrop_path)?.backdrop_path, 'w500')}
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
                    {category.label}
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
                      aria-label="Défiler les studios vers la gauche"
                      onClick={() => studioRailRef.current?.scrollBy({ left: -620, behavior: 'smooth' })}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#151515] text-white transition hover:border-white/35 hover:bg-[#242424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Défiler les studios vers la droite"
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
                    <span className="mt-0.5 block text-xs text-slate-400">{studios.length} univers</span>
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
                        <span className={'relative flex h-[116px] w-full items-center justify-center overflow-hidden rounded-2xl border bg-[#f0f0f0] px-5 py-4 transition duration-200 group-hover:-translate-y-0.5 group-hover:bg-white ' + (activeStudio === studio ? 'border-white ring-1 ring-white/80' : 'border-black/10')}>
                          {logo ? (
                            <img
                              src={logo}
                              alt={studio}
                              loading="lazy"
                              onError={(event) => { event.currentTarget.style.display = 'none'; }}
                              className="max-h-[76px] max-w-full object-contain"
                            />
                          ) : (
                            <span className="text-center text-xl font-black tracking-tight text-[#252525]">{getStudioMonogram(studio)}</span>
                          )}
                        </span>
                        <span className="mt-2 block truncate text-sm font-semibold text-white">{studio}</span>
                        <span className="mt-0.5 block text-xs text-slate-400">{groups.filter((group) => group.studios?.includes(studio)).length} titres</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}}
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
                {filteredGroups.map((group) => <SagaCard key={group.slug} group={group} t={t as (key: string, fallback: string) => string} />)}
              </div>
            ) : (
              <p className="rounded-2xl border border-white/[0.08] bg-white/[0.025] px-5 py-10 text-center text-sm text-slate-400">{t('sagas.noResults', 'Aucune saga ne correspond à ta recherche.')}</p>
            )}
          </section>
        )}

        {!loading && !hasFilters && groups.length > 0 && (
          <div>
            {categoryGroups.map((category) => (
              <SagaRail key={category.id} title={t('sagas.category.' + category.id, category.label)} subtitle={category.description} groups={category.groups} t={t as (key: string, fallback: string) => string} />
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
    </SquareBackground>
  );
};

export default Sagas;
