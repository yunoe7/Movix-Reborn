import React from 'react';
import { CalendarRange, Clapperboard, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SagaGroup } from '../../services/sagaDiscoveryService';

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/';

const imageUrl = (path: string | null | undefined, size = 'w1280'): string | undefined =>
  path ? TMDB_IMAGE + size + path : undefined;

// Palette unique du module : le même vert émeraude que les panneaux du bas.
// Les accents par catégorie faisaient dissobler le hero du reste de la page.
const ACCENT = '52, 211, 153';

type Props = {
  group: SagaGroup;
  counts: { movies: number; series: number; total: number };
  logoPath?: string | null;
  crewNames?: string[];
  progressPercent?: number;
  watchedCount?: number;
  statusLabel?: string | null;
  statusControl?: React.ReactNode;
  topBar?: React.ReactNode;
};

const SagaUniverseHero: React.FC<Props> = ({
  group, counts, logoPath, crewNames = [], progressPercent = 0, watchedCount = 0, statusLabel, statusControl, topBar,
}) => {
  const { t } = useTranslation();
  const years = group.items
    .map((item) => item.release_date)
    .filter((date): date is string => Boolean(date && /^\d{4}/.test(date)))
    .map((date) => Number(date.slice(0, 4)))
    .filter((year) => Number.isFinite(year) && year > 0);
  const firstYear = years.length > 0 ? Math.min(...years) : null;
  const lastYear = years.length > 0 ? Math.max(...years) : null;

  const explore = () => {
    const target = document.getElementById('saga-universe-timeline');
    if (!target) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <section
      data-testid="saga-hero"
      aria-label={group.name}
      className="full-bleed-media saga-universe-hero relative mb-10 min-h-[430px] overflow-hidden bg-[#07100c] sm:mb-12 lg:min-h-[500px]"
    >
      {group.backdrop_path && (
        <img
          src={imageUrl(group.backdrop_path, 'w1280')}
          alt=""
          aria-hidden="true"
          className="saga-universe-hero-backdrop absolute inset-0 z-0 h-full w-full object-cover object-[center_30%]"
        />
      )}
      <div
        className="absolute inset-0 z-[1]"
        style={{ background: `linear-gradient(90deg, rgba(7, 16, 12, .94) 0%, rgba(7, 16, 12, .82) 38%, rgba(7, 16, 12, .32) 100%)` }}
      />
      <div
        className="absolute inset-0 z-[1]"
        style={{ background: `radial-gradient(circle at 80% 38%, rgba(${ACCENT}, .12), transparent 42%)` }}
      />
      <div className="absolute inset-x-0 top-0 z-[1] h-16 bg-gradient-to-b from-[#07100c]/85 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 z-[1] h-40 bg-gradient-to-t from-[#07100c] via-[#07100c]/70 to-transparent" />
      {topBar && (
        <div className="absolute left-5 right-5 top-4 z-20 sm:left-10 sm:right-10 sm:top-6 lg:left-12 lg:right-12">
          {topBar}
        </div>
      )}

      <div className="relative z-10 grid min-h-[430px] items-center gap-8 px-6 pb-10 pt-20 sm:px-10 lg:min-h-[500px] lg:grid-cols-[minmax(0,1.15fr)_minmax(260px,.65fr)] lg:px-12">
        <div className="relative z-10 max-w-3xl">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-emerald-200">
              {group.isAnime ? t('sagas.animeBadge', 'ANIME') : t('sagas.badge', 'SAGA')}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/30 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/70">
              <Sparkles className="h-3 w-3" style={{ color: `rgb(${ACCENT})` }} />
              {t('sagas.universeIdentity', 'Univers cinématographique')}
            </span>
          </div>

          <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-emerald-300">
            {t('sagas.franchiseEyebrow', 'Saga & franchise')}
          </p>

          {/* Emplacement réservé : un logo officiel chargé après coup ne décale pas le titre. */}
          <div className="mb-3 flex min-h-[38px] items-center" aria-hidden={logoPath ? undefined : true}>
            {logoPath && (
              <img
                data-testid="saga-hero-logo"
                src={imageUrl(logoPath, 'w500')}
                alt={group.name}
                className="max-h-9 max-w-[280px] object-contain object-left drop-shadow-[0_8px_30px_rgba(0,0,0,.75)]"
              />
            )}
          </div>

          <h1
            data-testid="saga-hero-title"
            className="text-3xl font-black tracking-tight text-white drop-shadow-lg sm:text-4xl lg:text-5xl xl:text-6xl"
          >
            {group.name}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-semibold text-emerald-200">
            {counts.movies > 0 && (
              <span>{counts.movies} {counts.movies > 1 ? t('sagas.movies', 'films') : t('sagas.movie', 'film')}</span>
            )}
            {counts.series > 0 && (
              <span>{counts.series} {counts.series > 1 ? t('sagas.series', 'séries') : t('sagas.seriesOne', 'série')}</span>
            )}
            {firstYear && lastYear && (
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <CalendarRange className="h-4 w-4" />
                {firstYear === lastYear ? firstYear : `${firstYear} – ${lastYear}`}
              </span>
            )}
          </div>

          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
            {group.description || group.overview}
          </p>

          {group.studios.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {group.studios.map((studio) => (
                <span key={studio} className="rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-[11px] font-semibold text-slate-300">
                  {studio}
                </span>
              ))}
            </div>
          )}

          {crewNames.length > 0 && (
            <p className="mt-4 text-xs leading-5 text-slate-400">
              <span className="font-bold text-slate-300">{t('sagas.creators', 'Création')} : </span>
              {crewNames.join(', ')}
            </p>
          )}

          <button
            type="button"
            data-testid="saga-hero-explore"
            onClick={explore}
            className="saga-universe-focus mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-slate-50 px-6 py-3 text-sm font-extrabold text-slate-950 shadow-lg transition duration-200 hover:-translate-y-0.5 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
          >
            <Clapperboard className="h-4 w-4" />
            {t('sagas.exploreUniverse', "Explorer l'univers")}
          </button>

          <div data-testid="saga-hero-progress" className="mt-5 max-w-xl rounded-2xl border border-white/[0.08] bg-[#07100c]/65 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-300">
              <span>{t('sagas.progressLabel', 'Ta progression')}</span>
              <span className="tabular-nums text-emerald-200">{watchedCount}/{counts.total} · {progressPercent}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent} aria-label={t('sagas.progressLabel', 'Ta progression')}>
              <div className="h-full rounded-full bg-emerald-300 transition-[width] duration-500" style={{ width: progressPercent + '%' }} />
            </div>
            {statusLabel && (
              <p className="mt-2 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-300">{t('sagas.statusLabel', 'Mon suivi de saga')} : </span>
                {statusLabel}
              </p>
            )}
            {statusControl}
          </div>
        </div>

        <div className="relative mx-auto hidden h-[300px] w-full max-w-[420px] items-center justify-center lg:flex" aria-hidden="true">
          <div className="pointer-events-none absolute inset-0 rounded-full opacity-50 blur-3xl" style={{ background: `rgba(${ACCENT}, .12)` }} />
          {group.items.slice(1, 5).map((item, index) => (
            <div
              key={item.media_type + '-' + item.id}
              className="absolute left-1/2 top-1/2 h-[230px] w-[154px] overflow-hidden rounded-xl border border-white/10 bg-black/50 shadow-2xl transition-transform duration-500"
              style={{
                transform: 'translate(-50%, -50%) translateX(' + ((index - 1.5) * 38) + 'px) rotate(' + ((index - 1.5) * 7) + 'deg) scale(' + (0.84 + (index === 1 || index === 2 ? 0.06 : 0)) + ')',
                opacity: 0.5 + index * 0.09,
                zIndex: index + 1,
              }}
            >
              {item.poster_path && (
                <img src={imageUrl(item.poster_path, 'w342')} alt="" loading="lazy" className="h-full w-full object-cover" />
              )}
            </div>
          ))}
          {group.poster_path && (
            <div className="absolute left-1/2 top-1/2 z-10 h-[270px] w-[180px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-white/20 bg-black shadow-[0_22px_55px_rgba(0,0,0,.7)]">
              <img src={imageUrl(group.poster_path, 'w500')} alt="" loading="lazy" className="h-full w-full object-cover" />
              <span className="absolute right-2 top-2 rounded-full px-2 py-1 text-[10px] font-black text-slate-950" style={{ backgroundColor: `rgb(${ACCENT})` }}>
                {counts.total}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default React.memo(SagaUniverseHero);
