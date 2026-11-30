import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

import {
  detectMediaIssues,
  mergeMaintenanceSnapshots,
  type MaintenanceSnapshot,
} from '../src/services/sagaMaintenanceService.ts';
import {
  pickBestTmdbLogo,
  pickVerifiedLogo,
  type SagaLogoRecord,
} from '../src/services/sagaQualityReviewService.ts';
import sagaDecisionModule from '../API/Mainapi/services/sagaMaintenanceDecisions.js';

const { applyMaintenanceDecision, validateMaintenanceDecision } = sagaDecisionModule;

const baseSnapshot = (): MaintenanceSnapshot => ({
  version: 1,
  startedAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  completedSlugs: ['naruto'],
  suggestions: [{
    key: 'movie:1',
    slug: 'naruto',
    title: 'Film test',
    tmdbId: 1,
    mediaType: 'movie',
    reason: 'piste éditoriale',
    relationType: 'review',
    source: 'https://www.themoviedb.org/movie/1',
    confidence: 0.42,
    status: 'review',
    evidenceKind: 'collection',
    priority: 'medium',
    lastCheckedAt: '2026-11-30T12:00:00.000Z',
    isPrimary: false,
  }],
  mediaIssues: [],
  missingWorks: [{
    key: 'tv:2',
    slug: 'naruto',
    title: 'Spécial test',
    mediaType: 'tv',
    reason: 'collection',
    source: 'https://www.themoviedb.org/collection/1',
    relationType: 'collection',
    evidenceKind: 'collection',
    priority: 'low',
    status: 'review',
    isPrimary: false,
    lastCheckedAt: '2026-11-30T12:00:00.000Z',
  }],
  history: [{ at: '2026-11-30T12:00:00.000Z', message: 'Rapport initialisé', kind: 'scan' }],
  caches: {},
});

test('le logo affiché privilégie la langue de l’interface sur l’ordre des œuvres', () => {
  const chosen = pickBestTmdbLogo([
    { file_path: '/english.png', iso_639_1: 'en', vote_average: 9, width: 2000, height: 400 },
    { file_path: '/french.png', iso_639_1: 'fr', vote_average: 4, width: 900, height: 180 },
    { file_path: '/neutral.png', iso_639_1: null, vote_average: 10, width: 3000, height: 600 },
  ], 'fr');
  assert.equal(chosen?.file_path, '/french.png');
  assert.equal(pickBestTmdbLogo([
    { file_path: '/japanese.png', iso_639_1: 'ja', vote_average: 2 },
    { file_path: '/english.png', iso_639_1: 'en', vote_average: 1 },
  ], 'fr')?.file_path, '/english.png');
});

test('une source de logos périmée ne peut pas masquer un logo vérifié', () => {
  const records: SagaLogoRecord[] = [
    {
      slug: 'star-wars',
      path: '/legacy-null.png',
      source: 'legacy',
      valid: false,
    },
    {
      slug: 'star-wars',
      path: '/verified-star-wars.png',
      work: 'movie:11',
      language: 'fr',
      width: 1920,
      height: 420,
      source: 'tmdb-images-cache',
      valid: true,
    },
    {
      slug: 'batman',
      path: '/verified-batman.png',
      source: 'tmdb-images-cache',
      valid: true,
    },
  ];
  const chosen = pickVerifiedLogo(records, 'star-wars');
  assert.equal(chosen?.path, '/verified-star-wars.png');
  assert.equal(chosen?.work, 'movie:11');
  assert.equal(pickVerifiedLogo(records, 'x-men'), null);
});

test('un logo trop petit ou sans transparence vérifiée reste rejeté', () => {
  const records: SagaLogoRecord[] = [
    {
      slug: 'saw',
      path: '/tiny.png',
      width: 120,
      height: 40,
      source: 'tmdb',
      valid: true,
    },
    {
      slug: 'saw',
      path: '/opaque.jpg',
      width: 1200,
      height: 300,
      source: 'tmdb',
      valid: true,
      transparent: false,
    },
    {
      slug: 'saw',
      path: '/good.png',
      width: 800,
      height: 200,
      source: 'tmdb',
      valid: true,
      transparent: true,
    },
  ];
  assert.equal(pickVerifiedLogo(records, 'saw')?.path, '/good.png');
});

test('les affiches FR sont acceptées pour les sagas anime du catalogue FR', () => {
  const common = {
    slug: 'naruto',
    key: 'tv:46260',
    posterPath: '/fr-poster.jpg',
    backdropPath: '/backdrop.jpg',
    expectedPosterLanguage: 'fr',
    checkLogo: false,
    checkedAt: '2026-11-30T13:09:04.840Z',
  };
  const french = detectMediaIssues({
    ...common,
    poster: { language: 'fr', availableLanguages: ['fr', 'ja', 'en'] },
  });
  assert.deepEqual(french.map((issue) => issue.kind), []);

  const japaneseFallback = detectMediaIssues({
    ...common,
    poster: { language: 'ja', availableLanguages: ['ja', 'en'] },
  });
  assert.deepEqual(japaneseFallback.map((issue) => issue.kind), []);

  const wrongVariant = detectMediaIssues({
    ...common,
    poster: { language: 'de', availableLanguages: ['fr', 'de'] },
  });
  assert.ok(wrongVariant.some((issue) => issue.kind === 'image-wrong-language'));
});

