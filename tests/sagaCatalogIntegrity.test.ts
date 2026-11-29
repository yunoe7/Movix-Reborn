// Intégrité du catalogue Saga : données et règles pures, sans réseau ni navigateur.
// Les cas ci-dessous ont été écrits avant les corrections (voir sagaCatalogAudit.md).
import assert from 'node:assert/strict';
import test from 'node:test';

import * as core from '../src/services/sagaCatalogCore.ts';
import { STUDIO_LOGOS } from '../src/services/sagaStudioIdentity.ts';
import { STUDIO_IDENTITIES } from '../src/services/studioIdentity.ts';

type SagaGroup = core.SagaGroup;
type SagaMediaItem = core.SagaMediaItem;

const {
  ANIME_SEARCH_SEEDS,
  COLLECTION_SEEDS,
  FRANCHISE_SEARCH_SEEDS,
  SAGA_CATEGORY_META,
  SEARCH_QUERY_LIMITS,
  buildDirectCollectionGroup,
  filterSagaGroups,
  getDailySagaRotation,
  getSagaCounts,
  isAnimeResult,
  isValidCachedCatalog,
  matchesAliases,
  mergeMediaItems,
  normalizeMedia,
  normalizeText,
  pickSagaPoster,
  searchSagaQuery,
  sortSagaItems,
  updateGroupArtwork,
} = core;

const ALL_SEEDS = [...COLLECTION_SEEDS, ...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS];

function item(id: number, title: string, release: string, mediaType: 'movie' | 'tv' = 'movie'): SagaMediaItem {
  return {
    id,
    media_type: mediaType,
    title,
    overview: '',
    poster_path: null,
    backdrop_path: null,
    release_date: release,
    vote_average: 0,
    popularity: 0,
  };
}

function group(items: SagaMediaItem[]): SagaGroup {
  return {
    slug: 'test-saga',
    name: 'Saga de test',
    description: '',
    category: 'adventure',
    studios: [],
    poster_path: null,
    backdrop_path: null,
    overview: '',
    items: [...items],
    source: 'tmdb-collection',
    collectionIds: [],
    featured: false,
    isAnime: false,
  };
}

test('graines : slugs uniques par liste, fusions explicites et catégories valides', () => {
  const categoryIds = new Set(SAGA_CATEGORY_META.map((category) => category.id));
  for (const list of [COLLECTION_SEEDS, FRANCHISE_SEARCH_SEEDS, ANIME_SEARCH_SEEDS]) {
    assert.equal(new Set(list.map((seed) => seed.slug)).size, list.length);
  }

  const bySlug = new Map<string, number>();
  ALL_SEEDS.forEach((seed) => bySlug.set(seed.slug, (bySlug.get(seed.slug) || 0) + 1));
  const shared = [...bySlug.entries()].filter(([, count]) => count > 1).map(([slug]) => slug).sort();
  assert.deepEqual(shared, ['marvel-cinematic-universe', 'middle-earth', 'star-wars']);

  ALL_SEEDS.forEach((seed) => {
    assert.ok(categoryIds.has(seed.category), `catégorie inconnue pour ${seed.slug}`);
    assert.ok(seed.queries.length > 0, `aucune requête pour ${seed.slug}`);
    assert.ok(seed.description.length > 0, `aucune description pour ${seed.slug}`);
  });
  [...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS].forEach((seed) => {
    assert.ok(seed.aliases.length > 0, `aucun alias pour ${seed.slug}`);
  });
});

test('graines : un identifiant TMDB n’appartient qu’à une seule saga curatée', () => {
  const owners = new Map<number, string>();
  COLLECTION_SEEDS.forEach((seed) => (seed.ids || []).forEach((id) => {
    const previous = owners.get(id);
    if (previous) assert.equal(previous, seed.slug, `collection ${id} partagée entre ${previous} et ${seed.slug}`);
    owners.set(id, seed.slug);
  }));
  assert.ok(owners.size >= 15, 'les identifiants TMDB déjà vérifiés doivent être conservés');
});

