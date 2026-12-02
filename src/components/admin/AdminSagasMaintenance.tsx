import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Check,
  Clock,
  GalleryHorizontalEnd,
  Gauge,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from '../icons/Icons8';
import {
  fetchSagaMaintenanceSnapshot,
  postSagaMaintenanceDecision,
  type SagaMaintenanceDecision,
} from '../../services/sagaMaintenanceAdminService.ts';
import { useAdminConfirm } from './AdminConfirmProvider';
import {
  buildMaintenanceSummary,
  filterMaintenanceSnapshot,
  type MaintenanceFilters,
  type MaintenanceSnapshot,
  type MaintenanceStatus,
} from '../../services/sagaMaintenanceService.ts';
import { AdminPanel, AdminStateBlock, AdminStatCard } from './AdminUi';

const STATUS_TONE: Record<MaintenanceStatus, string> = {
  confirmed: 'admin-saga-status--confirmed',
  review: 'admin-saga-status--review',
  rejected: 'admin-saga-status--rejected',
};

const asUrl = (source: string): string | null => {
  const match = source.match(/https?:\/\/[^\s)]+/);
  return match ? match[0] : null;
};

const formatDate = (value?: string | null): string => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

// Une même clé TMDB peut exister dans les suggestions et dans les œuvres
// manquantes : l'identité de la décision inclut donc le périmètre pour ne pas
// partager un motif ou un état d'action entre les deux listes.
const noteIdentity = (
  slug: string,
  key: string,
  scope: SagaMaintenanceDecision['scope'],
): string => `${scope}|${slug}|${key}`;

const posterThumb = (
  path: string | null | undefined,
  alt: string,
  size: 'w185' | 'w300' = 'w185',
) => path
  ? <img className="admin-saga-thumb" src={`https://image.tmdb.org/t/p/${size}${path}`} alt={alt} loading="lazy" />
  : <span className="admin-saga-thumb admin-saga-thumb--empty">—</span>;

