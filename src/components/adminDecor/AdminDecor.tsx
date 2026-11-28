import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Palette,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
} from '../icons/Icons8';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Skeleton } from '../ui/Skeleton';
import { AdminPanel, AdminServiceRow, AdminStateBlock, AdminStatCard } from '../admin/AdminUi';
import { useAdminConfirm } from '../admin/AdminConfirmProvider';
import { SettingsField, SettingsSection, ToggleRow } from '../adminVipDonations/SettingsUi';
import {
  SEASONAL_THEME_CATALOG,
  SEASONAL_THEME_CAPABILITIES,
  SEASONAL_THEME_EFFECTS,
  SEASONAL_THEME_FONTS,
  SEASONAL_THEME_PLATFORMS,
  SEASONAL_THEME_TYPOGRAPHY_CATEGORIES,
  SeasonalThemeApiError,
  disableSeasonalThemeDecoration,
  getAdminSeasonalThemeConfig,
  getSeasonalThemeAudit,
  getSeasonalThemeHistory,
  getSeasonalThemeStatus,
  invalidateSeasonalThemeCache,
  publishSeasonalThemeConfig,
  setSeasonalThemeEmergency,
  type SeasonalThemeApiErrorCode,
  type SeasonalThemeAuditEntry,
  type SeasonalThemeCapability,
  type SeasonalThemeCatalogDecoration,
  type SeasonalThemeConfig,
  type SeasonalThemeDecoration,
  type SeasonalThemeFamily,
  type SeasonalThemeFlagMap,
  type SeasonalThemeHistoryEntry,
  type SeasonalThemePlatform,
  type SeasonalThemeStatus,
  type SeasonalThemeTypographySetting,
} from '../../services/seasonalThemeAdminService';
import {
  buildSeasonalThemePatch,
  buildSeasonalThemePreview,
  cloneSeasonalThemeConfig,
  mergeSeasonalThemeRemote,
  sameSeasonalThemeConfig,
  summarizeSeasonalThemeConfig,
  validateSeasonalThemeDraft,
} from './seasonalThemeForm';
import { SeasonalTypographySample } from './SeasonalTypographySample';
import { resolveDraftTypography } from '../../seasonalThemeGraphics/typography/draftPreview';
import './adminDecor.css';

type TabId = 'dashboard' | 'themes' | 'schedule' | 'publish' | 'history' | 'preview';
type BusyAction = 'publish' | 'emergency' | 'disable' | 'invalidate' | null;

interface Label { key: string; fallback: string }

const THEME_NAMES: Record<string, string> = { 'halloween-2026': 'Halloween', 'christmas-2026': 'Noël' };
const DECORATION_NAMES: Record<string, string> = {
  'halloween.screenDecor': 'Décorations dans les coins de l’écran',
  'halloween.background': 'Arrière-plan Halloween',
  'halloween.background.fog': 'Brume mystérieuse',
  'halloween.components': 'Éléments décoratifs sur les pages',
  'halloween.lights': 'Lumières d’ambiance',
  'halloween.lights.candles': 'Lueurs de bougies',
  'halloween.particles': 'Éléments flottants',
  'halloween.typography': 'Polices et titres Halloween',
  'christmas.screenDecor': 'Décorations dans les coins de l’écran',
  'christmas.background': 'Arrière-plan de Noël',
  'christmas.background.snow': 'Neige animée',
  'christmas.components': 'Éléments décoratifs sur les pages',
  'christmas.lights': 'Lumières festives',
  'christmas.particles': 'Flocons et éléments flottants',
  'christmas.typography': 'Polices et titres de Noël',
};
function themeName(id: string): string { return THEME_NAMES[id] || id; }
function decorationName(id: string): string { return DECORATION_NAMES[id] || id; }

const TAB_LABELS: Record<TabId, Label> = {
  dashboard: { key: 'admin.decor.tab.dashboard', fallback: 'Tableau de bord' },
  themes: { key: 'admin.decor.tab.themes', fallback: 'Thèmes & décorations' },
  schedule: { key: 'admin.decor.tab.schedule', fallback: 'Programmation' },
  publish: { key: 'admin.decor.tab.publish', fallback: 'Publication' },
  history: { key: 'admin.decor.tab.history', fallback: 'Historique & audit' },
  preview: { key: 'admin.decor.tab.preview', fallback: 'Aperçu' },
};
const TAB_IDS: TabId[] = ['dashboard', 'themes', 'schedule', 'publish', 'history', 'preview'];

const FAMILY_LABELS: Record<SeasonalThemeFamily, Label> = {
  screenDecor: { key: 'admin.decor.family.screenDecor', fallback: 'Décor d’écran' },
  background: { key: 'admin.decor.family.background', fallback: 'Arrière-plan' },
  components: { key: 'admin.decor.family.components', fallback: 'Composants' },
  lights: { key: 'admin.decor.family.lights', fallback: 'Lumières' },
  particles: { key: 'admin.decor.family.particles', fallback: 'Particules' },
  typography: { key: 'admin.decor.family.typography', fallback: 'Typographie' },
};
const PLATFORM_LABELS: Record<SeasonalThemePlatform, Label> = {
  mobile: { key: 'admin.decor.platform.mobile', fallback: 'Mobile' },
  desktop: { key: 'admin.decor.platform.desktop', fallback: 'Ordinateur' },
  tablet: { key: 'admin.decor.platform.tablet', fallback: 'Tablette' },
  tv: { key: 'admin.decor.platform.tv', fallback: 'TV' },
};
const CAPABILITY_LABELS: Record<SeasonalThemeCapability, Label> = {
  lightMode: { key: 'admin.decor.capability.lightMode', fallback: 'Mode clair' },
  reducedMotion: { key: 'admin.decor.capability.reducedMotion', fallback: 'Mouvement réduit' },
  tvStaticEffects: { key: 'admin.decor.capability.tvStaticEffects', fallback: 'Effets statiques TV' },
};
const CATEGORY_LABELS = {
  pageTitle: { key: 'admin.decor.category.pageTitle', fallback: 'Titre de page' },
  sectionTitle: { key: 'admin.decor.category.sectionTitle', fallback: 'Titre de section' },
  categoryTitle: { key: 'admin.decor.category.categoryTitle', fallback: 'Titre de catégorie' },
};
const EFFECT_LABELS = {
  none: { key: 'admin.decor.effect.none', fallback: 'Aucun' },
  glow: { key: 'admin.decor.effect.glow', fallback: 'Halo' },
  frost: { key: 'admin.decor.effect.frost', fallback: 'Givre' },
};

const FALLBACK_TIMEZONES = ['UTC', 'Europe/Paris', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'Australia/Sydney'];
const PAGE_SIZE = 5;

