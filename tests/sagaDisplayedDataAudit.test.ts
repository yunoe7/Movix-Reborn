// Non-régression des données réellement affichées dans les pages Sagas.
// Écrit avant la correction du cache, des exclusions et des classifications.
import assert from 'node:assert/strict';
import test from 'node:test';

import { VERIFIED_SAGA_DEFINITIONS, PENDING_SAGA_SLUGS, isVerifiedCollection, resolveSagaWork, validateSagaGroup } from '../src/services/sagaAssociation.ts';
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

test('Rocky & Creed : les neuf films vérifiés sont les seuls membres', () => {
  const rocky = VERIFIED_SAGA_DEFINITIONS.find((definition) => definition.slug === 'rocky');
  assert.ok(rocky);
  assert.deepEqual(
    rocky!.members.map((member) => [member.id, member.media_type, member.title, member.year]),
    [
      [1366, 'movie', 'Rocky', 1976],
      [1367, 'movie', 'Rocky II', 1979],
      [1371, 'movie', 'Rocky III', 1982],
      [1374, 'movie', 'Rocky IV', 1985],
      [1375, 'movie', 'Rocky V', 1990],
      [1246, 'movie', 'Rocky Balboa', 2006],
      [312221, 'movie', 'Creed', 2015],
      [480530, 'movie', 'Creed II', 2018],
      [677179, 'movie', 'Creed III', 2023],
    ],
  );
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
  assert.deepEqual(
    narnia!.members.map((member) => [member.id, member.media_type, member.title, member.year]),
    [
      [411, 'movie', 'The Chronicles of Narnia: The Lion, the Witch and the Wardrobe', 2005],
      [2454, 'movie', 'The Chronicles of Narnia: Prince Caspian', 2008],
      [10140, 'movie', 'The Chronicles of Narnia: The Voyage of the Dawn Treader', 2010],
      [925380, 'movie', 'The Chronicles of Narnia: The Lion, the Witch & the Wardrobe', 1988],
      [693737, 'movie', 'The Chronicles of Narnia: Prince Caspian & The Voyage of the Dawn Treader', 1989],
      [903676, 'movie', 'The Chronicles of Narnia: The Silver Chair', 1990],
    ],
  );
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

test('œuvres manquantes vérifiées : films et séries officiellement rattachés aux sagas publiées', () => {
  const expected: Record<string, Array<[number, 'movie' | 'tv']>> = {
    'star-wars': [
      [1894, 'movie'], [1895, 'movie'], [181808, 'movie'], [181812, 'movie'],
      [330459, 'movie'], [348350, 'movie'], [12180, 'movie'], [74849, 'movie'],
      [1884, 'movie'], [10372, 'movie'], [1228710, 'movie'],
      [82856, 'tv'], [115036, 'tv'], [92830, 'tv'], [83867, 'tv'],
      [114461, 'tv'], [114479, 'tv'], [202879, 'tv'],
    ],
    'wizarding-world': [[338952, 'movie'], [338953, 'movie']],
    alien: [[70981, 'movie'], [126889, 'movie'], [157239, 'tv']],
    predator: [[169, 'movie'], [346910, 'movie'], [1376434, 'movie'], [1242898, 'movie']],
    terminator: [
      [218, 'movie'], [280, 'movie'], [296, 'movie'], [87101, 'movie'], [433, 'tv'],
    ],
    'resident-evil': [[35791, 'movie'], [71679, 'movie'], [173897, 'movie']],
    'james-bond': [
      [660, 'movie'], [667, 'movie'], [668, 'movie'], [681, 'movie'], [253, 'movie'],
      [682, 'movie'], [691, 'movie'], [698, 'movie'], [699, 'movie'], [700, 'movie'],
      [707, 'movie'], [708, 'movie'], [709, 'movie'], [710, 'movie'], [714, 'movie'],
      [36643, 'movie'], [36669, 'movie'], [36557, 'movie'], [10764, 'movie'],
      [37724, 'movie'], [206647, 'movie'], [370172, 'movie'],
    ],
  };
  for (const [slug, works] of Object.entries(expected)) {
    const definition = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === slug);
    assert.ok(definition, `${slug}: saga absente`);
    for (const [id, mediaType] of works) {
      assert.ok(
        definition!.members.some((member) => member.id === id && member.media_type === mediaType),
        `${slug}: œuvre vérifiée ${mediaType}:${id} manquante`,
      );
    }
  }
});

test('catalogue complet : œuvres vérifiées des sagas films, séries et animation occidentale', () => {
  const expected: Record<string, Array<[number, 'movie' | 'tv']>> = {
    'marvel-cinematic-universe': [
      [24428, 'movie'], [99861, 'movie'], [299536, 'movie'], [299534, 'movie'],
      [1726, 'movie'], [10138, 'movie'], [68721, 'movie'],
      [10195, 'movie'], [76338, 'movie'], [284053, 'movie'], [616037, 'movie'],
      [1771, 'movie'], [100402, 'movie'], [271110, 'movie'], [822119, 'movie'],
      [1724, 'movie'], [497698, 'movie'], [284054, 'movie'], [505642, 'movie'],
      [284052, 'movie'], [453395, 'movie'], [102899, 'movie'], [363088, 'movie'],
      [640146, 'movie'], [299537, 'movie'], [609681, 'movie'], [118340, 'movie'],
      [283995, 'movie'], [447365, 'movie'], [566525, 'movie'], [524434, 'movie'],
      [85271, 'tv'], [88396, 'tv'], [84958, 'tv'], [88329, 'tv'], [92749, 'tv'],
      [92782, 'tv'], [92783, 'tv'], [91363, 'tv'],
    ],
    'spider-man': [
      [557, 'movie'], [558, 'movie'], [559, 'movie'], [1930, 'movie'], [102382, 'movie'],
      [315635, 'movie'], [429617, 'movie'], [634649, 'movie'], [969681, 'movie'],
      [324857, 'movie'], [569094, 'movie'], [888, 'tv'], [1664, 'tv'],
    ],
    'x-men': [
      [36657, 'movie'], [36658, 'movie'], [36668, 'movie'], [49538, 'movie'],
      [127585, 'movie'], [246655, 'movie'], [320288, 'movie'], [2080, 'movie'],
      [76170, 'movie'], [263115, 'movie'], [293660, 'movie'], [383498, 'movie'],
      [533535, 'movie'], [340102, 'movie'], [4574, 'tv'], [668, 'tv'], [69629, 'tv'],
    ],
    batman: [
      [268, 'movie'], [364, 'movie'], [414, 'movie'], [415, 'movie'], [272, 'movie'],
      [155, 'movie'], [49026, 'movie'], [414906, 'movie'], [209112, 'movie'],
      [475557, 'movie'], [889737, 'movie'], [2098, 'tv'], [2022, 'tv'],
      [60708, 'tv'], [194764, 'tv'],
    ],
    superman: [
      [1924, 'movie'], [8536, 'movie'], [9531, 'movie'], [11411, 'movie'],
      [1452, 'movie'], [49521, 'movie'], [1061474, 'movie'], [209112, 'movie'],
      [4604, 'tv'], [4303, 'tv'],
    ],
    'justice-league': [
      [141052, 'movie'], [791373, 'movie'], [408220, 'movie'], [618344, 'movie'],
      [1618, 'tv'], [84200, 'tv'],
    ],
    'middle-earth': [
      [120, 'movie'], [121, 'movie'], [122, 'movie'], [49051, 'movie'],
      [57158, 'movie'], [122917, 'movie'], [84773, 'tv'],
    ],
    'mission-impossible': [
      [954, 'movie'], [955, 'movie'], [956, 'movie'], [56292, 'movie'],
      [177677, 'movie'], [353081, 'movie'], [575264, 'movie'], [575265, 'movie'],
      [4357, 'tv'],
    ],
    'jurassic-world': [
      [329, 'movie'], [330, 'movie'], [331, 'movie'], [135397, 'movie'],
      [351286, 'movie'], [507086, 'movie'], [1234821, 'movie'],
      [93741, 'tv'], [237512, 'tv'],
    ],
    transformers: [
      [1858, 'movie'], [8373, 'movie'], [38356, 'movie'], [91314, 'movie'],
      [335988, 'movie'], [424783, 'movie'], [667538, 'movie'], [698687, 'movie'],
      [32910, 'tv'],
    ],
    'the-conjuring': [
      [259693, 'movie'], [423108, 'movie'], [1038392, 'movie'], [250546, 'movie'],
      [396422, 'movie'], [521029, 'movie'], [439079, 'movie'], [968051, 'movie'],
      [480414, 'movie'],
    ],
    shrek: [[810, 'movie'], [10192, 'movie'], [13394, 'movie'], [48466, 'movie'], [82530, 'movie']],
    'ice-age': [
      [950, 'movie'], [57800, 'movie'], [278154, 'movie'], [774825, 'movie'],
      [79218, 'movie'], [387893, 'movie'], [17963, 'movie'], [46247, 'movie'],
      [55692, 'movie'], [98857, 'movie'], [367326, 'movie'], [158307, 'tv'],
    ],
    cars: [
      [260514, 'movie'], [151960, 'movie'], [218836, 'movie'], [13934, 'movie'],
      [114502, 'tv'],
    ],
    'toy-story': [
      [863, 'movie'], [10193, 'movie'], [301528, 'movie'], [1084244, 'movie'],
      [3744, 'tv'], [323849, 'tv'],
    ],
    'puss-in-boots': [[315162, 'movie'], [61886, 'tv']],
    'monsters-inc': [[62211, 'movie'], [90461, 'tv']],
    'despicable-me': [
      [93456, 'movie'], [324852, 'movie'], [519182, 'movie'], [211672, 'movie'],
      [438148, 'movie'], [1315772, 'movie'],
    ],
    frozen: [[330457, 'movie'], [134297, 'tv']],
    'kung-fu-panda': [
      [49444, 'movie'], [140300, 'movie'], [1011985, 'movie'],
      [39898, 'tv'], [82747, 'tv'], [129959, 'tv'],
    ],
    'how-to-train-your-dragon': [
      [82702, 'movie'], [166428, 'movie'],
      [44305, 'tv'], [78173, 'tv'], [94045, 'tv'], [136322, 'tv'],
    ],
    'hotel-transylvania': [
      [76492, 'movie'], [159824, 'movie'], [400155, 'movie'], [585083, 'movie'],
      [72442, 'tv'],
    ],
  };
  for (const [slug, works] of Object.entries(expected)) {
    const definition = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === slug);
    assert.ok(definition, `${slug}: saga absente`);
    for (const [id, mediaType] of works) {
      assert.ok(
        definition!.members.some((member) => member.id === id && member.media_type === mediaType),
        `${slug}: œuvre vérifiée ${mediaType}:${id} manquante`,
      );
    }
  }
});

