/**
 * E2E ciblée « Saga Universe Premium » sur le build Vite réel.
 *
 * Relance (PowerShell) :
 *   $env:VITE_SITE_URL='https://movix.invalid'
 *   $env:VITE_TMDB_API_KEY='fixture-key'
 *   npm run build
 *   node tests/sagasFlow.browser.mjs
 *
 * Prérequis : dist/ à jour, playwright-core + Chrome local.
 * Le script lance `vite preview` sur un port libre, simule TMDB et les images,
 * vérifie catalogue, chronologie vérifiée, progression, favoris, connexions,
 * cinq viewports et reduced-motion. Il produit captures, trace et rapport dans
 * SAGAS_E2E_ARTIFACT_DIR (par défaut docs/saga-universe/after/e2e).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeModules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
  || 'C:/Users/Administrator/AppData/Local/Temp/opencode/seasonal-e2e-runtime/node_modules';
const runtimeRequire = createRequire(path.join(runtimeModules, 'noop.js'));
const { chromium } = runtimeRequire('playwright-core');

const artifactDir = process.env.SAGAS_E2E_ARTIFACT_DIR
  ? path.resolve(process.env.SAGAS_E2E_ARTIFACT_DIR)
  : path.join(repo, 'docs/saga-universe/after/e2e');
await mkdir(artifactDir, { recursive: true });

const chromePath = process.env.SAGAS_E2E_CHROME
  || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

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
    if (preview.exitCode !== null) throw new Error(`vite preview terminé : ${previewLog.slice(-1200)}`);
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* serveur pas encore prêt */ }
    await sleep(100);
  }
  throw new Error(`vite preview invariant : ${previewLog.slice(-1200)}`);
};

const sagaItem = (id, title, mediaType, releaseDate) => ({
  id,
  media_type: mediaType,
  title,
  name: title,
  overview: `Synopsis vérifié de ${title}.`,
  poster_path: '/fixture-poster.jpg',
  backdrop_path: '/fixture-backdrop.jpg',
  release_date: releaseDate,
  vote_average: 8,
  popularity: 100 - (id % 100),
});

// Les groupes sont volontairement sans chronologicalHints : le test prouve que
// les repères curatés sont retrouvés pour un cache déjà construit.
const sagaGroups = [
  {
    slug: 'star-wars', name: 'Star Wars',
    description: 'Saga vérifiée de test.', category: 'science-fiction',
    studios: ['Lucasfilm', 'Star Wars'],
    poster_path: '/fixture-poster.jpg', backdrop_path: '/fixture-backdrop.jpg',
    overview: 'Saga de test Star Wars.', source: 'tmdb-collection', collectionIds: [10],
    featured: true, isAnime: false,
    items: [
      sagaItem(11, 'Star Wars', 'movie', '1977-05-25'),
      sagaItem(1891, 'The Empire Strikes Back', 'movie', '1980-05-17'),
      sagaItem(1893, 'Star Wars: Episode I - The Phantom Menace', 'movie', '1999-05-19'),
      sagaItem(82856, 'The Mandalorian', 'tv', '2019-11-12'),
    ],
  },
  {
    slug: 'wizarding-world', name: 'Le Monde des sorciers',
    description: 'Univers vérifié de test.', category: 'fantasy',
    studios: ['Warner Bros.', 'Wizarding World'],
    poster_path: '/fixture-poster.jpg', backdrop_path: '/fixture-backdrop.jpg',
    overview: 'Saga de test Monde des sorciers.', source: 'tmdb-collection', collectionIds: [1241],
    featured: true, isAnime: false,
    items: [sagaItem(671, "Harry Potter and the Philosopher's Stone", 'movie', '2001-11-16')],
  },
  {
    slug: 'justice-league', name: 'Justice League',
    description: 'Ligue des justiciers de test.', category: 'superheroes',
    studios: ['DC', 'Warner Bros.'],
    poster_path: '/fixture-poster.jpg', backdrop_path: '/fixture-backdrop.jpg',
    overview: 'Saga de test Justice League.', source: 'franchise-search', collectionIds: [],
    featured: false, isAnime: false,
    items: [
      sagaItem(141052, 'Justice League', 'movie', '2017-11-17'),
      sagaItem(1618, 'Justice League', 'tv', '2001-11-17'),
    ],
  },
];

