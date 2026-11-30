'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

/**
 * Dernier rapport de maintenance Sagas.
 *
 * En production, le rapport n'est pas lu depuis `docs/` : ce dossier est
 * ignoré par Git et absent des images de déploiement. Il est conservé dans
 * Redis (déjà utilisé par la Main API pour les réglages admin), avec une
 * semence versionnée dans le dépôt pour le premier démarrage.
 *
 * `SAGA_MAINTENANCE_SNAPSHOT_PATH` reste disponible pour les contrôles locaux
 * et les tests : dans ce cas le fichier redevient la source de vérité.
 */
const DEFAULT_REDIS_KEY = 'movix:saga-maintenance:snapshot:v1';
const DEFAULT_SEED_PATH = path.resolve(
  __dirname,
  '../config/saga-maintenance-snapshot.json',
);

const invalidSnapshot = () => {
  const error = new Error('Rapport de maintenance invalide');
  error.code = 'INVALID_SNAPSHOT';
  return error;
};

const validateSnapshot = (snapshot) => {
  if (!snapshot || snapshot.version !== 1
    || !Array.isArray(snapshot.suggestions)
    || !Array.isArray(snapshot.missingWorks)
    || !Array.isArray(snapshot.history)) {
    throw invalidSnapshot();
  }
  return snapshot;
};

const parseSnapshot = (raw) => {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw invalidSnapshot();
  }
  return validateSnapshot(parsed);
};

const readFileSnapshot = async (filePath) => parseSnapshot(await fs.readFile(filePath, 'utf8'));

const writeFileSnapshot = async (filePath, snapshot) => {
  validateSnapshot(snapshot);
  const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  await fs.rename(temporary, filePath);
};

const createSnapshotStore = ({
  redis,
  filePath = process.env.SAGA_MAINTENANCE_SNAPSHOT_PATH || '',
  seedPath = process.env.SAGA_MAINTENANCE_SEED_PATH || DEFAULT_SEED_PATH,
  redisKey = process.env.SAGA_MAINTENANCE_REDIS_KEY || DEFAULT_REDIS_KEY,
} = {}) => {
  const useFile = Boolean(filePath);
  const client = useFile ? null : (redis || require('../config/redis').redis);

  const read = async () => {
    if (useFile) return readFileSnapshot(filePath);

    const stored = await client.get(redisKey).catch(() => null);
    if (stored) return parseSnapshot(stored);

    // Amorçage : la semence versionnée remplace l'ancien fichier docs/.
    const seeded = await readFileSnapshot(seedPath);
    await client.set(redisKey, JSON.stringify(seeded)).catch(() => undefined);
    return seeded;
  };

  const write = async (snapshot) => {
    validateSnapshot(snapshot);
    if (useFile) return writeFileSnapshot(filePath, snapshot);
    return client.set(redisKey, JSON.stringify(snapshot));
  };

  const generatedAt = async (snapshot) => {
    if (useFile) return (await fs.stat(filePath)).mtime.toISOString();
    return String(snapshot?.updatedAt || snapshot?.completedAt || new Date(0).toISOString());
  };

  return { read, write, generatedAt, key: redisKey };
};

module.exports = {
  DEFAULT_REDIS_KEY,
  DEFAULT_SEED_PATH,
  createSnapshotStore,
  validateSnapshot,
};
