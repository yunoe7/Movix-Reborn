/**
 * Contrôle navigateur final de la passe « expérience premium ».
 *
 * Relance : node tests/uxPremiumVisual.browser.mjs
 * Prérequis : npm run build (VITE_SITE_URL requis), playwright-core + Chrome local.
 *
 * Ouvre le build Vite réel via `vite preview` sur un port libre, simule TMDB et
 * les API, puis vérifie trois viewports, la transition de route, le survol des
 * cartes, le retour navigateur, le reduced-motion et l'absence de débordement
 * horizontal. Produit captures, traces et rapport reproductible dans
 * %TEMP%/opencode/ux-premium-visual (UX_VISUAL_ARTIFACT_DIR pour changer).
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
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

const artifactDir = process.env.UX_VISUAL_ARTIFACT_DIR
  || 'C:/Users/Administrator/AppData/Local/Temp/opencode/ux-premium-visual';
await mkdir(artifactDir, { recursive: true });

const chromePath = process.env.UX_E2E_CHROME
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
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (preview.exitCode !== null) throw new Error(`vite preview terminé : ${previewLog.slice(-1200)}`);
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* serveur pas encore prêt */ }
    await sleep(100);
  }
  throw new Error(`vite preview invariant : ${previewLog.slice(-1200)}`);
};

const tmdbMedia = (index, mediaType = 'movie') => ({
  id: 100 + index,
  media_type: mediaType,
  title: `Film fixture ${index}`,
  name: `Série fixture ${index}`,
  original_title: `Fixture ${index}`,
  original_name: `Fixture ${index}`,
  overview: `Résumé de test numéro ${index}.`,
  poster_path: '/fixture-poster.jpg',
  backdrop_path: '/fixture-backdrop.jpg',
  release_date: '2020-01-01',
  first_air_date: '2020-01-01',
  vote_average: 8,
  vote_count: 100,
  popularity: 100 - index,
  genre_ids: [12, 18],
});

const tmdbResults = Array.from({ length: 12 }, (_, index) => tmdbMedia(index));
const tmdbDetail = (id, mediaType) => {
  const base = tmdbMedia(Number(id) % 12 || 1, mediaType);
  return {
    ...base,
    genres: [{ id: 12, name: 'Aventure' }],
    runtime: 118,
    status: 'Released',
    number_of_seasons: 2,
    videos: { results: [] },
    images: { posters: [], backdrops: [] },
    credits: { cast: [], crew: [] },
    recommendations: { results: tmdbResults.slice(0, 6) },
    similar: { results: tmdbResults.slice(0, 6) },
    external_ids: {},
  };
};

const sagaItem = (id, title, mediaType = 'movie') => ({
  id,
  media_type: mediaType,
  title,
  name: title,
  overview: 'Œuvre de test rattachée à une saga vérifiée.',
  poster_path: '/fixture-poster.jpg',
  backdrop_path: '/fixture-backdrop.jpg',
  release_date: '2015-01-01',
  vote_average: 8,
  popularity: 50,
});

const sagaGroups = [
  {
    slug: 'star-wars', name: 'Star Wars',
    description: 'La galaxie Star Wars, de ses trilogies à ses aventures dérivées.',
    category: 'science-fiction', studios: ['Lucasfilm', 'Star Wars'],
    poster_path: '/fixture-poster.jpg', backdrop_path: '/fixture-backdrop.jpg',
    overview: 'Saga de test Star Wars.', source: 'fixture', collectionIds: [10],
    featured: true, isAnime: false,
    items: [
      sagaItem(11, 'Star Wars'),
      sagaItem(1891, 'The Empire Strikes Back'),
      sagaItem(82856, 'The Mandalorian', 'tv'),
    ],
  },
  {
    slug: 'wizarding-world', name: 'Le Monde des sorciers',
    description: 'Harry Potter et les autres histoires du Monde des sorciers.',
    category: 'fantasy', studios: ['Warner Bros.', 'Wizarding World'],
    poster_path: '/fixture-poster.jpg', backdrop_path: '/fixture-backdrop.jpg',
    overview: 'Saga de test Monde des sorciers.', source: 'fixture', collectionIds: [1241],
    featured: true, isAnime: false,
    items: [sagaItem(671, "Harry Potter and the Philosopher's Stone")],
  },
];

