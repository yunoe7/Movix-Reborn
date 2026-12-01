import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverFile = path.join(repo, 'API', 'watchpartyAPI', 'watchparty.js');
const artifactDir = process.env.WATCHPARTY_E2E_ARTIFACT_DIR
  ? path.resolve(process.env.WATCHPARTY_E2E_ARTIFACT_DIR)
  : path.join(os.tmpdir(), 'opencode', 'watchparty-public-rooms-e2e');
const buildLogPath = path.join(artifactDir, 'build.log');
const apiLogPath = path.join(artifactDir, 'watchparty-api.log');
const reportPath = path.join(artifactDir, 'report.json');
const tracePath = path.join(artifactDir, 'trace.zip');
const screenshotPath = path.join(artifactDir, 'lobby-second-browser.png');

const PUBLIC_ROOM = 'E2E salle publique';
const PRIVATE_ROOM = 'E2E salle privée';
const TMDB_RESULT = {
  results: [{
    id: 550,
    media_type: 'movie',
    title: 'Fight Club',
    name: null,
    poster_path: '/e2e-poster.jpg',
    release_date: '1999-10-15',
    genre_ids: [18]
  }]
};
const SVG_PLACEHOLDER = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="15"><rect width="10" height="15" fill="#333"/></svg>';

let apiOrigin;
let siteOrigin;
let apiChild;
let staticServer;
let browser;
let contexts = [];
let consoleErrors = [];
let pageErrors = [];
let routedRequests = [];
let buildStatus = 'not-run';
let observed = [];
let clientIpCounter = 0;

function nextClientIp() {
  clientIpCounter += 1;
  return `10.250.${Math.floor(clientIpCounter / 250)}.${clientIpCounter % 250 + 1}`;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function redactSecrets(value) {
  return String(value)
    .replace(/("token"\s*:\s*")[^"]+(")/g, '$1<redacted>$2')
    .replace(/([?&]token=)[^&#\s]+/g, '$1<redacted>');
}

async function findFreePort() {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function startStaticServer(distDir, port) {
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
  };
  const server = createHttpServer((req, res) => {
    const pathname = new URL(req.url || '/', siteOrigin).pathname;
    let file = path.join(distDir, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(distDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(distDir, 'index.html');
    }
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    const size = fs.statSync(file).size;
    res.setHeader('Accept-Ranges', 'bytes');
    const range = req.headers.range;
    const match = typeof range === 'string' ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
    if (match) {
      const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${size}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', end - start + 1);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.setHeader('Content-Length', size);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

async function waitForApi(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      // Le serveur écoute déjà le port mais n'a pas encore répondu.
    }
    await delay(200);
  }
  throw new Error(`L'API WatchParty de test n'a pas répondu : ${url}`);
}

async function stubExternalRequests(context) {
  // Une seule route : les handlers Playwright sont essayés du plus récent au
  // plus ancien, donc un generic enregistré après masquerait la recherche.
  await context.route('https://api.themoviedb.org/3/**', (route) => {
    const url = route.request().url();
    if (/search\/multi/.test(url)) {
      routedRequests.push(`handled ${url}`);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(TMDB_RESULT)
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}'
    });
  });
  await context.route('https://image.tmdb.org/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/svg+xml',
    body: SVG_PLACEHOLDER
  }));
  await context.route('https://challenges.cloudflare.com/**', (route) => route.abort());
  await context.route('https://www.gstatic.com/**', (route) => route.abort());
}

async function newTestPage(browserContextOptions = {}) {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1280, height: 900 },
    ...browserContextOptions,
  });
  contexts.push(context);
  await context.addInitScript(() => localStorage.setItem('movix_intro_enabled', 'false'));
  await stubExternalRequests(context);
  const page = await context.newPage();
  page.on('request', (request) => {
    if (request.url().includes('themoviedb') || request.url().includes('socket.io')) {
      routedRequests.push(`raw ${request.url()}`);
    }
  });
  page.on('websocket', (socket) => {
    if (socket.url().includes('watchparty') || socket.url().includes('socket.io')) {
      routedRequests.push(`websocket ${socket.url()}`);
      socket.on('framesent', (payload) => routedRequests.push(`sent ${String(payload.payload).slice(0, 300)}`));
      socket.on('framereceived', (payload) => routedRequests.push(`received ${String(payload.payload).slice(0, 300)}`));
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return { context, page };
}

async function createApiRoom(media, nickname = 'HLS hôte', { controlMode } = {}) {
  const response = await fetch(`${apiOrigin}/api/watchparty/create`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': nextClientIp(),
    },
    body: JSON.stringify({
      nickname,
      roomName: `HLS ${Date.now()}`,
      maxParticipants: 5,
      isPublic: false,
      syncMode: 'classic',
      media,
    }),
  });
  const room = await response.json();
  assert.ok(response.ok && room.success, `création room HLS: ${response.status}`);

  const socket = io(`${apiOrigin}/watchparty`, {
    query: { roomId: room.roomId, token: room.hostToken, nickname },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
    timeout: 5000,
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('socket hôte HLS non connectée')), 5000);
    socket.once('connect', () => { clearTimeout(timer); resolve(); });
    socket.once('connect_error', (error) => { clearTimeout(timer); reject(error); });
  });
  if (controlMode) {
    const controlStatePromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off('control:state', onControlState);
        reject(new Error('mode de contrôle non confirmé'));
      }, 3000);
      const onControlState = (state) => {
        if (state.controlMode !== controlMode) return;
        clearTimeout(timer);
        socket.off('control:state', onControlState);
        resolve(state);
      };
      socket.on('control:state', onControlState);
    });
    socket.emit('control:setMode', { mode: controlMode });
    const controlState = await controlStatePromise;
    assert.equal(controlState.controlMode, controlMode);
  }
  return { room, socket };
}

async function joinBrowserToRoom(context, page, room, nickname = 'Invité HLS') {
  const response = await fetch(`${apiOrigin}/api/watchparty/join`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': nextClientIp(),
    },
    body: JSON.stringify({ roomCode: room.roomCode, nickname }),
  });
  const joined = await response.json();
  assert.ok(response.ok && joined.success, `entrée room HLS: ${response.status}`);
  await context.addInitScript(({ roomId, token }) => {
    sessionStorage.setItem(`watchPartyToken:${roomId}`, token);
  }, { roomId: room.roomId, token: joined.token });
  await page.goto(`${siteOrigin}/watchparty/room/${room.roomId}`, { waitUntil: 'domcontentloaded' });
  await page.locator('video').waitFor({ timeout: 10_000 });
  return joined;
}

function parsePlaybackPacket(message) {
  const text = typeof message === 'string'
    ? message
    : Buffer.isBuffer(message) ? message.toString('utf8') : null;
  if (!text) return null;
  const jsonStart = text.indexOf('[');
  if (jsonStart < 0) return null;
  try {
    const packet = JSON.parse(text.slice(jsonStart));
    if (!Array.isArray(packet) || typeof packet[0] !== 'string') return null;
    const [event, payload] = packet;
    if (!['playback:update', 'playback:ack', 'playback:state', 'room:playback'].includes(event)) return null;
    const state = payload?.state || payload;
    return {
      event,
      commandId: payload?.commandId || null,
      originCommandId: payload?.originCommandId || null,
      accepted: payload?.accepted,
      reason: payload?.reason || state?.reason || null,
      seq: payload?.seq ?? state?.seq ?? null,
      position: payload?.position ?? state?.position ?? null,
      updatedAt: state?.updatedAt ?? null,
      isPlaying: state?.isPlaying ?? null,
      code: payload?.code || null,
    };
  } catch {
    return null;
  }
}