test('anime : films et suites vérifiés ajoutés sans mélanger les continuités', () => {
  const expected: Record<string, Array<[number, 'movie' | 'tv']>> = {
    'one-piece': [[37854, 'tv'], [176983, 'movie'], [374205, 'movie'], [568012, 'movie']],
    'dragon-ball': [
      [12697, 'tv'], [236994, 'tv'], [126963, 'movie'], [303857, 'movie'], [610150, 'movie'],
    ],
    'my-hero-academia': [[592350, 'movie'], [768744, 'movie'], [1159311, 'movie']],
    bleach: [[17101, 'movie'], [73245, 'movie']],
    'detective-conan': [[374856, 'movie'], [566555, 'movie']],
    evangelion: [[18491, 'movie'], [15137, 'movie'], [22843, 'movie'], [75629, 'movie']],
    naruto: [
      [16910, 'movie'], [18861, 'movie'], [36728, 'movie'], [317442, 'movie'], [347201, 'movie'],
    ],
    'sailor-moon': [[618851, 'movie'], [968868, 'movie']],
    'fullmetal-alchemist': [[14003, 'movie']],
    inuyasha: [[35610, 'tv'], [103254, 'tv']],
    're-zero': [[65942, 'tv']],
  };
  for (const [slug, works] of Object.entries(expected)) {
    const definition = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === slug);
    assert.ok(definition, `${slug}: saga absente`);
    for (const [id, mediaType] of works) {
      assert.ok(
        definition!.members.some((member) => member.id === id && member.media_type === mediaType),
        `${slug}: œuvre animée vérifiée ${mediaType}:${id} manquante`,
      );
    }
  }
  const jojo = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === 'jojos-bizarre-adventure');
  assert.ok(jojo);
  assert.equal(jojo!.members.some((member) => member.id === 431572), false, 'film live-action exclu de la saga anime');
  assert.ok(jojo!.exclusions.some((entry) => entry.id === 431572 && entry.media_type === 'movie'));
});