test('alias : correspondance par mot entier, sans faux positifs entre franchises', () => {
  assert.equal(matchesAliases({ title: 'Star Wars: The Force Awakens' }, ['Star Wars']), true);
  assert.equal(matchesAliases({ name: 'Jigsaw' }, ['Saw']), false);
  assert.equal(matchesAliases({ title: 'The Marvels' }, ['Avengers']), false);
  assert.equal(matchesAliases({ title: 'Alien: Romulus' }, ['Alien']), true);
  assert.equal(matchesAliases({ title: 'Spider-Man: Into the Spider-Verse' }, ['Spider-Man']), true);
  assert.equal(matchesAliases({ original_name: 'Détective Conan' }, ['Detective Conan']), true);
  assert.equal(matchesAliases({ title: 'Batman' }, []), false);
});

test('anime : seules les animations asiatiques sont classées comme anime', () => {
  assert.equal(isAnimeResult({ original_language: 'ja', genre_ids: [16, 28] }), true);
  assert.equal(isAnimeResult({ original_language: 'ja', origin_country: ['JP'], genre_ids: [18] }), false);
  assert.equal(isAnimeResult({ original_language: 'fr', genre_ids: [16] }), false);
  assert.equal(isAnimeResult({ original_language: 'ko', origin_country: ['KR'], genre_ids: [16] }), false, 'une animation coréenne n’est pas un anime japonais');
  assert.equal(isAnimeResult({ original_language: 'zh', origin_country: ['CN'], genre_ids: [16] }), false, 'une animation chinoise n’est pas un anime japonais');
});

test('fusion : un même identifiant n’est ajouté qu’une fois, films et séries distincts', () => {
  const target = group([item(1, 'Film 1', '2001-01-01')]);
  mergeMediaItems(target, [item(1, 'Film 1', '2001-01-01'), item(1, 'Série 1', '2001-01-01', 'tv'), item(2, 'Film 2', '1999-01-01')]);
  assert.deepEqual(target.items.map((entry) => entry.media_type + ':' + entry.id), ['movie:2', 'movie:1', 'tv:1']);
});

test('artwork : un backdrop n’est jamais utilisé comme affiche', () => {
  const withoutPoster = group([{ ...item(1, 'Film 1', '2001-01-01'), backdrop_path: '/large.jpg' }]);
  updateGroupArtwork(withoutPoster);
  assert.equal(withoutPoster.poster_path, null);
  assert.equal(withoutPoster.backdrop_path, '/large.jpg');

  const withPoster = group([{ ...item(2, 'Film 2', '2002-01-01'), poster_path: '/affiche.jpg' }]);
  updateGroupArtwork(withPoster);
  assert.equal(withPoster.poster_path, '/affiche.jpg');

  const withCollection = group([item(3, 'Film 3', '2003-01-01')]);
  updateGroupArtwork(withCollection, { poster_path: '/collection.jpg', backdrop_path: '/fb.jpg', overview: 'Résumé' });
  assert.equal(withCollection.poster_path, '/collection.jpg');
  assert.equal(withCollection.overview, 'Résumé');
});

test('normalisation : titre localized, titre original et date de sortie', () => {
  assert.deepEqual(normalizeMedia({ id: 7, name: 'Série', original_name: 'Serie', first_air_date: '2020-04-01', genre_ids: [16] }, 'tv'), {
    id: 7,
    media_type: 'tv',
    title: 'Série',
    original_title: 'Serie',
    overview: '',
    poster_path: null,
    backdrop_path: null,
    release_date: '2020-04-01',
    vote_average: 0,
    popularity: 0,
    original_language: undefined,
    origin_country: undefined,
    genre_ids: [16],
  });
  assert.equal(normalizeText('Détective Conan'), 'detective conan');
});

test('comptage : films et séries sont distingués', () => {
  assert.deepEqual(getSagaCounts(group([item(1, 'A', '2001-01-01'), item(2, 'B', '2002-01-01', 'tv')])), { movies: 1, series: 1, total: 2 });
});

test('ordre chronologique : les repères priment, la sortie sert de repli', () => {
  const target = group([
    item(1, 'Episode III', '2005-01-01'),
    item(2, 'Episode I', '1999-01-01'),
    item(3, 'Hors repère', '1990-01-01'),
  ]);
  target.chronologicalHints = ['episode i', 'episode iii'];
  assert.deepEqual(sortSagaItems(target, 'chronological').map((entry) => entry.id), [2, 1, 3]);
  assert.deepEqual(sortSagaItems(target, 'release').map((entry) => entry.id), [3, 2, 1]);
});

