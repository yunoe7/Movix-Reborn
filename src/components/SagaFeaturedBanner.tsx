import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Clapperboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { getDailySagaRotation, getSagaCounts, type SagaGroup } from '../services/sagaDiscoveryService';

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
      className="relative isolate min-h-[430px] overflow-hidden rounded-[26px] border border-white/[0.12] bg-[#080e12] shadow-[0_24px_70px_rgba(0,0,0,.32)] sm:min-h-[398px] lg:min-h-[400px]"
    >
      <AnimatePresence initial={false}>
        {featured.backdrop_path && (
          <motion.img
            key={featured.slug + '-backdrop'}
            src={imageUrl(featured.backdrop_path, 'w1280')}
            alt=""
            aria-hidden="true"
            loading="lazy"
            initial={{ opacity: 0, scale: 1.035 }}
            animate={{ opacity: 0.55, scale: 1 }}
            exit={{ opacity: 0, scale: 1.015 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
      </AnimatePresence>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,11,13,.98)_0%,rgba(5,11,13,.88)_31%,rgba(5,11,13,.38)_61%,rgba(5,11,13,.50)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_78%_48%,rgba(22,101,255,.32),transparent_35%),radial-gradient(ellipse_at_30%_20%,rgba(225,35,78,.18),transparent_35%)]" />
      <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={featured.slug + '-content'}
        initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        exit={{ opacity: 0, y: -8, filter: 'blur(3px)' }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="relative grid min-h-[430px] items-center gap-2 px-5 py-8 sm:min-h-[398px] sm:px-8 lg:min-h-[400px] lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,.9fr)] lg:px-12"
      >
        <div className="relative z-20 max-w-[610px] self-center">
          <p className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.2em] text-emerald-300 sm:text-[11px]">
            {t('sagas.eyebrow', 'SAGAS & FRANCHISES')}
          </p>
          <h2 className="text-[30px] font-black leading-[1.06] tracking-tight text-white drop-shadow-lg sm:text-4xl lg:text-[42px]">
            {featured.name}
          </h2>
          <p className="mt-4 text-sm font-bold text-emerald-300 sm:text-base">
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
          {featured.items.slice(1, 7).map((item, index) => {
            const offset = index - 2.5;
            return (
              <div
                key={item.media_type + '-' + item.id}
                className="absolute left-1/2 top-1/2 h-[178px] w-[118px] overflow-hidden rounded-xl border border-white/10 bg-black/55 shadow-[0_18px_42px_rgba(0,0,0,.65)] sm:h-[216px] sm:w-[146px]"
                style={{
                  transform: 'translate(-50%, -50%) translateX(' + (offset * 31) + 'px) rotate(' + (offset * 5.2) + 'deg) scale(' + (0.78 + (index === 2 || index === 3 ? 0.06 : 0)) + ')',
                  opacity: 0.38 + index * 0.085,
                  zIndex: index + 1,
                }}
              >
                {(item.poster_path || featured.poster_path) && (
                  <img src={imageUrl(item.poster_path || featured.poster_path, 'w342')} alt="" loading="lazy" className="h-full w-full object-cover" />
                )}
                <span className="absolute right-1.5 top-1.5 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black text-[#06130d]">{index + 1}</span>
              </div>
            );
          })}
          <Link
            to={'/sagas/' + featured.slug}
            aria-label={t('sagas.openFeatured', { name: featured.name, defaultValue: 'Ouvrir ' + featured.name })}
            className="absolute left-1/2 top-1/2 z-10 h-[205px] w-[138px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-emerald-300/55 bg-black shadow-[0_24px_60px_rgba(0,0,0,.7)] transition-transform duration-300 hover:scale-[1.025] sm:h-[250px] sm:w-[168px]"
          >
            {(featured.poster_path || featured.items.find((item) => item.poster_path)?.poster_path || featured.items.find((item) => item.backdrop_path)?.backdrop_path) ? (
              <img src={imageUrl(featured.poster_path || featured.items.find((item) => item.poster_path)?.poster_path || featured.items.find((item) => item.backdrop_path)?.backdrop_path, 'w500')} alt={featured.name} loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center bg-gradient-to-br from-emerald-950 to-slate-950 px-3 text-center text-sm font-black text-white">{featured.name}</div>
            )}
            <span className="absolute right-2 top-2 rounded-full bg-emerald-400 px-2 py-1 text-[10px] font-black text-[#06130d]">{counts.total}</span>
          </Link>

          {featuredGroups.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label={t('sagas.previousFeatured', 'Saga précédente')}
                className="absolute left-0 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:border-emerald-300/55 hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:left-1"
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
