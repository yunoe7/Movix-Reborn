// Règles d'appartenance des œuvres aux sagas : écrits AVANT l'implémentation.
// Aucun appel réseau : les cas sont des fixtures issue de franchises réelles.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  filterVerifiedCollectionParts,
  isVerifiedCollection,
  resolveSagaWork,
  validateSagaGroup,
  type SagaAssociationDefinition,
  type SagaWork,
} from '../src/services/sagaAssociation.ts';
import type { SagaGroup, SagaMediaItem, TmdbRaw } from '../src/services/sagaCatalogCore.ts';

const def = (overrides: Partial<SagaAssociationDefinition> = {}): SagaAssociationDefinition => ({
  slug: 'star-wars',
  officialName: 'Star Wars',
  aliases: ['Star Wars'],
  collectionIds: [10],
  collectionNames: ['Star Wars Collection'],
  members: [],
  exclusions: [],
  excludedTitles: [],
  allowedMediaTypes: ['movie'],
  continuity: 'galaxie Star Wars (continuité cinéma)',
  related: [],
  category: 'science-fiction',
  studios: ['Lucasfilm'],
  trustCollectionParts: false,
  source: 'fixture de test',
  verification: 'verified',
  ...overrides,
});

const work = (overrides: Partial<SagaWork> = {}): SagaWork => ({
  id: 11,
  media_type: 'movie',
  title: 'Star Wars',
  year: 1977,
  continuity: 'galaxie Star Wars (continuité cinéma)',
  evidence: 'TMDB film 11, collection officielle 10',
  ...overrides,
});

const raw = (overrides: TmdbRaw = {}): TmdbRaw => ({
  id: 11,
  title: 'Star Wars',
  media_type: 'movie',
  release_date: '1977-05-25',
  ...overrides,
});

const media = (id: number, mediaType: 'movie' | 'tv', title: string): SagaMediaItem => ({
  id,
  media_type: mediaType,
  title,
  overview: '',
  poster_path: null,
  backdrop_path: null,
  release_date: '1977-05-25',
  vote_average: 0,
  popularity: 0,
});

const group = (items: SagaMediaItem[]): SagaGroup => ({
  slug: 'star-wars',
  name: 'Star Wars',
  description: '',
  category: 'science-fiction',
  studios: ['Lucasfilm'],
  poster_path: null,
  backdrop_path: null,
  overview: '',
  items,
  source: 'tmdb-collection',
  collectionIds: [10],
  featured: false,
  isAnime: false,
});

test('appartenance : un film confirmé est accepté avec son identité TMDB', () => {
  const definition = def({ members: [work()] });
  const resolved = resolveSagaWork(definition, raw(), 'movie');
  assert.ok(resolved);
  assert.equal(resolved.id, 11);
  assert.equal(resolved.media_type, 'movie');
  assert.equal(resolved.title, 'Star Wars');
});

test('appartenance : un titre proche sans relation est rejeté', () => {
  const definition = def({ members: [work()] });
  // Batman Begins partage « man » avec Star Wars ? non : aucun alias ne suffit.
  assert.equal(resolveSagaWork(definition, raw({ id: 272, title: 'Batman Begins' }), 'movie'), null);
  // « Star Wars: The Force Unleashed » n'a pas d'ID vérifié : l'alias seul ne prouve rien.
  assert.equal(resolveSagaWork(definition, raw({ id: 999999, title: 'Star Wars: Fan Film' }), 'movie'), null);
});

test('appartenance : une exclusion textuelle historique est respectée', () => {
  const dc = def({
    slug: 'dc-universe',
    officialName: 'Univers DC',
    aliases: ['Batman', 'Superman', 'The Sandman'],
    excludedTitles: ['The Sandman'],
    members: [work({ id: 123456, title: 'The Sandman', year: 2022 })],
  });
  assert.equal(
    resolveSagaWork(dc, raw({ id: 123456, title: 'The Sandman', media_type: 'tv' }), 'tv'),
    null,
    'The Sandman n’appartient pas à l’univers DC partagé',
  );
});

test('appartenance : un type de média différent est rejeté', () => {
  const definition = def({ members: [work()] });
  assert.equal(resolveSagaWork(definition, raw({ media_type: 'tv' }), 'tv'), null);
});

test('appartenance : une exclusion explicite bat toujours un ID autorisé par ailleurs', () => {
  const definition = def({
    members: [work(), work({ id: 12, title: 'Autre film Star Wars', year: 1980 })],
    exclusions: [{ id: 12, media_type: 'movie', reason: 'hors continuité vérifiée' }],
  });
  assert.equal(resolveSagaWork(definition, raw({ id: 12, title: 'Autre film Star Wars' }), 'movie'), null);
  assert.ok(resolveSagaWork(definition, raw({ id: 11, title: 'Star Wars' }), 'movie'));
});

