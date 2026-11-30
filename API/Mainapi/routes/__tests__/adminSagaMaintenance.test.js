'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

// Routeur minimal : le test vérifie l'enregistrement des middlewares et les
// réponses sans dépendre de l'installation d'Express dans ce checkout.
const express = {
  Router() {
    const stack = [];
    const router = (_req, _res, next) => next();
    router.stack = stack;
    router.use = (handle) => { stack.push({ handle }); };
    const add = (method, routePath, handle) => {
      stack.push({ route: { path: routePath, methods: { [method]: true }, stack: [{ handle }] } });
    };
    router.get = (routePath, handle) => add('get', routePath, handle);
    router.post = (routePath, handle) => add('post', routePath, handle);
    return router;
  },
};

const decisionModule = require('../../services/sagaMaintenanceDecisions');

const snapshotFixture = () => ({
  version: 1,
  startedAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  completedSlugs: ['naruto'],
  suggestions: [{
    key: 'movie:1',
    slug: 'naruto',
    title: 'Film test',
    tmdbId: 1,
    mediaType: 'movie',
    reason: 'piste',
    relationType: 'review',
    source: 'https://www.themoviedb.org/movie/1',
    confidence: 0.42,
    status: 'review',
    evidenceKind: 'collection',
    priority: 'medium',
    lastCheckedAt: '2026-12-01T10:00:00.000Z',
    isPrimary: false,
  }],
  mediaIssues: [],
  missingWorks: [],
  history: [{ at: '2026-12-01T10:00:00.000Z', message: 'Rapport initialisé', kind: 'scan' }],
  caches: {},
});

async function loadRouter({ admin = true, snapshot = snapshotFixture(), missingSnapshot = false } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-admin-'));
  const snapshotPath = path.join(dir, 'snapshot.json');
  if (!missingSnapshot) await fs.writeFile(snapshotPath, JSON.stringify(snapshot, null, 2));
  const snapshotStore = {
    async read() {
      if (missingSnapshot) {
        const error = new Error('Snapshot absent');
        error.code = 'ENOENT';
        throw error;
      }
      return JSON.parse(await fs.readFile(snapshotPath, 'utf8'));
    },
    async write(next) {
      const temporary = `${snapshotPath}.${process.pid}.tmp`;
      await fs.writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      await fs.rename(temporary, snapshotPath);
    },
    async generatedAt() {
      if (missingSnapshot) {
        const error = new Error('Snapshot absent');
        error.code = 'ENOENT';
        throw error;
      }
      return (await fs.stat(snapshotPath)).mtime.toISOString();
    },
  };
  const state = { adminChecks: 0 };
  const isAdmin = (req, res, next) => {
    state.adminChecks += 1;
    if (!admin) return res.status(403).json({ success: false, error: 'Accès refusé' });
    req.admin = { userId: 'admin-42', userType: 'oauth', adminId: 'staff-42', role: 'admin' };
    return next();
  };
  const dependencies = {
    express,
    'node:fs/promises': fs,
    'node:path': path,
    '../middleware/auth': { isAdmin },
    '../services/sagaMaintenanceDecisions': decisionModule,
    '../services/sagaMaintenanceSnapshotStore': { createSnapshotStore: () => snapshotStore },
  };
  const filename = path.resolve(__dirname, '../adminSagaMaintenance.js');
  const sandboxModule = { exports: {} };
  const sandbox = {
    module: sandboxModule,
    exports: sandboxModule.exports,
    console: { log() {}, warn() {}, error() {} },
    __dirname: path.dirname(filename),
    process: { ...process, env: { ...process.env, SAGA_MAINTENANCE_SNAPSHOT_PATH: snapshotPath } },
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
  };
  vm.runInNewContext(fsSync.readFileSync(filename, 'utf8'), sandbox, { filename });
  return { router: sandboxModule.exports, snapshotPath, state, isAdmin };
}

async function callStack(handlers, req, res) {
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
        Promise.resolve(returned).then(() => {
          if (res.sent) finish();
        }, finish);
      } catch (error) {
        finish(error);
      }
    });
    if (res.sent) break;
  }
}

function makeRes() {
  return {
    status(code) { this.statusCode = code; return this; },
    set() { return this; },
    json(payload) { this.payload = payload; this.sent = true; return this; },
    statusCode: 200,
    sent: false,
  };
}

