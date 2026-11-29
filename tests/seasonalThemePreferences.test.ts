import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/hooks/seasonalThemePreference.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

test('les préférences saisonnières sont exclusives et gardent un repli mémoire', () => {
  const values = new Map<string, string>();
  const windowTarget = new EventTarget();
  const events: string[] = [];
  const originalWindow = (globalThis as typeof globalThis & { window?: EventTarget }).window;
  windowTarget.addEventListener('movix:halloween-theme-changed', () => events.push('movix:halloween-theme-changed'));
  windowTarget.addEventListener('movix:christmas-theme-changed', () => events.push('movix:christmas-theme-changed'));

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: windowTarget,
  });

  const module: { exports: Record<string, unknown> } = { exports: {} };
  const requireMock = (id: string) => {
    if (id !== '@/utils/browserStorage') throw new Error(`Dépendance inattendue : ${id}`);
    return {
      readLocalStorage: (key: string) => values.get(key) ?? null,
      writeLocalStorage: (key: string, value: string) => values.set(key, value),
    };
  };

  try {
    new Function('exports', 'require', compiled)(module.exports, requireMock);
    const preferences = module.exports as {
      readSeasonalThemePreference: (theme: 'halloween' | 'christmas', fallback: boolean) => boolean;
      setSeasonalThemePreference: (theme: 'halloween' | 'christmas', enabled: boolean) => void;
    };

    assert.equal(preferences.readSeasonalThemePreference('halloween', false), false);
    assert.equal(preferences.readSeasonalThemePreference('christmas', true), true);

    preferences.setSeasonalThemePreference('halloween', true);
    assert.equal(values.get('settings_halloween_theme'), '1');
    assert.equal(values.get('settings_christmas_theme'), '0');
    assert.equal(preferences.readSeasonalThemePreference('halloween', false), true);
    assert.equal(preferences.readSeasonalThemePreference('christmas', true), false);

    preferences.setSeasonalThemePreference('christmas', true);
    assert.equal(values.get('settings_christmas_theme'), '1');
    assert.equal(values.get('settings_halloween_theme'), '0');
    assert.equal(preferences.readSeasonalThemePreference('christmas', false), true);
    assert.equal(preferences.readSeasonalThemePreference('halloween', true), false);

    // Les anciennes préférences contradictoires ont une résolution stable.
    values.set('settings_halloween_theme', '1');
    assert.equal(preferences.readSeasonalThemePreference('christmas', false), true);
    assert.equal(preferences.readSeasonalThemePreference('halloween', true), false);

    assert.ok(events.includes('movix:halloween-theme-changed'));
    assert.ok(events.includes('movix:christmas-theme-changed'));
  } finally {
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow });
    } else {
      delete (globalThis as typeof globalThis & { window?: EventTarget }).window;
    }
  }
});