test('rotation quotidienne : chaque saga passe une fois avant de recommencer', () => {
  const groups = ['a', 'b', 'c', 'd'].map((slug) => ({ ...group([item(1, slug, '2000-01-01'), item(2, slug + ' 2', '2001-01-01')]), slug }));
  const day = 86_400_000;
  const firsts = Array.from({ length: 4 }, (_, index) => getDailySagaRotation(groups, index * day)[0].slug);
  assert.deepEqual([...firsts].sort(), ['a', 'b', 'c', 'd']);
});

test('studios : chaque studios/univers du catalogue possède une identité déclarée', () => {
  const declared = new Set(STUDIO_IDENTITIES.map((entry) => entry.name));
  // « Anime » est une catégorie éditoriale : elle reste dans les graines comme
  // marqueur de recherche, mais n'est plus exposée ni déclarée comme identité.
  const studios = [...new Set(ALL_SEEDS.flatMap((seed) => seed.studios))].filter((studio) => studio !== 'Anime');
  studios.forEach((studio) => {
    assert.equal(declared.has(studio), true, `identité manquante pour ${studio}`);
  });
  assert.equal(declared.has('Anime'), false, 'Anime ne peut pas être une identité de studio');
  STUDIO_LOGOS.forEach((entry) => {
    assert.equal(typeof entry.verified, 'boolean', `statut de vérification manquant pour ${entry.name}`);
    if (!entry.verified) assert.equal(entry.src, '', `aucun logo officiel ne doit être prétendu pour ${entry.name}`);
  });
});

test('recherche : insensible aux accents et aux titres originaux', () => {
  const search = searchSagaQuery;
  assert.equal(typeof search, 'function', 'une fonction de recherche normalisée doit être exposée');

  const conan = group([item(1, 'Détective Conan', '1996-01-01')]);
  conan.name = 'Détective Conan';
  const pokemon = group([item(2, 'Pokémon', '1997-01-01')]);
  pokemon.items[0].original_title = 'Pokemon';

  assert.equal(search(conan, 'detective conan'), true);
  assert.equal(search(conan, 'DÉTECTIVE'), true);
  assert.equal(search(pokemon, 'pokemon'), true);
  assert.equal(search(pokemon, 'naruto'), false);
});

test('découverte : assez de requêtes pour atteindre les volets tardifs des franchises', () => {
  const limits = SEARCH_QUERY_LIMITS;
  assert.equal(typeof limits, 'object', 'les limites de requêtes doivent être centralisées');
  assert.ok(limits.nonAnime >= 6, 'les films/séries supplémentaires doivent être découvrables');
  assert.ok(limits.anime >= 5, ' les films anime tardifs doivent être découvrables');
});

test('couverture : films DC et sagas anime majeures présents dans les graines', () => {
  const dc = FRANCHISE_SEARCH_SEEDS.find((seed) => seed.slug === 'dc-universe');
  assert.ok(dc, 'la franchise DC doit exister');
  for (const title of ['Batman', 'Superman', 'Wonder Woman', 'Justice League']) {
    assert.ok(dc!.queries.includes(title), `requête DC manquante : ${title}`);
  }
  assert.equal(dc!.aliases.includes('The Sandman'), false, 'The Sandman n’appartient pas à l’univers DC partagé');

  const animeSlugs = new Set(ANIME_SEARCH_SEEDS.map((seed) => seed.slug));
  for (const slug of ['one-punch-man', 'mob-psycho-100', 're-zero']) {
    assert.ok(animeSlugs.has(slug), `saga anime manquante : ${slug}`);
  }
});

