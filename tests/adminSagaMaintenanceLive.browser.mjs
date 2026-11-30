// E2E local : route et tableau de bord de maintenance Sagas avec un backend
// réel montant le routeur de production et un compte administrateur de test.
// L'authentification est simulée uniquement dans ce harnais : la protection
// isAdmin de production n'est pas modifiée ni contournée dans l'application.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createServer as createTcpServer } from 'node:net';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const runtimeModules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
  || 'C:/Users/Administrator/AppData/Local/Temp/opencode/seasonal-e2e-runtime/node_modules';
const { chromium } = require(path.join(runtimeModules, 'playwright-core'));

const repo = process.cwd();
const artifactRoot = path.join(repo, 'docs/audits/admin-saga-maintenance-404/e2e');
const reportPath = path.join(artifactRoot, 'live-admin-maintenance-report.json');
await fs.mkdir(artifactRoot, { recursive: true });

const getFreePort = () => new Promise((resolve, reject) => {
  const server = createTcpServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const backendPort = await getFreePort();
const vitePort = await getFreePort();
const backendOrigin = `http://127.0.0.1:${backendPort}`;
const siteOrigin = `http://127.0.0.1:${vitePort}`;
const adminToken = 'e2e-admin-local-token';

const snapshotPath = path.join(artifactRoot, 'runtime-snapshot.json');
await fs.copyFile(
  path.join(repo, 'API/Mainapi/config/saga-maintenance-snapshot.json'),
  snapshotPath,
);
process.env.SAGA_MAINTENANCE_SNAPSHOT_PATH = snapshotPath;

// Routeur Express minimal : exécute le vrai fichier de route sans installer
// Express dans le harnais, comme les tests Node ciblés.
const fakeExpress = {
  Router() {
    const stack = [];
    const router = (_req, _res, next) => next();
    router.stack = stack;
    router.use = (handle) => stack.push({ handle });
    const add = (method, routePath, handle) => {
      stack.push({ route: { path: routePath, methods: { [method]: true }, stack: [{ handle }] } });
    };
    router.get = (routePath, handle) => add('get', routePath, handle);
    router.post = (routePath, handle) => add('post', routePath, handle);
    return router;
  },
};

const isAdmin = (req, res, next) => {
  const header = req.headers.authorization || '';
  if (header !== `Bearer ${adminToken}`) {
    res.status(401).json({ success: false, error: 'Non autorisé - Token invalide' });
    return;
  }
  req.admin = { userId: 'e2e-admin', userType: 'oauth', adminId: 'staff-e2e', role: 'admin' };
  next();
};

const routeFile = path.join(repo, 'API/Mainapi/routes/adminSagaMaintenance.js');
const dependencies = {
  express: fakeExpress,
  '../middleware/auth': { isAdmin },
  '../services/sagaMaintenanceDecisions': require(path.join(
    repo, 'API/Mainapi/services/sagaMaintenanceDecisions.js',
  )),
  '../services/sagaMaintenanceSnapshotStore': require(path.join(
    repo, 'API/Mainapi/services/sagaMaintenanceSnapshotStore.js',
  )),
};
const sandboxModule = { exports: {} };
vm.runInNewContext(await fs.readFile(routeFile, 'utf8'), {
  module: sandboxModule,
  exports: sandboxModule.exports,
  console: { log() {}, warn() {}, error() {} },
  __dirname: path.dirname(routeFile),
  process: { ...process, env: { ...process.env } },
  Date,
  JSON,
  Error,
  Promise,
  Buffer,
  URL,
  require(name) {
    assert.ok(name in dependencies, `Dépendance non isolée : ${name}`);
    return dependencies[name];
  },
}, { filename: routeFile });
const router = sandboxModule.exports;

const runStack = async (handlers, req, res) => {
  for (const layer of handlers) {
    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        if (error) reject(error);
        else resolve();
      };
      try {
        const returned = layer.handle(req, res, finish);
        Promise.resolve(returned).then(() => { if (res.sent) finish(); }, finish);
      } catch (error) {
        finish(error);
      }
    });
    if (res.sent) break;
  }
};

const makeRes = () => ({
  statusCode: 200,
  sent: false,
  payload: undefined,
  status(code) { this.statusCode = code; return this; },
  set() { return this; },
  json(payload) { this.payload = payload; this.sent = true; return this; },
});