async function capturePlaybackSocket(context, participant, latency) {
  const events = [];
  await context.routeWebSocket(/\/socket\.io\//, (route) => {
    const server = route.connectToServer();
    route.onMessage((message) => {
      const event = parsePlaybackPacket(message);
      if (event) events.push({ ...event, participant, direction: 'client-to-server', at: Date.now() });
      const delayMs = Math.max(0, Number(latency.current) || 0);
      if (delayMs) setTimeout(() => server.send(message), delayMs);
      else server.send(message);
    });
    server.onMessage((message) => {
      const event = parsePlaybackPacket(message);
      if (event) events.push({ ...event, participant, direction: 'server-to-client', at: Date.now() });
      const delayMs = Math.max(0, Number(latency.current) || 0);
      if (delayMs) setTimeout(() => route.send(message), delayMs);
      else route.send(message);
    });
  });
  return events;
}

async function captureVideoSeekEvents(page) {
  await page.evaluate(() => {
    window.__watchPartySeekTelemetry = [];
    const video = document.querySelector('video');
    for (const name of ['seeking', 'seeked', 'timeupdate', 'waiting', 'playing']) {
      video.addEventListener(name, () => window.__watchPartySeekTelemetry.push({
        event: name,
        at: Date.now(),
        currentTime: video.currentTime,
        paused: video.paused,
        seeking: video.seeking,
        readyState: video.readyState,
      }));
    }
  });
}

async function waitForCapturedEvent(events, predicate, description, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const event = events.find(predicate);
    if (event) return event;
    await delay(10);
  }
  throw new Error(`Évènement Socket.IO absent : ${description}; derniers événements capturés=${JSON.stringify(events.slice(-8))}`);
}

const fakeHlsModule = `
if (window.__holdHlsModule) await new Promise(resolve => { window.__releaseHlsModule = resolve; });
class FakeHls {
  static Events = { ERROR: 'fake-hls-error' };
  static isSupported() { return window.__watchPartyHlsSupported !== false; }
  constructor() {
    this.handlers = new Map();
    this.destroyed = false;
    window.__watchPartyHlsInstances ||= [];
    window.__watchPartyHlsInstances.push(this);
  }
  on(event, handler) { this.handlers.set(event, handler); }
  loadSource(src) { this.src = src; window.__watchPartyHlsLoads.push(src); }
  attachMedia(video) { this.video = video; }
  destroy() { this.destroyed = true; }
  fireFatal() {
    this.handlers.get(FakeHls.Events.ERROR)?.(FakeHls.Events.ERROR, { fatal: true });
  }
}
export default FakeHls;
`;

async function createRoom(page, { name, isPublic }) {
  if (!page.url().endsWith('/watchparty')) {
    await page.goto(`${siteOrigin}/watchparty`, { waitUntil: 'domcontentloaded' });
  }
  await page.getByRole('button', { name: 'Créer une salle' }).first().click();
  const dialog = page.getByRole('dialog', { name: /Créer une salle/ });
  await dialog.getByLabel('Nom de la salle').fill(name);
  await dialog.getByLabel('Ton pseudo').fill('E2E Hôte');
  const searchInput = dialog.locator('input[placeholder^="Rechercher un film"]');
  await searchInput.fill('Fight Club');
  try {
    await dialog.getByRole('button', { name: /Fight Club/ }).first().waitFor({ timeout: 10_000 });
  } catch (error) {
    observed.push(`diagnostic recherche : value=${JSON.stringify(await searchInput.inputValue())} routed=${routedRequests.length}`);
    fs.writeFileSync(path.join(artifactDir, 'create-dialog.html'), await dialog.innerHTML());
    await page.screenshot({ path: path.join(artifactDir, 'create-dialog-failure.png'), fullPage: true });
    throw error;
  }
  await dialog.getByRole('button', { name: /Fight Club/ }).first().click();
  await dialog.locator('input[type="checkbox"]').setChecked(isPublic);
  await dialog.getByRole('button', { name: 'Créer la salle' }).click();
  await page.waitForURL(/\/watchparty\/room\/[^/]+$/, { timeout: 15_000 });
  return page.url();
}

before(async () => {
  fs.mkdirSync(artifactDir, { recursive: true });
  const apiPort = Number(process.env.WATCHPARTY_E2E_API_PORT) || await findFreePort();
  const sitePort = Number(process.env.WATCHPARTY_E2E_SITE_PORT) || await findFreePort();
  apiOrigin = `http://127.0.0.1:${apiPort}`;
  siteOrigin = `http://127.0.0.1:${sitePort}`;

  const buildEnv = {
    ...process.env,
    VITE_WATCHPARTY_API: apiOrigin,
    VITE_SITE_URL: siteOrigin,
    VITE_TMDB_API_KEY: 'e2e-key',
  };
  if (process.env.WATCHPARTY_E2E_SKIP_BUILD === '1') {
    buildStatus = 'reused';
    const watchPartyBundles = fs.readdirSync(path.join(repo, 'dist', 'assets'))
      .filter((name) => name.endsWith('.js'))
      .map((name) => fs.readFileSync(path.join(repo, 'dist', 'assets', name), 'utf8'));
    if (!watchPartyBundles.some((bundle) => bundle.includes(apiOrigin))) {
      throw new Error(`Le dist réutilisé ne cible pas WATCHPARTY_E2E_API_PORT (${apiOrigin}); relance sans WATCHPARTY_E2E_SKIP_BUILD=1.`);
    }
  } else {
    const buildLog = fs.openSync(buildLogPath, 'w');
    const build = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
      cwd: repo,
      env: buildEnv,
      shell: process.platform === 'win32',
      stdio: ['ignore', buildLog, buildLog]
    });
    fs.closeSync(buildLog);
    buildStatus = build.status === 0 ? 'pass' : 'fail';
    if (build.status !== 0) {
      const tail = fs.readFileSync(buildLogPath, 'utf8').slice(-3000);
      throw new Error(`Build Vite échoué (${build.status}). Fin du log :\n${tail}`);
    }
  }

  staticServer = await startStaticServer(path.join(repo, 'dist'), sitePort);
  const cacheDir = fs.mkdtempSync(path.join(artifactDir, 'server-cache-'));
  const apiLog = fs.openSync(apiLogPath, 'w');
  apiChild = spawn(process.execPath, [serverFile], {
    cwd: repo,
    env: {
      ...process.env,
      WATCHPARTY_PORT: String(apiPort),
      WATCHPARTY_REST_CORS_ORIGIN: siteOrigin,
      WATCHPARTY_SOCKET_CORS_ORIGIN: siteOrigin,
      WATCHPARTY_CORS_CREDENTIALS: 'true',
      WATCHPARTY_CACHE_DIR: cacheDir,
    },
    stdio: ['ignore', apiLog, apiLog]
  });
  await waitForApi(`${apiOrigin}/api/watchparty/public`);
  const browserChannel = process.env.WATCHPARTY_E2E_BROWSER_CHANNEL;
  browser = await chromium.launch({
    headless: true,
    ...(browserChannel ? { channel: browserChannel } : {}),
  });
});

