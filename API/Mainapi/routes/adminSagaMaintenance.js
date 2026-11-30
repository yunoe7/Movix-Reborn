'use strict';
const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const { isAdmin } = require('../middleware/auth');
const { applyMaintenanceDecision, validateMaintenanceDecision } = require('../services/sagaMaintenanceDecisions');

const router = express.Router();
router.use(isAdmin);

const DEFAULT_SNAPSHOT_PATH = path.resolve(
  __dirname,
  '../../../docs/saga-universe/audit/saga-maintenance-snapshot.json',
);
const SNAPSHOT_PATH = process.env.SAGA_MAINTENANCE_SNAPSHOT_PATH || DEFAULT_SNAPSHOT_PATH;

const readSnapshot = async () => {
  const raw = await fs.readFile(SNAPSHOT_PATH, 'utf8');
  const snapshot = JSON.parse(raw);
  if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.suggestions)
    || !Array.isArray(snapshot.missingWorks) || !Array.isArray(snapshot.history)) {
    const error = new Error('Rapport de maintenance invalide');
    error.code = 'INVALID_SNAPSHOT';
    throw error;
  }
  return snapshot;
};

const writeSnapshot = async (snapshot) => {
  const temporary = `${SNAPSHOT_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  await fs.rename(temporary, SNAPSHOT_PATH);
};

let writeQueue = Promise.resolve();
const serialized = (task) => {
  const running = writeQueue.then(task, task);
  writeQueue = running.then(() => undefined, () => undefined);
  return running;
};

const actorFor = (req) => {
  const admin = req.admin || {};
  return String(admin.adminId || admin.userId || 'admin').slice(0, 120);
};

/**
 * Lecture seule du dernier rapport de maintenance Sagas.
 * Les suggestions ne sont jamais publiées ici : cette route ne fait que
 * restituer un artefact produit par le contrôle manuel (`scripts/saga-maintenance-check.mjs`).
 */
router.get('/maintenance', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const snapshot = await readSnapshot();
    return res.json({
      success: true,
      snapshot,
      generatedAt: (await fs.stat(SNAPSHOT_PATH)).mtime.toISOString(),
    });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return res.status(404).json({ success: false, error: 'Aucun rapport de maintenance disponible' });
    }
    return res.status(503).json({ success: false, error: 'Rapport de maintenance indisponible' });
  }
});

/**
 * Enregistre une décision humaine dans le snapshot. Aucune écriture du
 * catalogue public n'est effectuée : l'ajout définitif d'une œuvre reste une
 * modification explicite des définitions curatées.
 */
router.post('/maintenance/decision', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const decision = {
    key: body.key,
    slug: body.slug,
    status: body.status,
    note: body.note,
    scope: body.scope,
    actor: actorFor(req),
  };
  try {
    const snapshot = await readSnapshot();
    const errors = validateMaintenanceDecision(snapshot, decision);
    if (errors.length) {
      return res.status(400).json({ success: false, error: errors.join(' ; ') });
    }
    const updated = await serialized(async () => {
      const current = await readSnapshot();
      const next = applyMaintenanceDecision(current, decision);
      await writeSnapshot(next);
      return next;
    });
    return res.json({ success: true, snapshot: updated, generatedAt: (await fs.stat(SNAPSHOT_PATH)).mtime.toISOString() });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return res.status(404).json({ success: false, error: 'Aucun rapport de maintenance disponible' });
    }
    if (error && error.code === 'INVALID_SNAPSHOT') {
      return res.status(503).json({ success: false, error: error.message });
    }
    return res.status(500).json({ success: false, error: 'Enregistrement de la décision impossible' });
  }
});

module.exports = router;