const networkLog = [];
const backend = createServer(async (nodeReq, nodeRes) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization,content-type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  };
  if (nodeReq.method === 'OPTIONS') {
    nodeRes.writeHead(204, cors);
    nodeRes.end();
    return;
  }
  const url = new URL(nodeReq.url, backendOrigin);
  const reply = (status, payload) => {
    nodeRes.writeHead(status, { ...cors, 'Content-Type': 'application/json; charset=utf-8' });
    nodeRes.end(JSON.stringify(payload));
  };

  if (url.pathname === '/api/profiles/migrate' && nodeReq.method === 'POST') {
    networkLog.push({ path: url.pathname, status: 200, stubbed: true });
    reply(200, {
      success: true,
      profile: {
        id: 'e2e-profile',
        name: 'Admin test',
        avatar: 'default',
        createdAt: new Date().toISOString(),
        isDefault: true,
        ageRestriction: 0,
      },
    });
    return;
  }

  if (url.pathname === '/api/profiles') {
    networkLog.push({ path: url.pathname, status: 200, stubbed: true });
    reply(200, { success: true, profiles: [] });
    return;
  }

  if (url.pathname === '/api/admin/check') {
    const authorized = nodeReq.headers.authorization === `Bearer ${adminToken}`;
    networkLog.push({ path: url.pathname, status: authorized ? 200 : 401 });
    reply(authorized ? 200 : 401, authorized
      ? { success: true, admin: { role: 'admin', userId: 'e2e-admin', userType: 'oauth', adminId: 'staff-e2e' } }
      : { success: false, error: 'Non autorisé - Token invalide' });
    return;
  }

  const routeMatch = url.pathname.startsWith('/api/admin/sagas')
    ? url.pathname.slice('/api/admin/sagas'.length)
    : null;
  if (routeMatch !== null) {
    const chunks = [];
    for await (const chunk of nodeReq) chunks.push(chunk);
    let body = {};
    if (chunks.length) {
      try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { body = {}; }
    }
    const req = {
      method: nodeReq.method,
      body,
      headers: nodeReq.headers,
      get: () => '',
    };
    const res = makeRes();
    const middleware = router.stack.find((entry) => !entry.route);
    const matched = router.stack.find((entry) => (
      entry.route?.path === routeMatch && entry.route.methods[nodeReq.method.toLowerCase()]
    ));
    if (!matched) {
      reply(404, { success: false, error: 'Route absente' });
      return;
    }
    await runStack([middleware, ...matched.route.stack], req, res);
    const status = res.statusCode;
    const payload = res.payload === undefined
      ? { success: false, error: 'Réponse vide' }
      : res.payload;
    networkLog.push({
      path: url.pathname,
      method: nodeReq.method,
      status,
      success: payload.success === true,
    });
    reply(status, payload);
    return;
  }

  // endpoints hors périmètre : réponses neutres pour éviter un bruit console
  // sans rapport avec la route de maintenance sous test.
  networkLog.push({ path: url.pathname, status: 200, stubbed: true });
  reply(200, { success: true, data: null });
});
await new Promise((resolve) => backend.listen(backendPort, '127.0.0.1', resolve));