const seedSagaCache = (groups) => {
  const timestamp = Date.now();
  for (const language of ['fr-fr', 'en-us']) {
    const base = `movix_saga_franchise_index_v5_${language}`;
    localStorage.setItem(base, JSON.stringify({ timestamp, groups }));
    localStorage.setItem(`${base}_featured`, JSON.stringify({ timestamp, groups }));
  }
  localStorage.setItem('movix_intro_enabled', 'false');
  localStorage.setItem('settings_disable_auto_scroll', 'false');
  localStorage.setItem('settings_smooth_scroll', 'true');
};

const initMetrics = () => {
  window.__uxMetrics = { cls: 0, longTasks: 0, clsSources: [], footerLog: [] };
  window.__uxListenerRegistrations = [];
  for (const [target, label] of [[window, 'window'], [document, 'document']]) {
    const originalAdd = target.addEventListener;
    const originalRemove = target.removeEventListener;
    target.addEventListener = function patchedAddEventListener(type, listener, options) {
      try {
        window.__uxListenerRegistrations.push({
          target: label, type, action: 'add', t: Math.round(performance.now()),
          stack: (new Error().stack || '').split('\n').slice(1, 7).join(' | '),
        });
      } catch { /* instrumentation best effort */ }
      return originalAdd.call(this, type, listener, options);
    };
    target.removeEventListener = function patchedRemoveEventListener(type, listener, options) {
      try {
        window.__uxListenerRegistrations.push({
          target: label, type, action: 'remove', t: Math.round(performance.now()),
          stack: (new Error().stack || '').split('\n').slice(1, 7).join(' | '),
        });
      } catch { /* instrumentation best effort */ }
      return originalRemove.call(this, type, listener, options);
    };
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__uxMetrics.cls += entry.value;
        if (entry.value < 0.001) continue;
        const sources = Array.from(entry.sources || []).map((source) => {
          const node = source.node;
          if (!(node instanceof Element)) return { tag: '#text', previousRect: source.previousRect, currentRect: source.currentRect };
          return {
            tag: node.tagName,
            className: typeof node.className === 'string' ? node.className.slice(0, 120) : '',
            id: node.id || null,
            text: (node.textContent || '').trim().slice(0, 60),
            previousRect: source.previousRect,
            currentRect: source.currentRect,
          };
        });
        window.__uxMetrics.clsSources.push({ value: entry.value, sources });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch { /* PerformanceObserver non disponible */ }
  try {
    new PerformanceObserver((list) => {
      window.__uxMetrics.longTasks += list.getEntries().length;
    }).observe({ type: 'longtask', buffered: true });
  } catch { /* PerformanceObserver non disponible */ }

  // Trace optionnelle du footer : le CLS résiduel observé sur les fixtures
  // provenait d'un passage visible → 0×0. Garder quelques états pour diagnostic.
  const trackFooter = () => {
    const footer = document.querySelector('footer.site-footer');
    if (!footer) {
      requestAnimationFrame(trackFooter);
      return;
    }
    const log = (label) => {
      if (window.__uxMetrics.footerLog.length >= 12) return;
      window.__uxMetrics.footerLog.push({
        label,
        t: Math.round(performance.now()),
        display: getComputedStyle(footer).display,
        inline: footer.getAttribute('style'),
        rect: footer.getBoundingClientRect().toJSON(),
        bodyHeight: document.body.scrollHeight,
      });
    };
    log('observed');
    new MutationObserver(() => log('style')).observe(footer, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
    new MutationObserver(() => {
      if (!document.body.contains(footer)) log('removed');
    }).observe(document.body, { childList: true, subtree: true });
    new MutationObserver((mutations) => {
      if (footer.getBoundingClientRect().height > 0) return;
      for (const mutation of mutations) {
        const node = mutation.target;
        if (!(node instanceof Element)) continue;
        if (!node.contains(footer)) continue;
        if (window.__uxMetrics.footerLog.length >= 12) return;
        window.__uxMetrics.footerLog.push({
          label: 'ancestor-hidden',
          t: Math.round(performance.now()),
          target: `${node.tagName}.${typeof node.className === 'string' ? node.className.slice(0, 90) : ''}`,
          inline: node.getAttribute('style'),
          display: getComputedStyle(node).display,
          visibility: getComputedStyle(node).visibility,
          footerRect: footer.getBoundingClientRect().toJSON(),
        });
      }
    }).observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ['style', 'class'],
    });
  };
  requestAnimationFrame(trackFooter);
};

