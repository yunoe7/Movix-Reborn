import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarClock, Clapperboard, Film, HelpCircle, ListOrdered, Sparkles, Tv } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getSagaChronologicalHints, sortSagaItems,
  type SagaGroup, type SagaMediaItem, type SagaOrder,
} from '../../services/sagaDiscoveryService';

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/';
const imageUrl = (path: string | null | undefined, size = 'w342') =>
  path ? TMDB_IMAGE + size + path : undefined;

type TimelineFilter = 'all' | 'movie' | 'tv' | 'anime' | 'spinoff' | 'short' | 'other';

type Props = {
  group: SagaGroup;
  items: SagaMediaItem[];
  renderStatusControl?: (item: SagaMediaItem) => React.ReactNode;
};

const normalize = (value: string): string => value
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const FILTERS: Array<{ id: TimelineFilter; icon: React.ComponentType<{ className?: string }>; labelKey: string; fallback: string }> = [
  { id: 'all', icon: Sparkles, labelKey: 'sagas.timelineAll', fallback: 'Tout' },
  { id: 'movie', icon: Film, labelKey: 'sagas.timelineMovies', fallback: 'Films' },
  { id: 'tv', icon: Tv, labelKey: 'sagas.timelineSeries', fallback: 'Séries' },
  { id: 'anime', icon: Clapperboard, labelKey: 'sagas.timelineAnime', fallback: 'Animés' },
  { id: 'spinoff', icon: ArrowUpRight, labelKey: 'sagas.timelineSpinoffs', fallback: 'Spin-offs' },
  { id: 'short', icon: ListOrdered, labelKey: 'sagas.timelineShorts', fallback: 'Courts-métrages' },
  { id: 'other', icon: HelpCircle, labelKey: 'sagas.timelineOther', fallback: 'Autres' },
];

