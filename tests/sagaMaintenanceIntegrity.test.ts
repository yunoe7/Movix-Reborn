//_tests written before the implementation they protect._
// Les E2E vérifient l’interface; ces assertions couvrent les règles pures qui
// empêchent de polluer le catalogue (faux positifs, exclusions, collisions,
// reprise et qualité des images).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  assertMaintenanceBaseline,
  classifySagaSuggestion,
  dedupeSuggestions,
  detectMediaIssues,
  isJapaneseAnimationCandidate,
  mergeMaintenanceSnapshots,
  type MaintenanceContext,
  type MaintenanceSnapshot,
  type MaintenanceSuggestion,
  type MediaAssetInput,
  type SuggestionCandidate,
} from '../src/services/sagaMaintenanceService.ts';
import { VERIFIED_SAGA_DEFINITIONS } from '../src/services/sagaAssociation.ts';

const context: MaintenanceContext = {
  slug: 'batman',
  allowedMediaTypes: ['movie', 'tv'],
  collectionIds: [435],
  excludedIds: [
    { id: 475557, media_type: 'movie' },
    { id: 889737, media_type: 'movie' },
  ],
  excludedTitles: ['The Sandman'],
  members: [{ id: 268, media_type: 'movie' }],
  category: 'superheroes',
};

const candidate = (overrides: Partial<SuggestionCandidate> = {}): SuggestionCandidate => ({
  id: 999001,
  mediaType: 'movie',
  title: 'Batman: Nouvelle Aventure',
  slug: 'batman',
  reason: 'Nouvelle sortie détectée dans la recherche TMDB',
  relationType: 'sequel',
  source: 'TMDB search/movie',
  releaseDate: '2026-06-01',
  belongsToCollectionId: undefined,
  signals: {},
  explicitEvidence: undefined,
  ...overrides,
});

const suggestion = (
  key: string,
  slug: string,
  status: MaintenanceSuggestion['status'],
  checkedAt: string,
  confidence = 0.5,
): MaintenanceSuggestion => ({
  key,
  slug,
  title: key.split(':')[1] || key,
  tmdbId: Number(key.split(':')[1]),
  mediaType: key.startsWith('tv:') ? 'tv' : 'movie',
  reason: 'test',
  relationType: 'review',
  source: 'TMDB fixture',
  confidence,
  status,
  priority: 'medium',
  lastCheckedAt: checkedAt,
  evidenceKind: status === 'confirmed' ? 'curated' : 'heuristic',
  isPrimary: true,
});

const snapshot = (overrides: Partial<MaintenanceSnapshot> = {}): MaintenanceSnapshot => ({
  version: 1,
  startedAt: '2026-11-30T09:00:00.000Z',
  updatedAt: '2026-11-30T09:00:00.000Z',
  completedSlugs: [],
  suggestions: [],
  mediaIssues: [],
  missingWorks: [],
  history: [],
  caches: {},
  ...overrides,
});

test('une pièce de collection non curatée reste à vérifier, jamais confirmée', () => {
  const result = classifySagaSuggestion(candidate({
    belongsToCollectionId: 435,
    signals: { collection: true, titleSimilarity: true },
  }), context);
  assert.equal(result.status, 'review');
  assert.equal(result.evidenceKind, 'collection');
  assert.ok(result.confidence < 0.8);
});

test('acteur, genre ou studio seuls ne peuvent pas valider une association', () => {
  for (const signals of [
    { actor: true },
    { director: true },
    { genre: true },
    { studio: true },
    { actor: true, director: true, genre: true, studio: true, titleSimilarity: true },
  ]) {
    const result = classifySagaSuggestion(candidate({ signals }), context);
    assert.equal(result.status, 'rejected');
    assert.equal(result.evidenceKind, 'heuristic');
  }
});