const seedStorage = (groups) => {
  const timestamp = Date.now();
  for (const language of ['fr-fr', 'en-us']) {
    const base = `movix_saga_franchise_index_v5_${language}`;
    localStorage.setItem(base, JSON.stringify({ timestamp, groups }));
    localStorage.setItem(`${base}_featured`, JSON.stringify({ timestamp, groups }));
  }
  localStorage.setItem('i18nextLng', 'fr-FR');
  localStorage.setItem('movix_intro_enabled', 'false');
  localStorage.setItem('watched_movie', JSON.stringify([{ id: 11, type: 'movie', title: 'Star Wars' }]));
  localStorage.setItem('watchlist_movie', JSON.stringify([{ id: 1893, type: 'movie', title: 'Episode I' }]));
  localStorage.setItem('saga_favorite_star-wars', '1');
};

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750"><rect width="500" height="750" fill="#202028"/><text x="250" y="375" fill="#d1d5db" font-size="42" text-anchor="middle">MOVIX</text></svg>';
const fixtureLogoRequests = [];

const routeExternal = async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin === origin) return route.continue();
  if (url.hostname === 'image.tmdb.org' || /\.(png|jpe?g|webp|gif|svg)$/i.test(url.pathname)) {
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
  }
  if (url.hostname === 'api.themoviedb.org') {
    const parts = url.pathname.split('/').filter(Boolean);
    const resource = parts[1];
    const id = Number(parts[2]);
    if (['movie', 'tv'].includes(resource) && /\/images$/.test(url.pathname)) {
      if (id === 11) fixtureLogoRequests.push({ mediaType: resource, id });
      return route.fulfill({ json: {
        posters: [], backdrops: [],
        logos: id === 11
          ? [{ file_path: '/fixture-logo.svg', iso_639_1: 'fr', vote_average: 9 }]
          : [],
      } });
    }
    if (['movie', 'tv'].includes(resource) && /\/credits$/.test(url.pathname)) {
      return route.fulfill({ json: {
        cast: [{ id: 901, name: 'Acteur Fixture', character: 'Héros Fixture', profile_path: null }],
        crew: [{ id: 902, name: 'Réalisateur Fixture', job: 'Director', profile_path: null }],
      } });
    }
    return route.fulfill({ json: {
      id, media_type: resource, title: `Film fixture ${id}`, name: `Série fixture ${id}`,
      overview: 'Fixture E2E.', poster_path: '/fixture-poster.jpg',
      backdrop_path: '/fixture-backdrop.jpg', release_date: '2019-01-01',
      first_air_date: '2019-01-01', vote_average: 8, popularity: 50,
      genres: [], videos: { results: [] }, images: { posters: [], backdrops: [], logos: [] },
      credits: { cast: [], crew: [] }, recommendations: { results: [] }, similar: { results: [] },
      external_ids: {},
    } });
  }
  if (request.resourceType() === 'script' || /\.js(?:$|\?)/i.test(url.pathname)) {
    return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* fixture no-op */' });
  }
  if (request.resourceType() === 'stylesheet') {
    return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
  }
  return route.fulfill({ json: { success: true, ok: true, data: [], items: [], results: [] } });
};

