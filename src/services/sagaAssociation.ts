// Référentiel centralisé des appartenances vérifiées du catalogue Sagas.
// Les alias et les recherches TMDB servent uniquement à décrire ou à trouver
// des candidats : ils ne prouvent jamais l'appartenance à un univers.
import {
  ANIME_SEARCH_SEEDS, COLLECTION_SEEDS, FRANCHISE_SEARCH_SEEDS,
  asNumber, normalizeText,
  type SagaCategory, type SagaGroup, type SagaMediaItem, type TmdbRaw,
} from './sagaCatalogCore.ts';
import { normalizeStudioLabels } from './studioIdentity.ts';

export type SagaMediaType = 'movie' | 'tv';

export type SagaWork = {
  id: number;
  media_type: SagaMediaType;
  title: string;
  year?: number;
  continuity: string;
  evidence: string;
  source?: string;
};

export type SagaRelation = {
  slug: string;
  reason: string;
};

export type SagaExclusion = {
  id: number;
  media_type: SagaMediaType;
  reason: string;
};

export type SagaAssociationDefinition = {
  slug: string;
  officialName: string;
  name: string;
  description: string;
  aliases: string[];
  collectionIds: number[];
  collectionNames: string[];
  members: SagaWork[];
  exclusions: SagaExclusion[];
  excludedTitles: string[];
  allowedMediaTypes: SagaMediaType[];
  continuity: string;
  related: SagaRelation[];
  category: SagaCategory;
  studios: string[];
  featured: boolean;
  /** Une collection officielle vérifiée peut fournir ses pièces cohérentes. */
  trustCollectionParts: boolean;
  source: string;
  verification: 'verified' | 'pending';
};

/** Résout un résultat TMDB uniquement par identité curatée, jamais par titre. */
export function resolveSagaWork(
  definition: SagaAssociationDefinition,
  raw: { id?: unknown; title?: unknown; name?: unknown } | null | undefined,
  mediaType: SagaMediaType,
): SagaWork | null {
  if (!definition.allowedMediaTypes.includes(mediaType)) return null;
  const id = asNumber(raw?.id);
  if (!id) return null;
  if (definition.exclusions.some((entry) => entry.id === id && entry.media_type === mediaType)) return null;
  const title = normalizeText(String(raw?.title || raw?.name || ''));
  if (title && definition.excludedTitles.some((excluded) => normalizeText(excluded) === title)) return null;
  return definition.members.find((member) => member.id === id && member.media_type === mediaType) || null;
}

/** Une collection n'est recevable que par son ID curaté ET son nom officiel. */
export function isVerifiedCollection(
  definition: SagaAssociationDefinition,
  collection: TmdbRaw | null | undefined,
): boolean {
  const id = asNumber(collection?.id);
  if (!id || !definition.collectionIds.includes(id)) return false;
  const name = normalizeText(String(collection?.name || ''));
  if (!name) return false;
  return definition.collectionNames.some((expected) => normalizeText(expected) === name);
}

const isCoherentCollectionPart = (definition: SagaAssociationDefinition, part: TmdbRaw): boolean => {
  const id = asNumber(part?.id);
  if (!id || definition.exclusions.some((entry) => entry.id === id && entry.media_type === 'movie')) return false;
  const title = String(part?.title || part?.name || '').trim();
  const normalized = normalizeText(title);
  if (definition.excludedTitles.some((excluded) => normalizeText(excluded) === normalized)) return false;
  const date = part?.release_date || part?.first_air_date;
  return title.length > 0 && typeof date === 'string' && date.length >= 4;
};

/** Garde les pièces d'une collection par ID curaté ou par collection officielle vérifiée. */
export function filterVerifiedCollectionParts(
  definition: SagaAssociationDefinition,
  parts: TmdbRaw[],
): TmdbRaw[] {
  const seen = new Set<string>();
  const accepted: TmdbRaw[] = [];
  parts.forEach((part) => {
    const mediaType: SagaMediaType = definition.allowedMediaTypes.includes('movie') ? 'movie' : 'tv';
    const member = resolveSagaWork(definition, part, mediaType);
    const trusted = definition.trustCollectionParts && isCoherentCollectionPart(definition, part);
    if (!member && !trusted) return;
    const id = member?.id || asNumber(part?.id);
    const key = mediaType + ':' + id;
    if (seen.has(key)) return;
    seen.add(key);
    accepted.push(part);
  });
  return accepted;
}

export type SagaValidationResult = {
  accepted: SagaMediaItem[];
  rejected: SagaMediaItem[];
};

/** Purge un groupe existant de toute œuvre non vérifiée ou dupliquée. */
export function validateSagaGroup(
  definition: SagaAssociationDefinition,
  group: SagaGroup,
  options: { trustCollectionParts?: boolean } = {},
): SagaValidationResult {
  const accepted: SagaMediaItem[] = [];
  const rejected: SagaMediaItem[] = [];
  const seen = new Set<string>();
  const trustCollectionParts = options.trustCollectionParts ?? definition.trustCollectionParts;
  const fromTrustedCollection = trustCollectionParts
    && group.collectionIds.some((id) => definition.collectionIds.includes(id));
  group.items.forEach((item) => {
    const member = resolveSagaWork(definition, item, item.media_type);
    const trusted = fromTrustedCollection
      && item.media_type === 'movie'
      && item.id > 0
      && Boolean(item.title)
      && Boolean(item.release_date);
    if (!member && !trusted) {
      rejected.push(item);
      return;
    }
    const key = item.media_type + ':' + item.id;
    if (seen.has(key)) return;
    seen.add(key);
    accepted.push(item);
  });
  return { accepted, rejected };
}

/** Résout une fiche /sagas/collection-<id> sans construire tout le catalogue. */
export function getCuratedCollectionIdentity(collectionId: number): SagaAssociationDefinition | null {
  if (!Number.isInteger(collectionId)) return null;
  return VERIFIED_SAGA_DEFINITIONS.find((definition) => definition.collectionIds.includes(collectionId)) || null;
}

export function getVerifiedWorkIds(): Array<{ id: number; media_type: SagaMediaType }> {
  return VERIFIED_SAGA_DEFINITIONS
    .flatMap((definition) => definition.members.map((member) => ({ id: member.id, media_type: member.media_type })));
}

