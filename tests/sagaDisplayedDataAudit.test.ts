// Non-régression des données réellement affichées dans les pages Sagas.
// Écrit avant la correction du cache, des exclusions et des classifications.
import assert from 'node:assert/strict';
import test from 'node:test';

import { VERIFIED_SAGA_DEFINITIONS, PENDING_SAGA_SLUGS, resolveSagaWork, validateSagaGroup } from '../src/services/sagaAssociation.ts';
import * as core from '../src/services/sagaCatalogCore.ts';
import { normalizeMedia, normalizeText, pickSagaPoster, type SagaGroup, type SagaMediaItem } from '../src/services/sagaCatalogCore.ts';

const forbiddenRockyTitles = [
  'Manhunt in Space', 'Beyond the Moon', 'Silver Needle in the Sky', 'Crash of the Moons',
  'The Gypsy Moon', 'Forbidden Moon', 'Menace from Outer Space', 'The Rocky Horror Picture Show',
];

const media = (id: number, mediaType: 'movie' | 'tv', title: string): SagaMediaItem => ({
  id,
  media_type: mediaType,
  title,
  overview: '',
  poster_path: null,
  backdrop_path: null,
  release_date: '1980-01-01',
  vote_average: 0,
  popularity: 0,
});

const cachedGroup = (items: SagaMediaItem[]): SagaGroup => ({
  slug: 'rocky',
  name: 'Rocky & Creed',
  description: '',
  category: 'action',
  studios: ['Metro-Goldwyn-Mayer'],
  poster_path: null,
  backdrop_path: null,
  overview: '',
  items,
  source: 'tmdb-collection',
  collectionIds: [1575, 553717],
  featured: false,
  isAnime: false,
});

test('Rocky & Creed : aucune œuvre science-fiction ou homonyme du catalogue affiché', () => {
  const rocky = VERIFIED_SAGA_DEFINITIONS.find((definition) => definition.slug === 'rocky');
  assert.ok(rocky, 'la saga Rocky doit être publiée');
  const titles = rocky!.members.map((member) => normalizeText(member.title));
  for (const forbidden of forbiddenRockyTitles) {
    assert.equal(titles.includes(normalizeText(forbidden)), false, `${forbidden} ne doit jamais apparaître dans Rocky`);
  }
  // Un titre proche avec un ID inconnu ne prouve pas l'appartenance.
  assert.equal(resolveSagaWork(rocky!, { id: 999999, title: 'Rocky Balboa' }, 'movie'), null);
});

test('Rocky & Creed : un cache contaminé est rejeté même s’il cite une collection curatée', () => {
  const rocky = VERIFIED_SAGA_DEFINITIONS.find((definition) => definition.slug === 'rocky');
  assert.ok(rocky);
  const stale = cachedGroup([
    media(1366, 'movie', 'Rocky'),
    media(999001, 'movie', 'Manhunt in Space'),
    media(999002, 'movie', 'The Rocky Horror Picture Show'),
  ]);
  const strict = validateSagaGroup(rocky!, stale, { trustCollectionParts: false });
  assert.deepEqual(strict.accepted.map((item) => item.id), [1366]);
  assert.deepEqual(strict.rejected.map((item) => item.id), [999001, 999002]);
});

test('cache : la clé du catalogue est versionnée après correction des associations', () => {
  const key = String((core as Record<string, unknown>).SAGA_CATALOG_CACHE_PREFIX || '');
  assert.match(key, /_v[5-9]_/, 'les anciens caches v4 doivent être abandonnés');
});

test('Narnia : les téléfilms BBC restent des films TMDB et non des épisodes', () => {
  const narnia = VERIFIED_SAGA_DEFINITIONS.find((definition) => definition.slug === 'narnia');
  assert.ok(narnia, 'Narnia doit être corrigé puis publié');
  assert.equal(narnia!.allowedMediaTypes.includes('movie'), true);
  for (const member of narnia!.members) {
    assert.equal(member.media_type, 'movie', `${member.title}: TMDB classe cette adaptation comme film/téléfilm`);
    assert.ok(member.evidence.length > 0, `${member.title}: preuve d’appartenance manquante`);
    if ([925380, 693737, 903676].includes(member.id)) {
      assert.match(member.evidence, /téléfilm|TV Movie|BBC/i, `${member.title}: téléfilm BBC non identifié comme tel`);
    }
  }
});

test('affiches : une affiche manquante ne prend jamais celle d’une autre œuvre', () => {
  const item = { ...media(671, 'movie', "Harry Potter and the Philosopher's Stone"), backdrop_path: '/other-backdrop.jpg' };
  assert.equal(pickSagaPoster(item), null, 'un backdrop ne devient pas une affiche');
  assert.equal(pickSagaPoster(item, '/collection.jpg'), '/collection.jpg');
  const normalized = normalizeMedia({
    id: 671,
    title: "Harry Potter and the Philosopher's Stone",
    poster_path: '/harry-potter-671.jpg',
    backdrop_path: '/backdrop.jpg',
  }, 'movie');
  assert.ok(normalized);
  assert.equal(normalized!.poster_path, '/harry-potter-671.jpg');
  assert.equal(normalized!.backdrop_path, '/backdrop.jpg');
});

test('données publiées : chaque œuvre possède une source TMDB vérifiable', () => {
  for (const definition of VERIFIED_SAGA_DEFINITIONS) {
    assert.match(definition.source, /^https:\/\/www\.themoviedb\.org\//, `${definition.slug}: source absente`);
    for (const member of definition.members) {
      assert.ok(member.id > 0, `${definition.slug}: identifiant invalide`);
      assert.ok(!PENDING_SAGA_SLUGS.includes(definition.slug), `${definition.slug}; saga publiée par erreur`);
      assert.ok(member.year === undefined || (member.year >= 1900 && member.year <= 2030), `${definition.slug}: année incohérente ${member.year}`);
    }
  }
});