test('animation : un live-action asiatique n’est pas accepté dans une saga anime', () => {
  const anime = def({
    slug: 'attack-on-titan',
    officialName: 'L’Attaque des Titans',
    aliases: ['Attack on Titan'],
    collectionIds: [],
    collectionNames: [],
    allowedMediaTypes: ['tv'],
    continuity: 'univers anime Attack on Titan',
    category: 'anime',
    members: [work({ id: 1429, media_type: 'tv', title: 'Attack on Titan', year: 2013, continuity: 'univers anime Attack on Titan' })],
  });
  assert.ok(resolveSagaWork(anime, raw({ id: 1429, title: 'Attack on Titan', media_type: 'tv' }), 'tv'));

  const liveAction = raw({
    id: 555111,
    title: 'Attack on Titan',
    media_type: 'movie',
    original_language: 'ja',
    genre_ids: [28, 53],
  });
  assert.equal(resolveSagaWork(anime, liveAction, 'movie'), null, 'le film live-action n’est pas un animé');
});

test('animation : un dessin animé occidental n’est pas classé comme anime', () => {
  const anime = def({
    slug: 'pokemon',
    officialName: 'Pokémon',
    aliases: ['Pokémon'],
    collectionIds: [],
    collectionNames: [],
    allowedMediaTypes: ['tv', 'movie'],
    continuity: 'univers Pokémon',
    category: 'anime',
    members: [work({ id: 159, media_type: 'tv', title: 'Pokémon', year: 1997, continuity: 'univers Pokémon' })],
  });
  const simpsons = raw({
    id: 17811,
    title: 'The Simpsons Movie',
    media_type: 'movie',
    original_language: 'en',
    origin_country: ['US'],
    genre_ids: [16, 35],
  });
  assert.equal(resolveSagaWork(anime, simpsons, 'movie'), null);
});

test('collection : une collection TMDB incohérente est rejetée', () => {
  const definition = def();
  assert.equal(isVerifiedCollection(definition, { id: 10, name: 'Star Wars Collection', parts: [] }), true);
  assert.equal(isVerifiedCollection(definition, { id: 999, name: 'Star Wars Collection', parts: [] }), false);
  assert.equal(isVerifiedCollection(definition, { id: 10, name: 'Random Studio Collection', parts: [] }), false);
});

test('collection : seules les pièces explicitement vérifiées sont conservées', () => {
  const definition = def({
    members: [work(), work({ id: 1891, title: 'The Empire Strikes Back', year: 1980 })],
  });
  const parts = [
    raw({ id: 11, title: 'Star Wars' }),
    raw({ id: 1891, title: 'The Empire Strikes Back' }),
    raw({ id: 999999, title: 'Fan Edit' }),
  ];
  assert.deepEqual(filterVerifiedCollectionParts(definition, parts).map((part) => part.id), [11, 1891]);
});

test('collection vérifiée : les pièces cohérentes sont acceptées sans alias', () => {
  const trusted = def({
    members: [],
    exclusions: [{ id: 999111, media_type: 'movie', reason: 'hors continuité' }],
    trustCollectionParts: true,
  });
  const parts = [
    raw({ id: 11, title: 'Star Wars', release_date: '1977-05-25' }),
    raw({ id: 1891, title: 'The Empire Strikes Back', release_date: '1980-05-17' }),
    raw({ id: 999111, title: 'Star Wars Fan Cut', release_date: '2020-01-01' }),
    raw({ id: 999222, title: 'Sans date', release_date: null }),
  ];
  assert.deepEqual(filterVerifiedCollectionParts(trusted, parts).map((part) => part.id), [11, 1891]);

  const untrusted = def({ members: [] });
  assert.deepEqual(filterVerifiedCollectionParts(untrusted, parts), [], 'sans preuve, aucune pièce n’est publiée');
});