const vite = spawn(process.execPath, [
  path.join(repo, 'node_modules/vite/bin/vite.js'),
  'dev', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort',
], {
  cwd: repo,
  env: {
    ...process.env,
    VITE_MAIN_API: backendOrigin,
    VITE_SITE_URL: siteOrigin,
    VITE_TMDB_API_KEY: 'fixture-key',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let viteLog = '';
vite.stdout.on('data', (chunk) => { viteLog += chunk.toString(); });
vite.stderr.on('data', (chunk) => { viteLog += chunk.toString(); });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const waitForSite = async () => {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (vite.exitCode !== null) throw new Error(`Vite terminé : ${viteLog.slice(-1000)}`);
    try {
      const response = await fetch(siteOrigin, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* pas encore prêt */ }
    await sleep(100);
  }
  throw new Error(`Vite invariant : ${viteLog.slice(-1000)}`);
};

const browser = await chromium.launch({
  executablePath: process.env.SAGAS_E2E_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const consoleErrors = [];
const pageErrors = [];
const maintenanceResponses = [];

try {
  await waitForSite();

  const anonymousResponse = await fetch(`${backendOrigin}/api/admin/sagas/maintenance`);
  const anonymousBody = await anonymousResponse.json();
  assert.equal(anonymousResponse.status, 401);
  assert.equal(anonymousBody.success, false);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
  const page = await context.newPage();
  await page.addInitScript((token) => localStorage.setItem('auth_token', token), adminToken);
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('response', async (response) => {
    if (!response.url().includes('/api/admin/sagas/maintenance')) return;
    const entry = { url: response.url(), status: response.status() };
    try {
      const payload = await response.json();
      entry.success = payload.success === true;
      entry.snapshotVersion = payload.snapshot?.version ?? null;
    } catch { entry.success = false; }
    maintenanceResponses.push(entry);
  });

  await page.goto(`${siteOrigin}/admin?section=sagas-maintenance`, { waitUntil: 'domcontentloaded' });
  try {
    await page.locator('[data-testid="admin-saga-maintenance"]').waitFor({ timeout: 30000 });
  } catch (error) {
    process.stdout.write(`${JSON.stringify({
      body: (await page.locator('body').innerText()).slice(0, 2000),
      consoleErrors,
      pageErrors,
      recentNetwork: networkLog.slice(-20),
    }, null, 2)}\n`);
    throw error;
  }
  assert.equal(await page.locator('[data-testid="admin-saga-maintenance-error"]').count(), 0);
  assert.match(await page.locator('body').innerText(), /Saga Universe/);
  const beforeStats = await page.locator('[data-testid^="admin-saga-stat-"]').allInnerTexts();
  assert.ok(beforeStats.some((text) => /63/.test(text)));
  assert.ok(beforeStats.some((text) => /603/.test(text)));
  await page.screenshot({ path: path.join(artifactRoot, 'dashboard-before-decision.png'), fullPage: true });

  await page.locator('[data-testid="admin-saga-refresh"]').click();
  for (let attempt = 0; attempt < 100 && maintenanceResponses.length < 2; attempt += 1) {
    await sleep(100);
  }
  assert.ok(maintenanceResponses.length >= 2, 'Le rafraîchissement n’a pas relu le rapport');
  await page.locator('[data-testid="admin-saga-maintenance"]').waitFor();

  const reviewRow = page.locator('tr[data-testid="admin-saga-suggestion"]:has([data-status="review"])').first();
  const targetKey = (await reviewRow.locator('code').first().innerText()).trim();
  await reviewRow.locator('[data-testid="admin-saga-decision-note"]').fill('Rejet E2E backend réel');
  await reviewRow.locator('[data-testid="admin-saga-decision-reject"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rejeter' }).click();
  await page.locator('[data-testid="admin-saga-action-notice"]').waitFor();
  await page.waitForFunction((key) => document.querySelector('[data-testid="admin-saga-history"]')
    ?.textContent?.includes(key), targetKey);
  const afterNotice = await page.locator('[data-testid="admin-saga-action-notice"]').innerText();
  const decidedRow = page.locator('tr[data-testid="admin-saga-suggestion"]').filter({ hasText: targetKey });
  assert.equal(await decidedRow.locator('[data-status="rejected"]').count(), 1);
  await page.screenshot({ path: path.join(artifactRoot, 'dashboard-after-decision.png'), fullPage: true });

  const refreshed = await fetch(`${backendOrigin}/api/admin/sagas/maintenance`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const refreshedBody = await refreshed.json();
  assert.equal(refreshed.status, 200);
  assert.equal(refreshedBody.success, true);
  assert.equal(refreshedBody.snapshot.version, 1);
  assert.ok(refreshedBody.snapshot.suggestions.some((item) => (
    item.key === targetKey && item.status === 'rejected'
  )));

  assert.equal(consoleErrors.length, 0, `Erreurs console : ${consoleErrors.join(' | ')}`);
  assert.equal(pageErrors.length, 0, `Erreurs page : ${pageErrors.join(' | ')}`);
  assert.ok(maintenanceResponses.length >= 2);
  assert.ok(maintenanceResponses.every((entry) => entry.status === 200 && entry.success === true));

  const report = {
    adminToken: 'dummy-local-only',
    backendOrigin,
    siteOrigin,
    anonymousResponse: { status: anonymousResponse.status, body: anonymousBody },
    beforeStats,
    targetKey,
    afterNotice,
    maintenanceResponses,
    networkLog,
    consoleErrors,
    pageErrors,
    artifacts: [
      'dashboard-before-decision.png',
      'dashboard-after-decision.png',
      'runtime-snapshot.json',
    ],
  };
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(`${JSON.stringify({ reportPath, checks: maintenanceResponses.length, targetKey }, null, 2)}\n`);
} finally {
  await browser.close();
  vite.kill('SIGTERM');
  await new Promise((resolve) => backend.close(resolve));
}