function dateLabel(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function makeDecoration(entry: SeasonalThemeCatalogDecoration): SeasonalThemeDecoration {
  return {
    id: entry.id,
    family: entry.family,
    enabled: false,
    priority: entry.priority,
    conflictsWith: [...entry.conflictsWith],
    requires: [...entry.requires],
    platforms: Object.fromEntries(SEASONAL_THEME_PLATFORMS.map((platform) => [platform, entry.allowedPlatforms.includes(platform)])),
    capabilities: Object.fromEntries(SEASONAL_THEME_CAPABILITIES.map((capability) => [capability, entry.allowedCapabilities.includes(capability)])),
    options: {},
    typography: entry.family === 'typography'
      ? Object.fromEntries(SEASONAL_THEME_TYPOGRAPHY_CATEGORIES.map((category) => [category, {
        enabled: true,
        fontKey: 'inter',
        weight: 400,
        effect: 'none',
      }]))
      : {},
  };
}

function allFlags(keys: readonly string[]): SeasonalThemeFlagMap {
  return Object.fromEntries(keys.map((key) => [key, true]));
}

function FlagCheckboxes({
  id,
  label,
  values,
  allowed,
  labels,
  onChange,
}: {
  id: string;
  label: string;
  values: SeasonalThemeFlagMap;
  allowed: readonly string[];
  labels: Record<string, Label>;
  onChange: (next: SeasonalThemeFlagMap) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="admin-decor-fieldset">
      <legend>{label}</legend>
      <div className="admin-decor-chips">
        {allowed.map((key) => {
          const item = labels[key] || { key: '', fallback: key };
          return (
            <label key={key} className="admin-decor-chip" htmlFor={`${id}-${key}`}>
              <input
                id={`${id}-${key}`}
                type="checkbox"
                checked={values[key] === true}
                onChange={(event) => onChange({ ...values, [key]: event.target.checked })}
              />
              <span>{t(item.key, item.fallback)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function catalogOptionLabel(value: string, language = 'fr'): string {
  const parts = value.split('.');
  const english = language.toLowerCase().startsWith('en');
  const theme = parts[0] === 'halloween' ? 'Halloween' : parts[0] === 'christmas' ? (english ? 'Christmas' : 'Noël') : parts[0];
  const names: Record<string, string> = english ? {
    screenDecor: 'Screen decoration', background: 'Background', fog: 'Fog', snow: 'Snow',
    components: 'Interface elements', lights: 'Lights', candles: 'Candles',
    particles: 'Particles', typography: 'Title style',
  } : {
    screenDecor: 'Habillage de l’écran', background: 'Arrière-plan', fog: 'Brume', snow: 'Neige',
    components: 'Éléments de l’interface', lights: 'Lumières', candles: 'Bougies',
    particles: 'Particules', typography: 'Style des titres',
  };
  return `${theme} · ${names[parts.slice(1).join('.')] || names[parts[1]] || parts.slice(1).join(' · ')}`;
}

function IdListCheckboxes({
  id,
  label,
  values,
  options,
  onChange,
}: {
  id: string;
  label: string;
  values: string[];
  options: string[];
  onChange: (next: string[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const toggle = (value: string) => onChange(
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value],
  );
  return (
    <fieldset className="admin-decor-fieldset admin-decor-choice-field">
      <legend>{label}</legend>
      <div className="admin-decor-choice-summary">
        <span>{t('admin.decor.choice.selected', { count: values.length, defaultValue: '{{count}} sélectionné(s)' })}</span>
        {values.length > 0 && <span className="admin-decor-choice-current">{values.slice(0, 2).map((value) => catalogOptionLabel(value, i18n.language)).join(' · ')}{values.length > 2 ? '…' : ''}</span>}
      </div>
      <details className="admin-decor-choice-options">
        <summary>{t('admin.decor.choice.edit', 'Choisir les éléments')}</summary>
        <div className="admin-decor-chips">
          {options.length === 0 && <span className="admin-decor-muted">—</span>}
          {options.map((option) => (
            <label key={option} className="admin-decor-chip" htmlFor={`${id}-${option}`}>
              <input
                id={`${id}-${option}`}
                type="checkbox"
                checked={values.includes(option)}
                onChange={() => toggle(option)}
              />
              <span>{t('admin.decor.catalogOption.' + option, catalogOptionLabel(option, i18n.language))}</span>
            </label>
          ))}
        </div>
      </details>
    </fieldset>
  );
}

function TypographyEditor({
  decoration,
  onChange,
}: {
  decoration: SeasonalThemeDecoration;
  onChange: (next: Record<string, SeasonalThemeTypographySetting>) => void;
}) {
  const { t } = useTranslation();
  const update = (category: string, patch: Partial<SeasonalThemeTypographySetting>) => {
    const current = decoration.typography[category] || { enabled: false, fontKey: 'inter', weight: 400, effect: 'none' };
    onChange({ ...decoration.typography, [category]: { ...current, ...patch } });
  };

  return (
    <div className="admin-decor-typography">
      {SEASONAL_THEME_TYPOGRAPHY_CATEGORIES.map((category) => {
        const setting = decoration.typography[category] || { enabled: false, fontKey: 'inter', weight: 400, effect: 'none' };
        const font = SEASONAL_THEME_FONTS.find((item) => item.key === setting.fontKey) || SEASONAL_THEME_FONTS[0];
        const categoryMeta = CATEGORY_LABELS[category];
        return (
          <div key={category} className="admin-decor-typography-row">
            <SettingsField
              id={`typo-${decoration.id}-${category}-font`}
              label={t(categoryMeta.key, categoryMeta.fallback)}
            >
              <select
                id={`typo-${decoration.id}-${category}-font`}
                className="admin-decor-control"
                value={setting.fontKey}
                onChange={(event) => {
                  const nextFont = SEASONAL_THEME_FONTS.find((item) => item.key === event.target.value) || font;
                  update(category, { fontKey: nextFont.key, weight: nextFont.weights[0] });
                }}
                aria-label={t(categoryMeta.key, categoryMeta.fallback)}
              >
                {SEASONAL_THEME_FONTS.map((item) => (
                  <option key={item.key} value={item.key}>{item.family}</option>
                ))}
              </select>
            </SettingsField>
            <SettingsField
              id={`typo-${decoration.id}-${category}-weight`}
              label={t('admin.decor.field.weight', 'Graisse')}
            >
              <select
                id={`typo-${decoration.id}-${category}-weight`}
                className="admin-decor-control"
                value={String(setting.weight)}
                onChange={(event) => update(category, { weight: Number(event.target.value) })}
                aria-label={t('admin.decor.field.weight', 'Graisse')}
              >
                {font.weights.map((weight) => <option key={weight} value={weight}>{weight}</option>)}
              </select>
            </SettingsField>
            <SettingsField
              id={`typo-${decoration.id}-${category}-effect`}
              label={t('admin.decor.field.effect', 'Effet')}
              hint={category === 'categoryTitle'
                ? t('admin.decor.field.categoryEffectHint', 'categoryTitle accepte uniquement « aucun ».')
                : undefined}
            >
              <select
                id={`typo-${decoration.id}-${category}-effect`}
                className="admin-decor-control"
                value={setting.effect}
                disabled={category === 'categoryTitle'}
                onChange={(event) => update(category, {
                  effect: category === 'categoryTitle' ? 'none' : event.target.value,
                })}
                aria-label={t('admin.decor.field.effect', 'Effet')}
              >
                {SEASONAL_THEME_EFFECTS.map((effect) => {
                  const meta = EFFECT_LABELS[effect];
                  return <option key={effect} value={effect}>{t(meta.key, meta.fallback)}</option>;
                })}
              </select>
            </SettingsField>
            <div className="admin-decor-typography-enabled">
              <ToggleRow
                id={`typo-${decoration.id}-${category}-enabled`}
                label={t('admin.decor.field.enabled', 'Activé')}
                checked={setting.enabled}
                onCheckedChange={(enabled) => update(category, { enabled })}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function decorationDisplayName(id: string, family: SeasonalThemeFamily): string {
  const suffix = id.split('.').slice(1).join('.');
  const names: Record<string, string> = {
    screenDecor: 'Habillage de l’écran',
    background: 'Arrière-plan',
    'background.fog': 'Brume',
    'background.snow': 'Neige',
    components: 'Éléments de l’interface',
    lights: 'Lumières',
    'lights.candles': 'Lumières de bougies',
    particles: 'Particules animées',
    typography: 'Style des titres',
  };
  return names[suffix] || names[family] || suffix || family;
}

function DecorationEditor({
  decoration,
  onChange,
  onDisable,
}: {
  decoration: SeasonalThemeDecoration;
  onChange: (patch: Partial<SeasonalThemeDecoration>) => void;
  onDisable: () => void;
}) {
  const { t } = useTranslation();
  const catalog = SEASONAL_THEME_CATALOG.decorations.find((item) => item.id === decoration.id);
  const family = FAMILY_LABELS[decoration.family as SeasonalThemeFamily]
    || { key: '', fallback: decoration.family };
  const options = catalog?.optionKeys ?? [];

  return (
    <div className="admin-decor-editor" data-testid={`admin-decor-decoration-${decoration.id}`}>
      <div className="admin-decor-editor-head">
        <div className="min-w-0">
          <p className="admin-decor-editor-id">{decorationDisplayName(decoration.id, decoration.family)}</p>
          <p className="admin-decor-muted">{t(family.key, family.fallback)} · {decoration.enabled ? 'Activé dans le brouillon' : 'Désactivé'}</p>
        </div>
        <div className="admin-decor-editor-actions">
          <ToggleRow
            id={`decor-enabled-${decoration.id}`}
            label={t('admin.decor.field.enabled', 'Activé')}
            checked={decoration.enabled}
            onCheckedChange={(enabled) => onChange({ enabled })}
            className="admin-decor-inline-toggle"
          />
          <Button type="button" variant="ghost" size="sm" onClick={onDisable} aria-label={t('admin.decor.action.disableDecoration', 'Désactiver la décoration')}>
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>

      <details className="admin-decor-advanced">
        <summary>{t('admin.decor.advanced', 'Personnaliser les réglages')}</summary>
        <p className="admin-decor-muted">Tu peux laisser ces options telles quelles pour une utilisation normale.</p>
        <div className="admin-decor-fields">
          <SettingsField id={`decor-priority-${decoration.id}`} label={t('admin.decor.field.priority', 'Priorité')}>
          <Input
            id={`decor-priority-${decoration.id}`}
            className="admin-decor-control"
            type="number"
            min={SEASONAL_THEME_CATALOG.limits.priorityMin}
            max={SEASONAL_THEME_CATALOG.limits.priorityMax}
            value={decoration.priority}
            onChange={(event) => onChange({ priority: Number(event.target.value) })}
          />
        </SettingsField>
        <FlagCheckboxes
          id={`decor-platform-${decoration.id}`}
          label={t('admin.decor.field.platforms', 'Plateformes')}
          values={decoration.platforms}
          allowed={SEASONAL_THEME_PLATFORMS}
          labels={PLATFORM_LABELS}
          onChange={(platforms) => onChange({ platforms })}
        />
        <FlagCheckboxes
          id={`decor-capability-${decoration.id}`}
          label={t('admin.decor.field.capabilities', 'Capacités')}
          values={decoration.capabilities}
          allowed={SEASONAL_THEME_CAPABILITIES}
          labels={CAPABILITY_LABELS}
          onChange={(capabilities) => onChange({ capabilities })}
        />
        <IdListCheckboxes
          id={`decor-conflicts-${decoration.id}`}
          label={t('admin.decor.field.conflicts', 'Conflits')}
          values={decoration.conflictsWith}
          options={catalog?.conflictsWith ?? []}
          onChange={(conflictsWith) => onChange({ conflictsWith })}
        />
        <IdListCheckboxes
          id={`decor-requires-${decoration.id}`}
          label={t('admin.decor.field.requires', 'Dépendances')}
          values={decoration.requires}
          options={SEASONAL_THEME_CATALOG.decorations
            .filter((item) => item.id !== decoration.id)
            .map((item) => item.id)}
          onChange={(requires) => onChange({ requires })}
        />
      </div>

      {options.length > 0 && (
        <div className="admin-decor-fields">
          {options.map((key) => (
            <SettingsField
              key={key}
              id={`decor-option-${decoration.id}-${key}`}
              label={key === 'assetPath' ? t('admin.decor.field.assetPath', 'Chemin local') : key}
              hint={key === 'assetPath' ? SEASONAL_THEME_CATALOG.assetPrefix : undefined}
            >
              <Input
                id={`decor-option-${decoration.id}-${key}`}
                className="admin-decor-control"
                type={key === 'assetPath' ? 'text' : 'number'}
                value={decoration.options[key] ?? ''}
                onChange={(event) => onChange({
                  options: {
                    ...decoration.options,
                    [key]: key === 'assetPath' ? event.target.value : Number(event.target.value),
                  },
                })}
              />
            </SettingsField>
          ))}
        </div>
      )}

      {decoration.family === 'typography' && (
        <TypographyEditor
          decoration={decoration}
          onChange={(typography) => onChange({ typography })}
        />
      )}
        </details>
    </div>
  );
}

const AdminDecor: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { confirm } = useAdminConfirm();
  const [tab, setTab] = useState<TabId>('dashboard');
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<{ code: string; message: string } | null>(null);
  const [base, setBase] = useState<SeasonalThemeConfig | null>(null);
  const [draft, setDraft] = useState<SeasonalThemeConfig | null>(null);
  const [status, setStatus] = useState<SeasonalThemeStatus | null>(null);
  const [history, setHistory] = useState<SeasonalThemeHistoryEntry[]>([]);
  const [audit, setAudit] = useState<SeasonalThemeAuditEntry[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<BusyAction>(null);
  const [conflict, setConflict] = useState<{ remote: SeasonalThemeConfig; merged: SeasonalThemeConfig } | null>(null);
  const [previewContext, setPreviewContext] = useState({
    platform: 'desktop',
    capabilities: [] as string[],
    at: new Date().toISOString(),
  });
  const [historyPage, setHistoryPage] = useState(0);
  const [auditPage, setAuditPage] = useState(0);
  const requestIdRef = useRef(0);
  const actionRef = useRef(false);

  const describeError = useCallback((error: unknown): { code: string; message: string } => {
    const code = error instanceof SeasonalThemeApiError ? error.code : 'REQUEST_FAILED';
    const messages: Record<SeasonalThemeApiErrorCode, Label> = {
      TOKEN_MISSING: { key: 'admin.decor.error.TOKEN_MISSING', fallback: 'Session admin expirée, reconnectez-vous' },
      UNAUTHORIZED: { key: 'admin.decor.error.UNAUTHORIZED', fallback: 'Session expirée, reconnectez-vous' },
      FORBIDDEN: { key: 'admin.decor.error.FORBIDDEN', fallback: 'Accès administration refusé' },
      VALIDATION: { key: 'admin.decor.error.VALIDATION', fallback: 'Configuration refusée par le serveur' },
      REVISION_CONFLICT: { key: 'admin.decor.error.REVISION_CONFLICT', fallback: 'Un autre administrateur a publié une révision plus récente' },
      EMERGENCY_ACTIVE: { key: 'admin.decor.error.EMERGENCY_ACTIVE', fallback: 'Arrêt d’urgence actif : publication impossible' },
      RATE_LIMITED: { key: 'admin.decor.error.RATE_LIMITED', fallback: 'Trop d’actions administratives, réessayez dans un instant' },
      UNAVAILABLE: { key: 'admin.decor.error.UNAVAILABLE', fallback: 'Synchronisation indisponible, réessayez plus tard' },
      NETWORK: { key: 'admin.decor.error.NETWORK', fallback: 'Erreur réseau, vérifiez la connexion' },
      ABORTED: { key: 'admin.decor.error.ABORTED', fallback: 'Chargement annulé' },
      REQUEST_FAILED: { key: 'admin.decor.error.REQUEST_FAILED', fallback: 'Requête refusée par le serveur' },
    };
    const label = messages[code as SeasonalThemeApiErrorCode] || messages.REQUEST_FAILED;
    return { code, message: t(label.key, label.fallback) };
  }, [t]);

  const load = useCallback(async (options: { preserveDraft?: boolean } = {}) => {
    const requestId = ++requestIdRef.current;
    setLoadState('loading');
    setLoadError(null);
    try {
      const [config, sync, entries, auditRows] = await Promise.all([
        getAdminSeasonalThemeConfig(),
        getSeasonalThemeStatus(),
        getSeasonalThemeHistory(100),
        getSeasonalThemeAudit(100),
      ]);
      if (requestId !== requestIdRef.current) return;
      setBase(config);
      setStatus(sync);
      setHistory(entries);
      setAudit(auditRows);
      setDraft((current) => {
        if (options.preserveDraft && current && !sameSeasonalThemeConfig(current, config)) return current;
        return cloneSeasonalThemeConfig(config);
      });
      setLoadState('ready');
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setLoadError(describeError(error));
      setLoadState('error');
    }
  }, [describeError]);

  useEffect(() => { void load(); }, [load]);

  const issues = useMemo(() => (draft ? validateSeasonalThemeDraft(draft) : []), [draft]);
  const patch = useMemo(() => (base && draft ? buildSeasonalThemePatch(base, draft) : {}), [base, draft]);
  const isDirty = Boolean(base && draft && !sameSeasonalThemeConfig(base, draft));
  const summary = useMemo(
    () => (draft && status
      ? summarizeSeasonalThemeConfig(draft, status, new Date())
      : null),
    [draft, status],
  );
  const preview = useMemo(
    () => (draft ? buildSeasonalThemePreview(draft, previewContext) : null),
    [draft, previewContext],
  );
  const previewTypography = useMemo(
    () => (draft ? resolveDraftTypography(draft, previewContext) : null),
    [draft, previewContext],
  );

  useEffect(() => {
    if (!isDirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const updateDraft = useCallback((updater: (next: SeasonalThemeConfig) => void) => {
    setDraft((current) => {
      if (!current) return current;
      const next = cloneSeasonalThemeConfig(current);
      updater(next);
      return next;
    });
  }, []);

  const updateTheme = useCallback((themeId: string, fields: Partial<SeasonalThemeConfig['themes'][number]>) => {
    updateDraft((next) => {
      const theme = next.themes.find((item) => item.id === themeId);
      if (theme) Object.assign(theme, fields);
    });
  }, [updateDraft]);

  const updateDecoration = useCallback((themeId: string, decorationId: string, fields: Partial<SeasonalThemeDecoration>) => {
    updateDraft((next) => {
      const decoration = next.themes.find((theme) => theme.id === themeId)
        ?.decorations.find((item) => item.id === decorationId);
      if (decoration) Object.assign(decoration, fields);
    });
  }, [updateDraft]);

  const handlePublish = useCallback(async () => {
    if (!base || !draft || !isDirty || busy !== null || actionRef.current) return;
    actionRef.current = true;
    const submitted = cloneSeasonalThemeConfig(draft);
    const accepted = await confirm({
      title: t('admin.decor.confirm.publishTitle', 'Publier cette révision ?'),
      message: t('admin.decor.confirm.publishMessage', 'La configuration sera visible par tous les workers sans redéploiement.'),
      confirmLabel: t('admin.decor.confirm.publish', 'Publier'),
      destructive: false,
    });
    if (!accepted) {
      actionRef.current = false;
      return;
    }
    setBusy('publish');
    try {
      const next = await publishSeasonalThemeConfig({
        patch: buildSeasonalThemePatch(base, submitted),
        reason: reason.trim() || t('admin.decor.reason.default', 'Publication depuis la console'),
        expectedRevision: base.revision,
      });
      setBase(next);
      setDraft((current) => (current && sameSeasonalThemeConfig(current, submitted)
        ? cloneSeasonalThemeConfig(next)
        : current));
      setConflict(null);
      setReason('');
      toast.success(t('admin.decor.publish.success', { defaultValue: 'Publié : révision {{revision}}', revision: next.revision }));
      await load({ preserveDraft: true });
    } catch (error) {
      const described = describeError(error);
      if (described.code === 'REVISION_CONFLICT') {
        try {
          const remote = await getAdminSeasonalThemeConfig();
          const merged = mergeSeasonalThemeRemote(base, submitted, remote);
          setBase(remote);
          setDraft((current) => (current && sameSeasonalThemeConfig(current, submitted) ? merged : current));
          setConflict({ remote, merged });
          setTab('publish');
        } catch {
          toast.error(described.message);
        }
      } else {
        toast.error(described.message);
        if (described.code === 'EMERGENCY_ACTIVE' || described.code === 'UNAVAILABLE') {
          await load({ preserveDraft: true });
        }
      }
    } finally {
      setBusy(null);
      actionRef.current = false;
    }
  }, [base, busy, confirm, describeError, draft, isDirty, load, reason, t]);

  const handleEmergency = useCallback(async (enabled: boolean) => {
    if (!base || busy !== null || actionRef.current) return;
    actionRef.current = true;
    const accepted = await confirm({
      title: enabled
        ? t('admin.decor.confirm.emergencyOnTitle', 'Activer l’arrêt d’urgence ?')
        : t('admin.decor.confirm.emergencyOffTitle', 'Réactiver le système ?'),
      message: enabled
        ? t('admin.decor.confirm.emergencyOnMessage', 'Toutes les familles seront désactivées sur tous les workers. Aucune publication ne sera acceptée tant que l’urgence est active.')
        : t('admin.decor.confirm.emergencyOffMessage', 'La configuration enregistrée redeviendra effective après confirmation du serveur.'),
      confirmLabel: enabled
        ? t('admin.decor.action.emergencyOn', 'Arrêter')
        : t('admin.decor.action.emergencyOff', 'Réactiver'),
      destructive: enabled,
    });
    if (!accepted) {
      actionRef.current = false;
      return;
    }
    setBusy('emergency');
    try {
      const next = await setSeasonalThemeEmergency({
        enabled,
        reason: t('admin.decor.reason.emergency', 'Console Décoratif'),
        expectedRevision: base.revision,
      });
      setBase(next);
      setDraft((current) => (current ? { ...current, emergencyDisable: next.emergencyDisable } : current));
      toast.success(t('admin.decor.emergency.success', { defaultValue: 'État d’urgence mis à jour : révision {{revision}}', revision: next.revision }));
      await load({ preserveDraft: true });
    } catch (error) {
      toast.error(describeError(error).message);
      await load({ preserveDraft: true });
    } finally {
      setBusy(null);
      actionRef.current = false;
    }
  }, [base, busy, confirm, describeError, load, t]);

  const handleDisableDecoration = useCallback(async (decorationId: string) => {
    if (!base || busy !== null || actionRef.current) return;
    actionRef.current = true;
    const accepted = await confirm({
      title: t('admin.decor.confirm.disableTitle', 'Désactiver cette décoration ?'),
      message: t('admin.decor.confirm.disableMessage', 'Action immédiate et isolée : elle ne désactive pas l’arrêt d’urgence global.'),
      confirmLabel: t('admin.decor.action.disableDecoration', 'Désactiver la décoration'),
      destructive: true,
    });
    if (!accepted) {
      actionRef.current = false;
      return;
    }
    setBusy('disable');
    try {
      const next = await disableSeasonalThemeDecoration({
        decorationId,
        reason: t('admin.decor.reason.disable', 'Désactivation ciblée depuis la console'),
        expectedRevision: base.revision,
      });
      setBase(next);
      setDraft((current) => (current && sameSeasonalThemeConfig(current, draft) ? cloneSeasonalThemeConfig(next) : current));
      toast.success(t('admin.decor.disable.success', 'Décoration désactivée'));
      await load({ preserveDraft: true });
    } catch (error) {
      toast.error(describeError(error).message);
    } finally {
      setBusy(null);
      actionRef.current = false;
    }
  }, [base, busy, confirm, describeError, draft, load, t]);

  const handleInvalidate = useCallback(async () => {
    if (!base || busy !== null || actionRef.current) return;
    actionRef.current = true;
    const accepted = await confirm({
      title: t('admin.decor.confirm.invalidateTitle', 'Invalidater le cache ?'),
      message: t('admin.decor.confirm.invalidateMessage', 'Le cache sera réconcilié avec la source de vérité sans modifier la configuration.'),
      confirmLabel: t('admin.decor.action.invalidate', 'Invalidater'),
    });
    if (!accepted) {
      actionRef.current = false;
      return;
    }
    setBusy('invalidate');
    try {
      const result = await invalidateSeasonalThemeCache({
        reason: t('admin.decor.reason.invalidate', 'Invalidation depuis la console'),
        expectedRevision: base.revision,
      });
      toast.success(t('admin.decor.invalidate.success', { defaultValue: 'Cache réconcilié : révision {{revision}}', revision: result.revision }));
      await load({ preserveDraft: true });
    } catch (error) {
      toast.error(describeError(error).message);
    } finally {
      setBusy(null);
      actionRef.current = false;
    }
  }, [base, busy, confirm, describeError, load, t]);

  const applyThemePreset = useCallback((themeId: string) => {
    const catalogTheme = SEASONAL_THEME_CATALOG.themes.find((item) => item.id === themeId);
    if (!catalogTheme || draft?.themes.some((item) => item.id === themeId)) return;
    updateDraft((next) => {
      if (next.themes.some((item) => item.id === themeId)) return;
      const decorations = SEASONAL_THEME_CATALOG.decorations
        .filter((item) => item.themeId === themeId)
        .map((item) => {
          const decoration = makeDecoration(item);
          // Aucun média n'est inventé : les éléments nécessitant un asset restent désactivés.
          if (item.optionKeys.includes('assetPath')) decoration.enabled = false;
          if (decoration.family === 'typography') {
            const fontKey = themeId.startsWith('halloween') ? 'creepster' : 'archivo-black';
            decoration.typography = {
              pageTitle: { enabled: true, fontKey, weight: 400, effect: themeId.startsWith('halloween') ? 'glow' : 'frost' },
              sectionTitle: { enabled: true, fontKey, weight: 400, effect: 'none' },
              categoryTitle: { enabled: true, fontKey: 'inter', weight: 700, effect: 'none' },
            };
          }
          return decoration;
        });
      next.themes.push({
        id: catalogTheme.id,
        enabled: false,
        priority: catalogTheme.priority,
        platforms: allFlags(SEASONAL_THEME_PLATFORMS),
        capabilities: allFlags(SEASONAL_THEME_CAPABILITIES),
        windows: [],
        decorations,
      });
    });
    setTab('themes');
    toast.success(t('admin.decor.preset.ready', 'Modèle ajouté au brouillon. Activez-le après avoir vérifié l’aperçu.'));
  }, [draft, updateDraft, t]);

  const addTheme = useCallback(() => {
    const available = SEASONAL_THEME_CATALOG.themes.find((item) => !draft?.themes.some((theme) => theme.id === item.id));
    if (!available) return;
    updateDraft((next) => {
      next.themes.push({
        id: available.id,
        enabled: false,
        priority: available.priority,
        platforms: allFlags(SEASONAL_THEME_PLATFORMS),
        capabilities: allFlags(SEASONAL_THEME_CAPABILITIES),
        windows: [],
        decorations: SEASONAL_THEME_CATALOG.decorations
          .filter((item) => item.themeId === available.id)
          .map(makeDecoration),
      });
    });
  }, [draft, updateDraft]);

  const addDecoration = useCallback((themeId: string) => {
    const theme = draft?.themes.find((item) => item.id === themeId);
    if (!theme) return;
    const available = SEASONAL_THEME_CATALOG.decorations.find((item) => item.themeId === themeId
      && !theme.decorations.some((decoration) => decoration.id === item.id));
    if (!available) return;
    updateDraft((next) => {
      next.themes.find((item) => item.id === themeId)?.decorations.push(makeDecoration(available));
    });
  }, [draft, updateDraft]);

  const addWindow = useCallback((themeId: string) => {
    const start = new Date().toISOString().slice(0, 10);
    const end = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    updateDraft((next) => {
      const theme = next.themes.find((item) => item.id === themeId);
      if (theme && theme.windows.length < SEASONAL_THEME_CATALOG.limits.maxWindowsPerTheme) {
        theme.windows.push({ start, end, timezone });
      }
    });
  }, [updateDraft]);

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const focusedId = event.currentTarget.id.replace('admin-decor-tab-', '') as TabId;
    const index = TAB_IDS.indexOf(focusedId);
    if (index < 0) return;
    const next = TAB_IDS[(index + (event.key === 'ArrowRight' ? 1 : TAB_IDS.length - 1)) % TAB_IDS.length];
    setTab(next);
    document.getElementById(`admin-decor-tab-${next}`)?.focus();
  };

  const renderDashboard = () => {
    if (!summary || !status || !draft) return null;
    const syncLabel = summary.syncState === 'ok'
      ? t('admin.decor.sync.ok', 'Bus opérationnel')
      : summary.syncState === 'error'
        ? 'Synchronisation à vérifier'
        : t('admin.decor.sync.unknown', 'État non vérifiable');
    return (
      <div className="admin-decor-stack">
        <AdminPanel
          eyebrow={t('admin.decor.dashboard.eyebrow', 'Vue d’ensemble')}
          title={t('admin.decor.dashboard.title', 'État du Studio Décoratif')}
          description="Retrouve ici les ambiances actives, les prochaines dates et l’état général du système."
          action={<Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={busy !== null}>
            <RefreshCw aria-hidden="true" /> {t('admin.decor.action.refresh', 'Actualiser')}
          </Button>}
        >
          <div className="admin-decor-stats">
            <AdminStatCard testId="admin-decor-stat-themes" label={t('admin.decor.dashboard.themesConfigured', 'Ambiances disponibles')} value={String(summary.themesConfigured)} icon={Palette} />
            <AdminStatCard testId="admin-decor-stat-active" label={t('admin.decor.dashboard.themesActive', 'Ambiances visibles')} value={String(summary.themesActive)} icon={CheckCircle2} caption={`${summary.themesPublished} ${t('admin.decor.dashboard.published', 'publiés')}`} />
            <AdminStatCard testId="admin-decor-stat-decorations" label={t('admin.decor.dashboard.decorations', 'Éléments activés')} value={String(summary.decorationsEnabled)} icon={Sparkles} />
            <AdminStatCard testId="admin-decor-stat-revision" label={t('admin.decor.dashboard.revision', 'Dernière publication')} value={String(summary.revision)} icon={Save} caption={dateLabel(summary.lastPublication)} />
          </div>
          <div className="admin-decor-services">
            <AdminServiceRow label="Synchronisation" detail={status.subscribed ? 'Connectée' : 'État non confirmé'} healthy={status.subscribed} />
            <AdminServiceRow label="Configuration" detail={`Version ${summary.revision}`} healthy={status.localRevision === draft.revision} />
          </div>
          <div className="admin-decor-notice">
            <AdminStateBlock
              tone={summary.emergency ? 'error' : 'success'}
              title={summary.emergency
                ? t('admin.decor.emergency.active', 'Arrêt d’urgence actif')
                : t('admin.decor.emergency.inactive', 'Arrêt d’urgence inactif')}
              description={summary.emergency ? 'Le décor est masqué sur le site.' : 'Le système est prêt à afficher les ambiances publiées.'}
            />
            <p className="admin-decor-sync-label" data-state={summary.syncState}>{syncLabel}</p>
          </div>
        </AdminPanel>

        <AdminPanel
          eyebrow={t('admin.decor.dashboard.scheduleEyebrow', 'Calendrier')}
          title={t('admin.decor.dashboard.upcoming', 'Prochaines programmations')}
          description="Les périodes pendant lesquelles une ambiance doit apparaître."
        >
          {summary.upcomingWindows.length === 0 ? (
            <AdminStateBlock tone="empty" title={t('admin.decor.empty.windows', 'Aucune programmation à venir')} />
          ) : (
            <ul className="admin-decor-list">
              {summary.upcomingWindows.slice(0, 8).map((window) => (
                <li key={`${window.themeId}-${window.start}-${window.end}-${window.timezone}`}>
                  <span className="admin-decor-chip-static">{themeName(window.themeId)}</span>
                  <span>{window.start} → {window.end}</span>
                  <span className="admin-decor-muted">{window.timezone}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminPanel>

        <AdminPanel
          eyebrow={t('admin.decor.emergency.eyebrow', 'Sécurité')}
          title={t('admin.decor.emergency.title', 'Arrêt d’urgence global')}
          description="Masque immédiatement toutes les décorations du site. À utiliser uniquement en cas de problème."
        >
          <AdminStateBlock
            tone={draft.emergencyDisable ? 'warning' : 'info'}
            title={draft.emergencyDisable ? 'Toutes les décorations sont arrêtées' : 'Tout fonctionne normalement'}
            description={draft.emergencyDisable ? 'Aucune ambiance ne sera visible tant que le système reste arrêté.' : 'Le site peut afficher les ambiances publiées.'}
          />
          <div className="admin-decor-actions">
            <Button type="button" variant="destructive" onClick={() => void handleEmergency(true)} disabled={busy !== null || draft.emergencyDisable}>
              <ShieldAlert aria-hidden="true" /> {t('admin.decor.action.emergencyOn', 'Arrêter toutes les décorations')}
            </Button>
            <Button type="button" variant="outline" onClick={() => void handleEmergency(false)} disabled={busy !== null || !draft.emergencyDisable}>
              <RefreshCw aria-hidden="true" /> {t('admin.decor.action.emergencyOff', 'Réactiver')}
            </Button>
            <details className="admin-decor-advanced"><summary>Outils techniques</summary><Button type="button" variant="ghost" onClick={() => void handleInvalidate()} disabled={busy !== null}>{t('admin.decor.action.invalidate', 'Actualiser la synchronisation')}</Button></details>
          </div>
        </AdminPanel>
      </div>
    );
  };

  const renderThemes = () => {
    if (!draft) return null;
    return (
      <div className="admin-decor-stack">
        <AdminPanel
          eyebrow={t('admin.decor.themes.eyebrow', 'Créer une ambiance')}
          title={t('admin.decor.themes.title', 'Mes ambiances')}
          description="Active un thème et choisis simplement les éléments visuels à afficher. Plusieurs ambiances peuvent être préparées, mais seules celles activées et publiées seront visibles."
          action={<Button type="button" variant="outline" size="sm" onClick={addTheme} disabled={busy !== null || SEASONAL_THEME_CATALOG.themes.every((item) => draft.themes.some((theme) => theme.id === item.id))}>
            <Palette aria-hidden="true" /> {t('admin.decor.action.addTheme', 'Ajouter un thème du catalogue')}
          </Button>}
        >
          <div className="admin-decor-presets" aria-label={t('admin.decor.preset.title', 'Démarrage rapide')}>
            <div>
              <p className="admin-decor-presets-title">{t('admin.decor.preset.title', 'Démarrer en un clic')}</p>
              <p className="admin-decor-muted">{t('admin.decor.preset.description', 'Choisissez une ambiance prête à personnaliser. Rien ne sera publié sans votre confirmation.')}</p>
            </div>
            <div className="admin-decor-preset-grid">
              <article className="admin-decor-preset-card" data-preset="halloween">
                <span className="admin-decor-preset-icon" aria-hidden="true">🎃</span>
                <div><h3>{t('admin.decor.themeName.halloween', 'Halloween')}</h3><p>{t('admin.decor.preset.halloweenDescription', 'Ambiance sombre, titres horrifiques et lumières.')}</p></div>
                <Button type="button" size="sm" variant="outline" onClick={() => applyThemePreset('halloween-2026')} disabled={busy !== null || draft.themes.some((item) => item.id === 'halloween-2026')}>
                  {draft.themes.some((item) => item.id === 'halloween-2026') ? t('admin.decor.preset.added', 'Déjà ajouté') : t('admin.decor.preset.use', 'Utiliser ce modèle')}
                </Button>
              </article>
              <article className="admin-decor-preset-card" data-preset="christmas">
                <span className="admin-decor-preset-icon" aria-hidden="true">🎄</span>
                <div><h3>{t('admin.decor.themeName.christmas', 'Noël')}</h3><p>{t('admin.decor.preset.christmasDescription', 'Ambiance festive, neige et titres élégants.')}</p></div>
                <Button type="button" size="sm" variant="outline" onClick={() => applyThemePreset('christmas-2026')} disabled={busy !== null || draft.themes.some((item) => item.id === 'christmas-2026')}>
                  {draft.themes.some((item) => item.id === 'christmas-2026') ? t('admin.decor.preset.added', 'Déjà ajouté') : t('admin.decor.preset.use', 'Utiliser ce modèle')}
                </Button>
              </article>
            </div>
            <p className="admin-decor-muted">{t('admin.decor.preset.assetsNote', 'Les éléments nécessitant un fichier graphique restent désactivés tant que le média n’est pas configuré.')}</p>
          </div>
          {draft.themes.length === 0 && <AdminStateBlock tone="empty" title={t('admin.decor.empty.themes', 'Aucun thème dans le brouillon')} />}
          {draft.themes.map((theme) => {
            const availableDecoration = SEASONAL_THEME_CATALOG.decorations.some((item) => item.themeId === theme.id
              && !theme.decorations.some((decoration) => decoration.id === item.id));
            const decorationGroups = (['screenDecor', 'background', 'components', 'lights', 'particles', 'typography'] as SeasonalThemeFamily[])
              .map((family) => ({
                family,
                items: theme.decorations.filter((decoration) => decoration.family === family),
              }))
              .filter((group) => group.items.length > 0);
            return (
              <SettingsSection
                key={theme.id}
                id={`admin-decor-theme-${theme.id}`}
                icon={Palette}
                title={theme.id.startsWith('halloween') ? t('admin.decor.themeName.halloween', 'Halloween') : theme.id.startsWith('christmas') ? t('admin.decor.themeName.christmas', 'Noël') : theme.id}
                description={t('admin.decor.themes.sectionDescription', { defaultValue: '{{count}} décoration(s) configurée(s)', count: theme.decorations.length })}
                className="admin-decor-theme"
              >
                <ToggleRow
                  id={`theme-enabled-${theme.id}`}
                  label={t('admin.decor.field.enabled', 'Activé')}
                  description={t('admin.decor.themes.enableHint', 'Active cette ambiance pour qu’elle puisse être affichée après publication.')}
                  checked={theme.enabled}
                  onCheckedChange={(enabled) => updateTheme(theme.id, { enabled })}
                />
                <details className="admin-decor-advanced admin-decor-theme-advanced">
                  <summary>{t('admin.decor.themeAdvanced', 'Options avancées du thème')}</summary>
                  <p className="admin-decor-muted">Les réglages avancés sont facultatifs pour une utilisation normale.</p>
                  <div className="admin-decor-fields">
                    <SettingsField id={`theme-priority-${theme.id}`} label={t('admin.decor.field.priority', 'Priorité')}>
                    <Input
                      id={`theme-priority-${theme.id}`}
                      className="admin-decor-control"
                      type="number"
                      min={SEASONAL_THEME_CATALOG.limits.priorityMin}
                      max={SEASONAL_THEME_CATALOG.limits.priorityMax}
                      value={theme.priority}
                      onChange={(event) => updateTheme(theme.id, { priority: Number(event.target.value) })}
                    />
                  </SettingsField>
                  <FlagCheckboxes
                    id={`theme-platform-${theme.id}`}
                    label={t('admin.decor.field.platforms', 'Plateformes')}
                    values={theme.platforms}
                    allowed={SEASONAL_THEME_PLATFORMS}
                    labels={PLATFORM_LABELS}
                    onChange={(platforms) => updateTheme(theme.id, { platforms })}
                  />
                  <FlagCheckboxes
                    id={`theme-capability-${theme.id}`}
                    label={t('admin.decor.field.capabilities', 'Capacités')}
                    values={theme.capabilities}
                    allowed={SEASONAL_THEME_CAPABILITIES}
                    labels={CAPABILITY_LABELS}
                    onChange={(capabilities) => updateTheme(theme.id, { capabilities })}
                  />
                  </div>
                </details>
                <div className="admin-decor-subhead">
                  <p>{t('admin.decor.themes.decorations', 'Décorations')}</p>
                  <div className="admin-decor-actions">
                    <Button type="button" variant="outline" size="sm" onClick={() => updateDraft((next) => {
                      const target = next.themes.find((item) => item.id === theme.id);
                      if (target) { target.enabled = true; target.decorations.forEach((item) => { item.enabled = true; }); }
                    })}>Activer l’ambiance complète</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => updateDraft((next) => {
                      const target = next.themes.find((item) => item.id === theme.id);
                      if (target) { target.enabled = false; target.decorations.forEach((item) => { item.enabled = false; }); }
                    })}>Tout désactiver</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => addDecoration(theme.id)} disabled={!availableDecoration}>
                      {t('admin.decor.action.addDecoration', 'Ajouter une décoration')}
                    </Button>
                  </div>
                </div>
                {theme.decorations.length === 0 && (
                  <AdminStateBlock tone="empty" title={t('admin.decor.empty.decorations', 'Aucune décoration')} />
                )}
                <div className="admin-decor-family-list">
                  {decorationGroups.map((group) => {
                    const activeCount = group.items.filter((item) => item.enabled).length;
                    const meta = FAMILY_LABELS[group.family];
                    return (
                      <section key={group.family} className="admin-decor-family-group">
                        <div className="admin-decor-family-heading">
                          <div>
                            <h4>{t(meta.key, meta.fallback)}</h4>
                            <p>{t('admin.decor.family.count', { count: group.items.length, active: activeCount, defaultValue: '{{active}} actif(s) sur {{count}}' })}</p>
                          </div>
                          <span className="admin-decor-family-progress" aria-label={t('admin.decor.family.activeCount', { count: activeCount, defaultValue: '{{count}} actifs' })}>{activeCount}/{group.items.length}</span>
                        </div>
                        <div className="admin-decor-family-cards">
                          {group.items.map((decoration) => (
                            <DecorationEditor
                              key={decoration.id}
                              decoration={decoration}
                              onChange={(fields) => updateDecoration(theme.id, decoration.id, fields)}
                              onDisable={() => void handleDisableDecoration(decoration.id)}
                            />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </SettingsSection>
            );
          })}
        </AdminPanel>
      </div>
    );
  };

  const renderSchedule = () => {
    if (!draft) return null;
    return (
      <div className="admin-decor-stack">
        <AdminPanel
          eyebrow="Calendrier"
          title="Choisir les dates d’affichage"
          description="Définis quand chaque ambiance doit apparaître. Sans période, une ambiance activée reste disponible en continu."
        >
          {draft.themes.map((theme) => (
            <div key={theme.id} className="admin-decor-window-theme">
              <div className="admin-decor-subhead">
                <div><p>{theme.id.startsWith('halloween') ? t('admin.decor.themeName.halloween', 'Halloween') : theme.id.startsWith('christmas') ? t('admin.decor.themeName.christmas', 'Noël') : theme.id}</p><span className="admin-decor-muted">{theme.windows.length === 0 ? t('admin.decor.schedule.always', 'Actif en continu') : t('admin.decor.schedule.windowCount', { count: theme.windows.length, defaultValue: '{{count}} période(s) programmée(s)' })}</span></div>
                <Button type="button" variant="outline" size="sm" onClick={() => addWindow(theme.id)} disabled={theme.windows.length >= SEASONAL_THEME_CATALOG.limits.maxWindowsPerTheme}>
                  {t('admin.decor.action.addWindow', 'Ajouter une période')}
                </Button>
              </div>
              {theme.windows.length === 0 && <p className="admin-decor-muted">Aucune période définie : cette ambiance pourra être affichée toute l’année lorsqu’elle est activée.</p>}
              {theme.windows.map((window, index) => (
                <div key={`${theme.id}-${index}`} className="admin-decor-window-row">
                  <SettingsField id={`window-start-${theme.id}-${index}`} label="Date de début">
                    <Input
                      id={`window-start-${theme.id}-${index}`}
                      className="admin-decor-control"
                      type="date"
                      value={window.start}
                      onChange={(event) => updateTheme(theme.id, { windows: theme.windows.map((item, i) => i === index ? { ...item, start: event.target.value } : item) })}
                    />
                  </SettingsField>
                  <SettingsField id={`window-end-${theme.id}-${index}`} label="Date de fin">
                    <Input
                      id={`window-end-${theme.id}-${index}`}
                      className="admin-decor-control"
                      type="date"
                      value={window.end}
                      onChange={(event) => updateTheme(theme.id, { windows: theme.windows.map((item, i) => i === index ? { ...item, end: event.target.value } : item) })}
                    />
                  </SettingsField>
                  <SettingsField id={`window-tz-${theme.id}-${index}`} label="Fuseau horaire">
                    <select
                      id={`window-tz-${theme.id}-${index}`}
                      className="admin-decor-control"
                      value={window.timezone}
                      onChange={(event) => updateTheme(theme.id, { windows: theme.windows.map((item, i) => i === index ? { ...item, timezone: event.target.value } : item) })}
                    >
                      {[...new Set([window.timezone, ...FALLBACK_TIMEZONES])].map((zone) => <option key={zone} value={zone}>{zone}</option>)}
                    </select>
                  </SettingsField>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Supprimer cette période"
                    onClick={() => updateTheme(theme.id, { windows: theme.windows.filter((_, i) => i !== index) })}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          ))}
        </AdminPanel>
      </div>
    );
  };

  const renderPublish = () => {
    if (!draft || !base) return null;
    return (
      <div className="admin-decor-stack">
        <AdminPanel
          eyebrow={t('admin.decor.publish.eyebrow', 'Mise en ligne')}
          title={t('admin.decor.publish.title', 'Publier mes changements')}
          description="Vérifie le résumé ci-dessous. La publication rendra les changements visibles sur Movix sans redéploiement."
        >
          <div className="admin-decor-publish-meta">
            <span>{t('admin.decor.publish.loadedRevision', 'Dernière publication chargée')} : <strong>{base.revision}</strong></span>
            <span>{t('admin.decor.publish.draftRevision', 'Dernière publication locale')} : <strong>{draft.revision}</strong></span>
            <span data-state={isDirty ? 'draft' : 'published'} className="admin-decor-state-pill">
              {isDirty ? t('admin.decor.state.draft', 'Brouillon') : t('admin.decor.state.published', 'Publié')}
            </span>
          </div>
          {conflict && (
            <AdminStateBlock
              tone="warning"
              title={t('admin.decor.conflict.title', 'Conflit de révision détecté')}
              description={t('admin.decor.conflict.description', { defaultValue: 'La révision distante est {{revision}}. Vos modifications ont été conservées et fusionnées ; relisez le patch avant une nouvelle publication.', revision: conflict.remote.revision })}
            />
          )}
          <SettingsField id="admin-decor-reason" label={t('admin.decor.field.reason', 'Motif de publication')}>
            <Textarea
              id="admin-decor-reason"
              className="admin-decor-control"
              rows={2}
              value={reason}
              placeholder={t('admin.decor.field.reasonPlaceholder', 'Ex. : campagne de saison')}
              onChange={(event) => setReason(event.target.value)}
            />
          </SettingsField>
          <div className="admin-decor-publish-summary">
            <p className="admin-decor-subhead-title">{t('admin.decor.publish.summary', 'Résumé de la publication')}</p>
            {isDirty ? (
              <AdminStateBlock tone="info" title={t('admin.decor.publish.changed', 'Modifications prêtes à publier')} description={t('admin.decor.publish.summaryHint', { defaultValue: '{{themes}} thème(s) dans le brouillon · Révision {{revision}}', themes: draft.themes.length, revision: base.revision })} />
            ) : (
              <AdminStateBlock tone="empty" title={t('admin.decor.publish.noChangesSimple', 'Aucun changement à publier')} />
            )}
            <details className="admin-decor-advanced admin-decor-publish-technical">
              <summary>{t('admin.decor.publish.technicalPatch', 'Afficher le détail technique')}</summary>
              {isDirty && <pre data-testid="admin-decor-patch" aria-label={t('admin.decor.publish.changes', 'Patch envoyé')}>{JSON.stringify(patch, null, 2)}</pre>}
            </details>
          </div>
          <div className="admin-decor-validations">
            <p className="admin-decor-subhead-title">{t('admin.decor.publish.validation', 'Validation')}</p>
            {issues.length === 0 ? (
              <AdminStateBlock tone="success" title={t('admin.decor.publish.valid', 'Configuration valide')} />
            ) : (
              <ul>
                {issues.slice(0, 12).map((entry, index) => (
                  <li key={`${entry.path}-${index}`}>{entry.message}</li>
                ))}
              </ul>
            )}
          </div>
          {loadError && (
            <AdminStateBlock
              tone="error"
              title={t('admin.decor.loadError', 'Chargement impossible')}
              description={loadError.message}
              action={<Button type="button" variant="outline" size="sm" onClick={() => void load()}>{t('admin.decor.action.retry', 'Réessayer')}</Button>}
            />
          )}
          <div className="admin-decor-actions">
            <Button
              type="button"
              data-testid="admin-decor-publish"
              onClick={() => void handlePublish()}
              disabled={busy !== null || !isDirty || issues.length > 0}
            >
              <Save aria-hidden="true" /> {busy === 'publish'
                ? t('admin.decor.action.publishing', 'Publication…')
                : t('admin.decor.action.publish', 'Publier la révision')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => void load({ preserveDraft: false })}
              disabled={busy !== null}
            >
              <RefreshCw aria-hidden="true" /> {t('admin.decor.action.reload', 'Recharger la configuration distante')}
            </Button>
          </div>
        </AdminPanel>
      </div>
    );
  };

  const renderPagination = (page: number, total: number, setPage: (next: number) => void) => {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    return (
      <div className="admin-decor-pagination">
        <Button type="button" variant="ghost" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
          {t('admin.decor.action.previous', 'Précédent')}
        </Button>
        <span>{t('admin.decor.pagination.page', { defaultValue: 'Page {{current}} / {{total}}', current: page + 1, total: pages })}</span>
        <Button type="button" variant="ghost" size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
          {t('admin.decor.action.next', 'Suivant')}
        </Button>
      </div>
    );
  };

  const renderHistory = () => {
    const historyRows = history.slice(historyPage * PAGE_SIZE, (historyPage + 1) * PAGE_SIZE);
    const auditRows = audit.slice(auditPage * PAGE_SIZE, (auditPage + 1) * PAGE_SIZE);
    return (
      <div className="admin-decor-stack">
        <AdminPanel
          eyebrow={t('admin.decor.history.eyebrow', 'Traçabilité')}
          title={t('admin.decor.history.title', 'Historique des publications')}
          description={t('admin.decor.history.description', 'Snapshots append-only renvoyés par la Main API. Aucune restauration n’est exposée par le backend.')}
        >
          {historyRows.length === 0 ? (
            <AdminStateBlock tone="empty" title={t('admin.decor.empty.history', 'Aucune publication enregistrée')} />
          ) : (
            <div className="admin-decor-table-wrap">
              <table className="admin-decor-table">
                <thead><tr>
                  <th>{t('admin.decor.field.date', 'Date')}</th>
                  <th>{t('admin.decor.field.revision', 'Dernière publication')}</th>
                  <th>{t('admin.decor.field.admin', 'Administrateur')}</th>
                  <th>{t('admin.decor.field.reason', 'Motif')}</th>
                </tr></thead>
                <tbody>
                  {historyRows.map((entry) => (
                    <tr key={entry.id}>
                      <td>{dateLabel(entry.changedAt)}</td>
                      <td>{entry.config.revision}</td>
                      <td>{entry.changedBy ? `Administrateur ···${String(entry.changedBy).slice(-4)}` : 'Administrateur'}</td>
                      <td>{entry.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {renderPagination(historyPage, history.length, setHistoryPage)}
        </AdminPanel>

        <AdminPanel
          eyebrow={t('admin.decor.audit.eyebrow', 'Journal')}
          title={t('admin.decor.audit.title', 'Actions d’audit')}
          description={t('admin.decor.audit.description', 'Détails fournis par le serveur, sans information interne supplémentaire.')}
        >
          {auditRows.length === 0 ? (
            <AdminStateBlock tone="empty" title={t('admin.decor.empty.audit', 'Aucune action journalisée')} />
          ) : (
            <div className="admin-decor-table-wrap">
              <table className="admin-decor-table">
                <thead><tr>
                  <th>{t('admin.decor.field.date', 'Date')}</th>
                  <th>{t('admin.decor.field.action', 'Action')}</th>
                  <th>{t('admin.decor.field.admin', 'Administrateur')}</th>
                  <th>{t('admin.decor.field.target', 'Cible')}</th>
                  <th>{t('admin.decor.field.details', 'Détails')}</th>
                </tr></thead>
                <tbody>
                  {auditRows.map((entry) => (
                    <tr key={entry.id}>
                      <td>{dateLabel(entry.createdAt)}</td>
                      <td>{({ 'settings.publish': 'Publication', 'settings.emergency_disable': 'Arrêt d’urgence activé', 'settings.emergency_enable': 'Arrêt d’urgence désactivé', 'decoration.disable': 'Décoration désactivée' } as Record<string, string>)[entry.action] || 'Modification des réglages'}</td>
                      <td>{entry.adminId ? `Administrateur ···${String(entry.adminId).slice(-4)}` : 'Administrateur'}</td>
                      <td>{entry.target?.includes('seasonal_theme_settings') ? 'Configuration globale' : 'Élément décoratif'}</td>
                      <td>{typeof entry.details?.reason === 'string' ? entry.details.reason : 'Modification enregistrée'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {renderPagination(auditPage, audit.length, setAuditPage)}
        </AdminPanel>
      </div>
    );
  };

  const renderPreview = () => {
    if (!preview) return null;
    return (
      <div className="admin-decor-stack">
        <AdminPanel
          eyebrow={t('admin.decor.preview.eyebrow', 'Aperçu isolé')}
          title={t('admin.decor.preview.title', 'Aperçu de votre ambiance')}
          description={t('admin.decor.preview.description', 'Voyez le résultat de votre brouillon ici. Cet aperçu est privé : il ne change rien au site public et ne publie aucune modification.')}
        >
          <AdminStateBlock tone="info" title={t('admin.decor.preview.notice', 'Aperçu privé : rien ne sera publié')} description={t('admin.decor.preview.noticeDetail', 'Les polices ci-dessous sont chargées localement depuis le brouillon. Aucune publication ni modification publique n’est effectuée.')} />
          <div className="admin-decor-preview-toolbar">
            <SettingsField id="preview-platform" label={t('admin.decor.preview.device', 'Voir sur quel appareil ?')}>
              <select
                id="preview-platform"
                className="admin-decor-control"
                value={previewContext.platform}
                onChange={(event) => setPreviewContext((current) => ({ ...current, platform: event.target.value }))}
              >
                {SEASONAL_THEME_PLATFORMS.map((platform) => {
                  const meta = PLATFORM_LABELS[platform];
                  return <option key={platform} value={platform}>{t(meta.key, meta.fallback)}</option>;
                })}
              </select>
            </SettingsField>
            <div className="admin-decor-preview-date">
              <span>{t('admin.decor.preview.currentDate', 'Date utilisée pour l’aperçu')}</span>
              <strong>{new Date(previewContext.at).toLocaleString(i18n.language === 'en' ? 'en-GB' : 'fr-FR')}</strong>
            </div>
          </div>
          <details className="admin-decor-advanced admin-decor-preview-options">
            <summary>{t('admin.decor.preview.moreOptions', 'Autres options de simulation')}</summary>
            <div className="admin-decor-fields">
              <SettingsField id="preview-at" label={t('admin.decor.preview.customDate', 'Tester une autre date')}>
                <Input
                  id="preview-at"
                  className="admin-decor-control"
                  type="datetime-local"
                  value={previewContext.at.slice(0, 16)}
                  onChange={(event) => setPreviewContext((current) => ({ ...current, at: event.target.value ? new Date(event.target.value).toISOString() : current.at }))}
                />
              </SettingsField>
              <FlagCheckboxes
                id="preview-capabilities"
                label={t('admin.decor.preview.conditions', 'Conditions d’affichage')}
                values={Object.fromEntries(previewContext.capabilities.map((item) => [item, true]))}
                allowed={SEASONAL_THEME_CAPABILITIES}
                labels={CAPABILITY_LABELS}
                onChange={(next) => setPreviewContext((current) => ({
                  ...current,
                  capabilities: Object.entries(next).filter(([, enabled]) => enabled).map(([key]) => key),
                }))}
              />
            </div>
          </details>
          <div className="admin-decor-preview-sample">
            <p className="admin-decor-preview-kicker">{t('admin.decor.preview.sample', 'Exemple de titre')}</p>
            <p>{preview.sample}</p>
            <span className="admin-decor-state-pill" data-state="draft">{t('admin.decor.preview.draftBadge', 'Brouillon — non publié')}</span>
          </div>
          <div className="admin-decor-visual-preview" data-testid="admin-decor-visual-preview">
            <div className="admin-decor-visual-toolbar">
              <span>{t('admin.decor.preview.visualTitle', 'Aperçu de votre ambiance')}</span>
              <span className="admin-decor-state-pill" data-state="draft">{t('admin.decor.preview.localOnly', 'Simulation locale')}</span>
            </div>
            {preview.themes.filter((theme) => theme.enabled).length === 0 ? (
              <div className="admin-decor-visual-empty">
                <span aria-hidden="true">✨</span>
                <strong>{t('admin.decor.preview.noActiveTheme', 'Aucune ambiance activée')}</strong>
                <p>{t('admin.decor.preview.enableHint', 'Activez un thème dans « Thèmes & décorations » pour le voir ici.')}</p>
              </div>
            ) : preview.themes.filter((theme) => theme.enabled).map((theme) => {
              const enabledDecorations = theme.decorations.filter((item) => item.enabled);
              const activeFamilies = Array.from(new Set(enabledDecorations.map((item) => item.family)));
              const isHalloween = theme.id.startsWith('halloween');
              return (
                <section key={theme.id} className={`admin-decor-visual-scene ${isHalloween ? 'is-halloween' : 'is-christmas'}`}>
                  <div className="admin-decor-visual-scene-top">
                    <span aria-hidden="true">{isHalloween ? '🎃' : '🎄'}</span>
                    <span>{isHalloween ? t('admin.decor.themeName.halloween', 'Halloween') : theme.id.startsWith('christmas') ? t('admin.decor.themeName.christmas', 'Noël') : theme.id}</span>
                    <span className="admin-decor-visual-count">{t('admin.decor.preview.enabledCount', { count: enabledDecorations.length, defaultValue: '{{count}} effets actifs' })}</span>
                  </div>
                  <div className="admin-decor-visual-content">
                    <p className="admin-decor-visual-eyebrow">{t('admin.decor.preview.sample', 'Contenu neutre')}</p>
                    <h3>{preview.sample}</h3>
                    <p>{t('admin.decor.preview.sceneDescription', 'Voici une représentation simplifiée de l’ambiance sélectionnée.')}</p>
                    <div className="admin-decor-visual-tags">
                      {activeFamilies.map((family) => <span key={family}>{t(FAMILY_LABELS[family as SeasonalThemeFamily]?.key ?? '', FAMILY_LABELS[family as SeasonalThemeFamily]?.fallback ?? family)}</span>)}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
          {previewTypography && <SeasonalTypographySample selections={previewTypography} sample={preview.sample} />}
          <details className="admin-decor-advanced admin-decor-preview-technical">
            <summary>{t('admin.decor.preview.showTechnical', 'Voir les détails techniques')}</summary>
            <pre className="admin-decor-preview-json" aria-label={t('admin.decor.preview.parameters', 'Paramètres configurés')}>
              {JSON.stringify({ platform: preview.platform, capabilities: preview.capabilities, at: preview.at, themes: preview.themes, typography: preview.typography }, null, 2)}
            </pre>
          </details>
        </AdminPanel>
      </div>
    );
  };

  return (
    <div className="admin-decor-root" data-testid="admin-decor">
      <div className="admin-decor-header">
        <div>
          <p className="admin-panel-eyebrow">{t('admin.decor.header.eyebrow', 'Console Décoratif')}</p>
          <h2 className="admin-panel-title">{t('admin.decor.header.title', 'Studio Décoratif')}</h2>
          <p className="admin-panel-description">Crée une ambiance, choisis ce qui apparaît, vérifie l’aperçu puis publie. Tes changements restent privés tant que tu ne les publies pas.</p>
          <p className="admin-decor-muted">1. Choisis une ambiance · 2. Active ses éléments · 3. Programme les dates · 4. Vérifie l’aperçu · 5. Publie.</p>
        </div>
        <span className="admin-decor-fingerprint" data-state={isDirty ? 'draft' : 'published'}>{isDirty ? 'Modifications non publiées' : 'Configuration enregistrée'}</span>
      </div>

      <div className="admin-decor-tabs" role="tablist" aria-label={t('admin.decor.tab.list', 'Sections décoratives')}>
        {TAB_IDS.map((id) => {
          const meta = TAB_LABELS[id];
          return (
            <button
              key={id}
              id={`admin-decor-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`admin-decor-panel-${id}`}
              className="admin-decor-tab"
              data-active={tab === id}
              onClick={() => setTab(id)}
              onKeyDown={onTabKeyDown}
            >
              {t(meta.key, meta.fallback)}
            </button>
          );
        })}
      </div>

      {loadState === 'loading' && (
        <div className="space-y-4" aria-busy="true" data-testid="admin-decor-loading">
          <span className="sr-only" role="status">{t('admin.decor.loading', 'Chargement de la configuration…')}</span>
          <Skeleton variant="button" height={56} count={4} />
        </div>
      )}
      {loadState === 'error' && (
        <AdminPanel title={t('admin.decor.loadError', 'Chargement impossible')}>
          <AdminStateBlock
            tone="error"
            title={loadError?.message || t('admin.decor.loadError', 'Chargement impossible')}
            description={t('admin.decor.loadErrorDetail', 'Les permissions et l’état du serveur restent définis par la Main API.')}
            action={<Button type="button" variant="outline" onClick={() => void load()}>
              <RefreshCw aria-hidden="true" /> {t('admin.decor.action.retry', 'Réessayer')}
            </Button>}
          />
        </AdminPanel>
      )}
      {loadState === 'ready' && (
        <div id={`admin-decor-panel-${tab}`} role="tabpanel" aria-labelledby={`admin-decor-tab-${tab}`}>
          {tab === 'dashboard' && renderDashboard()}
          {tab === 'themes' && renderThemes()}
          {tab === 'schedule' && renderSchedule()}
          {tab === 'publish' && renderPublish()}
          {tab === 'history' && renderHistory()}
          {tab === 'preview' && renderPreview()}
        </div>
      )}

    </div>
  );
};

export default AdminDecor;