after(async () => {
  for (const context of contexts) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (apiChild) apiChild.kill();
  if (staticServer) await new Promise((resolve) => staticServer.close(resolve));
  fs.writeFileSync(reportPath, JSON.stringify({
    command: 'node --test tests/watchpartyPublicRooms.browser.mjs',
    prerequisites: [
      'Node 24 avec fetch/AbortSignal.timeout',
      'Playwright Chromium installé (npx playwright install chromium)',
      'Build Vite lancé par le test avec VITE_WATCHPARTY_API pointant sur le serveur WatchParty local'
    ],
    data: {
      apiOrigin,
      siteOrigin,
      tmdbStub: TMDB_RESULT.results[0],
      rooms: [PUBLIC_ROOM, PRIVATE_ROOM],
      serverCache: 'isolated temporary directory',
      build: buildStatus
    },
    expected: [
      'un second navigateur voit le salon public sans rechargement manuel',
      'un salon privé reste invisible',
      'la fermeture par l’hôte retire le salon du lobby du second navigateur',
      'trois participants convergent après une arrivée tardive avec lecture déjà active',
      'les commandes play/pause et les seeks simultanés convergent',
      'les changements rapides de média ne laissent que la dernière source active',
      'le transfert d’hôte laisse un seul participant avec les permissions hôte',
      'deux participants reconnectés simultanément récupèrent le média et la position',
      'une lecture automatique refusée propose une activation manuelle',
      'aucune erreur postMessage répétée'
    ],
    observed: observed.map(redactSecrets),
    routedRequests: routedRequests.map(redactSecrets),
    consoleErrors: consoleErrors.map(redactSecrets),
    pageErrors: pageErrors.map(redactSecrets),
    artifacts: {
      trace: tracePath,
      screenshot: screenshotPath,
      buildLog: buildLogPath,
      apiLog: apiLogPath
    }
  }, null, 2));
});

test('deux navigateurs constatent création public, invisibilité privée et fermeture', async (t) => {
  const { page: hostPage } = await newTestPage();
  const { context: watcherContext, page: watcherPage } = await newTestPage();

  await watcherPage.goto(`${siteOrigin}/watchparty`, { waitUntil: 'domcontentloaded' });
  await watcherContext.tracing.start({ screenshots: true, snapshots: true });

  try {
    const publicRoomUrl = await createRoom(hostPage, { name: PUBLIC_ROOM, isPublic: true });
    observed.push(`salon public créé : ${new URL(publicRoomUrl).pathname}`);
    await watcherPage.getByText(PUBLIC_ROOM).waitFor({ state: 'visible', timeout: 12_000 });
    observed.push('le second navigateur a vu le salon public sans rechargement');

    hostPage.on('dialog', (dialog) => dialog.accept());
    const closeButton = hostPage.getByRole('button', { name: 'Fermer la salle' });
    if (await closeButton.count() === 0) {
      const diagnostics = await hostPage.evaluate(() => ({
        href: window.location.href,
        storage: Object.fromEntries(Object.keys(sessionStorage).map((key) => [
          key,
          key.startsWith('watchPartyToken:') ? '<redacted>' : sessionStorage.getItem(key),
        ])),
        bodyHasHostPanel: document.body.innerText.includes('Gérer la salle'),
        bodyHasConnection: document.body.innerText.includes('Connecté'),
        bodyText: document.body.innerText.slice(0, 900),
      }));
      observed.push(`diagnostic hôte : ${JSON.stringify(diagnostics)}`);
      const roomId = new URL(publicRoomUrl).pathname.split('/').pop();
      const hostToken = diagnostics.storage[`watchPartyToken:${roomId}`];
      if (hostToken) {
        const response = await fetch(`${apiOrigin}/api/watchparty/room/${roomId}`, {
          headers: { 'x-watchparty-token': hostToken }
        });
        const payload = await response.json();
        observed.push(`diagnostic API : ${JSON.stringify({
          status: response.status,
          hostId: payload?.room?.hostId,
          participants: payload?.room?.participants
        })}`);
      }
      observed.push(`requêtes : ${JSON.stringify(routedRequests.filter((line) => /socket\.io|watchparty|received/.test(line)).slice(-20))}`);
      fs.writeFileSync(path.join(artifactDir, 'host-room.html'), await hostPage.content());
      await hostPage.screenshot({ path: path.join(artifactDir, 'host-room-failure.png'), fullPage: true });
      await closeButton.waitFor({ timeout: 10_000 });
    }
    await closeButton.click({ timeout: 10_000 });
    await hostPage.waitForURL('**/watchparty', { timeout: 10_000 });
    await watcherPage.getByText(PUBLIC_ROOM).waitFor({ state: 'detached', timeout: 12_000 });
    observed.push('le second navigateur a vu disparaître le salon fermé');

    await createRoom(hostPage, { name: PRIVATE_ROOM, isPublic: false });
    await delay(1000);
    assert.equal(await watcherPage.getByText(PRIVATE_ROOM).count(), 0);
    observed.push('le salon privé est resté invisible pour le second navigateur');

    const repeatedPostMessageErrors = consoleErrors.filter((line) => /postMessage/i.test(line));
    assert.deepEqual(repeatedPostMessageErrors, [], 'aucune erreur postMessage ne doit apparaître');
    assert.deepEqual(pageErrors, [], 'aucune exception JavaScript de page');
    observed.push(`aucune erreur postMessage ni exception de page (${consoleErrors.length} erreurs console externes ignorées)`);

  } finally {
    await watcherPage.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
    await watcherContext.tracing.stop({ path: tracePath }).catch(() => {});
  }

  t.diagnostic(`artefacts E2E : ${artifactDir}`);
});