test('crossovers : une œuvre commune ne fusionne pas deux univers', () => {
  const alien = def({ slug: 'alien', officialName: 'Alien', aliases: ['Alien'], continuity: 'univers Alien', members: [work({ id: 348, title: 'Alien' })] });
  const predator = def({ slug: 'predator', officialName: 'Predator', aliases: ['Predator'], collectionIds: [399], continuity: 'univers Predator', members: [work({ id: 106, title: 'Predator' })] });
  const candidate = raw({ id: 129, title: 'Alien vs. Predator', media_type: 'movie' });

  assert.equal(resolveSagaWork(alien, candidate, 'movie'), null, 'le crossover n’est pas ajouté automatiquement');
  assert.equal(resolveSagaWork(predator, candidate, 'movie'), null, 'le crossover n’est pas ajouté automatiquement');

  const linkedAlien = def({
    ...alien,
    related: [{ slug: 'predator', reason: 'crossover officiel documenté' }],
    members: [...alien.members, work({ id: 129, title: 'Alien vs. Predator', continuity: 'crossover Alien/Predator' })],
  });
  assert.ok(resolveSagaWork(linkedAlien, candidate, 'movie'), 'un crossover n’est admis que par une entrée curatée');
  assert.notEqual(linkedAlien.collectionIds.join(','), predator.collectionIds.join(','), 'les collections restent distinctes');
});

test('validation : les œuvres non vérifiées sont retirées d’un groupe existant', () => {
  const definition = def({ members: [work()] });
  const existing = group([
    media(11, 'movie', 'Star Wars'),
    media(272, 'movie', 'Batman Begins'),
    media(999999, 'movie', 'Star Wars: Fan Film'),
  ]);
  const result = validateSagaGroup(definition, existing);
  assert.deepEqual(result.accepted.map((item) => item.media_type + ':' + item.id), ['movie:11']);
  assert.deepEqual(result.rejected.map((item) => item.media_type + ':' + item.id), ['movie:272', 'movie:999999']);
  assert.equal(result.accepted.length, 1, 'mieux vaut une saga courte et exacte');
});

test('validation : les doublons d’une même identité TMDB sont supprimés', () => {
  const definition = def({ members: [work()] });
  const result = validateSagaGroup(definition, group([media(11, 'movie', 'Star Wars'), media(11, 'movie', 'Star Wars')]));
  assert.equal(result.accepted.length, 1);
  assert.equal(result.rejected.length, 0);
});

test('données publiques : aucun groupe diffusé sans appartenance vérifiée', async () => {
  const { VERIFIED_SAGA_DEFINITIONS } = await import('../src/services/sagaAssociation.ts');
  const definitions = VERIFIED_SAGA_DEFINITIONS;
  assert.ok(definitions.length > 0, 'au moins une saga doit être publiée');
  definitions.forEach((definition) => {
    assert.equal(definition.verification, 'verified', `${definition.slug} n’est pas vérifié`);
    if (definition.trustCollectionParts) {
      assert.ok(definition.collectionIds.length > 0, `${definition.slug}: collection de confiance sans ID`);
      assert.ok(definition.collectionNames.length > 0, `${definition.slug}: nom de collection non vérifié`);
    } else {
      assert.ok(definition.members.length >= 2, `${definition.slug} n’a pas assez d’œuvres vérifiées`);
    }
    definition.members.forEach((member) => {
      assert.ok(member.id > 0, `${definition.slug}: identifiant TMDB manquant`);
      assert.ok(['movie', 'tv'].includes(member.media_type), `${definition.slug}: média inconnu`);
      assert.ok(member.evidence.length > 0, `${definition.slug}: preuve absente pour ${member.id}`);
      assert.equal(
        definition.allowedMediaTypes.includes(member.media_type),
        true,
        `${definition.slug}: ${member.media_type} non autorisé`,
      );
    });
  });
});

test('collection précise : une collection curatée est trouvée sans charger le catalogue', async () => {
  const { getCuratedCollectionIdentity } = await import('../src/services/sagaAssociation.ts');
  const identity = getCuratedCollectionIdentity(10);
  assert.ok(identity, 'la collection Star Wars doit être reconnue');
  assert.equal(identity!.slug, 'star-wars');
  assert.equal(getCuratedCollectionIdentity(999999999), null, 'une collection non curatée n’est pas publiée');
});

test('données publiques : les sagas sans preuve restent en attente, jamais dans le catalogue', async () => {
  const { PENDING_SAGA_SLUGS, VERIFIED_SAGA_DEFINITIONS } = await import('../src/services/sagaAssociation.ts');
  const published = new Set(VERIFIED_SAGA_DEFINITIONS.map((definition) => definition.slug));
  const pending = new Set(PENDING_SAGA_SLUGS);
  for (const slug of published) {
    assert.equal(pending.has(slug), false, `${slug} ne peut pas être publié et en attente`);
  }
  assert.ok(pending.size > 0, 'les cas non vérifiés doivent être tracés explicitement');
});