const layoutMetrics = (page) => page.evaluate(() => {
  const visible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };
  const rectOf = (testId) => {
    const element = document.querySelector(`[data-testid="${testId}"]`);
    if (!element || !visible(element)) return null;
    const rect = element.getBoundingClientRect();
    return { left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width), top: Math.round(rect.top), bottom: Math.round(rect.bottom) };
  };
  const brokenImages = Array.from(document.images)
    .filter((image) => visible(image) && image.complete && image.naturalWidth === 0)
    .map((image) => (image.currentSrc || image.src || '').slice(-90));
  const clipped = Array.from(document.querySelectorAll('h1,h2,h3,p,button'))
    .filter((element) => {
      if (!visible(element)) return false;
      const style = getComputedStyle(element);
      if (style.textOverflow === 'ellipsis' || style.overflowX === 'auto' || style.overflowX === 'scroll') return false;
      return element.scrollWidth > element.clientWidth + 3 && element.clientWidth > 0;
    })
    .map((element) => `${element.tagName}:${(element.textContent || '').trim().slice(0, 45)}`)
    .slice(0, 12);
  const animation = (selector) => {
    const element = document.querySelector(selector);
    return element ? getComputedStyle(element).animationName : null;
  };
  const header = document.querySelector('header');
  const heroGrid = document.querySelector('[data-testid="saga-hero-grid"]');
  return {
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    headerBottom: header ? Math.round(header.getBoundingClientRect().bottom) : 0,
    heroGrid: Boolean(heroGrid),
    squareBackground: Boolean(document.querySelector('[data-square-bg]')),
    favoriteInHero: Boolean(document.querySelector('[data-testid="saga-hero"] [data-testid="saga-favorite"]')),
    hero: rectOf('saga-hero'),
    stats: rectOf('saga-stats') || rectOf('saga-catalog-stats'),
    timeline: rectOf('saga-timeline'),
    connections: rectOf('saga-connections'),
    brokenImages,
    clipped,
    animation: { hero: animation('.saga-universe-hero-backdrop'), timeline: animation('.saga-timeline-item') },
  };
});

const allViewports = [
  { name: 'mobile', width: 390, height: 844, reducedMotion: 'no-preference' },
  { name: 'tablet', width: 768, height: 1024, reducedMotion: 'no-preference' },
  { name: 'laptop', width: 1366, height: 768, reducedMotion: 'no-preference' },
  { name: 'grand-desktop', width: 1920, height: 1080, reducedMotion: 'no-preference' },
  { name: 'reduced-motion', width: 390, height: 844, reducedMotion: 'reduce' },
];
const viewports = process.env.SAGAS_E2E_VIEWPORT
  ? allViewports.filter((item) => item.name === process.env.SAGAS_E2E_VIEWPORT)
  : allViewports;

const report = {
  command: 'PowerShell: set VITE_SITE_URL=https://movix.invalid and VITE_TMDB_API_KEY=fixture-key; npm run build; node tests/sagasFlow.browser.mjs',
  prerequisites: ['dist/ construit avec VITE_SITE_URL et VITE_TMDB_API_KEY', 'playwright-core', 'Chrome local'],
  fixtures: {
    sagaSlugs: sagaGroups.map((group) => group.slug),
    watchedMovieIds: [11],
    watchlistMovieIds: [1893],
    sagaFavorite: 'star-wars',
    network: 'TMDB et images simulés, reste du réseau externe interrompu',
  },
  expected: [
    'catalogue : statistiques, recherche, tri, statut et favoris sans rechargement',
    'fiche : chronologie vérifiée distincte de la sortie, œuvres non classées signalées',
    'progression et statuts dérivés de clés de profil existantes, sans écriture au montage',
    'connexions uniquement issues des relations vérifiées',
    'aucun débordement horizontal, image cassée ou texte coupé aux cinq viewports',
    'catalogue et hero sans grille ni motif, hero collé sous la navigation, aucun bouton Favori dans la progression',
    'reduced-motion : animations et transitions neutralisées',
  ],
  viewports: [],
  checks: [],
  artifacts: [],
};

const browser = await chromium.launch({ headless: true, executablePath: chromePath });
let failure = null;