test('trois participants restent synchronisés sur play, seek, pause et reconnexion', async (t) => {
  const media = {
    src: `${siteOrigin}/videos/tv-app/movix-tv-demo.mp4`,
    title: 'Vidéo locale de synchronisation',
    mediaType: 'movie',
  };
  const { room, socket: apiHostSocket } = await createApiRoom(media, 'Hôte sync E2E', { controlMode: 'democratic' });
  t.after(() => apiHostSocket.disconnect());

  const host = await newTestPage();
  await host.context.addInitScript(({ roomId, token }) => {
    sessionStorage.setItem(`watchPartyToken:${roomId}`, token);
  }, { roomId: room.roomId, token: room.hostToken });
  await host.page.goto(`${siteOrigin}/watchparty/room/${room.roomId}`, { waitUntil: 'domcontentloaded' });
  const hostVideo = host.page.locator('video');
  await hostVideo.waitFor({ timeout: 10_000 });
  await host.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  await host.page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && Number.isFinite(video.duration) && video.duration > 4;
  }, { timeout: 15_000 });
  await host.page.getByRole('button', { name: 'Fermer la salle' }).waitFor({ timeout: 5_000 });
  const guest1 = await newTestPage();
  let guest1FirstRoute = null;
  let guest1ReconnectRoute = null;
  let allowGuest1Reconnect = false;
  await guest1.context.routeWebSocket(/\/socket\.io\//, (route) => {
    if (!guest1FirstRoute) {
      guest1FirstRoute = route;
      route.connectToServer();
      return;
    }
    if (!allowGuest1Reconnect) {
      guest1ReconnectRoute = route;
      return;
    }
    route.connectToServer();
  });
  await guest1.context.addInitScript(() => {
    const originalPlay = HTMLMediaElement.prototype.play;
    Object.defineProperty(window, '__watchPartyOriginalPlay', { value: originalPlay });
    HTMLMediaElement.prototype.play = function rejectAutoplay() {
      return Promise.reject(new DOMException('User activation required', 'NotAllowedError'));
    };
  });
  await joinBrowserToRoom(guest1.context, guest1.page, room, 'Invité sync 1');
  const guest1Video = guest1.page.locator('video');
  await guest1.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  await guest1.page.evaluate(() => {
    window.__watchPartyMediaEvents = [];
    for (const name of ['play', 'playing', 'waiting', 'seeking', 'seeked', 'timeupdate', 'pause', 'error']) {
      document.querySelector('video').addEventListener(name, () => window.__watchPartyMediaEvents.push({
        name,
        currentTime: document.querySelector('video').currentTime,
        readyState: document.querySelector('video').readyState,
        time: Date.now(),
      }));
    }
  });

  const playStartedAt = Date.now();
  await host.page.getByRole('button', { name: 'Lancer la lecture' }).click();
  await host.page.waitForFunction(() => document.querySelector('video')?.paused === false, { timeout: 5_000 });
  const gestureButton1 = guest1.page.getByRole('button', { name: 'Activer la lecture synchronisée' });
  await gestureButton1.waitFor({ timeout: 8_000 });
  observed.push('autoplay refusée sur invité 1 ; le bouton d’activation manuelle est affiché');
  await guest1.page.evaluate(() => {
    HTMLMediaElement.prototype.play = window.__watchPartyOriginalPlay;
  });
  await gestureButton1.click();
  await guest1.page.waitForFunction(() => document.querySelector('video')?.paused === false, { timeout: 8_000 });
  const playPropagationMs = Date.now() - playStartedAt;
  observed.push(`invité 1 en lecture après activation manuelle ; propagation mesurée ${playPropagationMs} ms`);

  const guest2 = await newTestPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  let guest2FirstRoute = null;
  await guest2.context.routeWebSocket(/\/socket\.io\//, (route) => {
    if (!guest2FirstRoute) guest2FirstRoute = route;
    const server = route.connectToServer();
    route.onMessage((message) => setTimeout(() => server.send(message), 120));
    server.onMessage((message) => setTimeout(() => route.send(message), 120));
  });
  await guest2.context.addInitScript(() => {
    const originalPlay = HTMLMediaElement.prototype.play;
    Object.defineProperty(window, '__watchPartyOriginalPlay', { value: originalPlay });
    HTMLMediaElement.prototype.play = function rejectAutoplay() {
      return Promise.reject(new DOMException('User activation required', 'NotAllowedError'));
    };
  });
  await joinBrowserToRoom(guest2.context, guest2.page, room, 'Invité sync mobile');
  const guest2Video = guest2.page.locator('video');
  await guest2.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  await guest2.page.evaluate(() => {
    window.__watchPartyMediaEvents = [];
    for (const name of ['play', 'playing', 'waiting', 'seeking', 'seeked', 'timeupdate', 'pause', 'error']) {
      document.querySelector('video').addEventListener(name, () => window.__watchPartyMediaEvents.push({
        name,
        currentTime: document.querySelector('video').currentTime,
        readyState: document.querySelector('video').readyState,
        time: Date.now(),
      }));
    }
  });
  await guest2.page.getByRole('button', { name: 'Activer la lecture synchronisée' }).waitFor({ timeout: 8_000 });
  await guest2.page.evaluate(() => {
    HTMLMediaElement.prototype.play = window.__watchPartyOriginalPlay;
  });
  await guest2.page.getByRole('button', { name: 'Activer la lecture synchronisée' }).click();
  await guest2.page.waitForFunction(() => document.querySelector('video')?.paused === false, { timeout: 8_000 });

  const joinSyncStartedAt = Date.now();
  let joinedPositions = [];
  let initialDriftSeconds = Number.POSITIVE_INFINITY;
  while (Date.now() - joinSyncStartedAt < 8_000) {
    joinedPositions = await Promise.all([
      hostVideo.evaluate((video) => video.currentTime),
      guest1Video.evaluate((video) => video.currentTime),
      guest2Video.evaluate((video) => video.currentTime),
    ]);
    initialDriftSeconds = Math.max(...joinedPositions) - Math.min(...joinedPositions);
    if (initialDriftSeconds < 1.5) break;
    await delay(150);
  }
  const joinedPlayerStates = await Promise.all([host.page, guest1.page, guest2.page].map((page) => page.locator('video').evaluate((video) => ({
    currentTime: video.currentTime,
    paused: video.paused,
    readyState: video.readyState,
    duration: video.duration,
    currentSrc: video.currentSrc,
  }))));
  observed.push(`états vidéo à l’arrivée: ${JSON.stringify(joinedPlayerStates)}`);
  const guestMediaEvents = await Promise.all([guest1.page, guest2.page].map((page) => page.evaluate(() => window.__watchPartyMediaEvents)));
  observed.push(`événements média invités: ${JSON.stringify(guestMediaEvents)}`);
  assert.ok(initialDriftSeconds < 1.5, `le nouvel arrivant doit converger sous 1,5 s de dérive, obtenu ${initialDriftSeconds.toFixed(3)} s`);
  const joinSyncMs = Date.now() - joinSyncStartedAt;
  observed.push(`nouvel arrivant mobile converge à ${initialDriftSeconds.toFixed(3)} s de dérive après ${joinSyncMs} ms ; latence simulée 120 ms par direction`);

  const seekTarget = await hostVideo.evaluate((video) => Math.min(3, video.duration / 2));
  await hostVideo.evaluate((video, target) => { video.currentTime = target; }, seekTarget);
  await host.page.waitForFunction((target) => Math.abs(document.querySelector('video').currentTime - target) < 0.25, seekTarget, { timeout: 5_000 });
  const seekConvergenceStartedAt = Date.now();
  let seekPositions = [];
  let seekDriftSeconds = Number.POSITIVE_INFINITY;
  while (Date.now() - seekConvergenceStartedAt < 8_000) {
    seekPositions = await Promise.all([
      hostVideo.evaluate((video) => video.currentTime),
      guest1Video.evaluate((video) => video.currentTime),
      guest2Video.evaluate((video) => video.currentTime),
    ]);
    seekDriftSeconds = Math.max(...seekPositions) - Math.min(...seekPositions);
    if (seekDriftSeconds < 1) break;
    await delay(120);
  }
  assert.ok(seekDriftSeconds < 1, `le seek doit converger sous 1 s de dérive : ${seekDriftSeconds}`);
  observed.push(`seek convergé sur trois lecteurs ; dérive mesurée ${seekDriftSeconds.toFixed(3)} s`);

  await host.page.getByRole('button', { name: 'Mettre en pause' }).click();
  await host.page.waitForFunction(() => document.querySelector('video')?.paused === true, { timeout: 5_000 });
  await guest1.page.waitForFunction(() => document.querySelector('video')?.paused === true, { timeout: 8_000 });
  await guest2.page.waitForFunction(() => document.querySelector('video')?.paused === true, { timeout: 8_000 });
  observed.push('pause propagée aux deux invités');

  const simultaneousPlayStartedAt = Date.now();
  await Promise.all([
    guest1.page.getByRole('button', { name: 'Lancer la lecture' }).click(),
    guest2.page.getByRole('button', { name: 'Lancer la lecture' }).click(),
  ]);
  await Promise.all([
    hostVideo.evaluate((video) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('play concurrent non appliqué à l’hôte')), 5000);
      if (!video.paused) { clearTimeout(timer); resolve(); return; }
      video.addEventListener('playing', () => { clearTimeout(timer); resolve(); }, { once: true });
    })),
    guest1.page.waitForFunction(() => document.querySelector('video')?.paused === false, { timeout: 8_000 }),
    guest2.page.waitForFunction(() => document.querySelector('video')?.paused === false, { timeout: 8_000 }),
  ]);
  const simultaneousPlayMs = Date.now() - simultaneousPlayStartedAt;
  await Promise.all([
    guest1Video.evaluate((video) => video.pause()),
    guest2Video.evaluate((video) => video.pause()),
  ]);
  await Promise.all([
    host.page.waitForFunction(() => document.querySelector('video')?.paused === true, { timeout: 8_000 }),
    guest1.page.waitForFunction(() => document.querySelector('video')?.paused === true, { timeout: 8_000 }),
    guest2.page.waitForFunction(() => document.querySelector('video')?.paused === true, { timeout: 8_000 }),
  ]);
  observed.push(`play puis pause lancés concurremment par deux invités ; convergence en ${simultaneousPlayMs} ms`);

  const simultaneousSeekTargets = [6, 14];
  await Promise.all([
    guest1Video.evaluate((video, target) => { video.currentTime = target; }, simultaneousSeekTargets[0]),
    guest2Video.evaluate((video, target) => { video.currentTime = target; }, simultaneousSeekTargets[1]),
  ]);
  const simultaneousSeekStartedAt = Date.now();
  let simultaneousSeekPositions = [];
  let simultaneousSeekDrift = Number.POSITIVE_INFINITY;
  while (Date.now() - simultaneousSeekStartedAt < 8_000) {
    simultaneousSeekPositions = await Promise.all([
      hostVideo.evaluate((video) => video.currentTime),
      guest1Video.evaluate((video) => video.currentTime),
      guest2Video.evaluate((video) => video.currentTime),
    ]);
    simultaneousSeekDrift = Math.max(...simultaneousSeekPositions) - Math.min(...simultaneousSeekPositions);
    if (simultaneousSeekDrift < 1) break;
    await delay(120);
  }
  assert.ok(simultaneousSeekDrift < 1, `les seeks concurrents doivent converger à moins d’une seconde : ${simultaneousSeekDrift}`);
  observed.push(`seeks concurrents vers 6 s et 14 s arbitrés ; convergence en ${Date.now() - simultaneousSeekStartedAt} ms, dérive finale ${simultaneousSeekDrift.toFixed(3)} s`);

  apiHostSocket.emit('media:change', {
    src: `${siteOrigin}/videos/tv-app/movix-tv-demo.mp4?media=rapid-old`,
    title: 'Média intermédiaire',
    mediaType: 'movie',
    position: 11,
    isPlaying: true,
  });
  apiHostSocket.emit('media:change', {
    src: `${siteOrigin}/videos/tv-app/movix-tv-demo.mp4?media=rapid-final`,
    title: 'Média final',
    mediaType: 'movie',
    position: 0,
    isPlaying: false,
  });
  await Promise.all([host.page, guest1.page, guest2.page].map((page) => page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && video.currentSrc.includes('media=rapid-final') && video.paused && video.currentTime < 0.5;
  }, { timeout: 10_000 })));
  observed.push('deux changements de média rapprochés : les trois lecteurs utilisent la dernière source à la position 0, en pause');

  const successorHost = await newTestPage();
  await successorHost.context.addInitScript(({ roomId, token }) => {
    sessionStorage.setItem(`watchPartyToken:${roomId}`, token);
  }, { roomId: room.roomId, token: room.hostToken });
  await successorHost.page.goto(`${siteOrigin}/watchparty/room/${room.roomId}`, { waitUntil: 'domcontentloaded' });
  await successorHost.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  await successorHost.page.getByRole('button', { name: 'Fermer la salle' }).waitFor({ timeout: 8_000 });
  await host.page.getByRole('button', { name: 'Fermer la salle' }).waitFor({ state: 'detached', timeout: 8_000 });
  observed.push('transfert du rôle hôte vers un second navigateur ; un seul navigateur conserve les commandes hôte');

  const reconnectStartedAt = Date.now();
  await Promise.all([
    guest1FirstRoute.close({ code: 1001, reason: 'E2E network interruption' }),
    guest2FirstRoute.close({ code: 1001, reason: 'E2E network interruption' }),
  ]);
  await Promise.all([
    guest1.page.getByText('Reconnexion…', { exact: true }).waitFor({ timeout: 5_000 }),
    guest2.page.getByText('Reconnexion…', { exact: true }).waitFor({ timeout: 5_000 }),
  ]);
  const reconnectRouteDeadline = Date.now() + 5_000;
  while (!guest1ReconnectRoute && Date.now() < reconnectRouteDeadline) await delay(25);
  assert.ok(guest1ReconnectRoute, 'Socket.IO doit tenter une nouvelle connexion automatiquement');
  allowGuest1Reconnect = true;
  guest1ReconnectRoute.connectToServer();
  await Promise.all([
    guest1.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 8_000 }),
    guest2.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 8_000 }),
  ]);
  const reconnectMs = Date.now() - reconnectStartedAt;
  await Promise.all([guest1.page, guest2.page].map((page) => page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && video.paused && video.currentSrc.includes('media=rapid-final') && video.currentTime < 0.5;
  }, { timeout: 8_000 })));
  observed.push(`deux invités reconnectés ensemble en ${reconnectMs} ms ; les deux conservent le média final en pause`);

  const mobileOverflow = await guest2.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(mobileOverflow, false, 'la salle mobile ne doit pas déborder horizontalement');
  observed.push('mise en page mobile sans débordement horizontal');

  await guest1.context.close();
  await guest2.context.close();
  await successorHost.context.close();
  await host.context.close();
  t.diagnostic(`play=${playPropagationMs} ms; join sync=${joinSyncMs} ms; join drift=${initialDriftSeconds.toFixed(3)} s; seek converge=${Date.now() - seekConvergenceStartedAt} ms, drift=${seekDriftSeconds.toFixed(3)} s; simultaneous seek drift=${simultaneousSeekDrift.toFixed(3)} s; reconnect 2 peers=${reconnectMs} ms; artifacts=${artifactDir}`);
});

