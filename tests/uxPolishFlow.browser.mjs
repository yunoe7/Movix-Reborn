/**
 * E2E de la passe «-expérience premium- » : contrats observables, sans serveur
 * de dev ni compte. Valide la dédupication des requêtes simultanées et le
 * langage de mouvement commun, y compris sous prefers-reduced-motion.
 *
 * Relance : node tests/uxPolishFlow.browser.mjs
 * Prérequis : playwright-core (runtime E2E), esbuild et Chrome local.
 * Sortie : %TEMP%/opencode/ux-polish-flow/report.json (UX_E2E_ARTIFACT_DIR pour changer)
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoPosix = repo.replace(/\\/g, '/');
const runtimeModules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
  || 'C:/Users/Administrator/AppData/Local/Temp/opencode/seasonal-e2e-runtime/node_modules';
const runtimeRequire = createRequire(path.join(runtimeModules, 'noop.js'));
const { chromium } = runtimeRequire('playwright-core');
const work = await mkdtemp(path.join(path.dirname(runtimeModules), 'movix-ux-polish-'));
const artifactDir = process.env.UX_E2E_ARTIFACT_DIR
  || 'C:/Users/Administrator/AppData/Local/Temp/opencode/ux-polish-flow';
await mkdir(artifactDir, { recursive: true });

const entry = `
  import { fetchProviderCatalog, DEFAULT_CATALOG_FILTERS } from ${JSON.stringify(repoPosix + '/src/services/providerCatalog.ts')};
  import { getSourceCapabilities } from ${JSON.stringify(repoPosix + '/src/services/sourceCapabilities.ts')};
  import ${JSON.stringify(repoPosix + '/src/styles/motion-tokens.css')};

  window.runCatalogDedupe = () => Promise.all([
    fetchProviderCatalog({
      providerId: '8',
      mediaType: 'movie',
      genre: 'all',
      page: 1,
      filters: DEFAULT_CATALOG_FILTERS,
      language: 'fr-FR',
    }, new AbortController().signal),
    fetchProviderCatalog({
      providerId: '8',
      mediaType: 'movie',
      genre: 'all',
      page: 1,
      filters: DEFAULT_CATALOG_FILTERS,
      language: 'fr-FR',
    }, new AbortController().signal),
  ]).then(([first, second]) => ({ sameResult: first === second, count: first.items.length }));

  window.runCatalogAbortIsolation = () => {
    const controller = new AbortController();
    const filters = DEFAULT_CATALOG_FILTERS;
    const params = { providerId: '9', mediaType: 'movie', genre: 'all', page: 2, filters, language: 'fr-FR' };
    const first = fetchProviderCatalog(params, controller.signal);
    const second = fetchProviderCatalog(params, new AbortController().signal);
    const firstOutcome = first.then(() => 'fulfilled', (error) => error?.name || 'rejected');
    const secondOutcome = second.then(() => 'fulfilled', () => 'rejected');
    controller.abort();
    return Promise.all([firstOutcome, secondOutcome])
      .then(([firstResult, secondResult]) => ({ firstResult, secondResult }));
  };

  window.runCapabilitiesDedupe = () => Promise.all([
    getSourceCapabilities('http://caps.test'),
    getSourceCapabilities('http://caps.test/'),
  ]).then(([first, second]) => ({ sameResult: first === second, enabled: first?.kisskh.enabled === true }));

  window.motionTokens = () => {
    const style = getComputedStyle(document.documentElement);
    return {
      quick: style.getPropertyValue('--movix-motion-quick').trim(),
      base: style.getPropertyValue('--movix-motion-base').trim(),
      slow: style.getPropertyValue('--movix-motion-slow').trim(),
      easeOut: style.getPropertyValue('--movix-motion-ease-out').trim(),
      easeEmphasized: style.getPropertyValue('--movix-motion-ease-emphasized').trim(),
    };
  };
`;

await writeFile(path.join(work, 'entry.js'), entry);
await build({
  entryPoints: [path.join(work, 'entry.js')],
  outfile: path.join(work, 'app.js'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  nodePaths: [path.join(repo, 'node_modules')],
  define: { 'import.meta.env': JSON.stringify({ VITE_TMDB_API_KEY: 'fixture-key' }) },
});
await writeFile(path.join(work, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><script src="/app.js"></script></body></html>');

const chromePath = process.env.UX_E2E_CHROME
  || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await chromium.launch({ headless: true, executablePath: chromePath });
const report = { checks: [], requests: { catalog: 0, capabilities: 0 } };
let failure = null;

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.route('http://ux.test/*', async (route) => {
    const name = new URL(route.request().url()).pathname === '/' ? 'index.html' : new URL(route.request().url()).pathname.slice(1);
    const contentType = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html';
    await route.fulfill({ contentType, body: await readFile(path.join(work, name)) });
  });
  await context.route('https://api.themoviedb.org/3/discover/movie*', async (route) => {
    report.requests.catalog += 1;
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.fulfill({ json: {
      results: [{ id: 1, title: 'Fixture', poster_path: '/poster.jpg', overview: 'Résumé', vote_average: 8 }],
      total_pages: 1,
      total_results: 1,
    } });
  });
  await context.route('http://caps.test/api/source-capabilities*', async (route) => {
    report.requests.capabilities += 1;
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.fulfill({ json: { kisskh: { enabled: true }, cpasmal: { enabled: false } } });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://ux.test/');
  await page.waitForFunction(() => typeof window.runCatalogDedupe === 'function');

  const catalog = await page.evaluate(() => window.runCatalogDedupe());
  assert.equal(report.requests.catalog, 1, 'deux appels catalogue simultanés doivent partager la même requête');
  assert.equal(catalog.sameResult, true, 'les deux appelants doivent recevoir le même résultat mémoïsé');
  assert.equal(catalog.count, 1);
  report.checks.push({ name: 'catalog_inflight_dedupe', passed: true });

  const beforeAbortCheck = report.requests.catalog;
  const abortIsolation = await page.evaluate(() => window.runCatalogAbortIsolation());
  assert.equal(abortIsolation.firstResult, 'AbortError', 'le premier appelant annulé doit voir AbortError');
  assert.equal(abortIsolation.secondResult, 'fulfilled', "l'annulation d'un appelant ne doit pas annuler les autres");
  assert.equal(report.requests.catalog - beforeAbortCheck, 1, 'les appels simultanés partagent toujours une seule requête réseau');
  report.checks.push({ name: 'catalog_abort_isolation', passed: true });

  const capabilities = await page.evaluate(() => window.runCapabilitiesDedupe());
  assert.equal(report.requests.capabilities, 1, 'deux appels capacités simultanés doivent partager la même requête');
  assert.equal(capabilities.sameResult, true, 'les deux appelants doivent recevoir le même objet de capacités');
  assert.equal(capabilities.enabled, true);
  report.checks.push({ name: 'capabilities_inflight_dedupe', passed: true });

  const tokens = await page.evaluate(() => window.motionTokens());
  const ms = (value) => {
    const match = /^([\d.]+)ms$/.exec(value);
    assert.ok(match, `durée de mouvement invalide : ${value}`);
    return Number.parseFloat(match[1]);
  };
  ms(tokens.quick);
  ms(tokens.base);
  ms(tokens.slow);
  assert.ok(ms(tokens.quick) < ms(tokens.base) && ms(tokens.base) < ms(tokens.slow), 'les durées doivent être ordonnées');
  assert.match(tokens.easeOut, /^cubic-bezier\(/, 'courbe de sortie réutilisable manquante');
  assert.match(tokens.easeEmphasized, /^cubic-bezier\(/, 'courbe accentuée réutilisable manquante');
  report.checks.push({ name: 'motion_tokens', passed: true, tokens });

  const reduced = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
  await reduced.route('http://ux.test/*', async (route) => {
    const name = new URL(route.request().url()).pathname === '/' ? 'index.html' : new URL(route.request().url()).pathname.slice(1);
    const contentType = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html';
    await route.fulfill({ contentType, body: await readFile(path.join(work, name)) });
  });
  const reducedPage = await reduced.newPage();
  await reducedPage.goto('http://ux.test/');
  await reducedPage.waitForFunction(() => typeof window.motionTokens === 'function');
  const reducedTokens = await reducedPage.evaluate(() => window.motionTokens());
  assert.ok(ms(reducedTokens.quick) <= 1 && ms(reducedTokens.base) <= 1 && ms(reducedTokens.slow) <= 1,
    'la réduction des animations doit ramener les durées à environ zéro');
  report.checks.push({ name: 'reduced_motion_tokens', passed: true, tokens: reducedTokens });

  assert.deepEqual(errors, [], 'aucune erreur JavaScript attendue');
  await reducedPage.screenshot({ path: path.join(artifactDir, 'reduced-motion-mobile.png'), fullPage: true });
  await page.screenshot({ path: path.join(artifactDir, 'motion-desktop.png'), fullPage: true });
} catch (error) {
  failure = error;
  report.failure = error instanceof Error ? error.message : String(error);
} finally {
  await browser.close();
}

await writeFile(path.join(artifactDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
if (failure) {
  console.error(failure instanceof Error ? failure.stack : failure);
  process.exitCode = 1;
} else {
  console.log(`ux polish E2E: ${report.checks.length} checks passed; artifacts=${artifactDir}`);
}