test('collection directe : une collection curatée garde sa catégorie et ses repères', () => {
  const build = buildDirectCollectionGroup;
  assert.equal(typeof build, 'function', 'la construction d’une collection directe doit être centralisée');

  const collection = {
    id: 10,
    name: 'Star Wars',
    overview: 'La saga',
    poster_path: null,
    backdrop_path: '/fb.jpg',
    parts: [
      { id: 1, title: 'Episode IV', release_date: '1977-01-01', genre_ids: [28], original_language: 'en' },
      { id: 2, title: 'Episode V', release_date: '1980-01-01', genre_ids: [28], original_language: 'en' },
    ],
  };
  const curated = build(collection, 10);
  assert.equal(curated.slug, 'collection-10');
  assert.equal(curated.category, 'science-fiction');
  assert.deepEqual(curated.studios, ['Lucasfilm', 'Star Wars']);
  assert.ok(curated.chronologicalHints?.length, 'les repères chronologiques curatés sont conservés');
  assert.equal(curated.poster_path, null, 'le backdrop ne devient pas une affiche');

  const korean = {
    id: 999,
    name: 'Collection coréenne',
    parts: collection.parts.map((part) => ({ ...part, genre_ids: [16], original_language: 'ko', origin_country: ['KR'] })),
  };
  assert.equal(build(korean, 999).isAnime, false, 'une animation coréenne n’est pas classée comme anime');
});

test('catalogue en cache : les groupes invalides sont rejetés', () => {
  const valid = isValidCachedCatalog;
  assert.equal(typeof valid, 'function', 'la validation du cache doit être centralisée');
  const now = 1_700_000_000_000;
  const good = { timestamp: now, groups: [group([item(1, 'A', '2000-01-01'), item(2, 'B', '2001-01-01')])] };
  assert.equal(valid(good, now), true);
  assert.equal(valid({ ...good, timestamp: now - 13 * 3_600_000 }, now), false);
  assert.equal(valid({ ...good, groups: [{ slug: 'x' }] }, now), false);
  assert.equal(valid({ ...good, groups: 'nope' }, now), false);
  assert.equal(valid(null, now), false);

  const badItem = group([item(1, 'A', '2000-01-01')]);
  badItem.items[0] = { ...badItem.items[0], id: Number.NaN };
  assert.equal(valid({ timestamp: now, groups: [badItem] }, now), false, 'chaque œuvre du cache doit être valide');

  const missingTitle = group([item(1, 'A', '2000-01-01')]);
  missingTitle.items[0] = { ...missingTitle.items[0], title: '' };
  assert.equal(valid({ timestamp: now, groups: [missingTitle] }, now), false, 'une œuvre sans titre est rejetée');
});

test('filtres combinés : recherche normalisée, catégorie et studio se cumulent', () => {
  const filter = filterSagaGroups;
  assert.equal(typeof filter, 'function', 'les filtres combinés doivent être centralisés');
  const starWars = group([item(1, 'Star Wars', '1977-01-01')]);
  Object.assign(starWars, { slug: 'star-wars', name: 'Star Wars', category: 'science-fiction', studios: ['Lucasfilm'] });
  const marvel = group([item(2, 'Iron Man', '2008-01-01')]);
  Object.assign(marvel, { slug: 'marvel', name: 'Marvel', category: 'superheroes', studios: ['Marvel Studios'] });
  const groups = [starWars, marvel];

  assert.deepEqual(filter(groups, { query: 'STAR WARS', category: 'science-fiction', studio: 'Lucasfilm' }).map((entry: SagaGroup) => entry.slug), ['star-wars']);
  assert.deepEqual(filter(groups, { query: 'star wars', category: 'superheroes', studio: 'Lucasfilm' }), []);
  assert.deepEqual(filter(groups, { query: '', category: 'all', studio: 'all' }).map((entry: SagaGroup) => entry.slug), ['star-wars', 'marvel']);
});

test('affiche : les vues ne replient jamais sur un backdrop', () => {
  const pick = pickSagaPoster;
  assert.equal(typeof pick, 'function', 'le choix d’affiche doit être centralisé');
  const withBackdropOnly = { ...item(1, 'A', '2000-01-01'), backdrop_path: '/fb.jpg' };
  assert.equal(pick(withBackdropOnly, '/groupe.jpg'), '/groupe.jpg');
  assert.equal(pick(withBackdropOnly), null);
  assert.equal(pick({ ...withBackdropOnly, poster_path: '/affiche.jpg' }, '/groupe.jpg'), '/affiche.jpg');
});