test('mesure les étapes du seek MP4 sous trois niveaux de latence', async (t) => {
  const media = {
    src: `${siteOrigin}/videos/tv-app/movix-tv-demo.mp4`,
    title: 'Mesure seek MP4',
    mediaType: 'movie',
  };
  const { room, socket: apiHostSocket } = await createApiRoom(media, 'Hôte mesure seek', { controlMode: 'democratic' });
  t.after(() => apiHostSocket.disconnect());

  const host = await newTestPage();
  const hostLatency = { current: 0 };
  const hostPackets = await capturePlaybackSocket(host.context, 'host', hostLatency);
  await host.context.addInitScript(({ roomId, token }) => {
    sessionStorage.setItem(`watchPartyToken:${roomId}`, token);
  }, { roomId: room.roomId, token: room.hostToken });
  await host.page.goto(`${siteOrigin}/watchparty/room/${room.roomId}`, { waitUntil: 'domcontentloaded' });
  const hostVideo = host.page.locator('video');
  await hostVideo.waitFor({ timeout: 10_000 });
  await host.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  await host.page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && Number.isFinite(video.duration) && video.duration > 20 && video.readyState >= 2;
  }, { timeout: 15_000 });

  const guest1 = await newTestPage();
  const guest1Latency = { current: 0 };
  const guest1Packets = await capturePlaybackSocket(guest1.context, 'guest-1', guest1Latency);
  await joinBrowserToRoom(guest1.context, guest1.page, room, 'Invité mesure 1');
  await guest1.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });

  const guest2 = await newTestPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const guest2Latency = { current: 0 };
  const guest2Packets = await capturePlaybackSocket(guest2.context, 'guest-2-mobile', guest2Latency);
  await joinBrowserToRoom(guest2.context, guest2.page, room, 'Invité mesure mobile');
  await guest2.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });

  const pages = [host.page, guest1.page, guest2.page];
  await Promise.all(pages.map((page) => page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && Number.isFinite(video.duration) && video.duration > 20 && video.readyState >= 2;
  }, { timeout: 15_000 })));
  await Promise.all(pages.map(captureVideoSeekEvents));
  await Promise.all(pages.map((page) => page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && !video.seeking && video.paused && video.currentTime < 5;
  }, { timeout: 8_000 })));
  await Promise.all(pages.map((page) => page.evaluate(() => { window.__watchPartySeekTelemetry = []; })));
  apiHostSocket.disconnect();
  // Let the initial remote snapshot's event-suppression window expire; the
  // measured actions below are deliberately local user seeks.
  await delay(400);

  const trials = [];
  const latencyLevelsMs = [0, 50, 150];
  // The initial room position is 4 s; use distinct targets so startup seeks
  // cannot satisfy a trial before the user initiated the measured seek.
  const positions = [6, 7, 8, 9, 10, 11, 12, 13, 14];
  let hostSeekOrdinal = 0;
  for (const latencyMs of latencyLevelsMs) {
    hostLatency.current = latencyMs;
    guest1Latency.current = latencyMs;
    guest2Latency.current = latencyMs;
    for (let repetition = 0; repetition < 3; repetition += 1) {
      const target = positions[hostSeekOrdinal++];
      const startedAt = Date.now();
      await hostVideo.evaluate((video, seekTo) => { video.currentTime = seekTo; }, target);

      try {
        await host.page.waitForFunction(({ seekTo, after }) => window.__watchPartySeekTelemetry.some((event) => (
          event.event === 'seeked' && event.at >= after && Math.abs(event.currentTime - seekTo) < 0.1
        )), { seekTo: target, after: startedAt }, { timeout: 8_000 });
      } catch (error) {
        const diagnostics = await hostVideo.evaluate((video) => ({
          currentTime: video.currentTime,
          duration: video.duration,
          seeking: video.seeking,
          readyState: video.readyState,
          paused: video.paused,
          telemetry: window.__watchPartySeekTelemetry,
        }));
        throw new Error(`Le lecteur MP4 n'a pas terminé le seek ${target}s : ${JSON.stringify(diagnostics)}; ${error.message}`);
      }
      const hostSeekedAt = await host.page.evaluate(({ seekTo, after }) => window.__watchPartySeekTelemetry.find((event) => (
        event.event === 'seeked' && event.at >= after && Math.abs(event.currentTime - seekTo) < 0.1
      ))?.at, { seekTo: target, after: startedAt });

      const hostSend = await waitForCapturedEvent(
        hostPackets,
        (event) => event.direction === 'client-to-server'
          && event.event === 'playback:update'
          && event.at >= startedAt
          && Math.abs(event.position - target) < 0.1,
        `mise à jour hôte vers ${target}s`
      );
      const hostAck = await waitForCapturedEvent(
        hostPackets,
        (event) => event.direction === 'server-to-client'
          && event.event === 'playback:ack'
          && event.commandId === hostSend.commandId
          && (event.accepted === true || event.code === 'DUPLICATE_COMMAND'),
        `ACK accepté après seek hôte ${target}s`
      );
      const staleSequenceRetries = hostPackets.filter((event) => event.direction === 'server-to-client'
        && event.event === 'playback:ack'
        && event.commandId === hostSend.commandId
        && event.code === 'STALE_SEQUENCE'
        && event.at <= hostAck.at).length;
      const commandId = hostSend.commandId;
      const peerReceives = await Promise.all([
        waitForCapturedEvent(guest1Packets, (event) => event.direction === 'server-to-client'
          && event.event === 'playback:state' && event.originCommandId === commandId, `réception invité 1 ${target}s`),
        waitForCapturedEvent(guest2Packets, (event) => event.direction === 'server-to-client'
          && event.event === 'playback:state' && event.originCommandId === commandId, `réception invité mobile ${target}s`),
      ]);
      const peerApplyAt = await Promise.all([guest1.page, guest2.page].map(async (page, index) => {
        const receivedAt = peerReceives[index].at;
        await page.waitForFunction(({ seekTo, after }) => window.__watchPartySeekTelemetry.some((event) => (
          event.event === 'seeked' && event.at >= after && Math.abs(event.currentTime - seekTo) < 0.1
        )), { seekTo: target, after: receivedAt }, { timeout: 8_000 });
        return page.evaluate(({ seekTo, after }) => window.__watchPartySeekTelemetry.find((event) => (
          event.event === 'seeked' && event.at >= after && Math.abs(event.currentTime - seekTo) < 0.1
        ))?.at, { seekTo: target, after: receivedAt });
      }));

      const stableStartedAt = Date.now();
      const stableDeadline = stableStartedAt + 8_000;
      let stableSamples = 0;
      let stableAt = null;
      let finalPositions = [];
      while (Date.now() < stableDeadline) {
        finalPositions = await Promise.all(pages.map((page) => page.locator('video').evaluate((video) => ({
          currentTime: video.currentTime,
          seeking: video.seeking,
          paused: video.paused,
        }))));
        const times = finalPositions.map((state) => state.currentTime);
        const drift = Math.max(...times) - Math.min(...times);
        const closeToTarget = times.every((position) => Math.abs(position - target) < 0.2);
        const stable = finalPositions.every((state) => !state.seeking && state.paused) && closeToTarget && drift < 0.2;
        stableSamples = stable ? stableSamples + 1 : 0;
        if (stableSamples >= 3) { stableAt = Date.now(); break; }
        await delay(100);
      }
      const recentPlaybackPackets = (packets) => packets.filter((event) => (
        event.event === 'playback:update' || event.event === 'playback:ack' || event.event === 'playback:state'
      )).slice(-12).map(({ event, direction, reason, position, seq, accepted, code, commandId, originCommandId }) => ({
        event, direction, reason, position, seq, accepted, code, commandId, originCommandId,
      }));
      assert.ok(stableAt, `les trois lecteurs doivent se stabiliser sous 0,2 s après le seek ${target}s; états=${JSON.stringify(finalPositions)}; hôte=${JSON.stringify(recentPlaybackPackets(hostPackets))}; invité1=${JSON.stringify(recentPlaybackPackets(guest1Packets))}; invité2=${JSON.stringify(recentPlaybackPackets(guest2Packets))}`);

      const extraGuestSeekCommands = [...guest1Packets, ...guest2Packets].filter((event) => (
        event.direction === 'client-to-server'
        && event.event === 'playback:update'
        && event.reason === 'seek'
        && event.at >= hostSend.at
        && event.at <= stableAt + 100
      ));
      const finalTimes = finalPositions.map((state) => state.currentTime);
      const trial = {
        latencyPerDirectionMs: latencyMs,
        repetition: repetition + 1,
        targetSeconds: target,
        updateReason: hostSend.reason,
        staleSequenceRetries,
        hostLocalSeekMs: hostSeekedAt - startedAt,
        seekedToSocketSendMs: hostSend.at - hostSeekedAt,
        socketSendToServerStateMs: hostAck.updatedAt - hostSend.at,
        serverStateToHostAckMs: hostAck.at - hostAck.updatedAt,
        serverStateToGuestReceiveMs: peerReceives.map((event) => event.at - hostAck.updatedAt),
        guestReceiveToSeekedMs: peerApplyAt.map((appliedAt, index) => appliedAt - peerReceives[index].at),
        endToStableMs: stableAt - startedAt,
        finalDriftSeconds: Math.max(...finalTimes) - Math.min(...finalTimes),
        extraGuestSeekCommands: extraGuestSeekCommands.length,
        extraGuestSeekReasons: extraGuestSeekCommands.map(({ participant, reason, position, seq }) => ({ participant, reason, position, seq })),
      };
      assert.equal(trial.extraGuestSeekCommands, 0,
        `un seek distant ne doit pas rebroadcast depuis les invités (${JSON.stringify(trial.extraGuestSeekReasons)})`);
      trials.push(trial);
      observed.push(`seek MP4 mesuré: ${JSON.stringify(trial)}`);
    }
  }

  const perLatency = latencyLevelsMs.map((latencyMs) => {
    const group = trials.filter((trial) => trial.latencyPerDirectionMs === latencyMs);
    const median = (key) => {
      const values = group.map((trial) => trial[key]).sort((a, b) => a - b);
      return values[Math.floor(values.length / 2)];
    };
    const medianPeer = (key, index) => {
      const values = group.map((trial) => trial[key][index]).sort((a, b) => a - b);
      return values[Math.floor(values.length / 2)];
    };
    return {
      latencyPerDirectionMs: latencyMs,
      repetitions: group.length,
      medianHostLocalSeekMs: median('hostLocalSeekMs'),
      medianSeekedToSocketSendMs: median('seekedToSocketSendMs'),
      medianSocketToServerStateMs: median('socketSendToServerStateMs'),
      medianServerStateToGuest1ReceiveMs: medianPeer('serverStateToGuestReceiveMs', 0),
      medianServerStateToGuest2MobileReceiveMs: medianPeer('serverStateToGuestReceiveMs', 1),
      medianGuest1ApplyMs: medianPeer('guestReceiveToSeekedMs', 0),
      medianGuest2MobileApplyMs: medianPeer('guestReceiveToSeekedMs', 1),
      medianEndToStableMs: median('endToStableMs'),
      medianFinalDriftSeconds: median('finalDriftSeconds'),
      extraGuestSeekCommands: group.reduce((sum, trial) => sum + trial.extraGuestSeekCommands, 0),
    };
  });
  observed.push(`résumé mesures seek MP4: ${JSON.stringify(perLatency)}`);
  assert.equal(trials.length, 9);
  assert.ok(trials.every((trial) => trial.finalDriftSeconds < 0.2), 'les neuf répétitions MP4 doivent finir sous 0,2 s de dérive');
  assert.ok(trials.every((trial) => trial.extraGuestSeekCommands === 0), 'les applications distantes ne doivent pas rebroadcast un seek local');

  await Promise.all([guest1.context.close(), guest2.context.close(), host.context.close()]);
  t.diagnostic(`répétitions=${trials.length}; par latence=${JSON.stringify(perLatency)}; artefacts=${artifactDir}`);
});

