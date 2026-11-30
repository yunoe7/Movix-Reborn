// Vérification visuelle Phase 2 : 63 fiches publiques × 4 largeurs.
// Contrôle les titres, affiches, logos, arrière-plans, associations, doublons,
// timeline, filtres et l'absence de suggestion non validée dans le catalogue.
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
const artifactDir = path.join(repo, 'docs/audits/saga-catalogue-quality/e2e/catalog-review');
await mkdir(artifactDir, { recursive: true });
const chromePath = process.env.SAGAS_E2E_CHROME
  || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const dump = JSON.parse(await readFile(
  path.join(repo, 'docs/saga-universe/audit/saga-audit-dump-after.json'), 'utf8',
));
const snapshot = JSON.parse(await readFile(
  path.join(repo, 'docs/saga-universe/audit/saga-maintenance-snapshot.json'), 'utf8',
));
const logoIndex = JSON.parse(await readFile(
  path.join(repo, 'docs/saga-universe/audit/saga-logo-index.json'), 'utf8',
));
const groups = dump.cache;
const logosBySlug = new Map(logoIndex.entries.map((entry) => [entry.slug, entry.logo?.path || null]));
assert.equal(dump.cache.length, 63, 'base figée : 63 sagas');
assert.equal(logoIndex.verified, 63, '63 logos vérifiés');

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
const viewports = [
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1440x900', width: 1440, height: 900 },
];
const results = [];
const consoleErrors = [];
const pageErrors = [];
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750"><rect width="500" height="750" fill="#202028"/></svg>';

const setupContext = async (viewport) => {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    locale: 'fr-FR',
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${viewport.name}: ${message.text()}`);
  });
  page.on('pageerror', (error) => pageErrors.push(`${viewport.name}: ${error.stack || error.message}`));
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
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const imageMatch = url.pathname.match(/^\/3\/(movie|tv)\/(\d+)\/images$/);
    if (url.hostname === 'api.themoviedb.org' && imageMatch) {
      const cached = snapshot.caches[`images:${imageMatch[1]}:${imageMatch[2]}`]?.value;
      return route.fulfill({ json: {
        posters: cached?.posters || [],
        backdrops: cached?.backdrops || [],
        logos: cached?.logos || [],
      } });
    }
    if (url.pathname.startsWith('/api/')) {
      return route.fulfill({ json: { success: true, ok: true, data: [], items: [], results: [] } });
    }
    if (url.origin === origin) return route.continue();
    const resourceType = route.request().resourceType();
    if (resourceType === 'script') {
      return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    }
    if (resourceType === 'stylesheet') {
      return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    }
    if (resourceType === 'font') {
      return route.fulfill({ status: 200, contentType: 'font/woff2', body: '' });
    }
    if (url.hostname === 'image.tmdb.org' || /\.(png|jpe?g|webp|gif|svg)$/i.test(url.pathname)) {
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
    }
    if (url.hostname === 'api.themoviedb.org') {
      return route.fulfill({ json: {
        posters: [], backdrops: [], logos: [], cast: [], crew: [],
        results: [], recommendations: { results: [] }, similar: { results: [] },
      } });
    }
    return route.fulfill({ json: { success: true, ok: true, data: [], items: [], results: [] } });
  });
  return { context, page };
};

const inspectPage = async (page, group, viewport) => {
  await page.goto(`${origin}/sagas/${group.slug}`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="saga-hero"]').waitFor({ timeout: 25000 });
  await page.locator('[data-testid="saga-timeline-item"]').first().waitFor({ timeout: 25000 });

  const title = await page.locator('[data-testid="saga-hero-title"]').innerText();
  assert.equal(title.trim(), group.name, `${viewport.name} ${group.slug}: titre`);

  const backdrop = group.backdrop_path
    ? await page.locator('.saga-universe-hero-backdrop').getAttribute('src')
    : null;
  if (group.backdrop_path) {
    assert.ok(backdrop?.includes(group.backdrop_path), `${viewport.name} ${group.slug}: arrière-plan`);
  } else {
    assert.equal(await page.locator('.saga-universe-hero-backdrop').count(), 0);
  }

  const expectedLogo = logosBySlug.get(group.slug);
  await page.waitForFunction((expected) => {
    const image = document.querySelector('[data-testid="saga-hero-logo"]');
    return Boolean(image) && (!expected || image.getAttribute('src')?.includes(expected));
  }, expectedLogo, { timeout: 25000 });
  const logo = await page.locator('[data-testid="saga-hero-logo"]').getAttribute('src');
  assert.ok(logo?.includes(expectedLogo), `${viewport.name} ${group.slug}: logo vérifié`);

  const rendered = await page.locator('[data-testid="saga-timeline-item"]').evaluateAll((nodes) => nodes.map((node) => {
    const links = [...node.querySelectorAll('a[href^="/movie/"], a[href^="/tv/"]')];
    return {
      key: links[0]?.getAttribute('href')?.replace(/^\/(movie|tv)\//, (_, type) => `${type}:`),
      title: links[1]?.textContent?.trim() || '',
    };
  }));
  assert.equal(rendered.length, group.items.length, `${viewport.name} ${group.slug}: nombre d’œuvres`);
  assert.equal(new Set(rendered.map((item) => item.key)).size, rendered.length, `${viewport.name} ${group.slug}: doublons`);
  const expectedTitles = new Map(group.items.map((item) => [`${item.media_type}:${item.id}`, item.title]));
  for (const item of rendered) {
    assert.equal(item.title, expectedTitles.get(item.key), `${viewport.name} ${group.slug}: titre d’œuvre ${item.key}`);
  }

  const movieCount = group.items.filter((item) => item.media_type === 'movie').length;
  const tvCount = group.items.filter((item) => item.media_type === 'tv' && !group.isAnime).length;
  await page.locator('[data-testid="saga-timeline-filter"][data-filter="movie"]').click();
  assert.equal(
    await page.locator('[data-testid="saga-timeline-item"]').count(), movieCount,
    `${viewport.name} ${group.slug}: filtre films`,
  );
  await page.locator('[data-testid="saga-timeline-filter"][data-filter="tv"]').click();
  assert.equal(
    await page.locator('[data-testid="saga-timeline-item"]').count(), tvCount,
    `${viewport.name} ${group.slug}: filtre séries`,
  );
  await page.locator('[data-testid="saga-timeline-filter"][data-filter="all"]').click();
  assert.equal(
    await page.locator('[data-testid="saga-timeline-item"]').count(), group.items.length,
    `${viewport.name} ${group.slug}: retour au filtre tous`,
  );

  const chronoButton = page.locator('[data-testid="saga-timeline-order-chronological"]');
  assert.equal(
    await chronoButton.isDisabled(), (group.chronologicalHints || []).length === 0,
    `${viewport.name} ${group.slug}: disponibilité de l’ordre chronologique`,
  );
  if (!(await chronoButton.isDisabled())) {
    await chronoButton.click();
    assert.equal(
      await page.locator('[data-testid="saga-timeline-item"]').count(), group.items.length,
      `${viewport.name} ${group.slug}: ordre chronologique`,
    );
    await page.locator('[data-testid="saga-timeline-order-release"]').click();
  }

  const body = await page.locator('body').innerText();
  for (const suggestion of snapshot.suggestions.filter((item) => item.status === 'review')) {
    assert.ok(!body.includes(suggestion.title), `${viewport.name} ${group.slug}: suggestion non publiée ${suggestion.title}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `${viewport.name} ${group.slug}: débordement horizontal ${overflow}`);

  return {
    slug: group.slug,
    works: group.items.length,
    rendered: rendered.length,
    logo: expectedLogo,
    backdrop: Boolean(group.backdrop_path),
    chronological: (group.chronologicalHints || []).length > 0,
    overflow,
  };
};

