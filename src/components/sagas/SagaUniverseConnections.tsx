import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Clapperboard, Network, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getSagaRelated, getSagaWorkMeta, VERIFIED_SAGA_DEFINITIONS,
  type SagaCredit, type SagaGroup, type SagaMediaItem,
} from '../../services/sagaDiscoveryService';

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/';
const imageUrl = (path: string | null | undefined, size = 'w185') =>
  path ? TMDB_IMAGE + size + path : undefined;

type Props = {
  group: SagaGroup;
  groups: SagaGroup[];
  items: SagaMediaItem[];
  credits: SagaCredit[];
};

const SagaUniverseConnections: React.FC<Props> = ({ group, groups, items, credits }) => {
  const { t } = useTranslation();

  const related = useMemo(() => {
    const bySlug = new Map(groups.map((item) => [item.slug, item]));
    const curatedNames = new Map(VERIFIED_SAGA_DEFINITIONS.map((definition) => [definition.slug, definition.officialName]));
    return getSagaRelated(group.slug).map((relation) => ({
      slug: relation.slug,
      reason: relation.reason,
      name: bySlug.get(relation.slug)?.name || curatedNames.get(relation.slug) || relation.slug,
    }));
  }, [group.slug, groups]);

  const continuities = useMemo(() => {
    const buckets = new Map<string, number>();
    items.forEach((item) => {
      const meta = getSagaWorkMeta(item.media_type, item.id);
      if (!meta?.continuity) return;
      buckets.set(meta.continuity, (buckets.get(meta.continuity) || 0) + 1);
    });
    return Array.from(buckets.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items]);

  const cast = credits.filter((credit) => credit.group === 'cast').slice(0, 6);
  const crew = credits.filter((credit) => credit.group === 'crew').slice(0, 4);

  return (
    <section data-testid="saga-connections" className="mb-12">
      <div className="mb-5">
        <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">{t('sagas.connectionsTitle', 'Personnages, univers et connexions')}</h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400 sm:text-sm">
          {t('sagas.connectionsDesc', 'Les liens affichés reposent sur des appartenances et des crédits vérifiés. Aucune connexion n’est déduite d’un simple genre ou d’un acteur partagé.')}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-emerald-300" />
            {t('sagas.creditsTitle', 'Distribution & création')}
          </div>
          {credits.length > 0 ? (
            <div className="space-y-3">
              {[...crew, ...cast].map((credit) => (
                <div key={credit.group + '-' + credit.id} className="flex items-center gap-3">
                  <div className="h-10 w-10 flex-none overflow-hidden rounded-full border border-white/10 bg-white/5">
                    {credit.profilePath ? (
                      <img src={imageUrl(credit.profilePath)} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-500">?</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{credit.name}</p>
                    <p className="truncate text-[11px] text-slate-400">{credit.role || (credit.group === 'cast' ? t('sagas.cast', 'Interprète') : t('sagas.crew', 'Équipe'))}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-5 text-slate-400">{t('sagas.noCredits', 'Aucun crédit vérifié disponible pour cette saga.')}</p>
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
            <Clapperboard className="h-4 w-4 text-emerald-300" />
            {t('sagas.periodsTitle', 'Générations & continuités')}
          </div>
          {continuities.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {continuities.map(([label, count]) => (
                <span key={label} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[11px] font-semibold text-slate-300">
                  {label}
                  <span className="rounded-full bg-emerald-300/15 px-1.5 text-[10px] text-emerald-200">{count}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-5 text-slate-400">{t('sagas.noPeriods', 'Aucune continuité vérifiée n’est renseignée pour cette saga.')}</p>
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
            <Network className="h-4 w-4 text-emerald-300" />
            {t('sagas.relatedUniverses', 'Univers liés')}
          </div>
          {related.length > 0 ? (
            <div className="space-y-3">
              {related.map((relation) => (
                <Link
                  key={relation.slug}
                  to={'/sagas/' + relation.slug}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-black/20 p-3 transition hover:border-emerald-300/30 hover:bg-emerald-300/[0.06]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white group-hover:text-emerald-100">{relation.name}</p>
                    <p className="mt-1 text-[11px] leading-4 text-slate-400">{relation.reason}</p>
                  </div>
                  <ArrowUpRight className="mt-0.5 h-4 w-4 flex-none text-slate-500 transition group-hover:text-emerald-200" />
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-5 text-slate-400">{t('sagas.noRelated', 'Aucune connexion vérifiée avec un autre univers.')}</p>
          )}
        </div>
      </div>
    </section>
  );
};

export default React.memo(SagaUniverseConnections);