test('candidats 404 ou seulement observés en recherche ne sont jamais publiés', () => {
  const unverifiedIds = [332002, 114472, 3122, 105971, 71412, 217993];
  for (const id of unverifiedIds) {
    assert.equal(
      VERIFIED_SAGA_DEFINITIONS.some((definition) => definition.members.some((member) => member.id === id)),
      false,
      `ID non vérifié ${id} publié dans une saga`,
    );
  }
  const bleach = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === 'bleach');
  assert.ok(bleach);
  assert.ok(bleach!.exclusions.some((entry) => entry.id === 332002 && entry.media_type === 'tv'));
});

test('TMDB réel : chaque collection curatée est reconnue avec son nom officiel français', () => {
  // Noms lus directement sur /collection/<id>?language=fr-FR avec la clé locale.
  const frenchNames: Record<number, string> = {
    10: 'Star Wars - Saga', 1241: 'Harry Potter - Saga', 435259: 'Les Animaux fantastiques - Saga',
    556: 'Spider-Man - Saga', 125574: 'The Amazing Spider-Man - Saga', 531241: 'Spider-Man (MCU) - Saga',
    86311: 'Avengers - Saga', 131292: 'Iron Man - Saga', 131296: 'Thor - Saga', 131295: 'Captain America - Saga',
    748: 'X-Men - Saga', 120794: 'Batman - Saga', 263: 'The Dark Knight - Saga', 948485: 'The Batman - Saga',
    8537: 'Superman - Saga', 119: 'Le Seigneur des anneaux - Saga', 121938: 'Le Hobbit - Saga',
    87359: 'Mission : Impossible - Saga', 328: 'Jurassic Park - Saga', 8091: 'Alien - Saga', 399: 'Predator - Saga',
    1570: 'Die Hard - Saga', 8650: 'Transformers - Saga', 1575: 'Rocky - Saga', 553717: 'Creed - Saga',
    645: 'James Bond 007 - Saga', 17255: 'Resident Evil - Saga', 313086: 'Conjuring - Saga', 656: 'Saw - Saga',
    2602: 'Scream - Saga', 91361: 'Halloween - Saga', 2150: 'Shrek - Saga', 94602: 'Le Chat Potté - Saga',
    10194: 'Toy Story - Saga', 8354: "L'Âge de glace - Saga", 87118: 'Cars - Saga', 137697: 'Le Monde de Nemo - Saga',
    137696: 'Monstres & Cie - Saga', 86066: 'Moi, moche et méchant - Saga', 386382: 'La Reine des neiges - Saga',
    77816: 'Kung Fu Panda - Saga', 89137: 'Dragons - Saga', 185103: 'Hôtel Transylvanie - Saga',
    468222: 'Les Indestructibles - Saga', 528: 'Terminator - Saga', 23616: 'Naruto - Saga', 23456: 'One Piece - Saga',
    386410: 'Dragon Ball - Saga', 383987: "L'Attaque des Titans - Saga", 23497: 'Bleach - Saga',
    661025: 'Pokémon: Génération Avancée - Saga', 39199: 'Détective Conan - Saga', 96850: 'Evangelion - Saga',
    210303: 'Evangelion X.XX - Saga', 263101: 'Sailor Moon - Saga', 1096766: 'Sailor Moon Memorial Collection',
    824215: 'Bishoujo Senshi Sailor Moon Eternal Eternal : le film',
    968880: '劇場版 美少女戦士セーラームーンCosmos コレクション', 109079: 'Les Chevaliers du Zodiaque - Saga',
    53154: 'Inuyasha - Saga', 420: 'Le Monde de Narnia - Saga', 925022: 'The Chronicles of Narnia BBC Collection',
  };
  const curated = VERIFIED_SAGA_DEFINITIONS.flatMap((definition) =>
    definition.collectionIds.map((id) => ({ definition, id, name: frenchNames[id] })),
  );
  assert.equal(curated.length, Object.keys(frenchNames).length, 'toutes les collections observées doivent être curatées');
  for (const { definition, id, name } of curated) {
    assert.ok(name, `collection ${id} absente du relevé TMDB`);
    assert.equal(
      isVerifiedCollection(definition, { id, name, parts: [] }),
      true,
      `${definition.slug} : nom français officiel "${name}" de la collection ${id} rejeté`,
    );
  }
});