try {
  await waitForPreview();
  for (const viewport of viewports) {
    const { context, page } = await setupContext(viewport);
    try {
      const checked = [];
      for (const group of groups) checked.push(await inspectPage(page, group, viewport));
      await page.goto(`${origin}/sagas`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-testid="saga-catalog-stats"]').waitFor({ timeout: 25000 });
      await page.screenshot({
        path: path.join(artifactDir, `catalog-${viewport.name}.png`),
        fullPage: true,
      });
      results.push({ viewport: viewport.name, pages: checked.length, checked });
    } finally {
      await context.close();
    }
  }
  await writeFile(path.join(artifactDir, 'catalog-quality-report.json'), `${JSON.stringify({
    command: 'node tests/sagaCatalogQualityReview.browser.mjs',
    prerequisites: ['dist/ construit avec VITE_TMDB_API_KEY et VITE_SITE_URL', 'snapshot et index de logos présents'],
    data: '63 groupes figés du dump réel, 18 décisionsquality-review, 63 logos vérifiés',
    viewports: viewports.map((item) => item.name),
    checks: ['titre', 'arrière-plan', 'logo', 'œuvres', 'unicité', 'titres d’œuvres', 'filtres', 'timeline', 'absence de suggestion', 'débordement'],
    results,
    consoleErrors,
    pageErrors,
  }, null, 2)}\n`);
} finally {
  await browser.close();
  preview.kill('SIGTERM');
}

assert.deepEqual(pageErrors, [], 'aucune erreur de page');
assert.deepEqual(consoleErrors, [], 'aucune erreur console');
assert.equal(results.length, 4, '4 largeurs vérifiées');
assert.ok(results.every((entry) => entry.pages === 63), '63 fiches par largeur');
process.stdout.write(`${JSON.stringify({
  pages: results.reduce((total, entry) => total + entry.pages, 0),
  viewports: results.map((entry) => entry.viewport),
  artifacts: artifactDir,
}, null, 2)}\n`);
