import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clapperboard, Film, Sparkles, Tv } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EmblaCarousel, { type Media } from '../components/EmblaCarousel';
import SagasSkeleton from '../components/skeletons/SagasSkeleton';
import SagaTimeline from '../components/sagas/SagaTimeline';
import SagaUniverseConnections from '../components/sagas/SagaUniverseConnections';
import SagaUniverseHero from '../components/sagas/SagaUniverseHero';
import { SagaStatusControl, SagaWorkStatus } from '../components/sagas/SagaStatusControls';
import '../components/sagas/sagas-premium.css';
import { useSagaProgress, type SagaStatus } from '../hooks/useSagaProgress';
import {
  fetchSagaCatalog,
  fetchSagaCollection,
  fetchSagaCredits,
  fetchSagaLogo,
  getSagaCounts,
  getSagaPrimaryWork,
  pickSagaPoster,
  sortSagaItems,
  type SagaCredit,
  type SagaGroup,
} from '../services/sagaDiscoveryService';

const SagaDetails: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const { t } = useTranslation();
  const [group, setGroup] = useState<SagaGroup | null>(null);
  const [allGroups, setAllGroups] = useState<SagaGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [credits, setCredits] = useState<SagaCredit[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const load = async () => {
      const collectionMatch = slug.match(/^collection-(\d+)$/);
      if (collectionMatch) {
        const directCollection = await fetchSagaCollection(Number(collectionMatch[1]));
        if (active) setGroup(directCollection);
        return;
      }
      const groups = await fetchSagaCatalog();
      if (active) {
        setAllGroups(groups);
        setGroup(groups.find((item) => item.slug === slug) || null);
      }
    };
    load().catch(() => {
      if (active) setGroup(null);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [slug]);

  const detailSlug = group?.slug || '';
  useEffect(() => {
    let active = true;
    setLogoPath(null);
    setCredits([]);
    if (!detailSlug) return;
    const primary = getSagaPrimaryWork(detailSlug);
    void Promise.all([
      fetchSagaLogo(detailSlug),
      primary ? fetchSagaCredits(primary.media_type, primary.id) : Promise.resolve([] as SagaCredit[]),
    ]).then(([logo, people]) => {
      if (!active) return;
      setLogoPath(logo);
      setCredits(people);
    });
    return () => { active = false; };
  }, [detailSlug]);

  const orderedItems = useMemo(() => group ? sortSagaItems(group, 'release') : [], [group]);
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

  const counts = group ? getSagaCounts(group) : null;
  const progress = useSagaProgress(group?.slug || '', orderedItems);
  const crewNames = useMemo(
    () => credits.filter((credit) => credit.group === 'crew').slice(0, 3).map((credit) => credit.name),
    [credits],
  );

  const statusLabels: Record<SagaStatus, string> = {
    planned: t('sagas.statusPlanned', 'À voir'),
    in_progress: t('sagas.statusInProgress', 'En cours'),
    completed: t('sagas.statusCompleted', 'Vu'),
    dropped: t('sagas.statusDropped', 'Abandonné'),
    rewatch: t('sagas.statusRewatch', 'À revoir'),
  };

  if (loading) return <SagasSkeleton variant="details" />;

  if (!group || !counts) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07100c] px-5 text-white">
        <div className="max-w-md rounded-3xl border border-white/10 bg-white/[0.035] p-8 text-center">
          <h1 className="text-xl font-extrabold">{t('sagas.notFoundTitle', 'Saga introuvable')}</h1>
          <p className="mt-2 text-sm text-slate-400">{t('sagas.notFound', 'Cette saga ne figure pas dans l’index actuel.')}</p>
          <Link to="/sagas" className="mt-5 inline-flex rounded-full bg-emerald-300 px-5 py-2.5 text-sm font-bold text-slate-950">{t('sagas.backToSagas', 'Retour aux sagas')}</Link>
        </div>
      </div>
    );
  }

  const statusControl = (
    <SagaStatusControl
      status={progress.status}
      explicit={Boolean(progress.explicitStatus)}
      onChange={progress.setStatus}
      onClear={progress.clearStatus}
      compact
    />
  );

  const backControl = (
    <Link
      to="/sagas"
      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#07100c]/75 px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:border-emerald-300/35 hover:bg-[#07100c]/90 hover:text-white"
    >
      <ArrowLeft className="h-4 w-4" />
      {t('sagas.backToSagas', 'Retour aux sagas')}
    </Link>
  );

  return (
    <div className="min-h-screen w-full bg-[#07100c] text-white">
      <main className="mx-auto w-full max-w-[1720px] px-4 pb-20 sm:px-7 lg:px-10">
        <SagaUniverseHero
          group={group}
          counts={counts}
          logoPath={logoPath}
          crewNames={crewNames}
          progressPercent={progress.percent}
          watchedCount={progress.watchedCount}
          statusLabel={progress.status ? statusLabels[progress.status] : null}
          statusControl={statusControl}
          topBar={backControl}
        />

        <section data-testid="saga-stats" aria-label={t('sagas.statsTitle', 'Chiffres de cet univers')} className="mb-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
            <Sparkles className="h-4 w-4 text-emerald-300" />
            <p className="mt-2 text-2xl font-black tabular-nums text-white">{counts.total}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.statsTotal', 'Œuvres réunies')}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
            <Film className="h-4 w-4 text-emerald-300" />
            <p className="mt-2 text-2xl font-black tabular-nums text-white">{counts.movies}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.movies', 'Films')}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
            <Tv className="h-4 w-4 text-emerald-300" />
            <p className="mt-2 text-2xl font-black tabular-nums text-white">{counts.series}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.series', 'Séries')}</p>
          </div>
          <div className="rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4">
            <Clapperboard className="h-4 w-4 text-emerald-300" />
            <p className="mt-2 text-2xl font-black tabular-nums text-white">{progress.watchedCount}<span className="text-base text-slate-400">/{counts.total}</span></p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t('sagas.statsWatched', 'Vues par toi')}</p>
          </div>
        </section>

        <SagaTimeline group={group} items={orderedItems} renderStatusControl={(item) => <SagaWorkStatus item={item} />} />

        {carouselItems.length > 0 && (
          <EmblaCarousel
            title={t('sagas.visualPreview', 'Aperçu de l’univers')}
            items={carouselItems}
            mediaType="saga"
            showRanking={false}
          />
        )}

        <SagaUniverseConnections group={group} groups={allGroups} items={orderedItems} credits={credits} />

        <div className="mt-10 rounded-2xl border border-emerald-400/15 bg-[linear-gradient(115deg,rgba(16,54,38,.44),rgba(12,21,17,.75))] p-5 sm:p-6">
          <h2 className="text-base font-extrabold text-white">{t('sagas.individualPagesTitle', 'Chaque œuvre garde sa fiche')}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">{t('sagas.individualPagesDesc', 'Cette page ne remplace pas le catalogue : elle rassemble simplement les œuvres liées. Tu peux toujours ouvrir chaque film, série ou animé séparément.')}</p>
          <Link to="/sagas" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-emerald-200 transition hover:text-emerald-100">
            <ArrowLeft className="h-4 w-4" />
            {t('sagas.backToSagas', 'Retour aux sagas')}
          </Link>
        </div>
      </main>
    </div>
  );
};

export default SagaDetails;