test('les anomalies média résolues disparaissent après un nouveau scan complet', () => {
  const previous = {
    ...baseSnapshot(),
    mediaIssues: [{
      kind: 'logo-missing' as const,
      severity: 'medium' as const,
      slug: 'naruto',
      key: 'saga:naruto',
      message: 'Logo absent',
      checkedAt: '2026-11-30T13:08:59.318Z',
    }],
  };
  const merged = mergeMaintenanceSnapshots(previous, {
    ...baseSnapshot(),
    mediaIssues: [],
  });
  assert.deepEqual(merged.mediaIssues, []);
});

test('une décision admin est validée, auditée et conservée lors de la reprise', () => {
  const before = baseSnapshot();
  const decision = {
    key: 'movie:1',
    slug: 'naruto',
    status: 'confirmed',
    note: 'Relation officielle vérifiée',
    actor: 'admin-42',
  };
  assert.deepEqual(validateMaintenanceDecision(before, decision), []);
  const after = applyMaintenanceDecision(before, decision, '2026-12-01T10:00:00.000Z');
  assert.equal(after.suggestions[0]?.status, 'confirmed');
  assert.equal(after.history.at(-1)?.kind, 'validation');
  assert.match(after.history.at(-1)?.message || '', /admin-42/);
  assert.match(after.history.at(-1)?.message || '', /Relation officielle vérifiée/);

  const rescanned = mergeMaintenanceSnapshots(after, {
    ...baseSnapshot(),
    suggestions: [{
      ...before.suggestions[0],
      status: 'review',
      lastCheckedAt: '2026-12-01T11:00:00.000Z',
    }],
    missingWorks: [],
  });
  assert.equal(rescanned.suggestions[0]?.status, 'confirmed');

  const rejected = applyMaintenanceDecision(after, {
    ...decision,
    status: 'rejected',
    note: 'Faux positif confirmé',
  }, '2026-12-01T12:00:00.000Z');
  assert.equal(rejected.suggestions[0]?.status, 'rejected');
  assert.equal(rejected.suggestions.length, before.suggestions.length);
});

test('une décision ciblée ne modifie que la liste visée', () => {
  const before = baseSnapshot();
  const onSuggestion = applyMaintenanceDecision(before, {
    key: 'movie:1', slug: 'naruto', status: 'confirmed', scope: 'suggestions', actor: 'admin-42',
  }, '2026-12-01T10:00:00.000Z');
  assert.equal(onSuggestion.suggestions[0]?.status, 'confirmed');
  assert.deepEqual(onSuggestion.missingWorks, before.missingWorks);

  const onMissing = applyMaintenanceDecision(before, {
    key: 'tv:2', slug: 'naruto', status: 'confirmed', scope: 'missingWorks', actor: 'admin-42',
  }, '2026-12-01T10:00:00.000Z');
  assert.equal(onMissing.missingWorks[0]?.status, 'confirmed');
  assert.deepEqual(onMissing.suggestions, before.suggestions);
  assert.ok(validateMaintenanceDecision(before, {
    key: 'movie:1', slug: 'naruto', status: 'confirmed', scope: 'catalog',
  }).length > 0);
});

test('une décision ne peut ni cibler une entrée absente ni publier une œuvre nouvelle', () => {
  const before = baseSnapshot();
  assert.ok(validateMaintenanceDecision(before, {
    key: 'movie:999', slug: 'naruto', status: 'review',
  }).length > 0);
  assert.ok(validateMaintenanceDecision(before, {
    key: 'movie:1', slug: 'naruto', status: 'published',
  }).length > 0);
  assert.ok(validateMaintenanceDecision(before, {
    key: 'movie:1', slug: 'naruto', status: 'confirmed', note: 'x'.repeat(1000),
  }).length > 0);

  const after = applyMaintenanceDecision(before, {
    key: 'tv:2',
    slug: 'naruto',
    status: 'review',
    note: 'Conserver en attente',
    actor: 'admin-42',
  }, '2026-12-01T10:00:00.000Z');
  assert.equal(after.missingWorks[0]?.status, 'review');
  assert.deepEqual(after.suggestions, before.suggestions);
});

test('le module de décision ne modifie pas les définitions curatées', () => {
  const source = fs.readFileSync('API/Mainapi/services/sagaMaintenanceDecisions.js', 'utf8');
  assert.ok(!source.includes('VERIFIED_SAGA_DEFINITIONS'));
});