const SagaTimeline: React.FC<Props> = ({ group, items, renderStatusControl }) => {
  const { t } = useTranslation();
  const [order, setOrder] = useState<SagaOrder>('release');
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const hints = useMemo(() => getSagaChronologicalHints(group.slug) || group.chronologicalHints || [], [group.slug, group.chronologicalHints]);

  const releaseItems = useMemo(() => sortSagaItems({ ...group, items }, 'release'), [group, items]);

  const chronology = useMemo(() => {
    if (order !== 'chronological' || hints.length === 0) return null;
    const keyOf = (item: SagaMediaItem) => item.media_type + ':' + item.id;
    const scores = new Map<string, number>();
    const scoreOf = (item: SagaMediaItem) => {
      const title = normalize(item.title + ' ' + (item.original_title || ''));
      const index = hints.findIndex((hint) => {
        const needle = normalize(hint);
        return needle.length > 0 && (title.includes(needle) || needle.includes(title));
      });
      return index < 0 ? Number.MAX_SAFE_INTEGER : index;
    };
    releaseItems.forEach((item) => scores.set(keyOf(item), scoreOf(item)));
    const verified = releaseItems
      .filter((item) => (scores.get(keyOf(item)) ?? Number.MAX_SAFE_INTEGER) !== Number.MAX_SAFE_INTEGER)
      .sort((a, b) => (scores.get(keyOf(a)) || 0) - (scores.get(keyOf(b)) || 0));
    const unverified = releaseItems.filter((item) => (scores.get(keyOf(item)) ?? Number.MAX_SAFE_INTEGER) === Number.MAX_SAFE_INTEGER);
    return { verified, unverified };
  }, [hints, order, releaseItems]);

  const visibleSource = useMemo(
    () => chronology ? [...chronology.verified, ...chronology.unverified] : releaseItems,
    [chronology, releaseItems],
  );
  const visibleItems = useMemo(() => visibleSource.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'movie') return item.media_type === 'movie';
    if (filter === 'tv') return item.media_type === 'tv' && !group.isAnime;
    if (filter === 'anime') return group.isAnime || group.category === 'anime';
    // Aucune classification vérifiée n'est disponible pour ces catégories :
    // elles restent explicites dans l'interface mais ne inventent pas d'appartenance.
    return false;
  }), [filter, group.category, group.isAnime, visibleSource]);

  const emptyCategories = filter === 'spinoff' || filter === 'short' || filter === 'other';
  const typeLabel = (item: SagaMediaItem) => {
    if (group.isAnime || group.category === 'anime') return t('sagas.timelineAnime', 'Animé');
    return item.media_type === 'movie'
      ? t('sagas.timelineMovies', 'Film')
      : t('sagas.timelineSeries', 'Série');
  };

  const renderCard = (item: SagaMediaItem, verified: boolean) => {
    const href = '/' + (item.media_type === 'movie' ? 'movie' : 'tv') + '/' + item.id;
    const year = item.release_date && /^\d{4}/.test(item.release_date) ? item.release_date.slice(0, 4) : null;
    return (
      <li
        key={item.media_type + '-' + item.id}
        data-testid="saga-timeline-item"
        data-verified={verified ? 'true' : 'false'}
        className="saga-timeline-item relative pl-10 sm:pl-14"
      >
        <span className="saga-timeline-node absolute left-0 top-6 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-emerald-300/40 bg-[#0b1611] text-[10px] font-black text-emerald-200 shadow-[0_0_0_5px_rgba(5,11,10,.95)] sm:left-2 sm:h-8 sm:w-8">
          {year ? year.slice(2) : '?'}
        </span>
        <article className="group flex gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-3 shadow-[0_12px_30px_rgba(0,0,0,.18)] transition duration-300 hover:-translate-y-0.5 hover:border-emerald-300/30 hover:bg-white/[0.055] sm:p-4">
          <Link to={href} className="relative h-[112px] w-[76px] flex-none overflow-hidden rounded-xl bg-black/40 sm:h-[132px] sm:w-[88px]">
            {item.poster_path ? (
              <img
                src={imageUrl(item.poster_path)}
                alt={item.title}
                loading="lazy"
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
              />
            ) : (
              <div className="flex h-full items-center justify-center px-2 text-center text-[10px] text-slate-500">{t('sagas.noPoster', 'Affiche indisponible')}</div>
            )}
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-200">
              <span>{typeLabel(item)}</span>
              <span className="text-slate-600">•</span>
              <span className={year ? 'text-slate-400' : 'text-amber-200/80'}>
                {year || t('sagas.unknownDate', 'Date inconnue')}
              </span>
              {!verified && order === 'chronological' && (
                <span className="rounded-full border border-amber-200/20 bg-amber-200/10 px-2 py-0.5 normal-case tracking-normal text-amber-100">
                  {t('sagas.unverifiedOrder', 'Ordre narratif non vérifié')}
                </span>
              )}
            </div>
            <Link to={href} className="mt-1.5 block text-sm font-extrabold leading-snug text-white transition group-hover:text-emerald-100 sm:text-base">
              {item.title}
            </Link>
            <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-400 sm:text-sm">
              {item.overview || t('sagas.noOverview', 'Aucune synthèse disponible pour cette œuvre.')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link
                to={href}
                data-testid="saga-timeline-open"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 text-[11px] font-bold text-slate-200 transition hover:border-emerald-300/35 hover:text-white"
              >
                {t('sagas.openWork', 'Ouvrir la fiche')}
                <ArrowUpRight className="h-3 w-3" />
              </Link>
              {renderStatusControl?.(item)}
            </div>
          </div>
        </article>
      </li>
    );
  };

  return (
    <section id="saga-universe-timeline" data-testid="saga-timeline" className="mb-12 scroll-mt-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">{t('sagas.timelineTitle', 'Chronologie de l’univers')}</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400 sm:text-sm">
            {t('sagas.timelineDesc', 'Explore les œuvres par date de sortie ou par repères narratifs vérifiés. Chaque fiche reste accessible séparément.')}
          </p>
        </div>
        <div className="inline-flex rounded-full border border-white/10 bg-white/[0.035] p-1" role="group" aria-label={t('sagas.timelineOrderLabel', 'Mode de classement')}>
          <button
            type="button"
            data-testid="saga-timeline-order-release"
            aria-pressed={order === 'release'}
            onClick={() => setOrder('release')}
            className={'inline-flex min-h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition ' + (order === 'release' ? 'bg-emerald-300 text-slate-950 shadow' : 'text-slate-400 hover:text-white')}
          >
            <CalendarClock className="h-4 w-4" />
            {t('sagas.releaseOrder', 'Ordre de sortie')}
          </button>
          <button
            type="button"
            data-testid="saga-timeline-order-chronological"
            aria-pressed={order === 'chronological'}
            disabled={hints.length === 0}
            title={hints.length === 0 ? t('sagas.noChronologyHints', 'Aucun repère chronologique vérifié pour cette saga.') : undefined}
            onClick={() => setOrder('chronological')}
            className={'inline-flex min-h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ' + (order === 'chronological' ? 'bg-emerald-300 text-slate-950 shadow' : 'text-slate-400 hover:text-white')}
          >
            <ListOrdered className="h-4 w-4" />
            {t('sagas.chronologicalOrder', 'Ordre chronologique')}
          </button>
        </div>
      </div>

      {order === 'chronological' && hints.length === 0 && (
        <p className="mb-4 rounded-xl border border-amber-200/15 bg-amber-200/[0.06] px-4 py-3 text-xs text-amber-100/90">
          {t('sagas.noChronologyHints', 'Aucun repère chronologique vérifié pour cette saga. L’ordre de sortie reste disponible.')}
        </p>
      )}

      <div className="saga-timeline-filters mb-5 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label={t('sagas.timelineFilterLabel', 'Filtrer les œuvres')}>
        {FILTERS.map(({ id, icon: Icon, labelKey, fallback }) => (
          <button
            key={id}
            type="button"
            data-testid="saga-timeline-filter"
            data-filter={id}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={'inline-flex min-h-9 flex-none items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition ' + (filter === id ? 'border-emerald-300/45 bg-emerald-300/15 text-emerald-100' : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-white')}
          >
            <Icon className="h-3.5 w-3.5" />
            {t(labelKey, fallback)}
          </button>
        ))}
      </div>

      {visibleItems.length > 0 ? (
        <ol className="saga-timeline-track space-y-4">
          {chronology?.verified.length ? (
            <>
              {chronology.verified.filter((item) => visibleItems.includes(item)).map((item) => renderCard(item, true))}
              {chronology.unverified.length > 0 && visibleItems.some((item) => chronology.unverified.includes(item)) && (
                <li className="pl-10 pt-4 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-100/70 sm:pl-14">
                  {t('sagas.unverifiedSection', 'Sans repère narratif vérifié — classé par date de sortie')}
                </li>
              )}
              {chronology.unverified.filter((item) => visibleItems.includes(item)).map((item) => renderCard(item, false))}
            </>
          ) : (
            visibleItems.map((item) => renderCard(item, true))
          )}
        </ol>
      ) : (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] px-5 py-10 text-center">
          <HelpCircle className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-3 text-sm font-bold text-white">
            {emptyCategories
              ? t('sagas.timelineUnclassified', 'Aucune œuvre n’est classée dans cette catégorie par les données vérifiées.')
              : t('sagas.noResults', 'Aucune saga ne correspond à ta recherche.')}
          </p>
          <p className="mx-auto mt-2 max-w-lg text-xs leading-5 text-slate-400">
            {t('sagas.timelineNoInvention', 'Movix n’invente ni date ni appartenance : seules les informations vérifiées sont affichées.')}
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="mt-4 min-h-9 rounded-full border border-white/15 px-4 text-xs font-bold text-white transition hover:bg-white/10"
          >
            {t('sagas.timelineReset', 'Afficher toutes les œuvres')}
          </button>
        </div>
      )}
    </section>
  );
};

export default React.memo(SagaTimeline);
