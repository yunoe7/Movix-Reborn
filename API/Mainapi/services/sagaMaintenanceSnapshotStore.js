'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

/**
 * Dernier rapport de maintenance Sagas.
 *
 * En production, le rapport est conservé dans Redis avec une semence versionnée
 * dans le dépôt. Le workflow hebdomadaire actualise cette semence ; le prochain
 * chargement admin la propage dans Redis uniquement si elle est plus récente,
 * sans écraser une décision humaine enregistrée après l'analyse.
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

const isNewer = (candidate, current) => {
  const candidateAt = Date.parse(candidate?.updatedAt || '');
  const currentAt = Date.parse(current?.updatedAt || '');
  return Number.isFinite(candidateAt) && (!Number.isFinite(currentAt) || candidateAt > currentAt);
};

const mergeSeedWithStored = (seeded, stored) => {
  const preserveStatuses = (freshItems, storedItems) => {
    const previous = new Map((storedItems || []).map((item) => [`${item.slug}|${item.key}`, item]));
    return (freshItems || []).map((item) => {
      const prior = previous.get(`${item.slug}|${item.key}`);
      return prior ? { ...item, status: prior.status } : item;
    });
  };
  const history = new Map();
  [...(stored.history || []), ...(seeded.history || [])].forEach((entry) => {
    history.set(`${entry.at}|${entry.message}`, entry);
  });
  const caches = { ...(stored.caches || {}) };
  Object.entries(seeded.caches || {}).forEach(([key, entry]) => {
    const previous = caches[key];
    if (!previous || String(entry.checkedAt || '') >= String(previous.checkedAt || '')) caches[key] = entry;
  });
  return {
    ...seeded,
    suggestions: preserveStatuses(seeded.suggestions, stored.suggestions),
    missingWorks: preserveStatuses(seeded.missingWorks, stored.missingWorks),
    history: [...history.values()].sort((left, right) => String(left.at).localeCompare(String(right.at))),
    caches,
    updatedAt: isNewer(stored, seeded) ? stored.updatedAt : seeded.updatedAt,
  };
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

    const storedRaw = await client.get(redisKey).catch(() => null);
    const stored = storedRaw ? parseSnapshot(storedRaw) : null;
    const seeded = await readFileSnapshot(seedPath).catch((error) => {
      if (error && error.code === 'ENOENT') return null;
      throw error;
    });

    if (stored && seeded && isNewer(seeded, stored)) {
      // Le rapport planifié remplace les constats, mais les validations faites
      // depuis la dernière analyse et leur audit restent prioritaires.
      const merged = mergeSeedWithStored(seeded, stored);
      await client.set(redisKey, JSON.stringify(merged));
      return merged;
    }
    if (stored) return stored;
    if (!seeded) {
      const error = new Error('Aucun rapport de maintenance disponible');
      error.code = 'ENOENT';
      throw error;
    }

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
