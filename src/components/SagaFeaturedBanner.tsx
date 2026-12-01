import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Clapperboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { getDailySagaRotation, getSagaCounts, pickSagaPoster, type SagaGroup } from '../services/sagaDiscoveryService';
import { surfaceEnter } from '../utils/motion';
import './sagas/sagas-premium.css';

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/';

const imageUrl = (path: string | null | undefined, size: string): string | undefined =>
  path ? TMDB_IMAGE + size + path : undefined;

interface SagaFeaturedBannerProps {
  groups: SagaGroup[];
}

const SagaFeaturedBanner: React.FC<SagaFeaturedBannerProps> = ({ groups }) => {
  const { t } = useTranslation();
  // Une fenêtre de 24 h UTC donne la même saga du jour à tous les visiteurs.
  const [rotationDay, setRotationDay] = useState(() => Math.floor(Date.now() / 86_400_000));
  const [activeIndex, setActiveIndex] = useState(0);
  const featuredGroups = useMemo(
    () => getDailySagaRotation(groups, rotationDay * 86_400_000),
    [groups, rotationDay],
  );

  useEffect(() => {
    const refreshDay = () => {
      const currentDay = Math.floor(Date.now() / 86_400_000);
      setRotationDay((previous) => previous === currentDay ? previous : currentDay);
    };
    const intervalId = window.setInterval(refreshDay, 60_000);
    window.addEventListener('focus', refreshDay);
    document.addEventListener('visibilitychange', refreshDay);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshDay);
      document.removeEventListener('visibilitychange', refreshDay);
    };
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [rotationDay]);

  const featured = featuredGroups.length > 0 ? featuredGroups[activeIndex % featuredGroups.length] : null;

  if (!featured) return null;

  const counts = getSagaCounts(featured);
  const featuredPoster = pickSagaPoster(featured.items.find((item) => item.poster_path), featured.poster_path);
  const countParts = [
    counts.movies > 0 ? counts.movies + ' ' + (counts.movies > 1 ? t('sagas.movies', 'films') : t('sagas.movie', 'film')) : '',
    counts.series > 0 ? counts.series + ' ' + (counts.series > 1 ? t('sagas.series', 'séries') : t('sagas.seriesOne', 'série')) : '',
  ].filter(Boolean);

  const step = (direction: -1 | 1) => {
    if (featuredGroups.length < 2) return;
    setActiveIndex((current) => (current + direction + featuredGroups.length) % featuredGroups.length);
  };

  return (
    <section
      aria-label={t('sagas.featured', 'Sagas & franchises')}
      className="saga-featured-shell relative isolate mx-auto my-8 min-h-[430px] w-[calc(100%-2rem)] max-w-[1680px] overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#080d18] shadow-[0_28px_90px_rgba(0,0,0,.42)] sm:my-10 sm:min-h-[430px] sm:w-[calc(100%-3rem)] sm:rounded-[30px] lg:min-h-[435px]"
    >
      <AnimatePresence initial={false}>
        {featured.backdrop_path && (
          <motion.img
            key={featured.slug + '-backdrop'}
            src={imageUrl(featured.backdrop_path, 'w1280')}
            alt=""
            aria-hidden="true"
            loading="lazy"
            initial={{ opacity: 0, scale: 1.09, filter: 'blur(10px)' }}
            animate={{ opacity: 0.42, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 1.035, filter: 'blur(6px)' }}
            transition={{ opacity: { duration: 0.75, ease: 'easeInOut' }, scale: { duration: 1.05, ease: [0.22, 1, 0.36, 1] }, filter: { duration: 0.65 } }}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
      </AnimatePresence>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(7,11,18,.98)_0%,rgba(7,11,18,.90)_34%,rgba(7,11,18,.48)_63%,rgba(7,11,18,.58)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_76%_48%,rgba(29,78,216,.30),transparent_36%),radial-gradient(ellipse_at_26%_12%,rgba(225,29,72,.17),transparent_38%),linear-gradient(120deg,rgba(8,12,22,.55),rgba(8,12,22,.08)_55%,rgba(8,12,22,.35))]" />
      <AnimatePresence mode="sync" initial={false}>
      <motion.div
        key={featured.slug + '-content'}
        initial={{ opacity: 0, y: 18, scale: 0.985, filter: 'blur(7px)' }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
        exit={{ opacity: 0, y: -10, scale: 1.012, filter: 'blur(5px)' }}
        transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
        className="relative grid min-h-[430px] items-center gap-2 px-6 py-10 sm:min-h-[430px] sm:px-10 lg:min-h-[435px] lg:grid-cols-[minmax(0,1.05fr)_minmax(420px,.95fr)] lg:px-[52px]"
      >
        <div className="relative z-20 max-w-[610px] self-center">
          <p className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.2em] text-rose-300 sm:text-[11px]">
            {t('sagas.eyebrow', 'SAGAS & FRANCHISES')}
          </p>
          <h2 className="text-[30px] font-black leading-[1.06] tracking-tight text-white drop-shadow-lg sm:text-4xl lg:text-[42px]">
            {featured.name}
          </h2>
          <p className="mt-4 text-sm font-bold text-rose-300 sm:text-base">
            {countParts.length ? countParts.join(' · ') : counts.total + ' ' + t('sagas.titles', 'titres')} {t('sagas.inSaga', 'dans la saga')}
          </p>
          <p className="mt-3 max-w-[490px] text-sm leading-6 text-slate-300 sm:text-[15px]">
            {featured.description || featured.overview || t('sagas.marathonDescription', 'À enchaîner dans l’ordre — tous les volets réunis pour un marathon sans se poser de questions.')}
          </p>
          <Link
            to="/sagas"
            className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-slate-50 px-6 py-3 text-sm font-extrabold text-slate-950 shadow-[0_8px_24px_rgba(0,0,0,.24)] transition hover:-translate-y-0.5 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          >
            <Clapperboard className="h-4 w-4" />
            {t('sagas.exploreAll', 'Explorer les sagas')}
          </Link>
        </div>

        <div className="relative mx-auto flex h-[235px] w-full max-w-[500px] items-center justify-center sm:h-[275px] lg:h-[310px]">
          <div className="pointer-events-none absolute inset-8 rounded-full bg-blue-500/15 blur-3xl" />
          {featuredGroups
            .filter((group) => group.slug !== featured.slug)
            .slice(0, 6)
            .map((group, index) => {
              const offset = index - 2.5;
              const poster = pickSagaPoster(
                group.items.find((item) => item.poster_path),
                group.poster_path,
              );
              const targetIndex = featuredGroups.findIndex((candidate) => candidate.slug === group.slug);
              return (
                <button
                  key={group.slug}
                  type="button"
                  onClick={() => setActiveIndex(targetIndex)}
                  aria-label={t('sagas.openFeatured', { name: group.name, defaultValue: 'Découvrir ' + group.name })}
                  className="saga-stack-card absolute left-1/2 top-1/2 h-[178px] w-[118px] overflow-hidden rounded-xl border border-white/15 bg-black/65 shadow-[0_18px_42px_rgba(0,0,0,.65)] transition-[filter,opacity,border-color] duration-300 hover:border-rose-300/70 hover:brightness-125 focus-visible:z-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 sm:h-[216px] sm:w-[146px]"
                  style={{
                    transform: 'translate(-50%, -50%) translateX(' + (offset * 31) + 'px) rotate(' + (offset * 5.2) + 'deg) scale(' + (0.78 + (index === 2 || index === 3 ? 0.06 : 0)) + ')',
                    opacity: 0.38 + index * 0.085,
                    zIndex: index + 1,
                  }}
                >
                  {poster && (
                    <img src={imageUrl(poster, 'w342')} alt="" loading="lazy" className="h-full w-full object-cover" />
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/55 to-transparent px-1 pb-2 pt-6 text-center text-[10px] font-extrabold text-white sm:text-xs">
                    {group.name}
                  </span>
                </button>
              );
            })}
          <Link
            to={'/sagas/' + featured.slug}
            aria-label={t('sagas.openFeatured', { name: featured.name, defaultValue: 'Ouvrir ' + featured.name })}
            className="saga-featured-poster absolute left-1/2 top-1/2 z-10 h-[205px] w-[138px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-rose-300/60 bg-black shadow-[0_24px_60px_rgba(0,0,0,.7)] transition-transform duration-500 hover:scale-[1.025] sm:h-[250px] sm:w-[168px]"
          >
            {featuredPoster ? (
              <img src={imageUrl(featuredPoster, 'w500')} alt={featured.name} loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center bg-gradient-to-br from-emerald-950 to-slate-950 px-3 text-center text-sm font-black text-white">{featured.name}</div>
            )}
            <span className="absolute right-2 top-2 rounded-full bg-rose-500 px-2 py-1 text-[10px] font-black text-white">{counts.total}</span>
          </Link>

          {featuredGroups.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label={t('sagas.previousFeatured', 'Saga précédente')}
                className="absolute left-0 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:border-rose-300/55 hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 sm:left-1"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label={t('sagas.nextFeatured', 'Saga suivante')}
                className="absolute right-0 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:border-emerald-300/55 hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:right-1"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </motion.div>
      </AnimatePresence>
    </section>
  );
};

export default SagaFeaturedBanner;