type WorkSeed = [id: number, mediaType: SagaMediaType, title: string, year?: number, continuity?: string, evidence?: string];

type DefinitionSeed = {
  slug: string;
  name: string;
  officialName?: string;
  description: string;
  aliases?: string[];
  collectionIds?: number[];
  collectionNames?: string[];
  works?: WorkSeed[];
  exclusions?: SagaExclusion[];
  excludedTitles?: string[];
  allowedMediaTypes?: SagaMediaType[];
  continuity: string;
  related?: SagaRelation[];
  category: SagaCategory;
  studios: string[];
  featured?: boolean;
  evidence?: string;
  trustCollectionParts?: boolean;
  source?: string;
};

const define = (seed: DefinitionSeed): SagaAssociationDefinition => ({
  slug: seed.slug,
  name: seed.name,
  officialName: seed.officialName || seed.name,
  description: seed.description,
  aliases: seed.aliases || [seed.name],
  collectionIds: seed.collectionIds || [],
  collectionNames: seed.collectionNames || [],
  members: (seed.works || []).map(([id, mediaType, title, year, continuity, evidence]) => ({
    id,
    media_type: mediaType,
    title,
    year,
    continuity: continuity || seed.continuity,
    evidence: evidence || seed.evidence || 'collection TMDB officielle vérifiée',
  })),
  exclusions: seed.exclusions || [],
  excludedTitles: seed.excludedTitles || [],
  allowedMediaTypes: seed.allowedMediaTypes || ['movie'],
  continuity: seed.continuity,
  related: seed.related || [],
  category: seed.category,
  studios: normalizeStudioLabels(seed.slug, seed.studios),
  featured: Boolean(seed.featured),
  trustCollectionParts: Boolean(seed.trustCollectionParts),
  source: seed.source || '',
  verification: 'verified',
});

const collectionUrl = (id: number, slug: string): string => `https://www.themoviedb.org/collection/${id}-${slug}`;
const workUrl = (mediaType: SagaMediaType, id: number): string => `https://www.themoviedb.org/${mediaType}/${id}`;

