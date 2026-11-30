// Parcours E2E des 63 sagas publiques avec le cache réel figé.
// Vérifie qu'aucune suggestion de maintenance n'est injectée dans le catalogue.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeModules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
  || 'C:/Users/Administrator/AppData/Local/Temp/opencode/seasonal-e2e-runtime/node_modules';
const { chromium } = createRequire(path.join(runtimeModules, 'noop.js'))('playwright-core');
const artifactDir = path.join(repo, 'docs/audits/saga-intelligent-maintenance/e2e/catalog-sweep');
await mkdir(artifactDir, { recursive: true });
const chromePath = process.env.SAGAS_E2E_CHROME
  || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const dump = JSON.parse(await readFile(
  path.join(repo, 'docs/saga-universe/audit/saga-audit-dump-after.json'), 'utf8',
));
const snapshot = JSON.parse(await readFile(
  path.join(repo, 'docs/saga-universe/audit/saga-maintenance-snapshot.json'), 'utf8',
));
const groups = dump.cache;
assert.equal(groups.length, 63, 'base figée : 63 sagas');

const getFreePort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});
const port = await getFreePort();
const origin = `http://127.0.0.1:${port}`;
const preview = spawn(process.execPath, [
  path.join(repo, 'node_modules/vite/bin/vite.js'),
  'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], {
  cwd: repo,
  env: { ...process.env, VITE_SITE_URL: origin },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let previewLog = '';
preview.stdout.on('data', (chunk) => { previewLog += chunk.toString(); });
preview.stderr.on('data', (chunk) => { previewLog += chunk.toString(); });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const waitForPreview = async () => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (preview.exitCode !== null) throw new Error(`vite preview terminé : ${previewLog.slice(-1000)}`);
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* pas encore prêt */ }
    await sleep(100);
  }
  throw new Error(`vite preview invariant : ${previewLog.slice(-1000)}`);
};

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(error.stack || error.message));

await page.addInitScript((allGroups) => {
  const timestamp = Date.now();
  for (const language of ['fr-fr', 'en-us']) {
    const base = `movix_saga_franchise_index_v5_${language}`;
    localStorage.setItem(base, JSON.stringify({ timestamp, groups: allGroups }));
    localStorage.setItem(`${base}_featured`, JSON.stringify({ timestamp, groups: allGroups }));
  }
  localStorage.setItem('i18nextLng', 'fr-FR');
  localStorage.setItem('movix_intro_enabled', 'false');
}, groups);

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750"><rect width="500" height="750" fill="#202028"/></svg>';
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.startsWith('/api/')) {
    return route.fulfill({ json: { success: true, ok: true, data: [], items: [], results: [] } });
  }
  if (url.origin === origin) return route.continue();
  if (url.hostname === 'image.tmdb.org' || /\.(png|jpe?g|webp|gif|svg)$/i.test(url.pathname)) {
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
  }
  if (route.request().resourceType() === 'script' || /\.(m?js)(?:$|\?)/i.test(url.pathname)) {
    return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* fixture no-op */' });
  }
  if (url.hostname === 'api.themoviedb.org') {
    return route.fulfill({ json: {
      posters: [], backdrops: [], logos: [], cast: [], crew: [],
      results: [], recommendations: { results: [] }, similar: { results: [] },
    } });
  }
  return route.fulfill({ json: { success: true, ok: true, data: [], items: [], results: [] } });
});

const results = [];
let publicLinks = [];
try {
  await waitForPreview();
  await page.goto(`${origin}/sagas`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="saga-catalog-stats"]').waitFor({ timeout: 30000 });
  publicLinks = await page.locator('a[href^="/sagas/"]').evaluateAll((nodes) => (
    [...new Set(nodes.map((node) => node.getAttribute('href')))].filter((href) => href && href !== '/sagas/maintenance')
  ));
  assert.ok(publicLinks.length >= 63, `catalogue public : ${publicLinks.length} sagas`);
  const publicText = await page.locator('body').innerText();
  for (const title of snapshot.suggestions.filter((item) => item.status === 'review').slice(0, 4)) {
    assert.ok(!publicText.includes(title.title), `suggestion non publiée : ${title.title}`);
  }
  await page.screenshot({ path: path.join(artifactDir, 'catalog-63.png'), fullPage: true });

  for (const group of groups) {
    await page.goto(`${origin}/sagas/${group.slug}`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="saga-hero"]').waitFor({ timeout: 20000 });
    const visibleItems = await page.locator('img[alt]').count();
    assert.ok(visibleItems > 0, `${group.slug}: œuvres visibles`);
    results.push({ slug: group.slug, works: group.items.length, visibleImages: visibleItems });
  }

  const finalGroup = groups.at(-1);
  await page.screenshot({ path: path.join(artifactDir, `detail-${finalGroup.slug}.png`), fullPage: true });
  await writeFile(path.join(artifactDir, 'catalog-sweep-report.json'), `${JSON.stringify({
    command: 'node tests/sagaMaintenanceCatalogSweep.browser.mjs',
    prerequisites: ['dist/ construit', 'saga-audit-dump-after.json', 'snapshot de maintenance'],
    data: '63 groupes figés injectés dans le cache public v5',
    publicLinks: publicLinks.length,
    pages: results,
    consoleErrors,
    pageErrors,
  }, null, 2)}\n`);
} finally {
  await browser.close();
  preview.kill('SIGTERM');
}

assert.deepEqual(pageErrors, [], 'aucune erreur de page');
assert.deepEqual(consoleErrors, [], 'aucune erreur console');
assert.equal(results.length, 63, '63 fiches visitées');
process.stdout.write(`saga catalog sweep: ${results.length} sagas, ${publicLinks.length} liens publics, artifacts=${artifactDir}\n`);