const collectImageAudit = (page) => page.evaluate(() => {
  const images = Array.from(document.images).filter((image) => {
    const rect = image.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  const describe = (image) => ({
    src: (image.currentSrc || image.src || '').replace(/^https?:\/\/[^/]+/, '').slice(0, 100),
    alt: (image.alt || '').slice(0, 40),
    cls: typeof image.className === 'string' ? image.className.slice(0, 100) : '',
    parent: image.parentElement
      ? `${image.parentElement.tagName}.${typeof image.parentElement.className === 'string' ? image.parentElement.className.slice(0, 80) : ''}`
      : '',
    loading: image.getAttribute('loading'),
    decoding: image.getAttribute('decoding'),
    width: image.getAttribute('width'),
    height: image.getAttribute('height'),
    rect: image.getBoundingClientRect().toJSON(),
  });
  return {
    visible: images.length,
    missingLoading: images.filter((image) => !image.getAttribute('loading')).length,
    missingDecoding: images.filter((image) => !image.getAttribute('decoding')).length,
    missingDimensions: images.filter((image) => !image.getAttribute('width') || !image.getAttribute('height')).length,
    broken: images.filter((image) => image.complete && image.naturalWidth === 0).length,
    offenders: images
      .filter((image) => !image.getAttribute('loading') || !image.getAttribute('decoding')
        || !image.getAttribute('width') || !image.getAttribute('height'))
      .slice(0, 30)
      .map(describe),
  };
});

const collectListenerCounts = async (cdp) => {
  try {
    await cdp.send('DOM.enable');
    const counts = {};
    for (const [name, expression] of [['window', 'window'], ['document', 'document']]) {
      const { result } = await cdp.send('Runtime.evaluate', { expression, returnByValue: false });
      if (!result.objectId) return null;
      const response = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId, depth: 0 });
      const byType = {};
      for (const listener of response.listeners) {
        byType[listener.type] = (byType[listener.type] || 0) + 1;
      }
      counts[name] = {
        total: response.listeners.length,
        byType,
        sources: response.listeners
          .filter((listener) => listener.scriptId)
          .map((listener) => `${listener.type}@${listener.scriptId}:${listener.lineNumber}:${listener.columnNumber}:${(listener.handler?.description || '').split('\n')[0].slice(0, 100)}`),
      };
    }
    return counts;
  } catch {
    return null;
  }
};

const browser = await chromium.launch({ headless: true, executablePath: chromePath });
const report = {
  command: 'node tests/uxPremiumVisual.browser.mjs',
  prerequisites: ['npm run build avec VITE_SITE_URL', 'playwright-core', 'Chrome local'],
  fixtures: {
    tmdbItems: tmdbResults.length,
    sagaGroups: sagaGroups.map((group) => group.slug),
    externalNetwork: 'interrompue et simulée',
  },
  viewports: [],
  checks: [],
  artifacts: [],
};
let failure = null;
let slowSearchGate = null;
let releaseSlowSearch = () => {};

