import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Film, ListOrdered, Tv } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EmblaCarousel, { type Media } from '../components/EmblaCarousel';
import { SquareBackground } from '../components/ui/square-background';
import {
  fetchSagaCatalog,
  fetchSagaCollection,
  findGroupForCollection,
  getSagaCounts,
  pickSagaPoster,
  SAGA_CATEGORY_META,
  sortSagaItems,
  type SagaGroup,
  type SagaOrder,
} from '../services/sagaDiscoveryService';

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/';

const imageUrl = (path: string | null | undefined, size = 'w1280'): string | undefined =>
  path ? TMDB_IMAGE + size + path : undefined;

const SagaDetails: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const { t } = useTranslation();
  const [group, setGroup] = useState<SagaGroup | null>(null);
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<SagaOrder>('release');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const load = async () => {
      const collectionMatch = slug.match(/^collection-(\d+)$/);
      if (collectionMatch) {
        const collectionId = Number(collectionMatch[1]);
        const catalog = await fetchSagaCatalog();
        const curated = findGroupForCollection(catalog, collectionId);
        const directCollection = curated || await fetchSagaCollection(collectionId);
        if (active) {
          setGroup(directCollection);
          setOrder('release');
        }
        return;
      }
      const groups = await fetchSagaCatalog();
      const found = groups.find((item) => item.slug === slug) || null;
      if (active) {
        setGroup(found);
        setOrder('release');
      }
    };
    load().catch(() => {
      if (active) setGroup(null);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [slug]);

  const orderedItems = useMemo(() => group ? sortSagaItems(group, order) : [], [group, order]);
  const carouselItems = useMemo<Media[]>(() => orderedItems.map((item) => ({
    id: item.id,
    title: item.media_type === 'movie' ? item.title : undefined,
    name: item.media_type === 'tv' ? item.title : undefined,
    poster_path: pickSagaPoster(item, group?.poster_path) || '',
    backdrop_path: item.backdrop_path || '',
    overview: item.overview || '',
    vote_average: item.vote_average,
    release_date: item.media_type === 'movie' ? item.release_date || undefined : undefined,
    first_air_date: item.media_type === 'tv' ? item.release_date || undefined : undefined,
    media_type: item.media_type,
  })), [orderedItems, group?.poster_path]);

  const category = group ? SAGA_CATEGORY_META.find((item) => item.id === group.category) : null;
  const counts = group ? getSagaCounts(group) : null;

  if (loading) {
    return (
      <SquareBackground squareSize={48} borderColor="rgba(52, 211, 153, 0.055)" className="min-h-screen w-full bg-[#07100c] px-4 py-8 text-white sm:px-7">
        <div className="mx-auto max-w-[1500px]">
          <div className="mb-6 h-9 w-24 animate-pulse rounded-full bg-white/[0.05]" />
          <div className="h-[340px] animate-pulse rounded-[26px] border border-white/5 bg-white/[0.035]" />
          <div className="mt-10 h-7 w-48 animate-pulse rounded bg-white/[0.06]" />
          <div className="mt-4 flex gap-4 overflow-hidden">
            {[1, 2, 3, 4, 5].map((item) => <div key={item} className="h-[280px] w-[184px] flex-none animate-pulse rounded-2xl bg-white/[0.045]" />)}
          </div>
        </div>
      </SquareBackground>
    );
  }

  if (!group || !counts) {
    return (
      <SquareBackground squareSize={48} borderColor="rgba(52, 211, 153, 0.055)" className="flex min-h-screen items-center justify-center bg-[#07100c] px-5 text-white">
        <div className="max-w-md rounded-3xl border border-white/10 bg-white/[0.035] p-8 text-center">
          <h1 className="text-xl font-extrabold">{t('sagas.notFoundTitle', 'Saga introuvable')}</h1>
          <p className="mt-2 text-sm text-slate-400">{t('sagas.notFound', 'Cette saga ne figure pas dans l’index actuel.')}</p>
          <Link to="/sagas" className="mt-5 inline-flex rounded-full bg-emerald-300 px-5 py-2.5 text-sm font-bold text-slate-950">{t('sagas.backToSagas', 'Retour aux sagas')}</Link>
        </div>
      </SquareBackground>
    );
  }

  return (
    <SquareBackground squareSize={48} borderColor="rgba(52, 211, 153, 0.055)" className="min-h-screen w-full bg-[#07100c] text-white">
      <main className="mx-auto w-full max-w-[1720px] px-4 pb-20 pt-6 sm:px-7 lg:px-10">
        <div className="mb-6">
          <Link to="/sagas" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-3.5 py-2 text-sm font-semibold text-slate-300 transition hover:border-emerald-300/30 hover:bg-white/[0.08] hover:text-white">
            <ArrowLeft className="h-4 w-4" />
            {t('sagas.backToSagas', 'Retour aux sagas')}
          </Link>
        </div>

        <section className="relative mb-10 min-h-[350px] overflow-hidden rounded-[26px] border border-white/10 bg-[#0b1210] shadow-[0_24px_70px_rgba(0,0,0,.35)] sm:mb-12 lg:min-h-[410px]">
          {group.backdrop_path && <img src={imageUrl(group.backdrop_path)} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-55" />}
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,11,10,.98)_0%,rgba(5,11,10,.83)_42%,rgba(5,11,10,.26)_100%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_45%,rgba(34,197,94,.20),transparent_35%)]" />
          <div className="relative grid min-h-[350px] items-center gap-8 px-6 py-8 sm:px-10 lg:min-h-[410px] lg:grid-cols-[minmax(0,1.1fr)_minmax(240px,.65fr)] lg:px-12">
            <div className="relative z-10 max-w-3xl">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-emerald-200">
                  {group.isAnime ? t('sagas.animeBadge', 'ANIME') : t('sagas.badge', 'SAGA')}
                </span>
                {category && <span className="rounded-full border border-white/10 bg-black/30 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-white/65">{t('sagas.category.' + category.id, category.label)}</span>}
              </div>
              <p className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.2em] text-emerald-300">{t('sagas.franchiseEyebrow', 'Saga & franchise')}</p>
              <h1 className="text-3xl font-black tracking-tight text-white drop-shadow-lg sm:text-4xl lg:text-5xl">{group.name}</h1>
              <p className="mt-3 text-sm font-bold text-emerald-300">
                {counts.movies > 0 && counts.movies + ' ' + (counts.movies > 1 ? t('sagas.movies', 'films') : t('sagas.movie', 'film'))}
                {counts.movies > 0 && counts.series > 0 && ' · '}
                {counts.series > 0 && counts.series + ' ' + (counts.series > 1 ? t('sagas.series', 'séries') : t('sagas.seriesOne', 'série'))}
              </p>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">{group.description || group.overview}</p>
              {group.studios.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {group.studios.map((studio) => <span key={studio} className="rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-[11px] font-semibold text-slate-300">{studio}</span>)}
                </div>
              )}
            </div>

            <div className="relative mx-auto flex h-[235px] w-full max-w-[380px] items-center justify-center sm:h-[275px]">
              {orderedItems.slice(1, 5).map((item, index) => (
                <div
                  key={item.media_type + '-' + item.id}
                  className="absolute left-1/2 top-1/2 h-[190px] w-[128px] overflow-hidden rounded-xl border border-white/10 bg-black/50 shadow-2xl sm:h-[220px] sm:w-[148px]"
                  style={{
                    transform: 'translate(-50%, -50%) translateX(' + ((index - 1.5) * 32) + 'px) rotate(' + ((index - 1.5) * 7) + 'deg) scale(' + (0.82 + (index === 1 || index === 2 ? 0.06 : 0)) + ')',
                    opacity: 0.48 + index * 0.09,
                    zIndex: index + 1,
                  }}
                >
                  {pickSagaPoster(item, group.poster_path) && <img src={imageUrl(pickSagaPoster(item, group.poster_path), 'w342')} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </div>
              ))}
              <div className="absolute left-1/2 top-1/2 z-10 h-[218px] w-[146px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-emerald-300/50 bg-black shadow-[0_22px_55px_rgba(0,0,0,.65)] sm:h-[250px] sm:w-[168px]">
                {group.poster_path && <img src={imageUrl(group.poster_path, 'w500')} alt={group.name} className="h-full w-full object-cover" />}
                <span className="absolute right-2 top-2 rounded-full bg-emerald-400 px-2 py-1 text-[10px] font-black text-slate-950">{counts.total}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-white sm:text-2xl">{t('sagas.watchOrder', 'Ordre de visionnage')}</h2>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">{t('sagas.watchOrderDesc', 'Retrouve les œuvres de cet univers sans perdre leur fiche individuelle.')}</p>
          </div>
          <div className="inline-flex rounded-full border border-white/10 bg-white/[0.035] p-1">
            <button type="button" onClick={() => setOrder('release')} aria-pressed={order === 'release'} className={'inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ' + (order === 'release' ? 'bg-emerald-300 text-slate-950 shadow' : 'text-slate-400 hover:text-white')}>
              <CalendarDays className="h-4 w-4" />
              {t('sagas.releaseOrder', 'Sortie')}
            </button>
            {group.chronologicalHints?.length ? (
              <button type="button" onClick={() => setOrder('chronological')} aria-pressed={order === 'chronological'} className={'inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ' + (order === 'chronological' ? 'bg-emerald-300 text-slate-950 shadow' : 'text-slate-400 hover:text-white')}>
                <ListOrdered className="h-4 w-4" />
                {t('sagas.chronologicalOrder', 'Chronologique')}
              </button>
            ) : null}
          </div>
        </section>

        <div className="mb-8 flex flex-wrap gap-2 text-xs text-slate-400">
          {counts.movies > 0 && <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.025] px-3 py-1.5"><Film className="h-3.5 w-3.5" />{counts.movies} {t('sagas.movies', 'films')}</span>}
          {counts.series > 0 && <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.025] px-3 py-1.5"><Tv className="h-3.5 w-3.5" />{counts.series} {t('sagas.series', 'séries')}</span>}
          {group.isAnime && <span className="rounded-full border border-emerald-300/15 bg-emerald-300/[0.07] px-3 py-1.5 font-semibold text-emerald-200">{t('sagas.animeContent', 'Franchise anime')}</span>}
        </div>

        {carouselItems.length > 0 && (
          <EmblaCarousel
            title={order === 'chronological' ? t('sagas.chronologicalOrder', 'Ordre chronologique') : t('sagas.releaseOrder', 'Ordre de sortie')}
            items={carouselItems}
            mediaType="saga"
            showRanking={false}
          />
        )}

        <div className="mt-10 rounded-2xl border border-emerald-400/15 bg-[linear-gradient(115deg,rgba(16,54,38,.44),rgba(12,21,17,.75))] p-5 sm:p-6">
          <h2 className="text-base font-extrabold text-white">{t('sagas.individualPagesTitle', 'Chaque œuvre garde sa fiche')}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">{t('sagas.individualPagesDesc', 'Cette page ne remplace pas le catalogue : elle rassemble simplement les œuvres liées. Tu peux toujours ouvrir chaque film, série ou animé séparément.')}</p>
          <Link to="/sagas" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-emerald-200 transition hover:text-emerald-100">
            <ArrowLeft className="h-4 w-4" />
            {t('sagas.backToSagas', 'Retour aux sagas')}
          </Link>
        </div>
      </main>
    </SquareBackground>
  );
};

export default SagaDetails;
