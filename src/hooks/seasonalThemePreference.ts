import { readLocalStorage, writeLocalStorage } from '@/utils/browserStorage';

export type SeasonalThemeName = 'halloween' | 'christmas';

const STORAGE_KEYS: Record<SeasonalThemeName, string> = {
  halloween: 'settings_halloween_theme',
  christmas: 'settings_christmas_theme',
};

const CHANGE_EVENTS: Record<SeasonalThemeName, string> = {
  halloween: 'movix:halloween-theme-changed',
  christmas: 'movix:christmas-theme-changed',
};

const opposite = (theme: SeasonalThemeName): SeasonalThemeName =>
  theme === 'halloween' ? 'christmas' : 'halloween';

// localStorage can be unavailable in private or embedded browsers. Keep the
// last explicit choice in memory as a session-only fallback in that case.
const memoryChoice: Record<SeasonalThemeName, boolean | null> = {
  halloween: null,
  christmas: null,
};

/**
 * Resolve exactly one seasonal atmosphere. Explicit storage always wins over
 * calendar defaults; if old data has both themes set to "1", Christmas wins
 * deterministically until the next explicit toggle normalizes the pair.
 */
export const readSeasonalThemePreference = (
  theme: SeasonalThemeName,
  calendarDefault: boolean,
): boolean => {
  const other = opposite(theme);
  const ownStored = readLocalStorage(STORAGE_KEYS[theme]);
  const otherStored = readLocalStorage(STORAGE_KEYS[other]);

  if (ownStored === '1' && otherStored === '1') return theme === 'christmas';
  if (ownStored !== null) return ownStored === '1';
  if (otherStored === '1') return false;

  if (memoryChoice[theme] !== null) return memoryChoice[theme] === true;
  if (memoryChoice[other] === true) return false;
  return calendarDefault;
};

/** Selecting one atmosphere switches the other off and notifies both views. */
export const setSeasonalThemePreference = (
  theme: SeasonalThemeName,
  enabled: boolean,
): void => {
  const other = opposite(theme);
  // An explicit choice also suppresses the other theme's calendar default.
  // Otherwise turning Halloween off during Christmas week could immediately
  // make Christmas turn itself back on (and vice versa).
  memoryChoice[theme] = enabled;
  memoryChoice[other] = false;

  writeLocalStorage(STORAGE_KEYS[theme], enabled ? '1' : '0');
  writeLocalStorage(STORAGE_KEYS[other], '0');

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CHANGE_EVENTS[theme]));
    window.dispatchEvent(new Event(CHANGE_EVENTS[other]));
  }
};
