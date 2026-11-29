import { useSyncExternalStore } from 'react';
import { readSeasonalThemePreference, setSeasonalThemePreference } from './seasonalThemePreference';

/**
 * Thème Halloween (Paramètres > Apparence, et citrouille de l'en-tête).
 *
 * Désactivé par défaut, sauf la dernière semaine d'octobre tant que la personne n'a rien choisi : un choix
 * explicite (« 1 » ou « 0 ») l'emporte toute l'année.
 *
 * La classe `halloween-theme` sur <html> redéfinit les variables de couleur
 * lues par Tailwind (voir `tailwind.config.js` et `src/styles/halloween.css`).
 * `main.tsx` la pose avant le premier rendu pour éviter un flash rouge, puis
 * `HalloweenAtmosphere` la tient à jour et la retire sur les lecteurs.
 *
 * Seules ces couleurs sont chargées avec l'application. L'habillage de
 * l'interface et sa police (utils/halloweenThemeAssets.ts) et le décor plein
 * écran ne sont téléchargés que si le thème est actif.
 *
 * Préfixe `settings_` : la préférence suit le compte via /api/sync.
 */
export const HALLOWEEN_THEME_STORAGE_KEY = 'settings_halloween_theme';
export const HALLOWEEN_THEME_CLASS = 'halloween-theme';
/**
 * Posé dès que le réglage est activé sur une route autorisée par la politique
 * LOT 5. Il sert à ce qui doit rester habillé, comme la popup pub. Sur les
 * routes exclues (lecteurs, WatchParty, auth, paiement, admin), ni cette
 * marque, ni la classe de palette ne sont posées.
 */
export const HALLOWEEN_ENABLED_ATTR = 'data-halloween-enabled';
const HALLOWEEN_THEME_EVENT = 'movix:halloween-theme-changed';

/** Octobre, en heure locale : citrouille de l'en-tête et rangée « Spécial Halloween ». */
export const isHalloweenSeason = (date = new Date()): boolean => date.getMonth() === 9;

/** Dernière semaine d'octobre (25 au 31), en heure locale : le thème s'allume tout seul. */
export const isHalloweenWeek = (date = new Date()): boolean =>
  isHalloweenSeason(date) && date.getDate() >= 25;

/** Le 31 octobre, en heure locale : bandeau « Joyeux Halloween » de l'en-tête. */
export const isHalloweenDay = (date = new Date()): boolean =>
  isHalloweenSeason(date) && date.getDate() === 31;

export const readHalloweenTheme = (): boolean =>
  readSeasonalThemePreference('halloween', isHalloweenWeek());

export const setHalloweenTheme = (enabled: boolean): void =>
  setSeasonalThemePreference('halloween', enabled);

const subscribe = (sync: () => void) => {
  window.addEventListener('storage', sync);
  window.addEventListener('sync_storage_updated', sync);
  window.addEventListener(HALLOWEEN_THEME_EVENT, sync);
  return () => {
    window.removeEventListener('storage', sync);
    window.removeEventListener('sync_storage_updated', sync);
    window.removeEventListener(HALLOWEEN_THEME_EVENT, sync);
  };
};

export const useHalloweenTheme = () => useSyncExternalStore(subscribe, readHalloweenTheme, () => false);