function findRoute(router, method, routePath) {
  const layer = router.stack.find((entry) => (
    entry.route?.path === routePath && entry.route.methods[method]
  ));
  assert.ok(layer, `Route absente : ${method} ${routePath}`);
  return layer;
}

test('les routes de maintenance sont protégées par isAdmin', async () => {
  const { router, isAdmin } = await loadRouter();
  const middleware = router.stack.find((entry) => !entry.route);
  assert.equal(middleware.handle, isAdmin);
  assert.ok(findRoute(router, 'get', '/maintenance'));
  assert.ok(findRoute(router, 'post', '/maintenance/decision'));
});

test('un non-administrateur ne peut ni lire ni écrire la maintenance', async () => {
  const { router, snapshotPath, state } = await loadRouter({ admin: false });
  const before = await fs.readFile(snapshotPath, 'utf8');
  for (const [method, routePath] of [['get', '/maintenance'], ['post', '/maintenance/decision']]) {
    const req = { method: method.toUpperCase(), body: {}, headers: {}, get: () => '' };
    const res = makeRes();
    const middleware = router.stack.find((entry) => !entry.route);
    await callStack([middleware, ...findRoute(router, method, routePath).route.stack], req, res);
    assert.equal(res.statusCode, 403);
  }
  assert.equal(state.adminChecks, 2);
  assert.equal(await fs.readFile(snapshotPath, 'utf8'), before);
});

test('une décision admin est enregistrée dans le snapshot sans modifier le catalogue', async () => {
  const { router, snapshotPath } = await loadRouter();
  const req = {
    method: 'POST',
    body: { key: 'movie:1', slug: 'naruto', status: 'confirmed', note: 'Preuve officielle' },
    headers: {},
    get: () => '',
  };
  const res = makeRes();
  const middleware = router.stack.find((entry) => !entry.route);
  await callStack([middleware, ...findRoute(router, 'post', '/maintenance/decision').route.stack], req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.snapshot.suggestions[0].status, 'confirmed');
  assert.equal(res.payload.snapshot.history.at(-1).kind, 'validation');
  assert.match(res.payload.snapshot.history.at(-1).message, /staff-42/);
  const persisted = JSON.parse(await fs.readFile(snapshotPath, 'utf8'));
  assert.equal(persisted.suggestions[0].status, 'confirmed');
  assert.deepEqual(persisted.caches, {});
});

test('une décision invalide est refusée sans écrire le snapshot', async () => {
  const { router, snapshotPath } = await loadRouter();
  const before = await fs.readFile(snapshotPath, 'utf8');
  const req = {
    method: 'POST',
    body: { key: 'movie:999', slug: 'naruto', status: 'confirmed' },
    headers: {},
    get: () => '',
  };
  const res = makeRes();
  const middleware = router.stack.find((entry) => !entry.route);
  await callStack([middleware, ...findRoute(router, 'post', '/maintenance/decision').route.stack], req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(await fs.readFile(snapshotPath, 'utf8'), before);
});

test('un administrateur lit le dernier rapport sans publication', async () => {
  const { router } = await loadRouter();
  const req = { method: 'GET', body: {}, headers: {}, get: () => '' };
  const res = makeRes();
  const middleware = router.stack.find((entry) => !entry.route);
  await callStack([middleware, ...findRoute(router, 'get', '/maintenance').route.stack], req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.snapshot.version, 1);
  assert.ok(res.payload.generatedAt);
});

test('un snapshot absent produit 404 avec un corps JSON explicite', async () => {
  const { router } = await loadRouter({ missingSnapshot: true });
  for (const [method, routePath] of [['get', '/maintenance'], ['post', '/maintenance/decision']]) {
    const req = { method: method.toUpperCase(), body: {}, headers: {}, get: () => '' };
    const res = makeRes();
    const middleware = router.stack.find((entry) => !entry.route);
    await callStack([middleware, ...findRoute(router, method, routePath).route.stack], req, res);
    assert.equal(res.statusCode, 404);
    assert.equal(res.payload.success, false);
    assert.equal(res.payload.error, 'Aucun rapport de maintenance disponible');
  }
});

test('le routeur de maintenance reste monté dans la Main API', () => {
  const source = fsSync.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8');
  assert.match(source, /app\.use\(['"]\/api\/admin\/sagas['"]\s*,\s*require\(['"]\.\/routes\/adminSagaMaintenance['"]\)\)/);
});
