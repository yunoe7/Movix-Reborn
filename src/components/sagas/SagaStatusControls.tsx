import React from 'react';
import { Ban, BookmarkPlus, CheckCircle2, Heart, PlayCircle, Repeat2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { notifySagaLibraryUpdated, useSagaFavorites, type SagaStatus } from '../../hooks/useSagaProgress';
import useWatchStatus from '../../hooks/useWatchStatus';
import type { SagaMediaItem } from '../../services/sagaDiscoveryService';

const STATUS_ITEMS: Array<{
  id: SagaStatus;
  icon: React.ComponentType<{ className?: string }>;
  key: string;
  fallback: string;
}> = [
  { id: 'planned', icon: BookmarkPlus, key: 'sagas.statusPlanned', fallback: 'À voir' },
  { id: 'in_progress', icon: PlayCircle, key: 'sagas.statusInProgress', fallback: 'En cours' },
  { id: 'completed', icon: CheckCircle2, key: 'sagas.statusCompleted', fallback: 'Vu' },
  { id: 'dropped', icon: Ban, key: 'sagas.statusDropped', fallback: 'Abandonné' },
  { id: 'rewatch', icon: Repeat2, key: 'sagas.statusRewatch', fallback: 'À revoir' },
];

export const SagaStatusControl: React.FC<{
  status: SagaStatus | null;
  explicit: boolean;
  onChange: (status: SagaStatus) => void;
  onClear: () => void;
  compact?: boolean;
}> = ({ status, explicit, onChange, onClear, compact = false }) => {
  const { t } = useTranslation();
  return (
    <div className={compact ? '' : 'mt-6'}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
          {t('sagas.statusLabel', 'Mon suivi de saga')}
        </p>
        {explicit && (
          <button
            type="button"
            onClick={onClear}
            data-testid="saga-status-clear"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/10 px-3 text-[11px] font-semibold text-slate-400 transition hover:border-white/25 hover:text-white"
          >
            <X className="h-3 w-3" />
            {t('sagas.statusClear', 'Suivi automatique')}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('sagas.statusLabel', 'Mon suivi de saga')}>
        {STATUS_ITEMS.map(({ id, icon: Icon, key, fallback }) => {
          const active = status === id;
          return (
            <button
              key={id}
              type="button"
              data-testid="saga-status-option"
              data-status={id}
              aria-pressed={active}
              onClick={() => onChange(id)}
              className={'inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ' + (active ? 'border-emerald-300/50 bg-emerald-300 text-slate-950 shadow' : 'border-white/10 bg-white/[0.035] text-slate-300 hover:border-emerald-300/35 hover:text-white')}
            >
              <Icon className="h-4 w-4" />
              {t(key, fallback)}
            </button>
          );
        })}
      </div>
      {!explicit && status && (
        <p className="mt-2 text-[11px] leading-4 text-slate-500">
          {t('sagas.statusDerived', 'Statut déduit de tes marques sur les œuvres. Choisir un statut le remplace pour cette saga.')}
        </p>
      )}
    </div>
  );
};

export const SagaFavoriteButton: React.FC<{ slug: string; name: string }> = ({ slug, name }) => {
  const { t } = useTranslation();
  const { favorites, toggle } = useSagaFavorites();
  const active = favorites.has(slug);
  return (
    <button
      type="button"
      data-testid="saga-favorite"
      aria-pressed={active}
      aria-label={active ? t('sagas.favoriteRemove', 'Retirer {{name}} des favoris', { name }) : t('sagas.favoriteAdd', 'Ajouter {{name}} aux favoris', { name })}
      onClick={() => toggle(slug)}
      className={'inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ' + (active ? 'border-rose-300/45 bg-rose-300/15 text-rose-100' : 'border-white/10 bg-white/[0.035] text-slate-300 hover:border-rose-300/35 hover:text-white')}
    >
      <Heart className={'h-4 w-4 ' + (active ? 'fill-current' : '')} />
      {active ? t('sagas.favoriteActive', 'Dans tes favoris') : t('sagas.favoriteAddShort', 'Favori')}
    </button>
  );
};

export const SagaWorkStatus: React.FC<{ item: SagaMediaItem }> = ({ item }) => {
  const { t } = useTranslation();
  const { isInWatchlist, isWatched, toggleWatchlist, toggleWatched } = useWatchStatus({
    id: item.id,
    type: item.media_type,
    title: item.title,
    poster_path: item.poster_path || '',
  });
  const onWatchlist = () => { toggleWatchlist(); notifySagaLibraryUpdated(); };
  const onWatched = () => { toggleWatched(); notifySagaLibraryUpdated(); };

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('sagas.workStatusLabel', 'Suivi de cette œuvre')}>
      <button
        type="button"
        data-testid="saga-work-watchlist"
        aria-pressed={isInWatchlist}
        onClick={onWatchlist}
        className={'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition ' + (isInWatchlist ? 'border-emerald-300/45 bg-emerald-300/15 text-emerald-100' : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white')}
      >
        <BookmarkPlus className="h-3.5 w-3.5" />
        {t('sagas.statusPlanned', 'À voir')}
      </button>
      <button
        type="button"
        data-testid="saga-work-watched"
        aria-pressed={isWatched}
        onClick={onWatched}
        className={'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition ' + (isWatched ? 'border-emerald-300/45 bg-emerald-300/15 text-emerald-100' : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white')}
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        {t('sagas.statusCompleted', 'Vu')}
      </button>
    </div>
  );
};