test('le lecteur WatchParty diffère HLS et détruit les sources obsolètes', async (t) => {
  const direct = { src: 'https://media.test/direct.mp4', title: 'Source directe', mediaType: 'movie' };
  const { room, socket } = await createApiRoom(direct, 'HLS hôte changement');
  t.after(() => socket.disconnect());

  const { context, page } = await newTestPage();
  await context.addInitScript(() => {
    window.__watchPartyHlsLoads = [];
    window.__watchPartyHlsInstances = [];
    window.__watchPartyHlsSupported = true;
    window.__holdHlsModule = false;
  });
  const hlsRequests = [];
  await context.route('https://media.test/**', (route) => route.abort());
  await context.route('**/assets/hls-*.js', async (route) => {
    hlsRequests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'text/javascript', body: fakeHlsModule });
  });
  await joinBrowserToRoom(context, page, room);
  await page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  assert.equal(await page.locator('video').getAttribute('src'), direct.src);
  assert.deepEqual(hlsRequests, [], 'une source directe ne télécharge pas le chunk HLS');

  const firstHls = { src: 'https://media.test/first.m3u8', title: 'Premier HLS', mediaType: 'movie' };
  socket.emit('media:change', firstHls);
  await page.waitForFunction((src) => window.__watchPartyHlsLoads.includes(src), firstHls.src, { timeout: 10_000 });
  assert.equal(hlsRequests.length, 1, 'le module HLS est téléchargé à la première source HLS');
  assert.equal(await page.evaluate(() => window.__watchPartyHlsInstances.length), 1);

  const nextDirect = { src: 'https://media.test/next.mp4', title: 'Nouvelle source directe', mediaType: 'movie' };
  socket.emit('media:change', nextDirect);
  await page.waitForFunction((src) => document.querySelector('video')?.src === src, nextDirect.src, { timeout: 10_000 });
  assert.equal(await page.evaluate(() => window.__watchPartyHlsInstances[0].destroyed), true,
    'le passage HLS → direct détruit l’instance active');
  await page.evaluate(() => window.__watchPartyHlsInstances[0].fireFatal());
  assert.equal(await page.getByText(/Le flux HLS n’a pas pu être chargé\./).count(), 0,
    'un événement retardé de l’ancienne source ne remplace pas la nouvelle source');

  const secondHls = { src: 'https://media.test/second.m3u8', title: 'Deuxième HLS', mediaType: 'movie' };
  socket.emit('media:change', secondHls);
  await page.waitForFunction((src) => window.__watchPartyHlsLoads.includes(src), secondHls.src, { timeout: 10_000 });
  assert.equal(await page.evaluate(() => window.__watchPartyHlsInstances[1].destroyed), false,
    'le passage direct → HLS crée une nouvelle instance active');

  const rapidA = { src: 'https://media.test/rapid-a.m3u8', title: 'HLS rapide A', mediaType: 'movie' };
  const rapidB = { src: 'https://media.test/rapid-b.m3u8', title: 'HLS rapide B', mediaType: 'movie' };
  socket.emit('media:change', rapidA);
  socket.emit('media:change', rapidB);
  await page.waitForFunction((src) => window.__watchPartyHlsLoads.includes(src), rapidB.src, { timeout: 10_000 });
  const instances = await page.evaluate(() => window.__watchPartyHlsInstances.map((instance) => ({ src: instance.src, destroyed: instance.destroyed })));
  assert.equal(instances.at(-1).src, rapidB.src, 'le média le plus récent est celui qui reste attaché');
  assert.ok(instances.slice(0, -1).every((instance) => instance.destroyed), 'les lecteurs des médias précédents sont détruits');

  await page.evaluate(() => window.__watchPartyHlsInstances.at(-1).fireFatal());
  await page.getByText('Le flux HLS n’a pas pu être chargé. Vérifie que le serveur du flux autorise les requêtes vidéo depuis le navigateur.').waitFor();
  const retryDirect = { src: 'https://media.test/retry.mp4', title: 'Nouvelle tentative directe', mediaType: 'movie' };
  socket.emit('media:change', retryDirect);
  await page.waitForFunction((src) => document.querySelector('video')?.src === src, retryDirect.src, { timeout: 10_000 });
  assert.equal(await page.getByText(/Le flux HLS n’a pas pu être chargé\./).count(), 0,
    'l’erreur du lecteur est effacée lors d’une nouvelle source');
  await context.close();
});