test('une exclusion explicite gagne même sur une preuve apparente', () => {
  for (const id of [475557, 889737]) {
    const result = classifySagaSuggestion(candidate({
      id,
      title: 'Joker',
      belongsToCollectionId: 435,
      explicitEvidence: { source: 'Fixture non vérifiée', relationType: 'spinoff' },
      signals: { collection: true },
    }), context);
    assert.equal(result.status, 'rejected');
    assert.equal(result.confidence, 0);
  }
});

test('une relation officiellement documentée peut être confirmée', () => {
  const result = classifySagaSuggestion(candidate({
    explicitEvidence: { source: 'https://official.example/franchise', relationType: 'sequel', primary: true },
  }), context);
  assert.equal(result.status, 'confirmed');
  assert.equal(result.evidenceKind, 'curated');
  assert.ok(result.confidence >= 0.9);
  assert.equal(result.isPrimary, true);
});

test('une œuvre déjà validée reste confirmée sans dégrader sa confiance', () => {
  const result = classifySagaSuggestion(candidate({ id: 268, title: 'Batman' }), context);
  assert.equal(result.status, 'confirmed');
  assert.equal(result.confidence, 1);
});

test('une réponse TMDB incomplète produit une suggestion prudente, pas une erreur', () => {
  const result = classifySagaSuggestion(candidate({
    releaseDate: null,
    belongsToCollectionId: null,
    signals: { collection: false },
  }), context);
  assert.equal(result.status, 'review');
  assert.ok(result.confidence > 0 && result.confidence < 0.5);
});

test('anime japonais et animation occidentale ne sont pas interchangeables', () => {
  const animeContext: MaintenanceContext = { ...context, slug: 'naruto', category: 'anime' };
  const japanese = {
    originalLanguage: 'ja', originCountry: ['JP'], genres: ['Animation'],
  };
  const western = {
    originalLanguage: 'en', originCountry: ['US'], genres: ['Animation'],
  };
  assert.equal(isJapaneseAnimationCandidate(japanese), true);
  assert.equal(isJapaneseAnimationCandidate(western), false);
  assert.equal(classifySagaSuggestion(candidate(japanese), animeContext).status, 'review');
  assert.equal(classifySagaSuggestion(candidate(western), animeContext).status, 'rejected');
  assert.equal(classifySagaSuggestion(candidate(japanese), context).status, 'rejected');
});

test('la déduplication respecte le type TMDB et les cross-lists vérifiés', () => {
  const deduped = dedupeSuggestions([
    suggestion('movie:668', 'james-bond', 'review', '2026-11-30T09:00:00.000Z', 0.4),
    suggestion('tv:668', 'x-men', 'review', '2026-11-30T09:00:00.000Z', 0.4),
    suggestion('movie:209112', 'batman', 'confirmed', '2026-11-30T09:00:00.000Z', 1),
    suggestion('movie:209112', 'superman', 'confirmed', '2026-11-30T09:00:00.000Z', 1),
    suggestion('movie:999', 'batman', 'review', '2026-11-30T09:00:00.000Z', 0.2),
    suggestion('movie:999', 'batman', 'review', '2026-11-30T10:00:00.000Z', 0.7),
  ]);
  const keys = deduped.map((item) => `${item.slug}:${item.key}`);
  assert.equal(keys.filter((key) => key === 'james-bond:movie:668').length, 1);
  assert.equal(keys.filter((key) => key === 'x-men:tv:668').length, 1);
  assert.equal(keys.filter((key) => key === 'batman:movie:209112').length, 1);
  assert.equal(keys.filter((key) => key === 'superman:movie:209112').length, 1);
  assert.equal(keys.filter((key) => key === 'batman:movie:999').length, 1);
  assert.equal(deduped.find((item) => item.key === 'movie:999')?.confidence, 0.7);
});