try {
  await waitForPreview();

  for (const viewport of viewports) {
    const logoRequestStart = fixtureLogoRequests.length;
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      reducedMotion: viewport.reducedMotion,
      serviceWorkers: 'block',
    });
    await context.addInitScript(seedStorage, sagaGroups);
    await context.route('**/*', routeExternal);

    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
    });

    const tracePath = path.join(artifactDir, `sagas-${viewport.name}.zip`);
    await context.tracing.start({ screenshots: true, snapshots: true });

    await page.goto(`${origin}/sagas`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('saga-catalog-stats').waitFor({ timeout: 20000 });

    const catalogShot = path.join(artifactDir, `${viewport.name}-catalog.png`);
    await page.screenshot({ path: catalogShot, fullPage: false });
    report.artifacts.push(path.relative(repo, catalogShot));

    const catalogMetrics = await layoutMetrics(page);
    assert.ok(catalogMetrics.overflow <= 2, `${viewport.name}: débordement catalogue ${catalogMetrics.overflow}px`);
    assert.deepEqual(catalogMetrics.brokenImages, [], `${viewport.name}: images cassées sur le catalogue`);
    assert.equal(catalogMetrics.squareBackground, false, `${viewport.name}: grille SquareBackground sur le catalogue`);
    assert.equal(catalogMetrics.heroGrid, false, `${viewport.name}: quadrillage sur le catalogue`);

    await page.getByPlaceholder(/Rechercher une saga/).fill('wizarding');
    await page.getByText('Résultats').waitFor();
    assert.equal(await page.locator('.movix-media-card').count(), 1, `${viewport.name}: recherche instantanée`);
    await page.getByPlaceholder(/Rechercher une saga/).fill('');

    await page.getByTestId('saga-favorites-filter').click();
    await page.getByText('Résultats').waitFor();
    assert.equal(await page.locator('.movix-media-card').count(), 1, `${viewport.name}: filtre favori`);
    await page.getByTestId('saga-favorites-filter').click();

    await page.getByTestId('saga-status-filter').filter({ hasText: 'En cours' }).click();
    await page.getByText('Résultats').waitFor();
    assert.equal(await page.locator('.movix-media-card').count(), 1, `${viewport.name}: filtre statut dérivé`);
    await page.getByTestId('saga-status-filter').filter({ hasText: 'Tout' }).click();

    await page.getByTestId('saga-sort').selectOption('az');
    const firstName = (await page.locator('.movix-media-card h3').first().textContent() || '').trim();
    assert.equal(firstName, 'Justice League', `${viewport.name}: tri A → Z`);
    report.checks.push({ name: `${viewport.name}_catalog_filters_and_sort`, passed: true, firstName });

    await page.goto(`${origin}/sagas/star-wars`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('saga-hero').waitFor({ timeout: 20000 });
    await page.getByTestId('saga-connections').waitFor();

    const detailShot = path.join(artifactDir, `${viewport.name}-star-wars.png`);
    await page.screenshot({ path: detailShot, fullPage: false });
    report.artifacts.push(path.relative(repo, detailShot));

    const detailMetrics = await layoutMetrics(page);
    assert.ok(detailMetrics.overflow <= 2, `${viewport.name}: débordement fiche ${detailMetrics.overflow}px`);
    assert.deepEqual(detailMetrics.brokenImages, [], `${viewport.name}: images cassées sur la fiche`);
    assert.deepEqual(detailMetrics.clipped, [], `${viewport.name}: textes coupés sur la fiche`);
    for (const key of ['hero', 'stats', 'timeline', 'connections']) {
      const rect = detailMetrics[key];
      assert.ok(rect, `${viewport.name}: section ${key} absente`);
      assert.ok(rect.left >= -2 && rect.right <= viewport.width + 2, `${viewport.name}: section ${key} hors viewport`);
    }
    assert.ok(
      detailMetrics.hero.top - detailMetrics.headerBottom <= 8,
      `${viewport.name}: trou sombre entre navigation et hero (${detailMetrics.hero.top - detailMetrics.headerBottom}px)`,
    );
    assert.equal(detailMetrics.favoriteInHero, false, `${viewport.name}: bouton Favori-retiré du bloc de progression`);
    assert.equal(detailMetrics.heroGrid, false, `${viewport.name}: quadrillage sur l'image du hero`);
    assert.equal(detailMetrics.squareBackground, false, `${viewport.name}: grille SquareBackground sur la fiche`);

    if (viewport.reducedMotion === 'reduce') {
      assert.equal(detailMetrics.animation.hero, 'none', 'reduced-motion doit neutraliser le hero');
      assert.equal(detailMetrics.animation.timeline, 'none', 'reduced-motion doit neutraliser la timeline');
    }
    report.checks.push({ name: `${viewport.name}_layout_and_images`, passed: true, detailMetrics });

    const heroText = await page.getByTestId('saga-hero-progress').innerText();
    assert.match(heroText, /1\/4/, `${viewport.name}: progression initiale`);
    assert.ok(
      fixtureLogoRequests.slice(logoRequestStart).some((request) => request.mediaType === 'movie' && request.id === 11),
      `${viewport.name}: requête logo TMDB attendue ; reconstruire avec VITE_TMDB_API_KEY=fixture-key`,
    );
    const logoCount = await page.getByTestId('saga-hero-logo').count();
    assert.equal(logoCount, 1, `${viewport.name}: logo TMDB vérifié`);
    assert.match(await page.locator('[data-testid="saga-connections"]').innerText(), /Acteur Fixture/, `${viewport.name}: crédits vérifiés`);

    const firstRelease = (await page.locator('[data-testid="saga-timeline-item"]').first().innerText()).trim();
    assert.ok(firstRelease.includes('Star Wars'), `${viewport.name}: ordre de sortie`);
    assert.ok(!firstRelease.includes('Episode I'), `${viewport.name}: Episode I ne doit pas être premier en sortie`);

    await page.getByTestId('saga-timeline-order-chronological').click();
    const firstChronological = (await page.locator('[data-testid="saga-timeline-item"]').first().innerText()).trim();
    assert.ok(firstChronological.includes('Episode I'), `${viewport.name}: ordre chronologique vérifié`);
    const unverifiedCount = await page.locator('[data-testid="saga-timeline-item"][data-verified="false"]').count();
    assert.equal(unverifiedCount, 3, `${viewport.name}: les œuvres sans repère curaté restent non classées`);
    report.checks.push({ name: `${viewport.name}_verified_chronology`, passed: true, unverifiedCount });

    await page.getByTestId('saga-timeline-filter').filter({ hasText: 'Films' }).click();
    assert.equal(await page.locator('[data-testid="saga-timeline-item"]').count(), 3, `${viewport.name}: filtre films`);
    await page.getByTestId('saga-timeline-filter').filter({ hasText: 'Spin-offs' }).click();
    assert.match(await page.getByTestId('saga-timeline').innerText(), /Aucune œuvre/, `${viewport.name}: catégorie non vérifiée explicitement vide`);
    await page.getByTestId('saga-timeline-filter').filter({ hasText: 'Tout' }).click();

    const empireCard = page.locator('[data-testid="saga-timeline-item"]').filter({ hasText: 'The Empire Strikes Back' });
    await empireCard.getByTestId('saga-work-watched').click();
    await page.getByTestId('saga-hero-progress').getByText('2/4').waitFor({ timeout: 5000 });
    const storedWatched = await page.evaluate(() => JSON.parse(localStorage.getItem('watched_movie') || '[]'));
    assert.ok(storedWatched.some((item) => item.id === 1891), `${viewport.name}: marque watch persistée`);

    await page.getByTestId('saga-status-option').filter({ hasText: 'Vu' }).click();
    await page.getByTestId('saga-status-clear').waitFor({ timeout: 5000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('saga_status_star-wars')), 'completed', `${viewport.name}: statut saga syncable`);
    await page.getByTestId('saga-status-clear').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('saga_status_star-wars')), null, `${viewport.name}: retour au statut dérivé`);
    report.checks.push({ name: `${viewport.name}_progress_and_status`, passed: true });

    await page.goto(`${origin}/sagas/justice-league`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('saga-connections').waitFor();
    const connectionsText = await page.getByTestId('saga-connections').innerText();
    assert.match(connectionsText, /Batman/, `${viewport.name}: relation vérifiée Batman`);
    assert.match(connectionsText, /Superman/, `${viewport.name}: relation vérifiée Superman`);
    report.checks.push({ name: `${viewport.name}_verified_connections`, passed: true });

    await context.tracing.stop({ path: tracePath });
    report.artifacts.push(path.relative(repo, tracePath));

    assert.deepEqual(pageErrors, [], `${viewport.name}: erreurs JavaScript`);
    assert.deepEqual(consoleErrors, [], `${viewport.name}: erreurs console`);
    report.viewports.push({ ...viewport, catalogMetrics, detailMetrics, pageErrors, consoleErrors });
    await context.close();
  }

  const reportPath = path.join(artifactDir, 'report.json');
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  report.artifacts.push(path.relative(repo, reportPath));
  console.log(`sagas flow: ${report.checks.length} checks passed; artifacts=${artifactDir}`);
} catch (error) {
  failure = error instanceof Error ? error.stack || error.message : String(error);
  report.failure = failure;
  const reportPath = path.join(artifactDir, 'report.json');
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(failure);
} finally {
  await browser.close();
  preview.kill('SIGTERM');
}

if (failure) process.exitCode = 1;
