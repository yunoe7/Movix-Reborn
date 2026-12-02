'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  DEFAULT_SEED_PATH,
  createSnapshotStore,
  validateSnapshot,
} = require('../sagaMaintenanceSnapshotStore');

const snapshotFixture = () => ({
  version: 1,
  startedAt: '2026-11-30T13:52:17.771Z',
  updatedAt: '2026-11-30T14:10:00.000Z',
  completedSlugs: ['naruto'],
  suggestions: [],
  mediaIssues: [],
  missingWorks: [],
  history: [],
  caches: {},
});

const makeRedis = ({ values = new Map(), failGet = false, failSet = false } = {}) => ({
  values,
  async get(key) {
    if (failGet) throw new Error('Redis indisponible');
    return values.has(key) ? values.get(key) : null;
  },
  async set(key, value) {
    if (failSet) throw new Error('Redis indisponible');
    values.set(key, value);
    return 'OK';
  },
});

test('un snapshot valide est reconnu et un snapshot invalide est rejeté', () => {
  assert.deepEqual(validateSnapshot(snapshotFixture()), snapshotFixture());
  assert.throws(() => validateSnapshot({ version: 2 }), (error) => error.code === 'INVALID_SNAPSHOT');
});

test('le store amorce Redis depuis la semence incluse dans le dépôt', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-store-'));
  const seedPath = path.join(dir, 'seed.json');
  await fs.writeFile(seedPath, JSON.stringify(snapshotFixture(), null, 2));
  const redis = makeRedis();
  const store = createSnapshotStore({ filePath: '', redis, seedPath, redisKey: 'saga:test' });

  const seeded = await store.read();
  assert.equal(seeded.version, 1);
  assert.equal(redis.values.get('saga:test'), JSON.stringify(seeded));

  const updated = { ...snapshotFixture(), updatedAt: '2026-11-30T15:00:00.000Z' };
  await store.write(updated);
  assert.deepEqual(await store.read(), updated);
  assert.equal(await store.generatedAt(updated), '2026-11-30T15:00:00.000Z');
});

test('une nouvelle semence planifiée conserve les décisions humaines et leur historique', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-store-'));
  const seedPath = path.join(dir, 'seed.json');
  const seed = {
    ...snapshotFixture(),
    updatedAt: '2026-12-01T12:00:00.000Z',
    suggestions: [{ key: 'movie:1', slug: 'naruto', status: 'review' }],
  };
  const stored = {
    ...snapshotFixture(),
    updatedAt: '2026-12-01T11:00:00.000Z',
    suggestions: [{ key: 'movie:1', slug: 'naruto', status: 'confirmed' }],
    history: [{
      at: '2026-12-01T11:00:00.000Z',
      kind: 'validation',
      message: 'Décision humaine confirmée',
    }],
  };
  await fs.writeFile(seedPath, JSON.stringify(seed, null, 2));
  const redis = makeRedis({ values: new Map([['saga:scheduled', JSON.stringify(stored)]]) });
  const store = createSnapshotStore({ filePath: '', redis, seedPath, redisKey: 'saga:scheduled' });

  const merged = await store.read();
  assert.equal(merged.updatedAt, seed.updatedAt);
  assert.equal(merged.suggestions[0].status, 'confirmed');
  assert.equal(merged.history[0].message, 'Décision humaine confirmée');
  assert.equal(redis.values.get('saga:scheduled'), JSON.stringify(merged));
});

test('un snapshot absent en mode fichier produit ENOENT', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-store-'));
  const store = createSnapshotStore({ filePath: path.join(dir, 'absent.json') });
  await assert.rejects(() => store.read(), (error) => error.code === 'ENOENT');
});

test('Redis indisponible : lecture secours par la semence, écriture refusée', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-store-'));
  const seedPath = path.join(dir, 'seed.json');
  await fs.writeFile(seedPath, JSON.stringify(snapshotFixture(), null, 2));
  const redis = makeRedis({ failGet: true, failSet: true });
  const store = createSnapshotStore({ filePath: '', redis, seedPath, redisKey: 'saga:down' });

  assert.deepEqual(await store.read(), snapshotFixture());
  assert.equal(redis.values.size, 0);
  await assert.rejects(() => store.write(snapshotFixture()), /Redis indisponible/);
});

test('Redis vidé puis réamorcé avec la même mémoire conserve décisions et historique', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-store-'));
  const seedPath = path.join(dir, 'seed.json');
  await fs.writeFile(seedPath, JSON.stringify(snapshotFixture(), null, 2));
  const redis = makeRedis();
  const beforeRestart = createSnapshotStore({ filePath: '', redis, seedPath, redisKey: 'saga:restart' });
  await beforeRestart.read();

  const decided = {
    ...snapshotFixture(),
    suggestions: [{
      key: 'movie:1', slug: 'naruto', status: 'rejected',
    }],
    history: [{
      at: '2026-11-30T15:00:00.000Z',
      kind: 'validation',
      message: 'Décision rejected enregistrée par staff-e2e pour movie:1 [suggestions]',
    }],
    updatedAt: '2026-11-30T15:00:00.000Z',
  };
  await beforeRestart.write(decided);

  // Nouveau store, même Redis : simule un redémarrage de l'application.
  const afterRestart = createSnapshotStore({ filePath: '', redis, seedPath, redisKey: 'saga:restart' });
  assert.deepEqual(await afterRestart.read(), decided);
  assert.equal((await afterRestart.read()).history[0].kind, 'validation');
});

test('perte des données Redis au redémarrage revient explicitement à la semence', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-store-'));
  const seedPath = path.join(dir, 'seed.json');
  await fs.writeFile(seedPath, JSON.stringify(snapshotFixture(), null, 2));
  const before = makeRedis();
  const store = createSnapshotStore({ filePath: '', redis: before, seedPath, redisKey: 'saga:lost' });
  await store.read();
  await store.write({
    ...snapshotFixture(),
    history: [{ at: '2026-11-30T15:00:00.000Z', kind: 'validation', message: 'Décision perdue' }],
  });

  const afterRedisLoss = createSnapshotStore({
    filePath: '',
    redis: makeRedis(),
    seedPath,
    redisKey: 'saga:lost',
  });
  assert.deepEqual(await afterRedisLoss.read(), snapshotFixture());
});

test('la semence versionnée suffit sans aucun dossier docs/', async () => {
  const cwd = process.cwd();
  const isolated = await fs.mkdtemp(path.join(os.tmpdir(), 'saga-no-docs-'));
  process.chdir(isolated);
  try {
    const store = createSnapshotStore({ redis: makeRedis(), filePath: '' });
    const snapshot = await store.read();
    assert.equal(snapshot.version, 1);
    assert.equal(snapshot.suggestions.length, 76);
    assert.equal(snapshot.missingWorks.length, 12);
    assert.ok(snapshot.history.length > 0);
    assert.ok(DEFAULT_SEED_PATH.endsWith(path.join('config', 'saga-maintenance-snapshot.json')));
  } finally {
    process.chdir(cwd);
  }
});