test('une reprise conserve les statuts validés et fusionne l’historique', () => {
  const previous = snapshot({
    completedSlugs: ['batman'],
    suggestions: [suggestion('movie:123', 'batman', 'confirmed', '2026-11-30T09:00:00.000Z', 1)],
    history: [{ at: '2026-11-30T09:00:00.000Z', message: 'Premier passage' }],
    caches: { 'search:batman': { checkedAt: '2026-11-30T09:00:00.000Z', value: 1 } },
  });
  const next = snapshot({
    startedAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    completedSlugs: ['superman'],
    suggestions: [suggestion('movie:123', 'batman', 'review', '2026-11-30T10:00:00.000Z', 0.4)],
    history: [{ at: '2026-11-30T10:00:00.000Z', message: 'Reprise' }],
    caches: { 'search:batman': { checkedAt: '2026-11-30T08:00:00.000Z', value: 0 } },
  });
  const merged = mergeMaintenanceSnapshots(previous, next);
  assert.deepEqual(merged.completedSlugs.sort(), ['batman', 'superman']);
  assert.equal(merged.suggestions[0].status, 'confirmed');
  assert.equal(merged.suggestions[0].lastCheckedAt, '2026-11-30T10:00:00.000Z');
  assert.equal(merged.history.length, 2);
  assert.equal(merged.caches['search:batman'].value, 1);
});

test('les contrôles d’images détectent fallbacks, doublons, logos et qualité', () => {
  const input: MediaAssetInput = {
    slug: 'batman',
    key: 'movie:268',
    posterPath: '/backdrop.jpg',
    backdropPath: '/backdrop.jpg',
    logoPath: '/logos/superman.svg',
    knownLogoOwners: { '/logos/superman.svg': 'superman' },
    duplicatePosterKeys: ['movie:414'],
    poster: { width: 300, height: 450, language: 'en' },
    expectedPosterLanguage: 'fr',
  };
  const kinds = detectMediaIssues(input).map((issue) => issue.kind);
  assert.ok(kinds.includes('fallback-used'));
  assert.ok(kinds.includes('poster-duplicate'));
  assert.ok(kinds.includes('logo-incorrect'));
  assert.ok(kinds.includes('image-low-resolution'));
  assert.ok(kinds.includes('image-wrong-language'));

  const missing = detectMediaIssues({
    slug: 'saw', key: 'movie:50477', posterPath: null, backdropPath: '/backdrop.jpg', logoPath: null,
  }).map((issue) => issue.kind);
  assert.ok(missing.includes('poster-missing'));
  assert.ok(missing.includes('logo-missing'));
});

test('la base protégée ne peut pas être modifiée par une suggestion non validée', () => {
  const dump = JSON.parse(fs.readFileSync('docs/saga-universe/audit/saga-audit-dump-after.json', 'utf8'));
  const suggestions = [
    suggestion('movie:475557', 'batman', 'rejected', '2026-11-30T09:00:00.000Z', 0),
    suggestion('movie:100001', 'batman', 'review', '2026-11-30T09:00:00.000Z', 0.5),
  ];
  assert.deepEqual(assertMaintenanceBaseline({
    definitions: VERIFIED_SAGA_DEFINITIONS,
    groups: dump.cache,
    suggestions,
  }), []);

  const mutated = dump.cache.map((group: { items: unknown[] }) => ({ ...group, items: [...group.items] }));
  mutated[0].items = mutated[0].items.slice(1);
  const withMutation = assertMaintenanceBaseline({
    definitions: VERIFIED_SAGA_DEFINITIONS,
    groups: mutated,
    suggestions,
  });
  assert.ok(withMutation.length > 0);

  const withAutoPublish = assertMaintenanceBaseline({
    definitions: VERIFIED_SAGA_DEFINITIONS,
    groups: dump.cache,
    suggestions: [suggestion('movie:200002', 'batman', 'confirmed', '2026-11-30T09:00:00.000Z', 0.9)],
  });
  assert.ok(withAutoPublish.some((issue) => issue.includes('confirmed')));
});
