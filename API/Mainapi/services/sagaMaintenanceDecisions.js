'use strict';

// Décisions de maintenance Sagas : elles ne touchent que le snapshot JSON.
// Aucune définition curatée, aucun catalogue public et aucun cache frontend
// n'est modifié ici. Toute décision est auditée avec l'identité serveur admin.

const ALLOWED_STATUSES = new Set(['review', 'rejected', 'confirmed']);
const ALLOWED_SCOPES = new Set(['suggestions', 'missingWorks']);
const KEY_PATTERN = /^(movie|tv):\d+$/;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const scopedLists = (snapshot, scope) => {
  const suggestions = Array.isArray(snapshot.suggestions) ? snapshot.suggestions : [];
  const missingWorks = Array.isArray(snapshot.missingWorks) ? snapshot.missingWorks : [];
  if (scope === 'suggestions') return [suggestions];
  if (scope === 'missingWorks') return [missingWorks];
  return [suggestions, missingWorks];
};

function validateMaintenanceDecision(snapshot, decision) {
  const errors = [];
  if (!isObject(snapshot) || snapshot.version !== 1 || !Array.isArray(snapshot.suggestions)) {
    return ['Rapport de maintenance invalide'];
  }
  if (!isObject(decision)) return ['Décision invalide'];
  const { key, slug, status, note, actor, scope } = decision;
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) errors.push('Identité TMDB invalide');
  if (slug !== undefined && (typeof slug !== 'string' || slug.length > 120)) errors.push('Saga invalide');
  if (!ALLOWED_STATUSES.has(status)) errors.push('Statut non autorisé');
  if (scope !== undefined && !ALLOWED_SCOPES.has(scope)) errors.push('Périmètre de décision invalide');
  if (note !== undefined && (typeof note !== 'string' || note.length > 500)) errors.push('Motif trop long');
  if (actor !== undefined && (typeof actor !== 'string' || actor.length > 120)) errors.push('Administrateur invalide');
  const target = scopedLists(snapshot, scope)
    .some((list) => list.some((entry) => (
      entry.key === key && (!slug || !entry.slug || entry.slug === slug)
    )));
  if (!target) errors.push('Entrée de maintenance introuvable');
  return errors;
}

function applyMaintenanceDecision(snapshot, decision, now = new Date().toISOString()) {
  const errors = validateMaintenanceDecision(snapshot, decision);
  if (errors.length) {
    const error = new Error(errors.join(' ; '));
    error.code = 'INVALID_MAINTENANCE_DECISION';
    throw error;
  }
  const next = JSON.parse(JSON.stringify(snapshot));
  const update = (entry) => {
    if (entry.key !== decision.key) return false;
    if (decision.slug && entry.slug && entry.slug !== decision.slug) return false;
    entry.status = decision.status;
    if (entry.lastCheckedAt) entry.lastCheckedAt = now;
    return true;
  };
  scopedLists(next, decision.scope).forEach((list) => list.forEach(update));
  next.updatedAt = now;
  const actor = String(decision.actor || 'admin').slice(0, 120);
  const note = String(decision.note || '').trim().slice(0, 500);
  const scopeLabel = decision.scope ? ` [${decision.scope}]` : '';
  next.history.push({
    at: now,
    slug: decision.slug || undefined,
    kind: 'validation',
    message: `Décision ${decision.status} enregistrée par ${actor} pour ${decision.key}${scopeLabel}${note ? ` — ${note}` : ''}`,
  });
  return next;
}

module.exports = {
  ALLOWED_STATUSES,
  applyMaintenanceDecision,
  validateMaintenanceDecision,
};