test('un vrai flux HLS télécharge le chunk puis charge sa playlist locale', async (t) => {
  const direct = { src: 'https://media.test/before-hls.mp4', title: 'Avant HLS', mediaType: 'movie' };
  const { room, socket } = await createApiRoom(direct, 'HLS hôte réel');
  t.after(() => socket.disconnect());
  const { context, page } = await newTestPage();
  await context.addInitScript(() => {
    window.__watchPartyHlsLoads = [];
    window.__watchPartyHlsInstances = [];
    window.__watchPartyHlsSupported = true;
    window.__holdHlsModule = false;
  });
  const mediaRequests = [];
  await context.route('https://media.test/**', async (route) => {
    const requestUrl = route.request().url();
    mediaRequests.push(requestUrl);
    if (requestUrl.endsWith('.m3u8')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.apple.mpegurl',
        headers: { 'access-control-allow-origin': siteOrigin },
        body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:1\n#EXTINF:1.0,\nsegment.ts\n#EXT-X-ENDLIST\n',
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'video/mp2t',
      headers: { 'access-control-allow-origin': siteOrigin },
      body: Buffer.alloc(188),
    });
  });
  await joinBrowserToRoom(context, page, room);
  await page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });

  const hlsUrl = 'https://media.test/actual-watchparty.m3u8';
  socket.emit('media:change', { src: hlsUrl, title: 'Playlist réelle', mediaType: 'movie' });
  await page.waitForFunction(() => performance.getEntriesByType('resource')
    .some((entry) => /\/assets\/hls-[^/]+\.js(?:\?|$)/.test(entry.name)), null, { timeout: 15_000 });
  await page.waitForFunction((url) => performance.getEntriesByType('resource')
    .some((entry) => entry.name === url), hlsUrl, { timeout: 15_000 });
  const measurement = await page.evaluate((url) => {
    const chunk = performance.getEntriesByType('resource')
      .filter((entry) => /\/assets\/hls-[^/]+\.js(?:\?|$)/.test(entry.name))
      .map((entry) => ({ url: entry.name, durationMs: entry.duration, transferBytes: entry.transferSize }));
    const playlist = performance.getEntriesByName(url).map((entry) => ({ durationMs: entry.duration, transferBytes: entry.transferSize }));
    return { chunk, playlist };
  }, hlsUrl);
  assert.ok(measurement.chunk.length > 0, 'le navigateur a téléchargé le module HLS compilé');
  assert.ok(measurement.playlist.length > 0, 'HLS.js a demandé la playlist fixture après son import');
  observed.push(`HLS local mesuré : ${JSON.stringify(measurement)}`);

  const directAgain = { src: 'https://media.test/after-hls.mp4', title: 'Après HLS', mediaType: 'movie' };
  socket.emit('media:change', directAgain);
  await page.waitForFunction((url) => document.querySelector('video')?.src === url, directAgain.src, { timeout: 10_000 });
  const playlistCount = mediaRequests.filter((url) => url.endsWith('.m3u8')).length;
  await page.waitForTimeout(500);
  assert.equal(mediaRequests.filter((url) => url.endsWith('.m3u8')).length, playlistCount,
    'le passage vers la source directe arrête les nouveaux chargements de playlist');
  await context.close();
});

