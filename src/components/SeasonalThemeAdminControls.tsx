import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  getAdminSeasonalThemeConfig,
  publishSeasonalThemeConfig,
  type SeasonalThemeConfig,
} from '@/services/seasonalThemeAdminService';
import { buildSeasonalThemePatch } from './adminDecor/seasonalThemeForm';

type ThemeKey = 'halloween' | 'christmas';
type MenuVariant = 'panel' | 'sheet';

const THEME_IDS: Record<ThemeKey, string> = {
  halloween: 'halloween-2026',
  christmas: 'christmas-2026',
};

const THEME_COPY: Record<ThemeKey, { title: string; description: string; icon: string; active: string }> = {
  halloween: {
    title: 'Mode Halloween',
    description: 'Brume, chauves-souris et citrouilles',
    icon: '🎃',
    active: 'border-orange-400/25 bg-gradient-to-r from-orange-500/[0.12] to-purple-500/[0.06] text-orange-100',
  },
  christmas: {
    title: 'Mode Noël',
    description: 'Neige, guirlandes et lumières chaudes',
    icon: '🎄',
    active: 'border-emerald-300/25 bg-gradient-to-r from-emerald-500/[0.12] to-amber-500/[0.06] text-emerald-100',
  },
};

const readEnabled = (config: SeasonalThemeConfig | null, key: ThemeKey): boolean =>
  config?.themes.find((theme) => theme.id === THEME_IDS[key])?.enabled === true;

export function SeasonalThemeAdminControls({ variant }: { variant: MenuVariant }) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<SeasonalThemeConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<ThemeKey | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setConfig(await getAdminSeasonalThemeConfig());
    } catch (error) {
      setConfig(null);
      toast.error(error instanceof Error ? error.message : 'Impossible de charger les ambiances');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const toggle = useCallback(async (key: ThemeKey) => {
    if (busy) return;
    setBusy(key);
    try {
      // Relire la dernière révision évite d'écraser une modification faite
      // simultanément depuis la console Décoratif par un autre administrateur.
      const base = await getAdminSeasonalThemeConfig();
      const targetId = THEME_IDS[key];
      const target = base.themes.find((theme) => theme.id === targetId);
      if (!target) throw new Error('Cette ambiance n’existe pas dans la configuration publiée.');

      const enable = !target.enabled;
      const next: SeasonalThemeConfig = {
        ...base,
        themes: base.themes.map((theme) => {
          if (theme.id === targetId) {
            return {
              ...theme,
              enabled: enable,
              // Le raccourci profil active le preset complet déjà configuré
              // dans Admin Décoratif. On ne remplace ni options, ni priorités,
              // ni plateformes/capacités : seule l'activation de chaque entrée
              // est basculée. La désactivation conserve le preset pour la suite.
              decorations: enable
                ? theme.decorations.map((decoration) => ({ ...decoration, enabled: true }))
                : theme.decorations,
              // Une activation manuelle depuis le profil démarre immédiatement,
              // sans attendre une fenêtre de programmation future.
              windows: enable ? [] : theme.windows,
            };
          }
          if (enable && (theme.id === THEME_IDS.halloween || theme.id === THEME_IDS.christmas)) {
            return { ...theme, enabled: false };
          }
          return theme;
        }),
      };

      const published = await publishSeasonalThemeConfig({
        patch: buildSeasonalThemePatch(base, next),
        reason: enable
          ? `Activation immédiate de l’ambiance ${key} depuis le menu administrateur`
          : `Désactivation immédiate de l’ambiance ${key} depuis le menu administrateur`,
        expectedRevision: base.revision,
      });
      setConfig(published);
      window.dispatchEvent(new Event('movix:seasonal-theme-published'));
      const themeTitle = t(`seasonalThemes.${key}`, THEME_COPY[key].title);
      toast.success(enable
        ? t('seasonalThemes.enabledGlobally', '{{theme}} activé sur le site', { theme: themeTitle })
        : t('seasonalThemes.disabledGlobally', '{{theme}} désactivé sur le site', { theme: themeTitle }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'La modification de l’ambiance a échoué');
      await refresh();
    } finally {
      setBusy(null);
    }
  }, [busy, refresh, t]);

  return (
    <>
      <li data-sheet-item className="px-3 pb-1 pt-2">
        <p className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-white/35">
          {t('seasonalThemes.section', 'Ambiances saisonnières · Administration')}
        </p>
        <p className="mt-1 text-[10px] leading-4 text-white/35">
          Commandes globales : les changements sont publiés pour tous les visiteurs.
        </p>
      </li>
      {(['halloween', 'christmas'] as const).map((key) => {
        const item = THEME_COPY[key];
        const enabled = readEnabled(config, key);
        const disabled = loading || config === null || busy !== null;
        return (
          <li key={key} data-sheet-item data-menu-value={`seasonal-${key}`} data-menu-variant={variant}>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={t(`seasonalThemes.${key}`, item.title)}
              aria-busy={busy === key}
              disabled={disabled}
              onClick={() => void toggle(key)}
              className={cn(
                'group relative flex min-h-[58px] w-full items-center gap-3 rounded-xl border border-transparent px-3 py-3 text-left outline-none transition-[background,color,transform] duration-200 focus-visible:ring-2 focus-visible:ring-white/30 disabled:cursor-wait disabled:opacity-55',
                variant === 'sheet'
                  ? '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.045]'
                  : 'hover:bg-[#242424]',
                enabled && item.active,
              )}
            >
              <span className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-lg shadow-inner',
                enabled ? 'border-white/15 bg-white/[0.07]' : 'border-white/[0.07] bg-white/[0.035]',
              )} aria-hidden="true">{item.icon}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[13px] font-semibold leading-4">{t(`seasonalThemes.${key}`, item.title)}</span>
                <span className="text-[10px] font-normal leading-4 text-white/45">{t(`seasonalThemes.${key}Description`, item.description)}</span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'relative h-[22px] w-10 shrink-0 rounded-full border transition-colors duration-200',
                  enabled ? (key === 'halloween' ? 'border-orange-300/50 bg-orange-500' : 'border-emerald-300/50 bg-emerald-600') : 'border-white/10 bg-white/10',
                )}
              >
                <span className={cn(
                  'absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.4)] transition-transform duration-200',
                  enabled && 'translate-x-[18px]',
                )} />
              </span>
            </button>
          </li>
        );
      })}
    </>
  );
}