test('TMDB réel : noms localisés des collections et années observées sont acceptés', () => {
  // Contrôlé directement sur /collection/137697?language=fr-FR et /movie/127380.
  const findingNemo = VERIFIED_SAGA_DEFINITIONS.find((definition) => definition.slug === 'finding-nemo');
  assert.ok(findingNemo, 'la saga Le Monde de Nemo doit être publiée');
  assert.equal(
    isVerifiedCollection(findingNemo!, { id: 137697, name: 'Le Monde de Nemo - Saga', parts: [] }),
    true,
    'le nom français officiel de la collection 137697 doit être reconnu',
  );
  for (const [id, year] of [[12, 2003], [127380, 2016]]) {
    const member = findingNemo!.members.find((entry) => entry.id === id && entry.media_type === 'movie');
    assert.ok(member, `le film TMDB ${id} doit être curaté dans Le Monde de Nemo`);
    assert.equal(member!.year, year, `année TMDB observée incorrecte pour le film ${id}`);
  }

  // Contrôlé sur /movie/17963 et la fiche TMDB : le court métrage est sorti en 2004.
  const iceAge = VERIFIED_SAGA_DEFINITIONS.find((definition) => definition.slug === 'ice-age');
  assert.ok(iceAge, 'la saga L’Âge de glace doit être publiée');
  const short = iceAge!.members.find((member) => member.id === 17963 && member.media_type === 'movie');
  assert.ok(short, 'le court métrage TMDB 17963 doit rester publié');
  assert.equal(short!.year, 2004, 'l’année curatée doit correspondre à la fiche TMDB observée');
});