test('un import HLS en attente est ignoré après changement ou sortie du salon', async (t) => {
  const direct = { src: 'https://media.test/pending-direct.mp4', title: 'Direct en attente', mediaType: 'movie' };
  const { room, socket } = await createApiRoom(direct, 'HLS hôte attente');
  t.after(() => socket.disconnect());
  const { context, page } = await newTestPage();
  await context.addInitScript(() => {
    window.__watchPartyHlsLoads = [];
    window.__watchPartyHlsInstances = [];
    window.__watchPartyHlsSupported = true;
    window.__holdHlsModule = true;
  });
  await context.route('https://media.test/**', (route) => route.abort());
  await context.route('**/assets/hls-*.js', (route) => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: fakeHlsModule,
  }));
  await joinBrowserToRoom(context, page, room);
  await page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  socket.emit('media:change', { src: 'https://media.test/pending.m3u8', title: 'HLS en attente', mediaType: 'movie' });
  await page.waitForFunction(() => typeof window.__releaseHlsModule === 'function', null, { timeout: 10_000 });
  socket.emit('media:change', direct);
  await page.waitForFunction((src) => document.querySelector('video')?.src === src, direct.src, { timeout: 10_000 });
  await page.evaluate(() => window.__releaseHlsModule());
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.__watchPartyHlsInstances.length), 0,
    'une import terminée après le remplacement ne crée pas de lecteur obsolète');
  await context.close();

  const exitRoom = await createApiRoom(direct, 'HLS hôte sortie');
  t.after(() => exitRoom.socket.disconnect());
  const exit = await newTestPage();
  await exit.context.addInitScript(() => {
    window.__watchPartyHlsLoads = [];
    window.__watchPartyHlsInstances = [];
    window.__watchPartyHlsSupported = true;
    window.__holdHlsModule = true;
  });
  await exit.context.route('https://media.test/**', (route) => route.abort());
  await exit.context.route('**/assets/hls-*.js', (route) => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: fakeHlsModule,
  }));
  await joinBrowserToRoom(exit.context, exit.page, exitRoom.room);
  await exit.page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
  exitRoom.socket.emit('media:change', { src: 'https://media.test/pending-exit.m3u8', title: 'HLS avant sortie', mediaType: 'movie' });
  await exit.page.waitForFunction(() => typeof window.__releaseHlsModule === 'function', null, { timeout: 10_000 });
  await exit.page.getByRole('button', { name: /Retour aux salons/ }).click();
  await exit.page.waitForURL(`${siteOrigin}/watchparty`, { timeout: 10_000 });
  await exit.page.locator('video').waitFor({ state: 'detached', timeout: 10_000 });
  await exit.page.evaluate(() => window.__releaseHlsModule());
  await exit.page.waitForTimeout(100);
  assert.equal(await exit.page.evaluate(() => window.__watchPartyHlsInstances.length), 0,
    'une import terminée après le retour au lobby ne crée pas de lecteur');
  await exit.context.close();
});

test('échec de chunk, navigateur sans HLS.js et Safari iPad natif affichent le bon chemin', async (t) => {
  const createGuest = async (label, contextOptions = {}) => {
    const media = { src: 'https://media.test/initial.mp4', title: label, mediaType: 'movie' };
    const { room, socket } = await createApiRoom(media, `HLS ${label}`);
    t.after(() => socket.disconnect());
    const { context, page } = await newTestPage(contextOptions);
    await context.addInitScript(() => {
      window.__watchPartyHlsLoads = [];
      window.__watchPartyHlsInstances = [];
      window.__watchPartyHlsSupported = true;
      window.__holdHlsModule = false;
    });
    await context.route('https://media.test/**', (route) => route.abort());
    await joinBrowserToRoom(context, page, room, `Invité ${label}`);
    await page.getByText('Connecté', { exact: true }).first().waitFor({ timeout: 10_000 });
    return { room, socket, context, page };
  };

  const failedImport = await createGuest('échec import');
  await failedImport.context.route('**/assets/hls-*.js', (route) => route.abort());
  failedImport.socket.emit('media:change', { src: 'https://media.test/fail-import.m3u8', title: 'HLS import fail', mediaType: 'movie' });
  await failedImport.page.getByText('Le lecteur HLS n’a pas pu être chargé. Réessaie avec une autre source.').waitFor({ timeout: 10_000 });
  await failedImport.context.close();

  const unsupported = await createGuest('sans HLS.js');
  await unsupported.page.evaluate(() => { window.__watchPartyHlsSupported = false; });
  await unsupported.context.route('**/assets/hls-*.js', (route) => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: fakeHlsModule,
  }));
  const unsupportedUrl = 'https://media.test/unsupported.m3u8';
  unsupported.socket.emit('media:change', { src: unsupportedUrl, title: 'HLS non supporté', mediaType: 'movie' });
  await unsupported.page.waitForFunction((src) => document.querySelector('video')?.src === src, unsupportedUrl, { timeout: 10_000 });
  assert.equal(await unsupported.page.evaluate(() => window.__watchPartyHlsInstances.length), 0,
    'un navigateur sans MSE conserve le repli video.src');
  await unsupported.context.close();

  const ipadUA = 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
  const ipad = await createGuest('Safari iPad', { userAgent: ipadUA, isMobile: true, hasTouch: true });
  await ipad.page.evaluate(() => {
    Object.defineProperty(HTMLMediaElement.prototype, 'canPlayType', { configurable: true, value: () => 'probably' });
  });
  const ipadHlsUrl = 'https://media.test/ipad-native.m3u8';
  ipad.socket.emit('media:change', { src: ipadHlsUrl, title: 'HLS Safari iPad', mediaType: 'movie' });
  await ipad.page.waitForFunction((src) => document.querySelector('video')?.src === src, ipadHlsUrl, { timeout: 10_000 });
  assert.equal(await ipad.page.evaluate(() => window.__watchPartyHlsInstances.length), 0,
    'Safari iPad utilise HLS natif sans importer HLS.js');
  await ipad.context.close();
});