// Chaque entrée ci-dessous est une relation vérifiée : ID TMDB, type, continuité
// et preuve. Aucune entrée n'est déduite d'un simple titre ou d'un studio.
// Quand seule la collection officielle est vérifiée, ses pièces cohérentes sont
// acceptées par `trustCollectionParts`, jamais par correspondance d'alias.
export const VERIFIED_SAGA_DEFINITIONS: SagaAssociationDefinition[] = [
  define({
    slug: 'star-wars', name: 'Star Wars',
    description: 'La galaxie Star Wars, de ses trilogies à ses aventures dérivées.',
    collectionIds: [10], collectionNames: ['Star Wars Collection'],
    works: [
      [11, 'movie', 'Star Wars', 1977],
      [1891, 'movie', 'The Empire Strikes Back', 1980],
      [1892, 'movie', 'Return of the Jedi', 1983],
      [1893, 'movie', 'Star Wars: Episode I - The Phantom Menace', 1999],
      [140607, 'movie', 'Star Wars: The Force Awakens', 2015],
    ],
    evidence: 'TMDB collection officielle 10', source: collectionUrl(10, 'star-wars-collection'),
    continuity: 'galaxie Star Wars (continuité cinéma)', category: 'science-fiction',
    studios: ['Lucasfilm', 'Star Wars'], featured: true,
  }),
  define({
    slug: 'wizarding-world', name: 'Le Monde des sorciers',
    description: 'Harry Potter et les autres histoires du Monde des sorciers.',
    collectionIds: [1241, 435259], collectionNames: ['Harry Potter Collection', 'Fantastic Beasts Collection'],
    works: [
      [671, 'movie', "Harry Potter and the Philosopher's Stone", 2001],
      [672, 'movie', 'Harry Potter and the Chamber of Secrets', 2002],
      [673, 'movie', 'Harry Potter and the Prisoner of Azkaban', 2004],
      [674, 'movie', 'Harry Potter and the Goblet of Fire', 2005],
      [675, 'movie', 'Harry Potter and the Order of the Phoenix', 2007],
      [767, 'movie', 'Harry Potter and the Half-Blood Prince', 2009],
      [12444, 'movie', 'Harry Potter and the Deathly Hallows: Part 1', 2010],
      [12445, 'movie', 'Harry Potter and the Deathly Hallows: Part 2', 2011],
      [259316, 'movie', 'Fantastic Beasts and Where to Find Them', 2016],
    ],
    evidence: 'TMDB collections officielles 1241 et 435259', source: collectionUrl(1241, 'harry-potter-collection'),
    continuity: 'Monde des sorciers (continuité cinéma)', category: 'fantasy',
    studios: ['Warner Bros.', 'Wizarding World'], featured: true,
  }),
  define({
    slug: 'spider-man', name: 'Spider-Man',
    description: 'Les incarnations cinématographiques vérifiées de Spider-Man.',
    collectionIds: [556, 125574, 531241],
    collectionNames: ['Spider-Man Collection', 'The Amazing Spider-Man Collection', 'Spider-Man MCU Collection'],
    trustCollectionParts: true,
    evidence: 'TMDB collections officielles 556, 125574 et 531241', source: collectionUrl(556, 'spider-man-collection'),
    continuity: 'franchises Spider-Man au cinéma (groupes distincts)', category: 'superheroes',
    studios: ['Marvel', 'Sony Pictures'], featured: true,
  }),
  define({
    slug: 'marvel-cinematic-universe', name: 'Marvel Cinematic Universe',
    description: 'Les films réunis dans les collections officielles du MCU.',
    collectionIds: [86311, 131292, 131296, 131295],
    collectionNames: ['The Avengers Collection', 'Iron Man Collection', 'Thor Collection', 'Captain America Collection'],
    trustCollectionParts: true,
    exclusions: [{ id: 129, media_type: 'movie', reason: 'crossover Alien/Predator, sans rapport avec le MCU' }],
    evidence: 'TMDB collections officielles 86311, 131292, 131296, 131295', source: collectionUrl(86311, 'the-avengers-collection'),
    continuity: 'Marvel Cinematic Universe', category: 'superheroes',
    studios: ['Marvel Studios', 'Disney'], featured: true,
  }),
  define({
    slug: 'x-men', name: 'X-Men',
    description: 'Les mutants des collections officielles X-Men.',
    collectionIds: [748], collectionNames: ['X-Men Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 748', source: collectionUrl(748, 'x-men-collection'),
    continuity: 'franchise cinématographique X-Men', category: 'superheroes',
    studios: ['Marvel', '20th Century Studios'],
  }),
  define({
    slug: 'batman', name: 'Batman',
    description: 'Les films Batman de chaque collection officielle, sans y mêler Superman.',
    collectionIds: [120794, 263, 948485],
    collectionNames: ['Batman Collection', 'The Dark Knight Collection', 'The Batman Collection'],
    excludedTitles: ['The Sandman'], trustCollectionParts: true,
    evidence: 'TMDB collections officielles 120794, 263 et 948485', source: collectionUrl(120794, 'batman-collection'),
    continuity: 'franchise Batman au cinéma (incarnations séparées)', category: 'superheroes',
    studios: ['DC', 'Warner Bros.'],
  }),
  define({
    slug: 'superman', name: 'Superman',
    description: 'Les films de la collection officielle Superman.',
    collectionIds: [8537], collectionNames: ['Superman Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 8537', source: collectionUrl(8537, 'superman-collection'),
    continuity: 'franchise Superman au cinéma', category: 'superheroes',
    studios: ['DC', 'Warner Bros.'],
  }),
  define({
    slug: 'justice-league', name: 'Justice League',
    description: 'Les films de la collection officielle Justice League.',
    collectionIds: [468552], collectionNames: ['Justice League Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 468552', source: collectionUrl(468552, 'justice-league-collection'),
    continuity: 'Justice League (continuité DCEU)', category: 'superheroes',
    studios: ['DC', 'Warner Bros.'],
  }),
  define({
    slug: 'middle-earth', name: 'Terre du Milieu',
    description: 'Le Seigneur des anneaux et Le Hobbit réunis dans un même univers.',
    collectionIds: [119, 121938], collectionNames: ['The Lord of the Rings Collection', 'The Hobbit Collection'],
    trustCollectionParts: true,
    evidence: 'TMDB collections officielles 119 et 121938', source: collectionUrl(119, 'the-lord-of-the-rings-collection'),
    continuity: 'Terre du Milieu (adaptations cinématographiques)', category: 'fantasy',
    studios: ['Warner Bros.', 'New Line Cinema'], featured: true,
  }),
  define({
    slug: 'mission-impossible', name: 'Mission: Impossible',
    description: 'Les missions d’Ethan Hunt dans la collection officielle.',
    collectionIds: [87359], collectionNames: ['Mission: Impossible Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 87359', source: collectionUrl(87359, 'mission-impossible-collection'),
    continuity: 'franchise Mission: Impossible', category: 'action', studios: ['Paramount Pictures'],
  }),
  define({
    slug: 'jurassic-world', name: 'Jurassic Park & World',
    description: 'Les aventures au cœur des parcs peuplés de dinosaures.',
    collectionIds: [328], collectionNames: ['Jurassic Park Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 328', source: collectionUrl(328, 'jurassic-park-collection'),
    continuity: 'Jurassic Park / Jurassic World', category: 'adventure', studios: ['Universal Pictures'],
  }),
  define({
    slug: 'alien', name: 'Alien',
    description: 'La saga du Xénomorphe, sans fusion automatique avec Predator.',
    collectionIds: [8091], collectionNames: ['Alien Collection'],
    works: [
      [348, 'movie', 'Alien', 1979], [679, 'movie', 'Aliens', 1986],
      [8077, 'movie', 'Alien³', 1992], [8078, 'movie', 'Alien Resurrection', 1997],
      [945961, 'movie', 'Alien: Romulus', 2024],
    ],
    related: [{ slug: 'predator', reason: 'crossovers AVP documentés, univers distincts' }],
    evidence: 'TMDB collection officielle 8091', source: collectionUrl(8091, 'alien-collection'),
    continuity: 'univers Alien (continuité cinéma)', category: 'science-fiction',
    studios: ['20th Century Studios'],
  }),
  define({
    slug: 'predator', name: 'Predator',
    description: 'Les chasseurs extraterrestres de la collection officielle.',
    collectionIds: [399], collectionNames: ['Predator Collection'],
    works: [
      [106, 'movie', 'Predator', 1987], [34851, 'movie', 'Predators', 2010],
      [766507, 'movie', 'Prey', 2022],
    ],
    related: [{ slug: 'alien', reason: 'crossovers AVP documentés, univers distincts' }],
    evidence: 'TMDB collection officielle 399', source: collectionUrl(399, 'predator-collection'),
    continuity: 'univers Predator', category: 'science-fiction', studios: ['20th Century Studios'],
  }),
  define({
    slug: 'die-hard', name: 'Die Hard',
    description: 'Les films d’action autour de John McClane.',
    collectionIds: [1570], collectionNames: ['Die Hard Collection'],
    works: [
      [562, 'movie', 'Die Hard', 1988], [1573, 'movie', 'Die Hard 2', 1990],
      [1572, 'movie', 'Die Hard with a Vengeance', 1995],
      [1571, 'movie', 'Live Free or Die Hard', 2007], [47964, 'movie', 'A Good Day to Die Hard', 2013],
    ],
    evidence: 'TMDB collection officielle 1570', source: collectionUrl(1570, 'die-hard-collection'),
    continuity: 'univers Die Hard', category: 'action', studios: ['20th Century Studios'],
  }),
  define({
    slug: 'transformers', name: 'Transformers',
    description: 'Les Autobots et les Decepticons de la collection officielle.',
    collectionIds: [8650], collectionNames: ['Transformers Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 8650', source: collectionUrl(8650, 'transformers-collection'),
    continuity: 'Transformers (continuité cinéma Paramount)', category: 'science-fiction',
    studios: ['Hasbro', 'Paramount Pictures'],
  }),
  define({
    slug: 'rocky', name: 'Rocky & Creed',
    description: 'Les combats et les héritiers de la saga Rocky.',
    collectionIds: [1575, 553717], collectionNames: ['Rocky Collection', 'Creed Collection'],
    excludedTitles: [
      'Manhunt in Space', 'Beyond the Moon', 'Silver Needle in the Sky', 'Crash of the Moons',
      'The Gypsy Moon', 'Forbidden Moon', 'Menace from Outer Space', 'The Rocky Horror Picture Show',
    ],
    works: [
      [1366, 'movie', 'Rocky', 1976], [1367, 'movie', 'Rocky II', 1979],
      [1371, 'movie', 'Rocky III', 1982], [1374, 'movie', 'Rocky IV', 1985],
      [1375, 'movie', 'Rocky V', 1990], [1246, 'movie', 'Rocky Balboa', 2006],
      [312221, 'movie', 'Creed', 2015], [480530, 'movie', 'Creed II', 2018],
      [677179, 'movie', 'Creed III', 2023],
    ],
    evidence: 'TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed)', source: collectionUrl(1575, 'rocky-collection'),
    continuity: 'continuité Rocky/Creed', category: 'action', studios: ['Metro-Goldwyn-Mayer'],
  }),
  define({
    slug: 'james-bond', name: 'James Bond',
    description: 'Les missions de l’agent secret 007.',
    collectionIds: [645], collectionNames: ['James Bond Collection'],
    works: [[646, 'movie', 'Dr. No', 1962], [657, 'movie', 'From Russia with Love', 1963], [658, 'movie', 'Goldfinger', 1964]],
    evidence: 'TMDB collection officielle 645', source: collectionUrl(645, 'james-bond-collection'),
    continuity: 'James Bond (continuité EON)', category: 'action', studios: ['EON Productions'],
  }),
  define({
    slug: 'resident-evil', name: 'Resident Evil',
    description: 'L’univers Resident Evil au cinéma.',
    collectionIds: [17255], collectionNames: ['Resident Evil Collection'],
    works: [[1576, 'movie', 'Resident Evil', 2002], [1577, 'movie', 'Resident Evil: Apocalypse', 2004], [7737, 'movie', 'Resident Evil: Extinction', 2007]],
    evidence: 'TMDB collection officielle 17255', source: collectionUrl(17255, 'resident-evil-collection'),
    continuity: 'Resident Evil (saga cinéma Anderson)', category: 'horror', studios: ['Constantin Film'],
  }),
  define({
    slug: 'the-conjuring', name: 'Conjuring',
    description: 'L’univers horrifique de Conjuring.',
    collectionIds: [313086], collectionNames: ['The Conjuring Collection'], trustCollectionParts: true,
    works: [[138843, 'movie', 'The Conjuring', 2013]],
    evidence: 'TMDB collection officielle 313086', source: collectionUrl(313086, 'the-conjuring-collection'),
    continuity: 'Conjuring Universe', category: 'horror', studios: ['Warner Bros.'], featured: true,
  }),
  define({
    slug: 'saw', name: 'Saw',
    description: 'Les pièges et les énigmes de la saga Saw.',
    collectionIds: [656], collectionNames: ['Saw Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 656', source: collectionUrl(656, 'saw-collection'),
    continuity: 'univers Saw', category: 'horror', studios: ['Lionsgate'],
  }),
  define({
    slug: 'scream', name: 'Scream',
    description: 'Les films de la saga Scream.',
    collectionIds: [2602], collectionNames: ['Scream Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 2602', source: collectionUrl(2602, 'scream-collection'),
    continuity: 'univers Scream', category: 'horror', studios: ['Paramount Pictures'],
  }),
  define({
    slug: 'halloween', name: 'Halloween',
    description: 'Les chapitres d’Halloween réunis dans la collection officielle.',
    collectionIds: [91361], collectionNames: ['Halloween Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 91361', source: collectionUrl(91361, 'halloween-collection'),
    continuity: 'univers Halloween', category: 'horror', studios: ['Compass International'],
  }),
  define({
    slug: 'shrek', name: 'Shrek',
    description: 'L’univers de Shrek, sans mélanger les spin-offs non vérifiés.',
    collectionIds: [2150], collectionNames: ['Shrek Collection'],
    works: [[808, 'movie', 'Shrek', 2001], [809, 'movie', 'Shrek 2', 2004]],
    related: [{ slug: 'puss-in-boots', reason: 'spin-off officiel, saga distincte' }],
    evidence: 'TMDB collection officielle 2150', source: collectionUrl(2150, 'shrek-collection'),
    continuity: 'univers Shrek', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'puss-in-boots', name: 'Le Chat potté',
    description: 'Les aventures du Chat potté, saga distincte de Shrek.',
    collectionIds: [94602], collectionNames: ['Puss in Boots Collection'], trustCollectionParts: true,
    works: [[417859, 'movie', 'Puss in Boots', 2011]],
    related: [{ slug: 'shrek', reason: 'spin-off officiel de Shrek, groupes distincts' }],
    evidence: 'TMDB collection officielle 94602', source: collectionUrl(94602, 'puss-in-boots-collection'),
    continuity: 'univers Chat potté', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'toy-story', name: 'Toy Story',
    description: 'Les aventures de Woody, Buzz et de leurs amis.',
    collectionIds: [10194], collectionNames: ['Toy Story Collection'], trustCollectionParts: true,
    works: [[862, 'movie', 'Toy Story', 1995]],
    evidence: 'TMDB collection officielle 10194', source: collectionUrl(10194, 'toy-story-collection'),
    continuity: 'univers Toy Story', category: 'animation', studios: ['Pixar', 'Disney'], featured: true,
  }),
  define({
    slug: 'ice-age', name: 'L’Âge de glace',
    description: 'La bande de l’Âge de glace.',
    collectionIds: [8354], collectionNames: ['Ice Age Collection'],
    works: [[425, 'movie', 'Ice Age', 2002], [8355, 'movie', 'Ice Age: Dawn of the Dinosaurs', 2009]],
    evidence: 'TMDB collection officielle 8354', source: collectionUrl(8354, 'ice-age-collection'),
    continuity: 'univers Ice Age', category: 'animation', studios: ['20th Century Studios'],
  }),
  define({
    slug: 'cars', name: 'Cars',
    description: 'Flash McQueen et l’univers de Cars.',
    collectionIds: [87118], collectionNames: ['Cars Collection'],
    works: [[920, 'movie', 'Cars', 2006], [49013, 'movie', 'Cars 2', 2011]],
    evidence: 'TMDB collection officielle 87118', source: collectionUrl(87118, 'cars-collection'),
    continuity: 'univers Cars', category: 'animation', studios: ['Pixar', 'Disney'],
  }),
  define({
    slug: 'finding-nemo', name: 'Le Monde de Nemo',
    description: 'Les aventures de Nemo et Dory.',
    collectionIds: [137697], collectionNames: ['Finding Nemo Collection'], trustCollectionParts: true,
    works: [[12, 'movie', 'Finding Nemo', 2003]],
    evidence: 'TMDB collection officielle 137697', source: collectionUrl(137697, 'finding-nemo-collection'),
    continuity: 'univers Finding Nemo', category: 'animation', studios: ['Pixar', 'Disney'],
  }),
  define({
    slug: 'monsters-inc', name: 'Monstres & Cie',
    description: 'Les monstres de Monstropolis.',
    collectionIds: [137696], collectionNames: ['Monsters Inc Collection', 'Monsters, Inc. Collection'], trustCollectionParts: true,
    works: [[585, 'movie', 'Monsters, Inc.', 2001]],
    evidence: 'TMDB collection officielle 137696', source: collectionUrl(137696, 'monsters-inc-collection'),
    continuity: 'univers Monstres & Cie', category: 'animation', studios: ['Pixar', 'Disney'],
  }),
  define({
    slug: 'despicable-me', name: 'Moi, moche et méchant',
    description: 'Gru, les Minions et leurs aventures.',
    collectionIds: [86066], collectionNames: ['Despicable Me Collection'], trustCollectionParts: true,
    works: [[20352, 'movie', 'Despicable Me', 2010]],
    evidence: 'TMDB collection officielle 86066', source: collectionUrl(86066, 'despicable-me-collection'),
    continuity: 'univers Despicable Me', category: 'animation', studios: ['Illumination', 'Universal Pictures'],
  }),
  define({
    slug: 'frozen', name: 'La Reine des neiges',
    description: 'L’univers d’Arendelle.',
    collectionIds: [386382], collectionNames: ['Frozen Collection'], trustCollectionParts: true,
    works: [[109445, 'movie', 'Frozen', 2013]],
    evidence: 'TMDB collection officielle 386382', source: collectionUrl(386382, 'frozen-collection'),
    continuity: 'univers Frozen', category: 'animation', studios: ['Disney'],
  }),
  define({
    slug: 'kung-fu-panda', name: 'Kung Fu Panda',
    description: 'Les aventures de Po et des Cinq Cyclones.',
    collectionIds: [77816], collectionNames: ['Kung Fu Panda Collection'], trustCollectionParts: true,
    works: [[9502, 'movie', 'Kung Fu Panda', 2008]],
    evidence: 'TMDB collection officielle 77816', source: collectionUrl(77816, 'kung-fu-panda-collection'),
    continuity: 'univers Kung Fu Panda', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'how-to-train-your-dragon', name: 'Dragons',
    description: 'Harold et Krokmou à travers la franchise.',
    collectionIds: [89137], collectionNames: ['How to Train Your Dragon Collection'], trustCollectionParts: true,
    works: [[10191, 'movie', 'How to Train Your Dragon', 2010]],
    evidence: 'TMDB collection officielle 89137', source: collectionUrl(89137, 'how-to-train-your-dragon-collection'),
    continuity: 'univers Dragons', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'hotel-transylvania', name: 'Hôtel Transylvanie',
    description: 'Dracula et sa famille de monstres.',
    collectionIds: [185103], collectionNames: ['Hotel Transylvania Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 185103', source: collectionUrl(185103, 'hotel-transylvania-collection'),
    continuity: 'univers Hotel Transylvania', category: 'animation', studios: ['Sony Pictures Animation'],
  }),
  define({
    slug: 'the-incredibles', name: 'Les Indestructibles',
    description: 'La famille Parr et ses aventures de super-héros.',
    collectionIds: [468222], collectionNames: ['The Incredibles Collection'], trustCollectionParts: true,
    evidence: 'TMDB collection officielle 468222', source: collectionUrl(468222, 'the-incredibles-collection'),
    continuity: 'univers Les Indestructibles', category: 'superheroes', studios: ['Pixar', 'Disney'],
  }),
  define({
    slug: 'terminator', name: 'Terminator',
    description: 'La lutte contre Skynet et les machines.',
    collectionIds: [528], collectionNames: ['The Terminator Collection'],
    works: [
      [534, 'movie', 'Terminator Salvation', 2009],
      [290859, 'movie', 'Terminator: Dark Fate', 2019],
    ],
    evidence: 'TMDB films 534 et 290859, collection officielle 528', source: collectionUrl(528, 'the-terminator-collection'),
    continuity: 'Terminator (continuité cinéma)', category: 'science-fiction', studios: ['20th Century Studios'],
  }),

  // Anime : chaque entrée est une animation japonaise vérifiée sur sa fiche TMDB.
  // Les adaptations live-action et les simples résultats de recherche sont exclus.
  define({
    slug: 'naruto', name: 'Naruto',
    description: 'Naruto, Shippuden et la nouvelle génération.',
    collectionIds: [23616], collectionNames: ['Naruto Collection'],
    allowedMediaTypes: ['tv'],
    works: [
      [46260, 'tv', 'Naruto', 2002], [31910, 'tv', 'Naruto Shippūden', 2007],
      [70881, 'tv', 'Boruto: Naruto Next Generations', 2017],
    ],
    evidence: 'TMDB séries 46260, 31910 et 70881 : animation japonaise', source: workUrl('tv', 46260),
    continuity: 'univers Naruto/Boruto', category: 'anime', studios: ['Anime', 'Pierrot'], featured: true,
  }),
  define({
    slug: 'one-piece', name: 'One Piece',
    description: 'L’équipage au chapeau de paille et ses aventures.',
    collectionIds: [23456], collectionNames: ['One Piece Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [241709, 'tv', 'THE ONE PIECE', undefined, undefined, 'TMDB série 241709 : anime japonais vérifié'],
      [900667, 'movie', 'One Piece Film Red', 2022, undefined, 'TMDB film 900667 : anime japonais vérifié'],
    ],
    evidence: 'TMDB anime 241709 et 900667', source: workUrl('movie', 900667),
    continuity: 'univers One Piece', category: 'anime', studios: ['Anime', 'Toei Animation'], featured: true,
  }),
  define({
    slug: 'dragon-ball', name: 'Dragon Ball',
    description: 'Goku, ses amis et les différentes générations de Dragon Ball.',
    collectionIds: [386410], collectionNames: ['Dragon Ball Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [12609, 'tv', 'Dragon Ball', 1986], [12971, 'tv', 'Dragon Ball Z', 1989],
      [62715, 'tv', 'Dragon Ball Super', 2015], [503314, 'movie', 'Dragon Ball Super: Broly', 2018],
    ],
    evidence: 'TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise', source: workUrl('tv', 12609),
    continuity: 'univers Dragon Ball', category: 'anime', studios: ['Anime', 'Toei Animation'], featured: true,
  }),
  define({
    slug: 'demon-slayer', name: 'Demon Slayer',
    description: 'Le parcours de Tanjiro et des pourfendeurs de démons.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [85937, 'tv', 'Demon Slayer: Kimetsu no Yaiba', 2019],
      [635302, 'movie', 'Demon Slayer: Mugen Train', 2020],
      [1311031, 'movie', 'Demon Slayer: Infinity Castle', 2025],
    ],
    evidence: 'TMDB série 85937 et films 635302, 1311031 : animation japonaise', source: workUrl('tv', 85937),
    continuity: 'univers Demon Slayer', category: 'anime', studios: ['Anime', 'ufotable'], featured: true,
  }),
  define({
    slug: 'attack-on-titan', name: 'L’Attaque des Titans',
    description: 'L’histoire des Titans et de l’humanité derrière les murs.',
    collectionIds: [383987], collectionNames: ['Attack on Titan Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    exclusions: [{ id: 295830, media_type: 'movie', reason: 'film live-action, pas un anime' }],
    works: [
      [1429, 'tv', 'Attack on Titan', 2013],
      [330081, 'movie', 'Attack on Titan: Wings of Freedom', 2015],
      [714194, 'movie', 'Attack on Titan: Chronicle', 2020],
      [1333100, 'movie', 'Attack on Titan: THE LAST ATTACK', 2024],
    ],
    evidence: 'TMDB série 1429 et films animés 330081, 714194, 1333100', source: workUrl('tv', 1429),
    continuity: 'univers anime Attack on Titan', category: 'anime', studios: ['Anime', 'MAPPA', 'Wit Studio'],
  }),
  define({
    slug: 'jujutsu-kaisen', name: 'Jujutsu Kaisen',
    description: 'Yuji Itadori et le monde de l’exorcisme.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [95479, 'tv', 'Jujutsu Kaisen', 2020], [810693, 'movie', 'Jujutsu Kaisen 0', 2021],
    ],
    evidence: 'TMDB série 95479 et film 810693 : animation japonaise', source: workUrl('tv', 95479),
    continuity: 'univers Jujutsu Kaisen', category: 'anime', studios: ['Anime', 'MAPPA'],
  }),
  define({
    slug: 'my-hero-academia', name: 'My Hero Academia',
    description: 'Les élèves de Yuei et les héros de demain.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [65930, 'tv', 'My Hero Academia', 2016], [505262, 'movie', 'My Hero Academia: Two Heroes', 2018],
    ],
    evidence: 'TMDB série 65930 et film 505262 : animation japonaise', source: workUrl('tv', 65930),
    continuity: 'univers My Hero Academia', category: 'anime', studios: ['Anime', 'Bones'],
  }),
  define({
    slug: 'bleach', name: 'Bleach',
    description: 'Ichigo et les aventures des Shinigami.',
    collectionIds: [23497], collectionNames: ['Bleach Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [30984, 'tv', 'Bleach', 2004], [15575, 'movie', 'Bleach: Memories of Nobody', 2006],
      [17165, 'movie', 'Bleach: Fade to Black', 2008],
    ],
    evidence: 'TMDB série 30984 et films 15575, 17165 : animation japonaise', source: workUrl('tv', 30984),
    continuity: 'univers Bleach', category: 'anime', studios: ['Anime', 'Pierrot'],
  }),
  define({
    slug: 'pokemon', name: 'Pokémon',
    description: 'Les aventures des dresseurs et de leurs Pokémon.',
    collectionIds: [661025], collectionNames: ['Pokémon: Advanced Generation Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [60572, 'tv', 'Pokémon', 1997], [67882, 'tv', 'Pokémon Generations', 2016],
      [10228, 'movie', 'Pokémon: The First Movie', 1998],
    ],
    evidence: 'TMDB séries 60572, 67882 et film 10228 : animation japonaise', source: workUrl('tv', 60572),
    continuity: 'univers Pokémon', category: 'anime', studios: ['Anime', 'OLM', 'The Pokémon Company'],
  }),
  define({
    slug: 'detective-conan', name: 'Détective Conan',
    description: 'Les enquêtes de Conan Edogawa.',
    collectionIds: [39199], collectionNames: ['Detective Conan Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [30983, 'tv', 'Detective Conan', 1996], [195053, 'tv', "Case Closed: Zero's Tea Time", 2022],
      [28764, 'movie', 'Detective Conan: The Raven Chaser', 2009],
      [662638, 'movie', 'Detective Conan: The Scarlet Bullet', 2021],
    ],
    evidence: 'TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise', source: workUrl('tv', 30983),
    continuity: 'univers Détective Conan', category: 'anime', studios: ['Anime', 'TMS Entertainment'],
  }),
  define({
    slug: 'digimon', name: 'Digimon',
    description: 'Les enfants élus et leurs partenaires numériques.',
    allowedMediaTypes: ['tv'],
    works: [
      [31654, 'tv', 'Digimon: Digital Monsters', 1999], [98034, 'tv', 'Digimon Adventure:', 2020],
      [286791, 'tv', 'Digimon Beatbreak', 2025],
    ],
    evidence: 'TMDB séries 31654, 98034 et 286791 : animation japonaise', source: workUrl('tv', 31654),
    continuity: 'univers Digimon', category: 'anime', studios: ['Anime', 'Toei Animation'],
  }),
  define({
    slug: 'sword-art-online', name: 'Sword Art Online',
    description: 'Les mondes virtuels de Kirito et Asuna.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [45782, 'tv', 'Sword Art Online', 2012], [413594, 'movie', 'Sword Art Online: Ordinal Scale', 2017],
      [761898, 'movie', 'Sword Art Online Progressive: Aria of a Starless Night', 2021],
      [893712, 'movie', 'Sword Art Online Progressive: Scherzo of Deep Night', 2022],
    ],
    evidence: 'TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise', source: workUrl('tv', 45782),
    continuity: 'univers Sword Art Online', category: 'anime', studios: ['Anime', 'A-1 Pictures'],
  }),
  define({
    slug: 'evangelion', name: 'Neon Genesis Evangelion',
    description: 'L’univers Evangelion et ses différentes versions.',
    collectionIds: [96850, 210303], collectionNames: ['Neon Genesis Evangelion Collection', 'Rebuild of Evangelion Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [890, 'tv', 'Neon Genesis Evangelion', 1995],
      [283566, 'movie', 'Evangelion: 3.0+1.0 Thrice Upon a Time', 2021],
    ],
    evidence: 'TMDB série 890 et film 283566 : animation japonaise', source: workUrl('tv', 890),
    continuity: 'univers Evangelion', category: 'anime', studios: ['Anime', 'Gainax', 'Khara'],
  }),
  define({
    slug: 'fate', name: 'Fate',
    description: 'Les guerres du Graal et les différentes histoires Fate.',
    allowedMediaTypes: ['tv'],
    works: [
      [61415, 'tv', 'Fate/stay night [Unlimited Blade Works]', 2014],
      [45845, 'tv', 'Fate/Zero', 2011], [72304, 'tv', 'Fate/Apocrypha', 2017],
    ],
    evidence: 'TMDB séries 61415, 45845 et 72304 : animation japonaise', source: workUrl('tv', 61415),
    continuity: 'univers Fate (séries vérifiées)', category: 'anime', studios: ['Anime', 'A-1 Pictures', 'ufotable'],
  }),
  define({
    slug: 'sailor-moon', name: 'Sailor Moon',
    description: 'Usagi et les guerrières Sailor.',
    collectionIds: [263101, 1096766, 824215, 968880],
    collectionNames: ['Sailor Moon Collection', 'Sailor Moon Memorial Collection', 'Sailor Moon Eternal Collection', 'Sailor Moon Cosmos Collection'],
    allowedMediaTypes: ['tv'],
    works: [[3570, 'tv', 'Sailor Moon', 1992], [61339, 'tv', 'Sailor Moon Crystal', 2014]],
    evidence: 'TMDB séries 3570 et 61339 : animation japonaise', source: workUrl('tv', 3570),
    continuity: 'univers Sailor Moon', category: 'anime', studios: ['Anime', 'Toei Animation'],
  }),
  define({
    slug: 'saint-seiya', name: 'Les Chevaliers du Zodiaque',
    description: 'Les chevaliers et les combats mythologiques.',
    collectionIds: [109079], collectionNames: ['Saint Seiya Collection'],
    allowedMediaTypes: ['tv'],
    works: [
      [42444, 'tv', 'Saint Seiya', 1986], [67199, 'tv', 'Saint Seiya: The Hades Chapter', 2002],
    ],
    evidence: 'TMDB séries 42444 et 67199 : animation japonaise', source: workUrl('tv', 42444),
    continuity: 'univers Saint Seiya', category: 'anime', studios: ['Anime', 'Toei Animation'],
  }),
  define({
    slug: 'jojos-bizarre-adventure', name: 'JoJo’s Bizarre Adventure',
    description: 'Les différentes générations de la famille Joestar.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [45790, 'tv', "JoJo's Bizarre Adventure", 2012],
      [387470, 'movie', 'JoJo’s Bizarre Adventure: Phantom Blood', 2007],
      [431572, 'movie', "JoJo's Bizarre Adventure: Diamond Is Unbreakable – Chapter 1", 2017],
    ],
    evidence: 'TMDB série 45790 et films 387470, 431572 : animation japonaise', source: workUrl('tv', 45790),
    continuity: 'univers JoJo', category: 'anime', studios: ['Anime', 'David Production'],
  }),
  define({
    slug: 'fullmetal-alchemist', name: 'Fullmetal Alchemist',
    description: 'Les frères Elric et leur quête de la pierre philosophale.',
    allowedMediaTypes: ['tv'],
    works: [[31911, 'tv', 'Fullmetal Alchemist: Brotherhood', 2009], [37863, 'tv', 'Fullmetal Alchemist', 2003]],
    evidence: 'TMDB séries 31911 et 37863 : animation japonaise', source: workUrl('tv', 31911),
    continuity: 'univers Fullmetal Alchemist', category: 'anime', studios: ['Anime', 'Bones'],
  }),
  define({
    slug: 'inuyasha', name: 'Inuyasha',
    description: 'Inuyasha, Kagome et leurs suites.',
    collectionIds: [53154], collectionNames: ['Inuyasha Collection'],
    allowedMediaTypes: ['movie'],
    exclusions: [{ id: 1435500, media_type: 'movie', reason: 'pièce de théâtre, pas un anime' }],
    works: [
      [42360, 'movie', 'Inuyasha the Movie: Affections Touching Across Time', 2001],
      [22537, 'movie', 'Inuyasha the Movie 2: The Castle Beyond the Looking Glass', 2002],
    ],
    evidence: 'TMDB films 42360 et 22537 : animation japonaise', source: workUrl('movie', 42360),
    continuity: 'univers Inuyasha', category: 'anime', studios: ['Anime', 'Sunrise'],
  }),
  define({
    slug: 'tokyo-ghoul', name: 'Tokyo Ghoul',
    description: 'L’univers sombre de Tokyo Ghoul.',
    allowedMediaTypes: ['tv', 'movie'],
    exclusions: [{ id: 433945, media_type: 'movie', reason: 'film live-action, pas un anime' }],
    works: [
      [61374, 'tv', 'Tokyo Ghoul', 2014], [483685, 'movie', 'Tokyo Ghoul: Jack', 2015],
    ],
    evidence: 'TMDB série 61374 et film 483685 : animation japonaise', source: workUrl('tv', 61374),
    continuity: 'univers Tokyo Ghoul', category: 'anime', studios: ['Anime', 'Pierrot'],
  }),
  define({
    slug: 'spy-x-family', name: 'Spy × Family',
    description: 'La famille Forger et ses missions secrètes.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [120089, 'tv', 'SPY x FAMILY', 2022], [1062807, 'movie', 'SPY x FAMILY CODE: White', 2023],
    ],
    evidence: 'TMDB série 120089 et film 1062807 : animation japonaise', source: workUrl('tv', 120089),
    continuity: 'univers Spy × Family', category: 'anime', studios: ['Anime', 'Wit Studio', 'CloverWorks'],
  }),
  define({
    slug: 'haikyu', name: 'Haikyu!!',
    description: 'Les matchs et la progression de Karasuno.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [60863, 'tv', 'Haikyu!!', 2014], [347183, 'movie', 'Haikyu!! The End and the Beginning', 2015],
      [461762, 'movie', 'Haikyu!! Talent and Sense', 2017],
      [1012201, 'movie', 'Haikyu!! The Dumpster Battle', 2024],
    ],
    evidence: 'TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise', source: workUrl('tv', 60863),
    continuity: 'univers Haikyu!!', category: 'anime', studios: ['Anime', 'Production I.G'],
  }),
  define({
    slug: 'blue-lock', name: 'Blue Lock',
    description: 'Le projet Blue Lock et les jeunes attaquants.',
    allowedMediaTypes: ['tv', 'movie'],
    exclusions: [{ id: 1319456, media_type: 'movie', reason: 'concert/événement, pas un anime' }],
    works: [
      [131041, 'tv', 'BLUE LOCK', 2022], [1104844, 'movie', 'BLUE LOCK THE MOVIE –EPISODE NAGI–', 2024],
    ],
    evidence: 'TMDB série 131041 et film 1104844 : animation japonaise', source: workUrl('tv', 131041),
    continuity: 'univers Blue Lock', category: 'anime', studios: ['Anime', '8bit'],
  }),
  define({
    slug: 'black-clover', name: 'Black Clover',
    description: 'Asta et les chevaliers-mages du royaume de Clover.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [73223, 'tv', 'Black Clover', 2017], [812225, 'movie', 'Black Clover: Sword of the Wizard King', 2023],
    ],
    evidence: 'TMDB série 73223 et film 812225 : animation japonaise', source: workUrl('tv', 73223),
    continuity: 'univers Black Clover', category: 'anime', studios: ['Anime', 'Pierrot'],
  }),
  define({
    slug: 'the-seven-deadly-sins', name: 'Seven Deadly Sins',
    description: 'Les aventures des sept chevaliers légendaires.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [62104, 'tv', 'The Seven Deadly Sins', 2014],
      [1064835, 'movie', 'The Seven Deadly Sins: Grudge of Edinburgh Part 2', 2023],
    ],
    evidence: 'TMDB série 62104 et film 1064835 : animation japonaise', source: workUrl('tv', 62104),
    continuity: 'univers Seven Deadly Sins', category: 'anime', studios: ['Anime', 'A-1 Pictures'],
  }),
  define({
    slug: 're-zero', name: 'Re:Zero',
    description: 'Subaru et les multiples tentatives de survie dans un autre monde.',
    allowedMediaTypes: ['movie'],
    works: [
      [532321, 'movie', 'Re:ZERO -Memory Snow-', 2018],
      [566451, 'movie', 'Re:ZERO -The Frozen Bond-', 2019],
    ],
    evidence: 'TMDB films 532321 et 566451 : animation japonaise', source: workUrl('movie', 532321),
    continuity: 'univers Re:Zero', category: 'anime', studios: ['Anime', 'White Fox'],
  }),
  define({
    slug: 'narnia', name: 'Le Monde de Narnia', officialName: 'The Chronicles of Narnia',
    description: 'Les adaptations cinématographiques et télévisées des Chroniques de Narnia.',
    collectionIds: [420, 925022],
    collectionNames: ['The Chronicles of Narnia Collection', 'The Chronicles of Narnia BBC Collection'],
    excludedTitles: ['The Lion, the Witch and the Wardrobe (1979)'],
    works: [
      [411, 'movie', 'The Chronicles of Narnia: The Lion, the Witch and the Wardrobe', 2005, 'adaptations cinéma Walden Media', 'TMDB film 411, collection officielle 420'],
      [2454, 'movie', 'The Chronicles of Narnia: Prince Caspian', 2008, 'adaptations cinéma Walden Media', 'TMDB film 2454, collection officielle 420'],
      [10140, 'movie', 'The Chronicles of Narnia: The Voyage of the Dawn Treader', 2010, 'adaptations cinéma Walden Media', 'TMDB film 10140, collection officielle 420'],
      [925380, 'movie', 'The Chronicles of Narnia: The Lion, the Witch & the Wardrobe', 1988, 'adaptations BBC en téléfilms', 'TMDB film 925380, collection BBC 925022 : téléfilm, pas un épisode'],
      [693737, 'movie', 'Narnia: Prince Caspian & The Voyage of the Dawn Treader', 1989, 'adaptations BBC en téléfilms', 'TMDB film 693737, collection BBC 925022 : téléfilm, pas un épisode'],
      [903676, 'movie', 'The Chronicles of Narnia: The Silver Chair', 1990, 'adaptations BBC en téléfilms', 'TMDB film 903676, collection BBC 925022 : téléfilm, pas un épisode'],
    ],
    evidence: 'TMDB collections officielles 420 et 925022', source: collectionUrl(420, 'the-chronicles-of-narnia-collection'),
    continuity: 'adaptations des romans de C. S. Lewis', category: 'fantasy',
    studios: ['Disney', 'Walden Media'],
  }),
];

const PUBLISHED_SLUGS = new Set(VERIFIED_SAGA_DEFINITIONS.map((definition) => definition.slug));

// Les slugs présents dans le catalogue mais sans preuve vérifiable ne sont pas
// diffusés. Ils sont calculés depuis les graines pour éviter toute réintroduction
// silencieuse par alias ou par recherche TMDB.
export const PENDING_SAGA_SLUGS: string[] = Array.from(new Set([
  ...COLLECTION_SEEDS, ...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS,
].map((seed) => seed.slug)))
  .filter((slug) => !PUBLISHED_SLUGS.has(slug))
  .sort();