test('anime : toutes les œuvres vérifiées via l’API TMDB sont publiées', () => {
  const expected: Record<string, Array<[number, 'movie' | 'tv']>> = {
    'naruto': [[16907, 'movie'], [20982, 'movie'], [17581, 'movie'], [50723, 'movie'], [75624, 'movie'], [118406, 'movie'], [699249, 'movie']],
    'one-piece': [[19576, 'movie'], [23446, 'movie'], [44725, 'movie'], [44727, 'movie'], [44728, 'movie'], [44729, 'movie'], [44730, 'movie'], [25278, 'movie'], [44731, 'movie'], [41498, 'movie']],
    'dragon-ball': [[61709, 'tv'], [39144, 'movie'], [39145, 'movie'], [116776, 'movie'], [39148, 'movie'], [28609, 'movie'], [39101, 'movie'], [39102, 'movie'], [24752, 'movie'], [39103, 'movie'], [39104, 'movie'], [34433, 'movie'], [39105, 'movie'], [39323, 'movie'], [39324, 'movie'], [44251, 'movie'], [39107, 'movie'], [39108, 'movie']],
    'demon-slayer': [[1067282, 'movie'], [1216221, 'movie']],
    'attack-on-titan': [[63510, 'tv'], [224499, 'tv'], [379088, 'movie'], [492999, 'movie']],
    'jujutsu-kaisen': [[1539104, 'movie']],
    'pokemon': [[12599, 'movie'], [10991, 'movie'], [12600, 'movie'], [33875, 'movie'], [36218, 'movie'], [34065, 'movie'], [47292, 'movie'], [50087, 'movie'], [61295, 'tv'], [436931, 'movie'], [494407, 'movie'], [662708, 'movie'], [220150, 'tv']],
    'detective-conan': [[21422, 'movie'], [21452, 'movie'], [28808, 'movie'], [20677, 'movie'], [32022, 'movie'], [26662, 'movie'], [39202, 'movie'], [39203, 'movie'], [39204, 'movie'], [39205, 'movie'], [39206, 'movie'], [39207, 'movie'], [97375, 'movie'], [77617, 'movie'], [122583, 'movie'], [228805, 'movie'], [257512, 'movie'], [316873, 'movie'], [438058, 'movie'], [493006, 'movie'], [903939, 'movie'], [1047041, 'movie'], [1209217, 'movie'], [1396965, 'movie'], [1545621, 'movie'], [573364, 'movie'], [769922, 'movie']],
    'digimon': [[9302, 'tv'], [8991, 'tv'], [39980, 'tv'], [37851, 'tv'], [68099, 'tv'], [134843, 'tv'], [357400, 'movie'], [372752, 'movie'], [378106, 'movie'], [422347, 'movie'], [461758, 'movie'], [481760, 'movie'], [571265, 'movie'], [872976, 'movie']],
    'sword-art-online': [[78204, 'tv']],
    'evangelion': [[21832, 'movie'], [99639, 'tv']],
    'fate': [[37858, 'tv'], [46304, 'movie'], [90677, 'tv'], [637202, 'movie'], [637462, 'movie'], [829920, 'movie'], [76123, 'tv'], [63576, 'tv']],
    'sailor-moon': [[37100, 'movie'], [30575, 'movie'], [28460, 'movie'], [784500, 'movie'], [968870, 'movie']],
    'saint-seiya': [[83090, 'movie'], [83091, 'movie'], [66105, 'movie'], [83088, 'movie'], [61389, 'tv'], [44317, 'tv'], [287590, 'movie'], [62428, 'tv'], [78122, 'tv'], [50253, 'movie']],
    'jojos-bizarre-adventure': [[118443, 'tv']],
    'fullmetal-alchemist': [[80518, 'movie']],
    'inuyasha': [[34295, 'movie'], [34297, 'movie']],
    'black-clover': [[97067, 'tv'], [1828693, 'movie']],
    'the-seven-deadly-sins': [[989937, 'movie'], [218843, 'tv'], [843241, 'movie']],
  };
  for (const [slug, works] of Object.entries(expected)) {
    const definition = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === slug);
    assert.ok(definition, `${slug}: saga absente`);
    for (const [id, mediaType] of works) {
      assert.ok(
        definition!.members.some((member) => member.id === id && member.media_type === mediaType),
        `${slug}: œuvre vérifiée via TMDB ${mediaType}:${id} manquante`,
      );
    }
  }
  for (const slug of ['digimon', 'fate', 'saint-seiya']) {
    const definition = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === slug);
    assert.ok(definition, `${slug}: saga absente`);
    assert.ok(definition!.allowedMediaTypes.includes('movie'), `${slug}: les films animés vérifiés doivent être autorisés`);
  }
  // TMDB 137773 a la langue japonaise et le genre animation, mais origin_country
  // « US » : ce n’est pas une animation japonaise vérifiable comme anime.
  const pokemon = VERIFIED_SAGA_DEFINITIONS.find((entry) => entry.slug === 'pokemon');
  assert.ok(pokemon);
  assert.equal(pokemon!.members.some((member) => member.id === 137773), false);
  assert.ok(pokemon!.exclusions.some((entry) => entry.id === 137773 && entry.media_type === 'movie'));
});