const AdminSagasMaintenance: React.FC = () => {
  const { t } = useTranslation();
  const { confirm } = useAdminConfirm();
  const [snapshot, setSnapshot] = useState<MaintenanceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<MaintenanceFilters>({
    slug: 'all', mediaType: 'all', priority: 'all', status: 'all',
  });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actionKey, setActionKey] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [activeSubpage, setActiveSubpage] = useState<'overview' | 'suggestions' | 'missing' | 'media' | 'history'>('overview');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchSagaMaintenanceSnapshot();
      setSnapshot(response.snapshot);
    } catch {
      setError(t(
        'admin.sagaMaintenance.unavailable',
        'Aucun rapport disponible. Lancez le contrôle manuel depuis le serveur.',
      ));
      setSnapshot(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => (snapshot ? buildMaintenanceSummary(snapshot) : null), [snapshot]);
  const filtered = useMemo(
    () => (snapshot ? filterMaintenanceSnapshot(snapshot, filters) : null),
    [snapshot, filters],
  );

  const slugs = useMemo(() => {
    if (!snapshot) return [];
    const values = new Set<string>([
      ...snapshot.suggestions.map((item) => item.slug),
      ...snapshot.mediaIssues.map((item) => item.slug),
      ...snapshot.missingWorks.map((item) => item.slug),
    ]);
    return [...values].sort();
  }, [snapshot]);

  const setFilter = (key: keyof MaintenanceFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const pageCount = (total: number) => Math.max(1, Math.ceil(total / pageSize));
  const pageItems = <T,>(items: T[]) => items.slice((page - 1) * pageSize, page * pageSize);
  const pagination = (total: number) => (
    <div className="admin-saga-pagination" data-testid="admin-saga-pagination">
      <span>{t('admin.sagaMaintenance.pageInfo', 'Page {{page}} sur {{pages}} · {{count}} éléments', {
        page, pages: pageCount(total), count: total,
      })}</span>
      <div>
        <button type="button" className="admin-button" disabled={page <= 1}
          onClick={() => setPage((value) => Math.max(1, value - 1))}>
          {t('common.previous', 'Précédent')}
        </button>
        <button type="button" className="admin-button" disabled={page >= pageCount(total)}
          onClick={() => setPage((value) => Math.min(pageCount(total), value + 1))}>
          {t('common.next', 'Suivant')}
        </button>
      </div>
    </div>
  );

  const decide = async (
    item: { key: string; slug: string; title: string },
    status: SagaMaintenanceDecision['status'],
    scope: SagaMaintenanceDecision['scope'],
  ) => {
    const identity = noteIdentity(item.slug, item.key, scope);
    const confirmed = await confirm({
      title: status === 'confirmed'
        ? t('admin.sagaMaintenance.confirmTitle', 'Confirmer cette piste')
        : status === 'rejected'
          ? t('admin.sagaMaintenance.rejectTitle', 'Rejeter cette piste')
          : t('admin.sagaMaintenance.keepTitle', 'Conserver en attente'),
      message: t(
        'admin.sagaMaintenance.decisionMessage',
        '{{title}} ({{key}}) : la décision sera ajoutée à l’historique protégé. Le catalogue public ne sera pas modifié automatiquement.',
        { title: item.title, key: item.key },
      ),
      confirmLabel: status === 'rejected'
        ? t('admin.sagaMaintenance.reject', 'Rejeter')
        : t('admin.sagaMaintenance.saveDecision', 'Enregistrer'),
      destructive: status === 'rejected',
    });
    if (!confirmed) return;
    setActionKey(identity);
    setActionNotice(null);
    const note = notes[identity]?.trim();
    try {
      const response = await postSagaMaintenanceDecision({
        key: item.key,
        slug: item.slug,
        status,
        scope,
        ...(note ? { note } : {}),
      });
      setSnapshot(response.snapshot);
      setActionNotice({
        tone: 'success',
        message: t(
          'admin.sagaMaintenance.decisionSaved',
          'Décision enregistrée dans l’historique. Aucune publication automatique.',
        ),
      });
    } catch {
      setActionNotice({
        tone: 'error',
        message: t(
          'admin.sagaMaintenance.decisionFailed',
          'Enregistrement refusé par la Main API. Vérifiez les droits administrateur.',
        ),
      });
    } finally {
      setActionKey(null);
    }
  };

  if (loading) {
    return (
      <div data-testid="admin-saga-maintenance-loading">
        <AdminStateBlock
          tone="loading"
          title={t('admin.sagaMaintenance.loading', 'Chargement du rapport Sagas…')}
          description={t('admin.sagaMaintenance.loadingDesc', 'Lecture du dernier rapport protégé par la Main API.')}
        />
      </div>
    );
  }

  if (error || !snapshot || !summary || !filtered) {
    return (
      <div data-testid="admin-saga-maintenance-error">
        <AdminStateBlock
          tone="error"
          title={t('admin.sagaMaintenance.errorTitle', 'Rapport indisponible')}
          description={error || undefined}
          action={(
            <button type="button" className="admin-button" onClick={() => void load()}>
              {t('admin.sagaMaintenance.retry', 'Réessayer')}
            </button>
          )}
        />
      </div>
    );
  }

  return (
    <div className="admin-saga-maintenance space-y-5" data-testid="admin-saga-maintenance">
      <AdminPanel
        eyebrow={t('admin.sagaMaintenance.eyebrow', 'Qualité du catalogue')}
        title={t('admin.sagaMaintenance.title', 'Saga Universe — maintenance intelligente')}
        description={t(
          'admin.sagaMaintenance.desc',
          'Suggestions et anomalies uniquement : aucune modification du catalogue public sans validation explicite.',
        )}
        action={(
          <div className="flex flex-wrap gap-2">
            <a
              className="admin-button"
              data-testid="admin-saga-run-workflow"
              href="https://github.com/yunoe7/Movix-Reborn/actions/workflows/saga-maintenance.yml"
              target="_blank"
              rel="noreferrer"
            >
              <Sparkles className="mr-2 inline h-4 w-4" aria-hidden="true" />
              {t('admin.sagaMaintenance.runNow', 'Lancer une analyse')}
            </a>
            <button
              type="button"
              className="admin-button"
              data-testid="admin-saga-refresh"
              onClick={() => void load()}
            >
              <RefreshCw className="mr-2 inline h-4 w-4" aria-hidden="true" />
              {t('admin.sagaMaintenance.refresh', 'Relire le rapport')}
            </button>
          </div>
        )}
      >
        <div className="admin-saga-stats">
          <AdminStatCard
            label={t('admin.sagaMaintenance.sagas', 'Sagas')}
            value={String(summary.totalSagas)}
            icon={Sparkles}
            testId="admin-saga-stat-sagas"
          />
          <AdminStatCard
            label={t('admin.sagaMaintenance.works', 'Œuvres')}
            value={String(summary.totalWorks)}
            icon={GalleryHorizontalEnd}
            testId="admin-saga-stat-works"
          />
          <AdminStatCard
            label={t('admin.sagaMaintenance.confirmed', 'Confirmées')}
            value={String(summary.confirmed)}
            icon={ShieldCheck}
            testId="admin-saga-stat-confirmed"
          />
          <AdminStatCard
            label={t('admin.sagaMaintenance.review', 'À vérifier')}
            value={String(summary.review)}
            icon={Clock}
            testId="admin-saga-stat-review"
          />
          <AdminStatCard
            label={t('admin.sagaMaintenance.rejected', 'Rejetées')}
            value={String(summary.rejected)}
            icon={AlertTriangle}
            testId="admin-saga-stat-rejected"
          />
          <AdminStatCard
            label={t('admin.sagaMaintenance.missing', 'Manquantes')}
            value={String(summary.missing)}
            icon={Gauge}
            testId="admin-saga-stat-missing"
          />
        </div>
        <p className="admin-panel-description" data-testid="admin-saga-last-check">
          {t('admin.sagaMaintenance.lastCheck', 'Dernière vérification : {{date}}', { date: formatDate(summary.lastCheckedAt) })}
        </p>
        <p className="admin-panel-description" data-testid="admin-saga-schedule">
          {t('admin.sagaMaintenance.schedule', 'Analyse automatique chaque lundi à 03:15 UTC. Le lancement manuel se fait dans le workflow GitHub (« Run workflow »). Le dépôt doit disposer du secret TMDB_API_KEY.')}
        </p>
        {actionNotice && (
          <p
            className={`admin-saga-notice admin-saga-notice--${actionNotice.tone}`}
            data-testid="admin-saga-action-notice"
            role="status"
          >
            {actionNotice.message}
          </p>
        )}
      </AdminPanel>

      <nav className="admin-saga-subnav" aria-label={t('admin.sagaMaintenance.subnav', 'Pages de maintenance')} data-testid="admin-saga-subpages">
        {([
          ['overview', t('admin.sagaMaintenance.tabOverview', 'Vue d’ensemble')],
          ['suggestions', t('admin.sagaMaintenance.tabSuggestions', 'Suggestions'), filtered.suggestions.length],
          ['missing', t('admin.sagaMaintenance.tabMissing', 'Œuvres manquantes'), filtered.missingWorks.length],
          ['media', t('admin.sagaMaintenance.tabMedia', 'Médias'), filtered.mediaIssues.length],
          ['history', t('admin.sagaMaintenance.tabHistory', 'Historique'), snapshot.history.length],
        ] as Array<[typeof activeSubpage, string, number?]>).map(([id, label, count]) => (
          <button key={id} type="button" aria-current={activeSubpage === id ? 'page' : undefined}
            className={`admin-saga-subnav-item ${activeSubpage === id ? 'is-active' : ''}`}
            onClick={() => { setActiveSubpage(id); setPage(1); }}>
            <span>{label}</span>{count !== undefined && <span className="admin-saga-subnav-count">{count}</span>}
          </button>
        ))}
      </nav>

      {activeSubpage === 'overview' && <AdminPanel
        title={t('admin.sagaMaintenance.filtersTitle', 'Filtres')}
        description={t('admin.sagaMaintenance.filtersDesc', 'Les filtres s’appliquent aux suggestions, anomalies et œuvres manquantes.')}
      >
        <div className="admin-saga-filters">
          <label>
            <span>{t('admin.sagaMaintenance.saga', 'Saga')}</span>
            <select data-testid="admin-saga-filter-saga" value={filters.slug} onChange={(event) => setFilter('slug', event.target.value)}>
              <option value="all">{t('admin.sagaMaintenance.allSagas', 'Toutes les sagas')}</option>
              {slugs.map((slug) => <option key={slug} value={slug}>{slug}</option>)}
            </select>
          </label>
          <label>
            <span>{t('admin.sagaMaintenance.mediaType', 'Type de média')}</span>
            <select data-testid="admin-saga-filter-media" value={filters.mediaType} onChange={(event) => setFilter('mediaType', event.target.value)}>
              <option value="all">{t('admin.sagaMaintenance.all', 'Tous')}</option>
              <option value="movie">Movie</option>
              <option value="tv">TV</option>
            </select>
          </label>
          <label>
            <span>{t('admin.sagaMaintenance.priority', 'Priorité')}</span>
            <select data-testid="admin-saga-filter-priority" value={filters.priority} onChange={(event) => setFilter('priority', event.target.value)}>
              <option value="all">{t('admin.sagaMaintenance.all', 'Tous')}</option>
              <option value="high">{t('admin.sagaMaintenance.high', 'Haute')}</option>
              <option value="medium">{t('admin.sagaMaintenance.medium', 'Moyenne')}</option>
              <option value="low">{t('admin.sagaMaintenance.low', 'Basse')}</option>
            </select>
          </label>
          <label>
            <span>{t('admin.sagaMaintenance.status', 'Statut')}</span>
            <select data-testid="admin-saga-filter-status" value={filters.status} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="all">{t('admin.sagaMaintenance.all', 'Tous')}</option>
              <option value="confirmed">{t('admin.sagaMaintenance.confirmed', 'Confirmées')}</option>
              <option value="review">{t('admin.sagaMaintenance.review', 'À vérifier')}</option>
              <option value="rejected">{t('admin.sagaMaintenance.rejected', 'Rejetées')}</option>
            </select>
          </label>
        </div>
      </AdminPanel>}

      {activeSubpage === 'suggestions' && <AdminPanel
        title={t('admin.sagaMaintenance.suggestionsTitle', 'Suggestions vérifiables')}
        description={t('admin.sagaMaintenance.suggestionsDesc', 'Chaque suggestion garde sa source, sa confiance et sa date de contrôle.')}
      >
        {filtered.suggestions.length === 0 ? (
          <AdminStateBlock tone="empty" title={t('admin.sagaMaintenance.noSuggestion', 'Aucune suggestion pour ces filtres')} />
        ) : (
          <div className="admin-saga-table-wrap" data-testid="admin-saga-suggestions">
            <table className="admin-saga-table">
              <thead>
                <tr>
                  <th>{t('admin.sagaMaintenance.titleColumn', 'Titre')}</th>
                  <th>{t('admin.sagaMaintenance.preview', 'Aperçu')}</th>
                  <th>{t('admin.sagaMaintenance.identity', 'Identité TMDB')}</th>
                  <th>{t('admin.sagaMaintenance.saga', 'Saga')}</th>
                  <th>{t('admin.sagaMaintenance.reason', 'Motif')}</th>
                  <th>{t('admin.sagaMaintenance.source', 'Source')}</th>
                  <th>{t('admin.sagaMaintenance.confidence', 'Confiance')}</th>
                  <th>{t('admin.sagaMaintenance.status', 'Statut')}</th>
                  <th>{t('admin.sagaMaintenance.checkedAt', 'Vérifié le')}</th>
                  <th>{t('admin.sagaMaintenance.actions', 'Décisions')}</th>
                </tr>
              </thead>
              <tbody>
                {pageItems(filtered.suggestions).map((item) => (
                  <tr key={`${item.slug}-${item.key}`} data-testid="admin-saga-suggestion">
                    <td>{item.title}</td>
                    <td>{posterThumb(item.posterPath, `${item.title} — affiche`)}</td>
                    <td><code>{item.key}</code></td>
                    <td>{item.slug}</td>
                    <td>{item.reason}</td>
                    <td>
                      {asUrl(item.source)
                        ? <a href={asUrl(item.source)!} target="_blank" rel="noreferrer">Source externe</a>
                        : item.source}
                    </td>
                    <td>{Math.round(item.confidence * 100)} %</td>
                    <td>
                      <span className={`admin-saga-status ${STATUS_TONE[item.status]}`} data-status={item.status}>
                        {item.status === 'confirmed' ? t('admin.sagaMaintenance.confirmed', 'Confirmées')
                          : item.status === 'review' ? t('admin.sagaMaintenance.review', 'À vérifier')
                            : t('admin.sagaMaintenance.rejected', 'Rejetées')}
                      </span>
                    </td>
                    <td>{formatDate(item.lastCheckedAt)}</td>
                    <td>
                      <div className="admin-saga-actions">
                        <input
                          className="admin-saga-note"
                          data-testid="admin-saga-decision-note"
                          aria-label={t('admin.sagaMaintenance.noteLabel', 'Motif de la décision')}
                          placeholder={t('admin.sagaMaintenance.notePlaceholder', 'Motif (facultatif)')}
                          value={notes[noteIdentity(item.slug, item.key, 'suggestions')] || ''}
                          onChange={(event) => setNotes((current) => ({
                            ...current,
                            [noteIdentity(item.slug, item.key, 'suggestions')]: event.target.value.slice(0, 500),
                          }))}
                        />
                        <div className="admin-saga-action-buttons">
                          <button
                            type="button"
                            className="admin-saga-action admin-saga-action--confirm"
                            data-testid="admin-saga-decision-confirm"
                            disabled={actionKey === noteIdentity(item.slug, item.key, 'suggestions')}
                            onClick={() => void decide(item, 'confirmed', 'suggestions')}
                          >
                            <Check className="mr-1 inline h-4 w-4" aria-hidden="true" />
                            {t('admin.sagaMaintenance.confirmAction', 'Confirmer')}
                          </button>
                          <button
                            type="button"
                            className="admin-saga-action admin-saga-action--reject"
                            data-testid="admin-saga-decision-reject"
                            disabled={actionKey === noteIdentity(item.slug, item.key, 'suggestions')}
                            onClick={() => void decide(item, 'rejected', 'suggestions')}
                          >
                            <X className="mr-1 inline h-4 w-4" aria-hidden="true" />
                            {t('admin.sagaMaintenance.reject', 'Rejeter')}
                          </button>
                          <button
                            type="button"
                            className="admin-saga-action"
                            data-testid="admin-saga-decision-review"
                            disabled={actionKey === noteIdentity(item.slug, item.key, 'suggestions')}
                            onClick={() => void decide(item, 'review', 'suggestions')}
                          >
                            {t('admin.sagaMaintenance.keepReview', 'Attente')}
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {filtered.suggestions.length > pageSize && pagination(filtered.suggestions.length)}
      </AdminPanel>}

      {activeSubpage === 'missing' && <AdminPanel title={t('admin.sagaMaintenance.missingTitle', 'Œuvres potentiellement manquantes')}>
        <AdminPanel title={t('admin.sagaMaintenance.missingTitle', 'Œuvres potentiellement manquantes')}>
          {filtered.missingWorks.length === 0 ? (
            <AdminStateBlock tone="empty" title={t('admin.sagaMaintenance.noMissing', 'Aucune œuvre manquante détectée')} />
          ) : (
            <ul className="admin-saga-list" data-testid="admin-saga-missing">
              {pageItems(filtered.missingWorks).map((item) => (
                <li key={`${item.slug}-${item.key}`} data-testid="admin-saga-missing">
                  <div>
                    <strong>{item.title}</strong> <code>{item.key}</code>
                    <span>{item.slug} — {item.reason}</span>
                    <span>{formatDate(item.lastCheckedAt)}</span>
                    <span className={`admin-saga-status ${STATUS_TONE[item.status]}`} data-status={item.status}>
                      {item.status === 'confirmed' ? t('admin.sagaMaintenance.confirmed', 'Confirmées')
                        : item.status === 'review' ? t('admin.sagaMaintenance.review', 'À vérifier')
                          : t('admin.sagaMaintenance.rejected', 'Rejetées')}
                    </span>
                  </div>
                  <div className="admin-saga-actions">
                    <input
                      className="admin-saga-note"
                      data-testid="admin-saga-missing-note"
                      aria-label={t('admin.sagaMaintenance.noteLabel', 'Motif de la décision')}
                      placeholder={t('admin.sagaMaintenance.notePlaceholder', 'Motif (facultatif)')}
                      value={notes[noteIdentity(item.slug, item.key, 'missingWorks')] || ''}
                      onChange={(event) => setNotes((current) => ({
                        ...current,
                        [noteIdentity(item.slug, item.key, 'missingWorks')]: event.target.value.slice(0, 500),
                      }))}
                    />
                    <div className="admin-saga-action-buttons">
                      <button
                        type="button"
                        className="admin-saga-action admin-saga-action--confirm"
                        data-testid="admin-saga-missing-confirm"
                        disabled={actionKey === noteIdentity(item.slug, item.key, 'missingWorks')}
                        onClick={() => void decide(item, 'confirmed', 'missingWorks')}
                      >
                        <Check className="mr-1 inline h-4 w-4" aria-hidden="true" />
                        {t('admin.sagaMaintenance.confirmAction', 'Confirmer')}
                      </button>
                      <button
                        type="button"
                        className="admin-saga-action admin-saga-action--reject"
                        data-testid="admin-saga-missing-reject"
                        disabled={actionKey === noteIdentity(item.slug, item.key, 'missingWorks')}
                        onClick={() => void decide(item, 'rejected', 'missingWorks')}
                      >
                        <X className="mr-1 inline h-4 w-4" aria-hidden="true" />
                        {t('admin.sagaMaintenance.reject', 'Rejeter')}
                      </button>
                      <button
                        type="button"
                        className="admin-saga-action"
                        data-testid="admin-saga-missing-review"
                        disabled={actionKey === noteIdentity(item.slug, item.key, 'missingWorks')}
                        onClick={() => void decide(item, 'review', 'missingWorks')}
                      >
                        {t('admin.sagaMaintenance.keepReview', 'Attente')}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {filtered.missingWorks.length > pageSize && pagination(filtered.missingWorks.length)}
        </AdminPanel>}

      {activeSubpage === 'media' && <AdminPanel title={t('admin.sagaMaintenance.mediaTitle', 'Contrôle des affiches et logos')}>
          {filtered.mediaIssues.length === 0 ? (
            <AdminStateBlock tone="success" title={t('admin.sagaMaintenance.noMediaIssue', 'Aucune anomalie média détectée')} />
          ) : (
            <ul className="admin-saga-list" data-testid="admin-saga-media-issues">
              {pageItems(filtered.mediaIssues).map((issue, index) => (
                <li key={`${issue.slug}-${issue.key}-${issue.kind}-${index}`} data-kind={issue.kind}>
                  {posterThumb(issue.assetPath, `${issue.kind} — aperçu`, issue.kind === 'logo-missing' ? 'w300' : 'w185')}
                  <div>
                    <strong>{issue.kind}</strong> <code>{issue.key}</code>
                    <span>{issue.slug} — {issue.message}</span>
                    <span>{issue.severity}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {filtered.mediaIssues.length > pageSize && pagination(filtered.mediaIssues.length)}
        </AdminPanel>}

      {activeSubpage === 'history' && <AdminPanel title={t('admin.sagaMaintenance.historyTitle', 'Historique des anomalies')}>
        <ul className="admin-saga-list" data-testid="admin-saga-history">
          {pageItems(snapshot.history.slice().reverse()).map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <strong>{formatDate(entry.at)}</strong>
              <span>{entry.slug || 'global'} — {entry.message}</span>
            </li>
          ))}
        </ul>
        {snapshot.history.length > pageSize && pagination(snapshot.history.length)}
      </AdminPanel>}
    </div>
  );
};

export default React.memo(AdminSagasMaintenance);