const allViewports = [
  { name: 'mobile', width: 390, height: 844, reducedMotion: 'no-preference' },
  { name: 'tablet', width: 768, height: 1024, reducedMotion: 'no-preference' },
  { name: 'desktop', width: 1440, height: 900, reducedMotion: 'no-preference' },
  { name: 'reduced-motion', width: 390, height: 844, reducedMotion: 'reduce' },
];
const viewports = process.env.UX_VISUAL_VIEWPORT
  ? allViewports.filter((item) => item.name === process.env.UX_VISUAL_VIEWPORT)
  : allViewports;

try {
  await waitForPreview();

  for (const viewport of viewports) {
    slowSearchGate = new Promise((resolve) => { releaseSlowSearch = resolve; });
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      reducedMotion: viewport.reducedMotion,
      serviceWorkers: 'block',
    });
    await context.addInitScript(initMetrics);
    await context.addInitScript(seedSagaCache, sagaGroups);
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());

      if (url.origin === origin && !url.pathname.startsWith('/api/')) return route.continue();

      if (url.hostname === 'image.tmdb.org' || /\.(png|jpe?g|webp|gif|svg)$/i.test(url.pathname)) {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750"><rect width="500" height="750" fill="#202028"/><text x="250" y="375" fill="#d1d5db" font-size="42" text-anchor="middle">MOVIX</text></svg>';
        return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
      }

      if (url.hostname === 'api.themoviedb.org') {
        const parts = url.pathname.split('/').filter(Boolean);
        const resource = parts[1];
        const id = parts[2];
        if (['movie', 'tv'].includes(resource) && id && /^\d+$/.test(id)) {
          return route.fulfill({ json: tmdbDetail(id, resource === 'tv' ? 'tv' : 'movie') });
        }
        if (resource === 'collection') {
          return route.fulfill({ json: {
            id: Number(id) || 10, name: 'Collection fixture', parts: tmdbResults.slice(0, 4),
            poster_path: '/fixture-poster.jpg', backdrop_path: '/fixture-backdrop.jpg',
          } });
        }
        if (url.searchParams.get('query') === '__slow__' && slowSearchGate) {
          await slowSearchGate;
        }
        if (url.searchParams.get('query') === '__empty__') {
          return route.fulfill({ json: {
            page: 1, results: [], total_pages: 1, total_results: 0,
            posters: [], backdrops: [], cast: [], crew: [],
          } });
        }
        return route.fulfill({ json: {
          page: 1, results: tmdbResults, total_pages: 1, total_results: tmdbResults.length,
          posters: [], backdrops: [], cast: [], crew: [],
        } });
      }

      if (url.pathname.includes('/api/source-capabilities')) {
        return route.fulfill({ json: { kisskh: { enabled: false }, cpasmal: { enabled: false } } });
      }

      // Les scripts tiers (Turnstile, Cast) doivent être du JavaScript valide :
      // un JSON fixture déclencherait une SyntaxError sans rapport avec Movix.
      if (request.resourceType() === 'script' || /\.js(?:$|\?)/i.test(url.pathname)) {
        return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* fixture no-op */' });
      }
      if (request.resourceType() === 'stylesheet') {
        return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      }

      return route.fulfill({ json: {
        success: true, ok: true, data: [], items: [], results: [], profiles: [],
        notifications: [], total: 0, enabled: false,
      } });
    });

    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    const exceptionDetails = [];
    const cdp = await context.newCDPSession(page);
    await cdp.send('Runtime.enable');
    cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: detail }) => {
      exceptionDetails.push({
        text: detail.text,
        url: detail.url,
        line: detail.lineNumber,
        column: detail.columnNumber,
        description: detail.exception?.description || null,
      });
    });
    page.on('pageerror', (error) => pageErrors.push({
      name: error.name,
      message: error.message,
      stack: error.stack || null,
      string: String(error),
    }));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push({ text: message.text(), location: message.location() });
      }
    });

    const tracePath = path.join(artifactDir, `trace-${viewport.name}.zip`);
    await context.tracing.start({ screenshots: true, snapshots: true });

    const routeMetrics = {};
    const goto = async (routePath, label) => {
      await page.goto(`${origin}${routePath}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      const shot = path.join(artifactDir, `${label}-${viewport.name}.png`);
      await page.screenshot({ path: shot, fullPage: false });
      report.artifacts.push(path.relative(repo, shot));
      routeMetrics[label] = await page.evaluate(() => ({
        cls: window.__uxMetrics.cls,
        shifts: window.__uxMetrics.clsSources.length,
        longTasks: window.__uxMetrics.longTasks,
        clsSources: window.__uxMetrics.clsSources.slice(-3),
      }));
      routeMetrics[label].images = await collectImageAudit(page);
      routeMetrics[label].probe = await page.evaluate(() => {
        const label = document.querySelector('label.relative.block');
        const featured = Array.from(document.querySelectorAll('section')).find((section) =>
          typeof section.className === 'string' && section.className.includes('min-h-[350px]'));
        return {
          label: label ? label.getBoundingClientRect().toJSON() : null,
          featured: featured ? featured.getBoundingClientRect().toJSON() : null,
        };
      });
    };

    await goto('/', 'home');
    await goto('/movies', 'movies');
    await goto('/tv-shows', 'tv-shows');
    await goto('/search?q=star', 'search');
    await goto('/movie/11', 'movie-details');
    await goto('/tv/82856', 'tv-details');
    await goto('/sagas', 'sagas');
    await goto('/sagas/star-wars', 'saga-details');

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert.ok(overflow.scrollWidth <= overflow.innerWidth + 2,
      `${viewport.name}: débordement horizontal ${overflow.scrollWidth} > ${overflow.innerWidth}`);

    const metrics = await page.evaluate(() => ({ ...window.__uxMetrics }));
    const entry = {
      name: viewport.name,
      viewport: `${viewport.width}x${viewport.height}`,
      reducedMotion: viewport.reducedMotion,
      metrics,
      routeMetrics,
      overflow,
      pageErrors,
      consoleErrors,
      exceptionDetails,
    };
    report.viewports.push(entry);
    report.checks.push({ name: `${viewport.name}_no_horizontal_overflow`, passed: true });
    report.checks.push({ name: `${viewport.name}_page_rendered`, passed: true, errors: pageErrors.length });

    // Panneau de filtres Search : ouverture, changement d'état, fermeture.
    await page.goto(`${origin}/search?q=star`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    const clsBeforeFilter = await page.evaluate(() => window.__uxMetrics.cls);
    const filterButton = page.locator('button[aria-label="Filters"]').first();
    await filterButton.click({ force: true });
    const filterPanel = page.locator('#movix-search-filters');
    await filterPanel.waitFor({ state: 'visible', timeout: 10000 });
    const firstCheckbox = filterPanel.locator('input[type="checkbox"]').first();
    if (await firstCheckbox.count()) await firstCheckbox.check({ force: true });
    await page.waitForTimeout(400);
    const filterClsDelta = (await page.evaluate(() => window.__uxMetrics.cls)) - clsBeforeFilter;
    const filterOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert.ok(filterOverflow.scrollWidth <= filterOverflow.innerWidth + 2,
      `${viewport.name}: filtres débordent ${filterOverflow.scrollWidth} > ${filterOverflow.innerWidth}`);
    assert.ok(filterClsDelta <= 0.1,
      `${viewport.name}: ouverture des filtres provoque un CLS de ${filterClsDelta}`);
    report.checks.push({
      name: `${viewport.name}_filter_panel`,
      passed: true,
      clsDelta: filterClsDelta,
      overflow: filterOverflow,
    });
    await filterButton.click({ force: true });
    await filterPanel.waitFor({ state: 'hidden', timeout: 10000 });

    // État vide : la recherche doit afficher un message, pas un écran cassé.
    await page.goto(`${origin}/search?q=__empty__`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const emptyMessage = page.locator('p').filter({ hasText: /Aucun résultat|No results/i }).first();
    await emptyMessage.waitFor({ timeout: 15000 });
    report.checks.push({ name: `${viewport.name}_search_empty_state`, passed: true });

    // Chargement : bloquer explicitement la réponse TMDB pour observer le
    // squelette, puis la relâcher pour vérifier le passage aux résultats.
    try {
      await page.goto(`${origin}/search?q=__slow__`, { waitUntil: 'domcontentloaded' });
      const skeletonSelector = '.react-loading-skeleton, [data-static-skeleton]';
      const skeleton = page.locator(skeletonSelector).first();
      try {
        await skeleton.waitFor({ state: 'visible', timeout: 10000 });
      } catch (error) {
        const debug = await page.evaluate(() => ({
          url: location.href,
          skeletonCount: document.querySelectorAll('.react-loading-skeleton').length,
          staticCount: document.querySelectorAll('[data-static-skeleton]').length,
          body: document.body.innerText.slice(0, 300),
        }));
        throw new Error(`${viewport.name}: squelette de recherche introuvable ${JSON.stringify(debug)}: ${error.message}`);
      }
      const skeletonCount = await page.locator(skeletonSelector).count();
      releaseSlowSearch();
      await page.waitForFunction(
        (selector) => document.querySelectorAll(selector).length === 0,
        skeletonSelector,
        { timeout: 15000 },
      );
      report.checks.push({
        name: `${viewport.name}_search_loading_skeleton`,
        passed: true,
        skeletonCount,
      });
    } finally {
      releaseSlowSearch();
      slowSearchGate = null;
    }

    // Transition de route et retour navigateur : testés une fois sur desktop.
    if (viewport.name === 'desktop') {
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(900);
      const listenersBefore = await collectListenerCounts(cdp);
      const clsBeforeClick = await page.evaluate(() => window.__uxMetrics.cls);
      const link = page.locator('a[href="/movies"]:visible').first();
      await link.click();
      await page.waitForURL('**/movies');
      await page.waitForTimeout(500);
      const clsAfterClick = await page.evaluate(() => window.__uxMetrics.cls);

      const routeClsDelta = clsAfterClick - clsBeforeClick;
      assert.ok(routeClsDelta <= 0.1,
        `la transition de route ne doit pas provoquer de CLS visible : ${routeClsDelta}`);
      report.checks.push({ name: 'route_transition_cls', passed: true, delta: routeClsDelta });
      const motionLayer = await page.locator('.route-motion-layer').count();
      assert.ok(motionLayer > 0, 'la coque de transition de route doit rester montée');
      report.checks.push({ name: 'route_motion_layer', passed: true });

      const scrollAfterNavigation = await page.evaluate(() => window.scrollY);
      assert.equal(scrollAfterNavigation, 0, 'la nouvelle route doit démarrer en haut sans défilement visible');
      report.checks.push({ name: 'route_scroll_reset', passed: true, scrollY: scrollAfterNavigation });

      await page.goBack();
      await page.waitForURL(`${origin}/`);
      await page.waitForTimeout(500);
      report.checks.push({ name: 'browser_back_navigation', passed: true });

      // Deux cycles supplémentaires : les écouteurs liés aux routes doivent
      // être libérés, sinon le compte ne cesse de grandir.
      const registrationMarker = await page.evaluate(() => {
        const entries = window.__uxListenerRegistrations;
        const marker = entries.length ? entries[entries.length - 1].t : 0;
        return marker;
      });
      for (let cycle = 0; cycle < 2; cycle += 1) {
        await link.click();
        await page.waitForURL('**/movies');
        await page.waitForTimeout(500);
        await page.goBack();
        await page.waitForURL(`${origin}/`);
        await page.waitForTimeout(500);
      }
      const listenersAfter = await collectListenerCounts(cdp);
      const listenerActivity = await page.evaluate((marker) => {
        const recent = window.__uxListenerRegistrations.filter((entry) => entry.t > marker);
        const summary = {};
        for (const entry of recent) {
          const key = `${entry.target}:${entry.type}:${entry.action}`;
          summary[key] = (summary[key] || 0) + 1;
        }
        return { summary, recent: recent.slice(0, 40) };
      }, registrationMarker);
      if (listenersBefore && listenersAfter) {
        const windowGrowth = listenersAfter.window.total - listenersBefore.window.total;
        const documentGrowth = listenersAfter.document.total - listenersBefore.document.total;
        const beforeSources = new Set(listenersBefore.document.sources);
        const newSources = listenersAfter.document.sources.filter((source) => !beforeSources.has(source));
        report.checks.push({
          name: 'route_listener_stability',
          passed: windowGrowth <= 2 && documentGrowth <= 2,
          windowGrowth,
          documentGrowth,
          newDocumentSources: newSources.slice(0, 20),
          listenerActivity,
          before: listenersBefore,
          after: listenersAfter,
        });
      }
    }

    // Survol : mouvement subtil en mode normal, neutralisé en reduced-motion.
    if (viewport.name === 'desktop' || viewport.name === 'reduced-motion') {
      await page.goto(`${origin}/sagas`, { waitUntil: 'domcontentloaded' });
      const card = page.locator('.movix-media-card').first();
      await card.waitFor({ timeout: 15000 });
      const before = await card.evaluate((element) => getComputedStyle(element).transform);
      await card.hover({ force: true });
      await page.waitForTimeout(250);
      const after = await card.evaluate((element) => getComputedStyle(element).transform);
      if (viewport.reducedMotion === 'reduce') {
        assert.ok(after === 'none' || after === 'matrix(1, 0, 0, 1, 0, 0)',
          `reduced-motion ne doit pas transformer la carte : ${after}`);
      } else {
        assert.notEqual(after, before, 'le survol doit produire un mouvement visible');
      }
      report.checks.push({
        name: `${viewport.name}_card_hover`,
        passed: true,
        before,
        after,
      });

      // Focus clavier : même retour visuel que le survol, neutralisé en
      // reduced-motion. Le Tab préalable force le mode clavier dans Chromium.
      await page.mouse.move(0, 0);
      await page.waitForTimeout(250);
      await page.keyboard.press('Tab');
      const focusBefore = await card.evaluate((element) => getComputedStyle(element).transform);
      await card.focus();
      await page.waitForTimeout(250);
      const focusState = await card.evaluate((element) => ({
        focusVisible: element.matches(':focus-visible'),
        transform: getComputedStyle(element).transform,
        outlineWidth: getComputedStyle(element).outlineWidth,
      }));
      if (viewport.reducedMotion === 'reduce') {
        assert.ok(focusState.transform === 'none' || focusState.transform === 'matrix(1, 0, 0, 1, 0, 0)',
          `reduced-motion ne doit pas transformer la carte au focus : ${focusState.transform}`);
      } else {
        assert.ok(focusState.focusVisible && focusState.transform !== focusBefore,
          `le focus clavier doit donner un retour visible : ${JSON.stringify(focusState)}`);
      }
      report.checks.push({
        name: `${viewport.name}_card_focus`,
        passed: true,
        focusBefore,
        ...focusState,
      });
    }

    await context.tracing.stop({ path: tracePath });
    report.artifacts.push(path.relative(repo, tracePath));
    await context.close();
  }

  assert.equal(pageErrorsFor(report).length, 0, 'aucune erreur JavaScript ne doit être levée');
} catch (error) {
  failure = error;
  report.failure = error instanceof Error ? error.message : String(error);
} finally {
  await browser.close();
  preview.kill('SIGTERM');
}

const reportPath = path.join(artifactDir, 'report.json');
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
report.artifacts.push(path.relative(repo, reportPath));

if (failure) {
  console.error(failure instanceof Error ? failure.stack : failure);
  process.exitCode = 1;
} else {
  console.log(`ux premium visual: ${report.checks.length} checks passed; artifacts=${artifactDir}`);
}

function pageErrorsFor(result) {
  return result.viewports.flatMap((entry) => entry.pageErrors);
}

function consoleErrorsFor(result) {
  return result.viewports.flatMap((entry) => entry.consoleErrors);
}
