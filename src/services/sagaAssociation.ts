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

/** Noms officiels observés sur /collection/<id> en anglais et en français. */
const CURATED_COLLECTION_NAMES: Record<number, string[]> = {
  10: ['Star Wars Collection', 'Star Wars - Saga'],
  1241: ['Harry Potter Collection', 'Harry Potter - Saga'],
  435259: ['Fantastic Beasts Collection', 'Les Animaux fantastiques - Saga'],
  556: ['Spider-Man Collection', 'Spider-Man - Saga'],
  125574: ['The Amazing Spider-Man Collection', 'The Amazing Spider-Man - Saga'],
  531241: ['Spider-Man (MCU) Collection', 'Spider-Man (MCU) - Saga'],
  86311: ['The Avengers Collection', 'Avengers - Saga'],
  131292: ['Iron Man Collection', 'Iron Man - Saga'],
  131296: ['Thor Collection', 'Thor - Saga'],
  131295: ['Captain America Collection', 'Captain America - Saga'],
  748: ['X-Men Collection', 'X-Men - Saga'],
  120794: ['Batman Collection', 'Batman - Saga'],
  263: ['The Dark Knight Collection', 'The Dark Knight - Saga'],
  948485: ['The Batman Collection', 'The Batman - Saga'],
  8537: ['Superman Collection', 'Superman - Saga'],
  119: ['The Lord of the Rings Collection', 'Le Seigneur des anneaux - Saga'],
  121938: ['The Hobbit Collection', 'Le Hobbit - Saga'],
  87359: ['Mission: Impossible Collection', 'Mission : Impossible - Saga'],
  328: ['Jurassic Park Collection', 'Jurassic Park - Saga'],
  8091: ['Alien Collection', 'Alien - Saga'],
  399: ['Predator Collection', 'Predator - Saga'],
  1570: ['Die Hard Collection', 'Die Hard - Saga'],
  8650: ['Transformers Collection', 'Transformers - Saga'],
  1575: ['Rocky Collection', 'Rocky - Saga'],
  553717: ['Creed Collection', 'Creed - Saga'],
  645: ['James Bond Collection', 'James Bond 007 - Saga'],
  17255: ['Resident Evil Collection', 'Resident Evil - Saga'],
  313086: ['The Conjuring Collection', 'Conjuring - Saga'],
  656: ['Saw Collection', 'Saw - Saga'],
  2602: ['Scream Collection', 'Scream - Saga'],
  91361: ['Halloween Collection', 'Halloween - Saga'],
  2150: ['Shrek Collection', 'Shrek - Saga'],
  94602: ['Puss in Boots Collection', 'Le Chat Potté - Saga'],
  10194: ['Toy Story Collection', 'Toy Story - Saga'],
  8354: ['Ice Age Collection', "L'Âge de glace - Saga"],
  87118: ['Cars Collection', 'Cars - Saga'],
  137697: ['Finding Nemo Collection', 'Le Monde de Nemo - Saga'],
  137696: ['Monsters, Inc. Collection', 'Monstres & Cie - Saga'],
  86066: ['Despicable Me Collection', 'Moi, moche et méchant - Saga'],
  386382: ['Frozen Collection', 'La Reine des neiges - Saga'],
  77816: ['Kung Fu Panda Collection', 'Kung Fu Panda - Saga'],
  89137: ['How to Train Your Dragon Collection', 'Dragons - Saga'],
  185103: ['Hotel Transylvania Collection', 'Hôtel Transylvanie - Saga'],
  468222: ['The Incredibles Collection', 'Les Indestructibles - Saga'],
  528: ['The Terminator Collection', 'Terminator - Saga'],
  23616: ['Naruto Collection', 'Naruto - Saga'],
  23456: ['One Piece Collection', 'One Piece - Saga'],
  386410: ['Dragon Ball Collection', 'Dragon Ball - Saga'],
  383987: ['Attack on Titan Collection', "L'Attaque des Titans - Saga"],
  23497: ['Bleach Collection', 'Bleach - Saga'],
  661025: ['Pokémon: Advanced Generation Collection', 'Pokémon: Génération Avancée - Saga'],
  39199: ['Detective Conan Collection', 'Détective Conan - Saga'],
  96850: ['Neon Genesis Evangelion Collection', 'Evangelion - Saga'],
  210303: ['Rebuild of Evangelion Collection', 'Evangelion X.XX - Saga'],
  263101: ['Sailor Moon Collection', 'Sailor Moon - Saga'],
  1096766: ['Sailor Moon Memorial Collection', 'Sailor Moon Memorial Collection'],
  824215: ['Pretty Guardian Sailor Moon Eternal Collection', 'Bishoujo Senshi Sailor Moon Eternal Eternal : le film'],
  968880: ['Pretty Guardian Sailor Moon Cosmos the Movie Collection', '劇場版 美少女戦士セーラームーンCosmos コレクション'],
  109079: ['Saint Seiya Collection', 'Les Chevaliers du Zodiaque - Saga'],
  53154: ['Inuyasha Collection', 'Inuyasha - Saga'],
  420: ['The Chronicles of Narnia Collection', 'Le Monde de Narnia - Saga'],
  925022: ['The Chronicles of Narnia BBC Collection', 'The Chronicles of Narnia BBC Collection'],
};

type WorkSeed = [id: number, mediaType: SagaMediaType, title: string, year?: number, continuity?: string, evidence?: string];

/** Œuvres supplémentaires vérifiées une par une sur l’API TMDB (langue, genre, type, année, appartenance). */
const ANIME_WORK_ADDITIONS: Record<string, WorkSeed[]> = {
  'naruto': [
    [16907, 'movie', "Naruto the Movie: Ninja Clash in the Land of Snow", 2004, "univers Naruto/Boruto", "TMDB movie 16907 : animation japonaise vérifiée, collection 23616"],
    [20982, 'movie', "Naruto Shippuden the Movie", 2007, "univers Naruto/Boruto", "TMDB movie 20982 : animation japonaise vérifiée, collection 23616"],
    [17581, 'movie', "Naruto Shippuden the Movie: Bonds", 2008, "univers Naruto/Boruto", "TMDB movie 17581 : animation japonaise vérifiée, collection 23616"],
    [50723, 'movie', "Naruto Shippuden the Movie: The Lost Tower", 2010, "univers Naruto/Boruto", "TMDB movie 50723 : animation japonaise vérifiée, collection 23616"],
    [75624, 'movie', "Naruto Shippuden the Movie: Blood Prison", 2011, "univers Naruto/Boruto", "TMDB movie 75624 : animation japonaise vérifiée, collection 23616"],
    [118406, 'movie', "Road to Ninja: Naruto the Movie", 2012, "univers Naruto/Boruto", "TMDB movie 118406 : animation japonaise vérifiée, collection 23616"],
    [699249, 'movie', "Naruto OVA 6: The Cross Roads", 2009, "univers Naruto/Boruto (OVA)", "TMDB movie 699249 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'one-piece': [
    [19576, 'movie', "One Piece: The Movie", 2000, "univers One Piece", "TMDB movie 19576 : animation japonaise vérifiée, collection 23456"],
    [23446, 'movie', "One Piece: Clockwork Island Adventure", 2001, "univers One Piece", "TMDB movie 23446 : animation japonaise vérifiée, collection 23456"],
    [44725, 'movie', "One Piece: Chopper's Kingdom in the Strange Animal Island", 2002, "univers One Piece", "TMDB movie 44725 : animation japonaise vérifiée, collection 23456"],
    [44727, 'movie', "One Piece: Dead End Adventure", 2003, "univers One Piece", "TMDB movie 44727 : animation japonaise vérifiée, collection 23456"],
    [44728, 'movie', "One Piece: Curse of the Sacred Sword", 2004, "univers One Piece", "TMDB movie 44728 : animation japonaise vérifiée, collection 23456"],
    [44729, 'movie', "One Piece: Baron Omatsuri and the Secret Island", 2005, "univers One Piece", "TMDB movie 44729 : animation japonaise vérifiée, collection 23456"],
    [44730, 'movie', "One Piece: Giant Mecha Soldier of Karakuri Castle", 2006, "univers One Piece", "TMDB movie 44730 : animation japonaise vérifiée, collection 23456"],
    [25278, 'movie', "One Piece: The Desert Princess and the Pirates: Adventure in Alabasta", 2007, "univers One Piece", "TMDB movie 25278 : animation japonaise vérifiée, collection 23456"],
    [44731, 'movie', "One Piece: Episode of Chopper Plus: Bloom in the Winter, Miracle Cherry Blossom", 2008, "univers One Piece", "TMDB movie 44731 : animation japonaise vérifiée, collection 23456"],
    [41498, 'movie', "One Piece Film: Strong World", 2010, "univers One Piece", "TMDB movie 41498 : animation japonaise vérifiée, collection 23456"],
  ],
  'dragon-ball': [
    [61709, 'tv', "Dragon Ball Z Kai", 2009, "univers Dragon Ball", "TMDB tv 61709 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39144, 'movie', "Dragon Ball: Curse of the Blood Rubies", 1986, "univers Dragon Ball", "TMDB movie 39144 : animation japonaise vérifiée, collection 386410"],
    [39145, 'movie', "Dragon Ball: Sleeping Princess in Devil's Castle", 1987, "univers Dragon Ball", "TMDB movie 39145 : animation japonaise vérifiée, collection 386410"],
    [116776, 'movie', "Dragon Ball: Mystical Adventure", 1988, "univers Dragon Ball", "TMDB movie 116776 : animation japonaise vérifiée, collection 386410"],
    [39148, 'movie', "Dragon Ball: The Path to Power", 1996, "univers Dragon Ball", "TMDB movie 39148 : animation japonaise vérifiée, collection 386410"],
    [28609, 'movie', "Dragon Ball Z: Dead Zone", 1989, "univers Dragon Ball", "TMDB movie 28609 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39101, 'movie', "Dragon Ball Z: The Tree of Might", 1990, "univers Dragon Ball", "TMDB movie 39101 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39102, 'movie', "Dragon Ball Z: Lord Slug", 1991, "univers Dragon Ball", "TMDB movie 39102 : animation japonaise vérifiée et titre officiel de la franchise"],
    [24752, 'movie', "Dragon Ball Z: Cooler's Revenge", 1991, "univers Dragon Ball", "TMDB movie 24752 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39103, 'movie', "Dragon Ball Z: The Return of Cooler", 1992, "univers Dragon Ball", "TMDB movie 39103 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39104, 'movie', "Dragon Ball Z: Super Android 13!", 1992, "univers Dragon Ball", "TMDB movie 39104 : animation japonaise vérifiée et titre officiel de la franchise"],
    [34433, 'movie', "Dragon Ball Z: Broly - The Legendary Super Saiyan", 1993, "univers Dragon Ball", "TMDB movie 34433 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39105, 'movie', "Dragon Ball Z: Bojack Unbound", 1993, "univers Dragon Ball", "TMDB movie 39105 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39323, 'movie', "Dragon Ball Z: Bardock - The Father of Goku", 1990, "univers Dragon Ball", "TMDB movie 39323 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39324, 'movie', "Dragon Ball Z: The History of Trunks", 1993, "univers Dragon Ball", "TMDB movie 39324 : animation japonaise vérifiée et titre officiel de la franchise"],
    [44251, 'movie', "Dragon Ball Z: Broly - Second Coming", 1994, "univers Dragon Ball", "TMDB movie 44251 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39107, 'movie', "Dragon Ball Z: Fusion Reborn", 1995, "univers Dragon Ball", "TMDB movie 39107 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39108, 'movie', "Dragon Ball Z: Wrath of the Dragon", 1995, "univers Dragon Ball", "TMDB movie 39108 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'demon-slayer': [
    [1067282, 'movie', "Demon Slayer: Kimetsu no Yaiba -To the Swordsmith Village-", 2023, "univers Demon Slayer (film compilation)", "TMDB movie 1067282 : animation japonaise vérifiée et titre officiel de la franchise"],
    [1216221, 'movie', "Demon Slayer: Kimetsu no Yaiba -To the Hashira Training-", 2024, "univers Demon Slayer (film compilation)", "TMDB movie 1216221 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'attack-on-titan': [
    [63510, 'tv', "Attack on Titan: Junior High", 2015, "univers anime Attack on Titan (spin-off)", "TMDB tv 63510 : animation japonaise vérifiée et titre officiel de la franchise"],
    [224499, 'tv', "Attack on Titan: Chibi Theater", 2013, "univers anime Attack on Titan (spin-off)", "TMDB tv 224499 : animation japonaise vérifiée et titre officiel de la franchise"],
    [379088, 'movie', "Attack on Titan: Crimson Bow and Arrow", 2014, "univers anime Attack on Titan (film compilation)", "TMDB movie 379088 : animation japonaise vérifiée et titre officiel de la franchise"],
    [492999, 'movie', "Attack on Titan: The Roar of Awakening", 2018, "univers anime Attack on Titan (film compilation)", "TMDB movie 492999 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'jujutsu-kaisen': [
    [1539104, 'movie', "JUJUTSU KAISEN: Execution", 2025, "univers Jujutsu Kaisen (film compilation)", "TMDB movie 1539104 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'pokemon': [
    [12599, 'movie', "Pokémon the Movie 2000", 1999, "univers Pokémon", "TMDB movie 12599 : animation japonaise vérifiée et titre officiel de la franchise"],
    [10991, 'movie', "Pokémon 3: The Movie", 2000, "univers Pokémon", "TMDB movie 10991 : animation japonaise vérifiée et titre officiel de la franchise"],
    [12600, 'movie', "Pokémon 4Ever", 2001, "univers Pokémon", "TMDB movie 12600 : animation japonaise vérifiée et titre officiel de la franchise"],
    [33875, 'movie', "Pokémon Heroes", 2002, "univers Pokémon", "TMDB movie 33875 : animation japonaise vérifiée et titre officiel de la franchise"],
    [36218, 'movie', "Pokémon: Jirachi Wish Maker", 2003, "univers Pokémon", "TMDB movie 36218 : animation japonaise vérifiée et titre officiel de la franchise"],
    [34065, 'movie', "Pokémon: Destiny Deoxys", 2004, "univers Pokémon", "TMDB movie 34065 : animation japonaise vérifiée et titre officiel de la franchise"],
    [47292, 'movie', "Pokémon: Giratina and the Sky Warrior", 2008, "univers Pokémon", "TMDB movie 47292 : animation japonaise vérifiée et titre officiel de la franchise"],
    [50087, 'movie', "Pokémon: Zoroark - Master of Illusions", 2010, "univers Pokémon", "TMDB movie 50087 : animation japonaise vérifiée et titre officiel de la franchise"],
    [61295, 'tv', "Pokémon Origins", 2013, "univers Pokémon (special)", "TMDB tv 61295 : animation japonaise vérifiée et titre officiel de la franchise"],
    [436931, 'movie', "Pokémon the Movie: I Choose You!", 2017, "univers Pokémon", "TMDB movie 436931 : animation japonaise vérifiée et titre officiel de la franchise"],
    [494407, 'movie', "Pokémon the Movie: The Power of Us", 2018, "univers Pokémon", "TMDB movie 494407 : animation japonaise vérifiée et titre officiel de la franchise"],
    [662708, 'movie', "Pokémon the Movie: Secrets of the Jungle", 2020, "univers Pokémon", "TMDB movie 662708 : animation japonaise vérifiée et titre officiel de la franchise"],
    [220150, 'tv', "Pokémon Horizons", 2023, "univers Pokémon (série Horizons)", "TMDB tv 220150 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'detective-conan': [
    [21422, 'movie', "Detective Conan: The Time Bombed Skyscraper", 1997, "univers Détective Conan", "TMDB movie 21422 : animation japonaise vérifiée, collection 39199"],
    [21452, 'movie', "Case Closed: The Fourteenth Target", 1998, "univers Détective Conan", "TMDB movie 21452 : animation japonaise vérifiée, collection 39199"],
    [28808, 'movie', "Detective Conan: The Last Wizard of the Century", 1999, "univers Détective Conan", "TMDB movie 28808 : animation japonaise vérifiée, collection 39199"],
    [20677, 'movie', "Detective Conan: Captured in Her Eyes", 2000, "univers Détective Conan", "TMDB movie 20677 : animation japonaise vérifiée, collection 39199"],
    [32022, 'movie', "Case Closed: Countdown to Heaven", 2001, "univers Détective Conan", "TMDB movie 32022 : animation japonaise vérifiée, collection 39199"],
    [26662, 'movie', "Detective Conan: The Phantom of Baker Street", 2002, "univers Détective Conan", "TMDB movie 26662 : animation japonaise vérifiée, collection 39199"],
    [39202, 'movie', "Detective Conan: Crossroad in the Ancient Capital", 2003, "univers Détective Conan", "TMDB movie 39202 : animation japonaise vérifiée, collection 39199"],
    [39203, 'movie', "Detective Conan: Magician of the Silver Sky", 2004, "univers Détective Conan", "TMDB movie 39203 : animation japonaise vérifiée, collection 39199"],
    [39204, 'movie', "Detective Conan: Strategy Above the Depths", 2005, "univers Détective Conan", "TMDB movie 39204 : animation japonaise vérifiée, collection 39199"],
    [39205, 'movie', "Detective Conan: The Private Eyes' Requiem", 2006, "univers Détective Conan", "TMDB movie 39205 : animation japonaise vérifiée, collection 39199"],
    [39206, 'movie', "Detective Conan: Jolly Roger in the Deep Azure", 2007, "univers Détective Conan", "TMDB movie 39206 : animation japonaise vérifiée, collection 39199"],
    [39207, 'movie', "Detective Conan: Full Score of Fear", 2008, "univers Détective Conan", "TMDB movie 39207 : animation japonaise vérifiée, collection 39199"],
    [97375, 'movie', "Detective Conan: The Lost Ship in the Sky", 2010, "univers Détective Conan", "TMDB movie 97375 : animation japonaise vérifiée, collection 39199"],
    [77617, 'movie', "Detective Conan: Quarter of Silence", 2011, "univers Détective Conan", "TMDB movie 77617 : animation japonaise vérifiée, collection 39199"],
    [122583, 'movie', "Detective Conan: The Eleventh Striker", 2012, "univers Détective Conan", "TMDB movie 122583 : animation japonaise vérifiée, collection 39199"],
    [228805, 'movie', "Detective Conan: Private Eye in the Distant Sea", 2013, "univers Détective Conan", "TMDB movie 228805 : animation japonaise vérifiée, collection 39199"],
    [257512, 'movie', "Detective Conan: Dimensional Sniper", 2014, "univers Détective Conan", "TMDB movie 257512 : animation japonaise vérifiée, collection 39199"],
    [316873, 'movie', "Detective Conan: Sunflowers of Inferno", 2015, "univers Détective Conan", "TMDB movie 316873 : animation japonaise vérifiée, collection 39199"],
    [438058, 'movie', "Case Closed: The Crimson Love Letter", 2017, "univers Détective Conan", "TMDB movie 438058 : animation japonaise vérifiée, collection 39199"],
    [493006, 'movie', "Case Closed: Zero the Enforcer", 2018, "univers Détective Conan", "TMDB movie 493006 : animation japonaise vérifiée, collection 39199"],
    [903939, 'movie', "Detective Conan: The Bride of Halloween", 2022, "univers Détective Conan", "TMDB movie 903939 : animation japonaise vérifiée, collection 39199"],
    [1047041, 'movie', "Detective Conan: Black Iron Submarine", 2023, "univers Détective Conan", "TMDB movie 1047041 : animation japonaise vérifiée, collection 39199"],
    [1209217, 'movie', "Detective Conan: The Million-Dollar Pentagram", 2024, "univers Détective Conan", "TMDB movie 1209217 : animation japonaise vérifiée, collection 39199"],
    [1396965, 'movie', "Detective Conan: One-Eyed Flashback", 2025, "univers Détective Conan", "TMDB movie 1396965 : animation japonaise vérifiée, collection 39199"],
    [1545621, 'movie', "Detective Conan: Fallen Angel of the Highway", 2026, "univers Détective Conan", "TMDB movie 1545621 : animation japonaise vérifiée, collection 39199"],
    [573364, 'movie', "Detective Conan: Episode One - The Great Detective Turned Small", 2017, "univers Détective Conan (special TV)", "TMDB movie 573364 : animation japonaise vérifiée et titre officiel de la franchise"],
    [769922, 'movie', "Detective Conan: The Scarlet School Trip", 2019, "univers Détective Conan (special TV)", "TMDB movie 769922 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'digimon': [
    [9302, 'tv', "Digimon Tamers", 2001, "univers Digimon", "TMDB tv 9302 : animation japonaise vérifiée et titre officiel de la franchise"],
    [8991, 'tv', "Digimon Frontier", 2002, "univers Digimon", "TMDB tv 8991 : animation japonaise vérifiée et titre officiel de la franchise"],
    [39980, 'tv', "Digimon Data Squad", 2006, "univers Digimon", "TMDB tv 39980 : animation japonaise vérifiée et titre officiel de la franchise"],
    [37851, 'tv', "Digimon Fusion", 2010, "univers Digimon", "TMDB tv 37851 : animation japonaise vérifiée et titre officiel de la franchise"],
    [68099, 'tv', "Digimon Universe: App Monsters", 2016, "univers Digimon", "TMDB tv 68099 : animation japonaise vérifiée et titre officiel de la franchise"],
    [134843, 'tv', "Digimon Ghost Game", 2021, "univers Digimon", "TMDB tv 134843 : animation japonaise vérifiée et titre officiel de la franchise"],
    [357400, 'movie', "Digimon Adventure tri. Part 1: Reunion", 2015, "Digimon Adventure tri.", "TMDB movie 357400 : animation japonaise vérifiée, collection 357402"],
    [372752, 'movie', "Digimon Adventure tri. Part 2: Determination", 2016, "Digimon Adventure tri.", "TMDB movie 372752 : animation japonaise vérifiée, collection 357402"],
    [378106, 'movie', "Digimon Adventure tri. Part 3: Confession", 2016, "Digimon Adventure tri.", "TMDB movie 378106 : animation japonaise vérifiée, collection 357402"],
    [422347, 'movie', "Digimon Adventure tri. Part 4: Loss", 2017, "Digimon Adventure tri.", "TMDB movie 422347 : animation japonaise vérifiée, collection 357402"],
    [461758, 'movie', "Digimon Adventure tri. Part 5: Coexistence", 2017, "Digimon Adventure tri.", "TMDB movie 461758 : animation japonaise vérifiée, collection 357402"],
    [481760, 'movie', "Digimon Adventure tri. Part 6: Future", 2018, "Digimon Adventure tri.", "TMDB movie 481760 : animation japonaise vérifiée, collection 357402"],
    [571265, 'movie', "Digimon Adventure: Last Evolution Kizuna", 2020, "univers Digimon", "TMDB movie 571265 : animation japonaise vérifiée et titre officiel de la franchise"],
    [872976, 'movie', "Digimon Adventure 02: The Beginning", 2023, "univers Digimon", "TMDB movie 872976 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'sword-art-online': [
    [78204, 'tv', "Sword Art Online Alternative: Gun Gale Online", 2018, "univers Sword Art Online (spin-off)", "TMDB tv 78204 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'evangelion': [
    [21832, 'movie', "Neon Genesis Evangelion: Death and Rebirth", 1997, "continuité série originale", "TMDB movie 21832 : animation japonaise vérifiée, collection 96850"],
    [99639, 'tv', "Petit Eva: Evangelion@School", 2007, "Evangelion (spin-off chibi)", "TMDB tv 99639 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'fate': [
    [37858, 'tv', "Fate/stay night", 2006, "univers Fate (séries vérifiées)", "TMDB tv 37858 : animation japonaise vérifiée et titre officiel de la franchise"],
    [46304, 'movie', "Fate/stay night: Unlimited Blade Works", 2010, "univers Fate (séries vérifiées)", "TMDB movie 46304 : animation japonaise vérifiée et titre officiel de la franchise"],
    [90677, 'tv', "Fate/Grand Order Absolute Demonic Front: Babylonia", 2019, "univers Fate (Fate/Grand Order)", "TMDB tv 90677 : animation japonaise vérifiée et titre officiel de la franchise"],
    [637202, 'movie', "Fate/Grand Order the Movie: Divine Realm of the Round Table: Camelot 1 Wandering; Agateram", 2020, "univers Fate (Fate/Grand Order)", "TMDB movie 637202 : animation japonaise vérifiée et titre officiel de la franchise"],
    [637462, 'movie', "Fate/Grand Order the Movie: Divine Realm of the Round Table: Camelot 2 Paladin; Agateram", 2021, "univers Fate (Fate/Grand Order)", "TMDB movie 637462 : animation japonaise vérifiée et titre officiel de la franchise"],
    [829920, 'movie', "Fate/Grand Order Final Singularity – Grand Temple of Time: Solomon", 2021, "univers Fate (Fate/Grand Order)", "TMDB movie 829920 : animation japonaise vérifiée et titre officiel de la franchise"],
    [76123, 'tv', "Fate/Extra Last Encore", 2018, "univers Fate (spin-off)", "TMDB tv 76123 : animation japonaise vérifiée et titre officiel de la franchise"],
    [63576, 'tv', "Fate/kaleid liner Prisma Illya", 2013, "univers Fate (spin-off)", "TMDB tv 63576 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'sailor-moon': [
    [37100, 'movie', "Sailor Moon R: The Movie - The Promise of the Rose", 1993, "univers Sailor Moon", "TMDB movie 37100 : animation japonaise vérifiée, collection 263101"],
    [30575, 'movie', "Sailor Moon S the Movie: Hearts in Ice", 1994, "univers Sailor Moon", "TMDB movie 30575 : animation japonaise vérifiée, collection 263101"],
    [28460, 'movie', "Sailor Moon SuperS: The Movie - Black Dream Hole", 1995, "univers Sailor Moon", "TMDB movie 28460 : animation japonaise vérifiée, collection 263101"],
    [784500, 'movie', "Pretty Guardian Sailor Moon Eternal the Movie Part 2", 2021, "univers Sailor Moon", "TMDB movie 784500 : animation japonaise vérifiée, collection 824215"],
    [968870, 'movie', "Pretty Guardian Sailor Moon Cosmos the Movie Part 2", 2023, "univers Sailor Moon", "TMDB movie 968870 : animation japonaise vérifiée, collection 968880"],
  ],
  'saint-seiya': [
    [83090, 'movie', "Saint Seiya: Evil Goddess Eris", 1987, "univers Saint Seiya", "TMDB movie 83090 : animation japonaise vérifiée, collection 109079"],
    [83091, 'movie', "Saint Seiya: The Heated Battle of the Gods", 1988, "univers Saint Seiya", "TMDB movie 83091 : animation japonaise vérifiée, collection 109079"],
    [66105, 'movie', "Saint Seiya: Legend of Crimson Youth", 1988, "univers Saint Seiya", "TMDB movie 66105 : animation japonaise vérifiée, collection 109079"],
    [83088, 'movie', "Saint Seiya: Warriors of the Final Holy Battle", 1989, "univers Saint Seiya", "TMDB movie 83088 : animation japonaise vérifiée, collection 109079"],
    [61389, 'tv', "Saint Seiya: The Lost Canvas", 2009, "univers Saint Seiya (prequel)", "TMDB tv 61389 : animation japonaise vérifiée et titre officiel de la franchise"],
    [44317, 'tv', "Saint Seiya Omega", 2012, "univers Saint Seiya (suite)", "TMDB tv 44317 : animation japonaise vérifiée et titre officiel de la franchise"],
    [287590, 'movie', "Saint Seiya: Legend of Sanctuary", 2014, "univers Saint Seiya", "TMDB movie 287590 : animation japonaise vérifiée, collection 109079"],
    [62428, 'tv', "Saint Seiya: Soul of Gold", 2015, "univers Saint Seiya (spin-off)", "TMDB tv 62428 : animation japonaise vérifiée et titre officiel de la franchise"],
    [78122, 'tv', "Saint Seiya: Saintia Sho", 2018, "univers Saint Seiya (spin-off)", "TMDB tv 78122 : animation japonaise vérifiée et titre officiel de la franchise"],
    [50253, 'movie', "Saint Seiya Heaven Chapter: Overture", 2004, "univers Saint Seiya", "TMDB movie 50253 : animation japonaise vérifiée, collection 109079"],
  ],
  'jojos-bizarre-adventure': [
    [118443, 'tv', "Thus Spoke Kishibe Rohan", 2017, "univers JoJo (spin-off)", "TMDB tv 118443 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'fullmetal-alchemist': [
    [80518, 'movie', "Fullmetal Alchemist: The Sacred Star of Milos", 2011, "Fullmetal Alchemist (Brotherhood)", "TMDB movie 80518 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'inuyasha': [
    [34295, 'movie', "Inuyasha the Movie 3: Swords of an Honorable Ruler", 2003, "univers Inuyasha", "TMDB movie 34295 : animation japonaise vérifiée, collection 53154"],
    [34297, 'movie', "Inuyasha the Movie 4: Fire on the Mystic Island", 2004, "univers Inuyasha", "TMDB movie 34297 : animation japonaise vérifiée, collection 53154"],
  ],
  'black-clover': [
    [97067, 'tv', "Squishy! Black Clover", 2019, "univers Black Clover (spin-off)", "TMDB tv 97067 : animation japonaise vérifiée et titre officiel de la franchise"],
    [1828693, 'movie', "Black Clover: Spade Kingdom Raid Arc", 2026, "univers Black Clover (film compilation)", "TMDB movie 1828693 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
  'the-seven-deadly-sins': [
    [989937, 'movie', "The Seven Deadly Sins: Grudge of Edinburgh Part 1", 2022, "univers Seven Deadly Sins (film)", "TMDB movie 989937 : animation japonaise vérifiée et titre officiel de la franchise"],
    [218843, 'tv', "The Seven Deadly Sins: Four Knights of the Apocalypse", 2023, "univers Seven Deadly Sins (suite)", "TMDB tv 218843 : animation japonaise vérifiée et titre officiel de la franchise"],
    [843241, 'movie', "The Seven Deadly Sins: Cursed by Light", 2021, "univers Seven Deadly Sins (film)", "TMDB movie 843241 : animation japonaise vérifiée et titre officiel de la franchise"],
  ],
};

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
  collectionNames: [...new Set([
    ...(seed.collectionNames || []),
    ...(seed.collectionIds || []).flatMap((id) => CURATED_COLLECTION_NAMES[id] || []),
  ])],
  members: [...(seed.works || []), ...(ANIME_WORK_ADDITIONS[seed.slug] || [])]
    .map(([id, mediaType, title, year, continuity, evidence]) => ({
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
    allowedMediaTypes: ['movie', 'tv'],
    works: [
      [11, 'movie', 'Star Wars', 1977],
      [1891, 'movie', 'The Empire Strikes Back', 1980],
      [1892, 'movie', 'Return of the Jedi', 1983],
      [1893, 'movie', 'Star Wars: Episode I - The Phantom Menace', 1999],
      [1894, 'movie', 'Star Wars: Episode II - Attack of the Clones', 2002],
      [1895, 'movie', 'Star Wars: Episode III - Revenge of the Sith', 2005],
      [140607, 'movie', 'Star Wars: The Force Awakens', 2015],
      [181808, 'movie', 'Star Wars: The Last Jedi', 2017],
      [181812, 'movie', 'Star Wars: The Rise of Skywalker', 2019],
      [330459, 'movie', 'Rogue One: A Star Wars Story', 2016, 'Star Wars canon (anthologie)', 'TMDB film 330459 : A Star Wars Story vérifié'],
      [348350, 'movie', 'Solo: A Star Wars Story', 2018, 'Star Wars canon (anthologie)', 'TMDB film 348350 : A Star Wars Story vérifié'],
      [12180, 'movie', 'Star Wars: The Clone Wars', 2008, 'Star Wars canon (animation)', 'TMDB film 12180 : film d’animation canonique vérifié'],
      [74849, 'movie', 'Star Wars Holiday Special', 1978, 'Star Wars hors canon', 'TMDB film 74849 : special télévisé vérifié'],
      [1884, 'movie', 'Caravan of Courage: An Ewok Adventure', 1984, 'Star Wars hors canon', 'TMDB film 1884 : téléfilm Ewok vérifié'],
      [10372, 'movie', 'Ewoks: The Battle for Endor', 1985, 'Star Wars hors canon', 'TMDB film 10372 : téléfilm Ewok vérifié'],
      [1228710, 'movie', 'The Mandalorian and Grogu', 2026, 'Star Wars canon (live-action)', 'TMDB film 1228710 : suite de The Mandalorian vérifiée'],
      [82856, 'tv', 'The Mandalorian', 2019, 'Star Wars canon (live-action)', 'TMDB série 82856 : série live-action Star Wars vérifiée'],
      [115036, 'tv', 'The Book of Boba Fett', 2021, 'Star Wars canon (live-action)', 'TMDB série 115036 : série live-action Star Wars vérifiée'],
      [92830, 'tv', 'Obi-Wan Kenobi', 2022, 'Star Wars canon (live-action)', 'TMDB série 92830 : série live-action Star Wars vérifiée'],
      [83867, 'tv', 'Andor', 2022, 'Star Wars canon (live-action)', 'TMDB série 83867 : série live-action Star Wars vérifiée'],
      [114461, 'tv', 'Star Wars: Ahsoka', 2023, 'Star Wars canon (live-action)', 'TMDB série 114461 : série live-action Star Wars vérifiée'],
      [114479, 'tv', 'Star Wars: The Acolyte', 2024, 'Star Wars canon (live-action)', 'TMDB série 114479 : série live-action Star Wars vérifiée'],
      [202879, 'tv', 'Star Wars: Skeleton Crew', 2024, 'Star Wars canon (live-action)', 'TMDB série 202879 : série live-action Star Wars vérifiée'],
    ],
    evidence: 'TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques', source: collectionUrl(10, 'star-wars-collection'),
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
      [338952, 'movie', 'Fantastic Beasts: The Crimes of Grindelwald', 2018],
      [338953, 'movie', 'Fantastic Beasts: The Secrets of Dumbledore', 2022],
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
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [557, 'movie', 'Spider-Man', 2002, 'Spider-Man (continuité Raimi)'],
      [558, 'movie', 'Spider-Man 2', 2004, 'Spider-Man (continuité Raimi)'],
      [559, 'movie', 'Spider-Man 3', 2007, 'Spider-Man (continuité Raimi)'],
      [1930, 'movie', 'The Amazing Spider-Man', 2012, 'Spider-Man (continuité Webb)'],
      [102382, 'movie', 'The Amazing Spider-Man 2', 2014, 'Spider-Man (continuité Webb)'],
      [315635, 'movie', 'Spider-Man: Homecoming', 2017, 'Spider-Man (continuité MCU)'],
      [429617, 'movie', 'Spider-Man: Far From Home', 2019, 'Spider-Man (continuité MCU)'],
      [634649, 'movie', 'Spider-Man: No Way Home', 2021, 'Spider-Man (continuité MCU)'],
      [969681, 'movie', 'Spider-Man: Brand New Day', 2026, 'Spider-Man (continuité MCU)'],
      [324857, 'movie', 'Spider-Man: Into the Spider-Verse', 2018, 'Spider-Verse (animation)', 'TMDB film 324857 : film d’animation Spider-Verse vérifié'],
      [569094, 'movie', 'Spider-Man: Across the Spider-Verse', 2023, 'Spider-Verse (animation)', 'TMDB film 569094 : suite animée vérifiée'],
      [888, 'tv', 'Spider-Man', 1994, 'Spider-Man (animation 1994)', 'TMDB série 888 : série animée Spider-Man vérifiée'],
      [1664, 'tv', 'Spider-Man: The New Animated Series', 2003, 'Spider-Man (animation 2003)', 'TMDB série 1664 : série animée distincte vérifiée'],
    ],
    evidence: 'TMDB collections officielles 556, 125574, 531241 et fiches vérifiées', source: collectionUrl(556, 'spider-man-collection'),
    continuity: 'franchises Spider-Man au cinéma (groupes distincts)', category: 'superheroes',
    studios: ['Marvel', 'Sony Pictures'], featured: true,
  }),
  define({
    slug: 'marvel-cinematic-universe', name: 'Marvel Cinematic Universe',
    description: 'Les films réunis dans les collections officielles du MCU.',
    collectionIds: [86311, 131292, 131296, 131295],
    collectionNames: ['The Avengers Collection', 'Iron Man Collection', 'Thor Collection', 'Captain America Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    exclusions: [{ id: 129, media_type: 'movie', reason: 'crossover Alien/Predator, sans rapport avec le MCU' }],
    works: [
      [1726, 'movie', 'Iron Man', 2008], [1724, 'movie', 'The Incredible Hulk', 2008],
      [10138, 'movie', 'Iron Man 2', 2010], [1771, 'movie', 'Captain America: The First Avenger', 2011],
      [10195, 'movie', 'Thor', 2011], [24428, 'movie', 'The Avengers', 2012],
      [68721, 'movie', 'Iron Man 3', 2013], [76338, 'movie', 'Thor: The Dark World', 2013],
      [100402, 'movie', 'Captain America: The Winter Soldier', 2014],
      [118340, 'movie', 'Guardians of the Galaxy', 2014],
      [102899, 'movie', 'Ant-Man', 2015], [99861, 'movie', 'Avengers: Age of Ultron', 2015],
      [284052, 'movie', 'Doctor Strange', 2016], [271110, 'movie', 'Captain America: Civil War', 2016],
      [283995, 'movie', 'Guardians of the Galaxy Vol. 2', 2017], [284053, 'movie', 'Thor: Ragnarok', 2017],
      [299536, 'movie', 'Avengers: Infinity War', 2018], [284054, 'movie', 'Black Panther', 2018],
      [363088, 'movie', 'Ant-Man and the Wasp', 2018],
      [299534, 'movie', 'Avengers: Endgame', 2019], [299537, 'movie', 'Captain Marvel', 2019],
      [497698, 'movie', 'Black Widow', 2021], [453395, 'movie', 'Doctor Strange in the Multiverse of Madness', 2022],
      [505642, 'movie', 'Black Panther: Wakanda Forever', 2022], [609681, 'movie', 'The Marvels', 2023],
      [447365, 'movie', 'Guardians of the Galaxy Vol. 3', 2023],
      [640146, 'movie', 'Ant-Man and the Wasp: Quantumania', 2023],
      [566525, 'movie', 'Shang-Chi and the Legend of the Ten Rings', 2021],
      [524434, 'movie', 'Eternals', 2021], [616037, 'movie', 'Thor: Love and Thunder', 2022],
      [822119, 'movie', 'Captain America: Brave New World', 2025],
      [1003596, 'movie', 'Avengers : Doomsday', 2026, 'MCU (phase 6)', 'TMDB film 1003596 : collection Avengers officielle, sortie 2026-12-16'],
      [1003598, 'movie', 'Avengers: Secret Wars', 2027, 'MCU (phase 6)', 'TMDB film 1003598 : collection Avengers officielle, sortie 2027-12-15'],
      [85271, 'tv', 'WandaVision', 2021, 'MCU (série live-action)', 'TMDB série 85271 : série MCU vérifiée'],
      [88396, 'tv', 'The Falcon and the Winter Soldier', 2021, 'MCU (série live-action)', 'TMDB série 88396 : série MCU vérifiée'],
      [84958, 'tv', 'Loki', 2021, 'MCU (série live-action)', 'TMDB série 84958 : série MCU vérifiée'],
      [91363, 'tv', 'What If...?', 2021, 'MCU (animation)', 'TMDB série 91363 : série animée MCU vérifiée'],
      [88329, 'tv', 'Hawkeye', 2021, 'MCU (série live-action)', 'TMDB série 88329 : série MCU vérifiée'],
      [92749, 'tv', 'Moon Knight', 2022, 'MCU (série live-action)', 'TMDB série 92749 : série MCU vérifiée'],
      [92782, 'tv', 'Ms. Marvel', 2022, 'MCU (série live-action)', 'TMDB série 92782 : série MCU vérifiée'],
      [92783, 'tv', 'She-Hulk: Attorney at Law', 2022, 'MCU (série live-action)', 'TMDB série 92783 : série MCU vérifiée'],
      [122226, 'tv', 'Echo', 2024, 'MCU (série live-action)', 'TMDB série 122226 : série MCU vérifiée'],
      [138501, 'tv', 'Agatha All Along', 2024, 'MCU (série live-action)', 'TMDB série 138501 : série MCU vérifiée'],
      [138503, 'tv', 'Votre fidèle serviteur Spider-Man', 2025, 'MCU (animation)', 'TMDB série 138503 : animation MCU vérifiée'],
      [202555, 'tv', 'Daredevil : Born Again', 2025, 'MCU (série live-action)', 'TMDB série 202555 : série MCU vérifiée'],
      [114471, 'tv', 'Ironheart', 2025, 'MCU (série live-action)', 'TMDB série 114471 : série MCU vérifiée'],
      [213375, 'tv', 'VisionQuest', 2026, 'MCU (série live-action)', 'TMDB série 213375 : série MCU vérifiée'],
    ],
    evidence: 'TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées', source: collectionUrl(86311, 'the-avengers-collection'),
    continuity: 'Marvel Cinematic Universe', category: 'superheroes',
    studios: ['Marvel Studios', 'Disney'], featured: true,
  }),
  define({
    slug: 'x-men', name: 'X-Men',
    description: 'Les mutants des collections officielles X-Men.',
    collectionIds: [748], collectionNames: ['X-Men Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [36657, 'movie', 'X-Men', 2000], [36658, 'movie', 'X-Men 2', 2003],
      [36668, 'movie', 'X-Men: The Last Stand', 2006], [2080, 'movie', 'X-Men Origins: Wolverine', 2009],
      [49538, 'movie', 'X-Men: First Class', 2011], [76170, 'movie', 'The Wolverine', 2013],
      [127585, 'movie', 'X-Men: Days of Future Past', 2014],
      [246655, 'movie', 'X-Men: Apocalypse', 2016], [293660, 'movie', 'Deadpool', 2016],
      [263115, 'movie', 'Logan', 2017], [383498, 'movie', 'Deadpool 2', 2018],
      [320288, 'movie', 'X-Men: Dark Phoenix', 2019], [340102, 'movie', 'The New Mutants', 2020],
      [533535, 'movie', 'Deadpool & Wolverine', 2024],
      [4574, 'tv', 'X-Men', 1992, 'X-Men (animation 1992)', 'TMDB série 4574 : série animée vérifiée'],
      [668, 'tv', 'X-Men: Evolution', 2000, 'X-Men (animation 2000)', 'TMDB série 668 : série animée vérifiée'],
      [69629, 'tv', 'The Gifted', 2017, 'X-Men (télévision, continuité distincte)', 'TMDB série 69629 : série X-Men vérifiée'],
    ],
    evidence: 'TMDB collection officielle 748 et fiches vérifiées', source: collectionUrl(748, 'x-men-collection'),
    continuity: 'franchise cinématographique X-Men', category: 'superheroes',
    studios: ['Marvel', '20th Century Studios'],
  }),
  define({
    slug: 'batman', name: 'Batman',
    description: 'Les films Batman de chaque collection officielle, sans y mêler Superman.',
    collectionIds: [120794, 263, 948485],
    collectionNames: ['Batman Collection', 'The Dark Knight Collection', 'The Batman Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    excludedTitles: ['The Sandman'], trustCollectionParts: true,
    exclusions: [
      { id: 475557, media_type: 'movie', reason: 'Joker : récit autonome DC, sans continuité Batman vérifiable' },
      { id: 889737, media_type: 'movie', reason: 'Joker: Folie à Deux : suite autonome, sans continuité Batman vérifiable' },
    ],
    works: [
      [268, 'movie', 'Batman', 1989], [364, 'movie', 'Batman Returns', 1992],
      [414, 'movie', 'Batman Forever', 1995], [415, 'movie', 'Batman & Robin', 1997],
      [272, 'movie', 'Batman Begins', 2005], [155, 'movie', 'The Dark Knight', 2008],
      [49026, 'movie', 'The Dark Knight Rises', 2012],
      [209112, 'movie', 'Batman v Superman: Dawn of Justice', 2016, 'DCEU (cross-list Batman/Superman)', 'TMDB film 209112 : film Batman vérifié'],
      [414906, 'movie', 'The Batman', 2022],
      [806704, 'movie', 'The Batman : PART II', 2028, 'The Batman (continuité Matt Reeves)', 'TMDB film 806704 : collection The Batman officielle, sortie 2028-02-17'],
      [2098, 'tv', 'Batman: The Animated Series', 1992, 'DC Animated Universe', 'TMDB série 2098 : série animée Batman vérifiée'],
      [2022, 'tv', 'The Batman', 2004, 'Batman (animation 2004)', 'TMDB série 2022 : série animée vérifiée'],
      [60708, 'tv', 'Gotham', 2014, 'Batman (préquel télévisé)', 'TMDB série 60708 : série préquel Batman vérifiée'],
      [194764, 'tv', 'The Penguin', 2024, 'The Batman (continuité télévisée)', 'TMDB série 194764 : suite de The Batman vérifiée'],
    ],
    evidence: 'TMDB collections officielles 120794, 263, 948485 et fiches vérifiées', source: collectionUrl(120794, 'batman-collection'),
    continuity: 'franchise Batman au cinéma (incarnations séparées)', category: 'superheroes',
    studios: ['DC', 'Warner Bros.'],
  }),
  define({
    slug: 'superman', name: 'Superman',
    description: 'Les films de la collection officielle Superman.',
    collectionIds: [8537], collectionNames: ['Superman Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [1924, 'movie', 'Superman', 1978], [8536, 'movie', 'Superman II', 1980],
      [9531, 'movie', 'Superman III', 1983], [11411, 'movie', 'Superman IV: The Quest for Peace', 1987],
      [1452, 'movie', 'Superman Returns', 2006, 'Superman (continuité post-Reeve)', 'TMDB film 1452 : suite vérifiée'],
      [49521, 'movie', 'Man of Steel', 2013, 'DCEU', 'TMDB film 49521 : reboot Superman vérifié'],
      [209112, 'movie', 'Batman v Superman: Dawn of Justice', 2016, 'DCEU (cross-list Batman/Superman)', 'TMDB film 209112 : film Superman vérifié'],
      [1061474, 'movie', 'Superman', 2025, 'DCU', 'TMDB film 1061474 : film DCU vérifié'],
      [4604, 'tv', 'Smallville', 2001, 'Smallville (continuité distincte)', 'TMDB série 4604 : série Superman vérifiée'],
      [4303, 'tv', 'Superman: The Animated Series', 1996, 'DC Animated Universe', 'TMDB série 4303 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 8537 et fiches vérifiées', source: collectionUrl(8537, 'superman-collection'),
    continuity: 'franchise Superman au cinéma', category: 'superheroes',
    studios: ['DC', 'Warner Bros.'],
  }),
  define({
    slug: 'justice-league', name: 'Justice League',
    description: 'Les films et séries réunis autour de la Ligue des justiciers.',
    allowedMediaTypes: ['movie', 'tv'],
    works: [
      [141052, 'movie', 'Justice League', 2017, 'DCEU', 'TMDB film 141052 : film Justice League vérifié'],
      [791373, 'movie', "Zack Snyder's Justice League", 2021, 'DCEU (montage alternatif)', 'TMDB film 791373 : montage officiel vérifié'],
      [408220, 'movie', 'Justice League Dark', 2017, 'DC Animated Movie Universe', 'TMDB film 408220 : film animé vérifié'],
      [618344, 'movie', 'Justice League Dark: Apokolips War', 2020, 'DC Animated Movie Universe', 'TMDB film 618344 : film animé vérifié'],
      [1618, 'tv', 'Justice League', 2001, 'DC Animated Universe', 'TMDB série 1618 : série animée vérifiée'],
      [84200, 'tv', 'Justice League Unlimited', 2004, 'DC Animated Universe', 'TMDB série 84200 : suite animée vérifiée'],
    ],
    related: [
      { slug: 'batman', reason: 'Batman membre de la Ligue, crossovers vérifiés' },
      { slug: 'superman', reason: 'Superman membre de la Ligue, crossovers vérifiés' },
    ],
    evidence: 'TMDB films et séries vérifiés ; la collection 468552 est une collection Wonder Woman et n’est pas utilisée ici',
    source: workUrl('movie', 141052),
    continuity: 'Justice League (DCEU et DC Animated Universe)', category: 'superheroes',
    studios: ['DC', 'Warner Bros.'],
  }),
  define({
    slug: 'middle-earth', name: 'Terre du Milieu',
    description: 'Le Seigneur des anneaux et Le Hobbit réunis dans un même univers.',
    collectionIds: [119, 121938], collectionNames: ['The Lord of the Rings Collection', 'The Hobbit Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [120, 'movie', 'The Lord of the Rings: The Fellowship of the Ring', 2001],
      [121, 'movie', 'The Lord of the Rings: The Two Towers', 2002],
      [122, 'movie', 'The Lord of the Rings: The Return of the King', 2003],
      [49051, 'movie', 'The Hobbit: An Unexpected Journey', 2012],
      [57158, 'movie', 'The Hobbit: The Desolation of Smaug', 2013],
      [122917, 'movie', 'The Hobbit: The Battle of the Five Armies', 2014],
      [84773, 'tv', 'The Lord of the Rings: The Rings of Power', 2022, 'Terre du Milieu (préquel télévisé)', 'TMDB série 84773 : série vérifiée'],
    ],
    evidence: 'TMDB collections officielles 119 et 121938, série 84773 vérifiée', source: collectionUrl(119, 'the-lord-of-the-rings-collection'),
    continuity: 'Terre du Milieu (adaptations cinématographiques)', category: 'fantasy',
    studios: ['Warner Bros.', 'New Line Cinema'], featured: true,
  }),
  define({
    slug: 'mission-impossible', name: 'Mission: Impossible',
    description: 'Les missions d’Ethan Hunt dans la collection officielle.',
    collectionIds: [87359], collectionNames: ['Mission: Impossible Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [954, 'movie', 'Mission: Impossible', 1996], [955, 'movie', 'Mission: Impossible II', 2000],
      [956, 'movie', 'Mission: Impossible III', 2006],
      [56292, 'movie', 'Mission: Impossible - Ghost Protocol', 2011],
      [177677, 'movie', 'Mission: Impossible - Rogue Nation', 2015],
      [353081, 'movie', 'Mission: Impossible - Fallout', 2018],
      [575264, 'movie', 'Mission: Impossible - Dead Reckoning Part One', 2023],
      [575265, 'movie', 'Mission: Impossible - The Final Reckoning', 2025],
      [4357, 'tv', 'Mission: Impossible', 1966, 'Mission: Impossible (série originelle)', 'TMDB série 4357 : série d’origine vérifiée'],
    ],
    evidence: 'TMDB collection officielle 87359 et série 4357 vérifiée', source: collectionUrl(87359, 'mission-impossible-collection'),
    continuity: 'franchise Mission: Impossible', category: 'action', studios: ['Paramount Pictures'],
  }),
  define({
    slug: 'jurassic-world', name: 'Jurassic Park & World',
    description: 'Les aventures au cœur des parcs peuplés de dinosaures.',
    collectionIds: [328], collectionNames: ['Jurassic Park Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [329, 'movie', 'Jurassic Park', 1993], [330, 'movie', 'The Lost World: Jurassic Park', 1997],
      [331, 'movie', 'Jurassic Park III', 2001], [135397, 'movie', 'Jurassic World', 2015],
      [351286, 'movie', 'Jurassic World: Fallen Kingdom', 2018],
      [507086, 'movie', 'Jurassic World Dominion', 2022],
      [1234821, 'movie', 'Jurassic World Rebirth', 2025],
      [93741, 'tv', 'Jurassic World Camp Cretaceous', 2020, 'Jurassic World (animation)', 'TMDB série 93741 : série animée vérifiée'],
      [237512, 'tv', 'Jurassic World: Chaos Theory', 2024, 'Jurassic World (animation)', 'TMDB série 237512 : suite animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 328 et séries 93741, 237512 vérifiées', source: collectionUrl(328, 'jurassic-park-collection'),
    continuity: 'Jurassic Park / Jurassic World', category: 'adventure', studios: ['Universal Pictures'],
  }),
  define({
    slug: 'alien', name: 'Alien',
    description: 'La saga du Xénomorphe, sans fusion automatique avec Predator.',
    collectionIds: [8091], collectionNames: ['Alien Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    works: [
      [348, 'movie', 'Alien', 1979], [679, 'movie', 'Aliens', 1986],
      [8077, 'movie', 'Alien³', 1992], [8078, 'movie', 'Alien Resurrection', 1997],
      [70981, 'movie', 'Prometheus', 2012, 'Alien (continuité préquel)', 'TMDB film 70981 : préquel Alien vérifié'],
      [126889, 'movie', 'Alien: Covenant', 2017, 'Alien (continuité préquel)', 'TMDB film 126889 : suite de Prometheus vérifiée'],
      [945961, 'movie', 'Alien: Romulus', 2024],
      [157239, 'tv', 'Alien: Earth', 2025, 'Alien (continuité télévision)', 'TMDB série 157239 : série Alien vérifiée'],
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
      [106, 'movie', 'Predator', 1987], [169, 'movie', 'Predator 2', 1990],
      [34851, 'movie', 'Predators', 2010], [346910, 'movie', 'The Predator', 2018],
      [766507, 'movie', 'Prey', 2022],
      [1376434, 'movie', 'Predator: Killer of Killers', 2025, 'Predator (continuité animation)', 'TMDB film 1376434 : film d’animation Predator vérifié'],
      [1242898, 'movie', 'Predator: Badlands', 2025],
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
    collectionIds: [8650], collectionNames: ['Transformers Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [1858, 'movie', 'Transformers', 2007], [8373, 'movie', 'Transformers: Revenge of the Fallen', 2009],
      [38356, 'movie', 'Transformers: Dark of the Moon', 2011],
      [91314, 'movie', 'Transformers: Age of Extinction', 2014],
      [335988, 'movie', 'Transformers: The Last Knight', 2017],
      [424783, 'movie', 'Bumblebee', 2018, 'Transformers (reboot)', 'TMDB film 424783 : film vérifié'],
      [667538, 'movie', 'Transformers: Rise of the Beasts', 2023, 'Transformers (reboot)', 'TMDB film 667538 : suite vérifiée'],
      [698687, 'movie', 'Transformers One', 2024, 'Transformers (animation, préquel)', 'TMDB film 698687 : film animé vérifié'],
      [32910, 'tv', 'Transformers: Prime', 2010, 'Transformers (animation, continuité distincte)', 'TMDB série 32910 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 8650 et fiches vérifiées', source: collectionUrl(8650, 'transformers-collection'),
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
    description: 'Les missions de l’agent secret 007 de la continuité EON.',
    collectionIds: [645], collectionNames: ['James Bond Collection'],
    exclusions: [
      { id: 12208, media_type: 'movie', reason: 'Casino Royale 1967 : film non EON, continuité distincte' },
      { id: 36670, media_type: 'movie', reason: 'Never Say Never Again : film non EON, continuité distincte' },
    ],
    works: [
      [646, 'movie', 'Dr. No', 1962], [657, 'movie', 'From Russia with Love', 1963],
      [658, 'movie', 'Goldfinger', 1964], [660, 'movie', 'Thunderball', 1965],
      [667, 'movie', 'You Only Live Twice', 1967],
      [668, 'movie', "On Her Majesty's Secret Service", 1969],
      [681, 'movie', 'Diamonds Are Forever', 1971], [253, 'movie', 'Live and Let Die', 1973],
      [682, 'movie', 'The Man with the Golden Gun', 1974],
      [691, 'movie', 'The Spy Who Loved Me', 1977], [698, 'movie', 'Moonraker', 1979],
      [699, 'movie', 'For Your Eyes Only', 1981], [700, 'movie', 'Octopussy', 1983],
      [707, 'movie', 'A View to a Kill', 1985], [708, 'movie', 'The Living Daylights', 1987],
      [709, 'movie', 'Licence to Kill', 1989], [710, 'movie', 'GoldenEye', 1995],
      [714, 'movie', 'Tomorrow Never Dies', 1997],
      [36643, 'movie', 'The World Is Not Enough', 1999],
      [36669, 'movie', 'Die Another Day', 2002], [36557, 'movie', 'Casino Royale', 2006],
      [10764, 'movie', 'Quantum of Solace', 2008], [37724, 'movie', 'Skyfall', 2012],
      [206647, 'movie', 'Spectre', 2015], [370172, 'movie', 'No Time to Die', 2021],
    ],
    evidence: 'TMDB collection officielle 645 : tous les films EON vérifiés', source: collectionUrl(645, 'james-bond-collection'),
    continuity: 'James Bond (continuité EON)', category: 'action', studios: ['EON Productions'],
  }),
  define({
    slug: 'resident-evil', name: 'Resident Evil',
    description: 'L’univers Resident Evil au cinéma.',
    collectionIds: [17255], collectionNames: ['Resident Evil Collection'],
    works: [
      [1576, 'movie', 'Resident Evil', 2002], [1577, 'movie', 'Resident Evil: Apocalypse', 2004],
      [7737, 'movie', 'Resident Evil: Extinction', 2007],
      [35791, 'movie', 'Resident Evil: Afterlife', 2010],
      [71679, 'movie', 'Resident Evil: Retribution', 2012],
      [173897, 'movie', 'Resident Evil: The Final Chapter', 2016],
    ],
    evidence: 'TMDB collection officielle 17255', source: collectionUrl(17255, 'resident-evil-collection'),
    continuity: 'Resident Evil (saga cinéma Anderson)', category: 'horror', studios: ['Constantin Film'],
  }),
  define({
    slug: 'the-conjuring', name: 'Conjuring',
    description: 'L’univers horrifique de Conjuring.',
    collectionIds: [313086], collectionNames: ['The Conjuring Collection'], trustCollectionParts: true,
    exclusions: [
      { id: 480414, media_type: 'movie', reason: 'La Llorona : producteur et réalisateur confirment qu’il n’est pas officiellement dans le Conjuring Universe' },
    ],
    works: [
      [138843, 'movie', 'The Conjuring', 2013], [259693, 'movie', 'The Conjuring 2', 2016],
      [250546, 'movie', 'Annabelle', 2014, 'Conjuring Universe (spin-off Annabelle)', 'TMDB film 250546 : spin-off vérifié'],
      [396422, 'movie', 'Annabelle: Creation', 2017, 'Conjuring Universe (spin-off Annabelle)', 'TMDB film 396422 : préquel vérifié'],
      [521029, 'movie', 'Annabelle Comes Home', 2019, 'Conjuring Universe (spin-off Annabelle)', 'TMDB film 521029 : suite vérifiée'],
      [439079, 'movie', 'The Nun', 2018, 'Conjuring Universe (spin-off La Nonne)', 'TMDB film 439079 : spin-off vérifié'],
      [423108, 'movie', 'The Conjuring: The Devil Made Me Do It', 2021],
      [968051, 'movie', 'The Nun II', 2023, 'Conjuring Universe (spin-off La Nonne)', 'TMDB film 968051 : suite vérifiée'],
      [1038392, 'movie', 'The Conjuring: The Last Rites', 2025],
    ],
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
    works: [
      [808, 'movie', 'Shrek', 2001], [809, 'movie', 'Shrek 2', 2004],
      [810, 'movie', 'Shrek the Third', 2007], [10192, 'movie', 'Shrek Forever After', 2010],
      [421892, 'movie', 'Shrek 5', 2027, 'Shrek (suite officielle)', 'TMDB film 421892 : collection Shrek officielle, sortie 2027-06-30'],
      [13394, 'movie', 'Shrek the Halls', 2007, 'Shrek (special télévisé)', 'TMDB film 13394 : special vérifié'],
      [48466, 'movie', 'Scared Shrekless', 2010, 'Shrek (special télévisé)', 'TMDB film 48466 : special vérifié'],
      [82530, 'movie', 'The Pig Who Cried Werewolf', 2011, 'Shrek (court métrage)', 'TMDB film 82530 : court métrage vérifié'],
    ],
    related: [{ slug: 'puss-in-boots', reason: 'spin-off officiel, saga distincte' }],
    evidence: 'TMDB collection officielle 2150', source: collectionUrl(2150, 'shrek-collection'),
    continuity: 'univers Shrek', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'puss-in-boots', name: 'Le Chat potté',
    description: 'Les aventures du Chat potté, saga distincte de Shrek.',
    collectionIds: [94602], collectionNames: ['Puss in Boots Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [417859, 'movie', 'Puss in Boots', 2011],
      [315162, 'movie', 'Puss in Boots: The Last Wish', 2022],
      [61886, 'tv', 'The Adventures of Puss in Boots', 2015, 'Chat potté (série animée)', 'TMDB série 61886 : série animée vérifiée'],
    ],
    related: [{ slug: 'shrek', reason: 'spin-off officiel de Shrek, groupes distincts' }],
    evidence: 'TMDB collection officielle 94602', source: collectionUrl(94602, 'puss-in-boots-collection'),
    continuity: 'univers Chat potté', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'toy-story', name: 'Toy Story',
    description: 'Les aventures de Woody, Buzz et de leurs amis.',
    collectionIds: [10194], collectionNames: ['Toy Story Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [862, 'movie', 'Toy Story', 1995], [863, 'movie', 'Toy Story 2', 1999],
      [10193, 'movie', 'Toy Story 3', 2010], [301528, 'movie', 'Toy Story 4', 2019],
      [1084244, 'movie', 'Toy Story 5', 2026],
      [3744, 'tv', 'Buzz Lightyear of Star Command', 2000, 'Toy Story (série animée)', 'TMDB série 3744 : série dérivée vérifiée'],
      [323849, 'tv', 'Forky Asks a Question', 2019, 'Toy Story (série animée)', 'TMDB série 323849 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 10194 et séries 3744, 323849 vérifiées', source: collectionUrl(10194, 'toy-story-collection'),
    continuity: 'univers Toy Story', category: 'animation', studios: ['Pixar', 'Disney'], featured: true,
  }),
  define({
    slug: 'ice-age', name: 'L’Âge de glace',
    description: 'La bande de l’Âge de glace.',
    collectionIds: [8354], collectionNames: ['Ice Age Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    works: [
      [425, 'movie', 'Ice Age', 2002], [950, 'movie', 'Ice Age: The Meltdown', 2006],
      [8355, 'movie', 'Ice Age: Dawn of the Dinosaurs', 2009],
      [57800, 'movie', 'Ice Age: Continental Drift', 2012],
      [278154, 'movie', 'Ice Age: Collision Course', 2016],
      [1384758, 'movie', 'L’Âge de Glace : Le Réveil du Volcan', 2027, 'Ice Age (suite officielle)', 'TMDB film 1384758 : collection Ice Age officielle, sortie 2027-01-28'],
      [774825, 'movie', 'The Ice Age Adventures of Buck Wild', 2022, 'Ice Age (spin-off)', 'TMDB film 774825 : spin-off vérifié'],
      [79218, 'movie', 'Ice Age: A Mammoth Christmas', 2011, 'Ice Age (special télévisé)', 'TMDB film 79218 : special vérifié'],
      [387893, 'movie', 'Ice Age: The Great Egg-Scapade', 2016, 'Ice Age (special télévisé)', 'TMDB film 387893 : special vérifié'],
      [17963, 'movie', 'L’Aventure inédite de Scrat', 2004, 'Ice Age (court métrage)', 'TMDB film 17963 : court métrage vérifié (sortie 2004 observée)'],
      [46247, 'movie', 'No Time for Nuts', 2006, 'Ice Age (court métrage)', 'TMDB film 46247 : court métrage vérifié'],
      [55692, 'movie', "Scrat's Continental Crack-Up", 2010, 'Ice Age (court métrage)', 'TMDB film 55692 : court métrage vérifié'],
      [98857, 'movie', "Scrat's Continental Crack-Up: Part 2", 2011, 'Ice Age (court métrage)', 'TMDB film 98857 : court métrage vérifié'],
      [367326, 'movie', 'Cosmic Scrat-tastrophe', 2015, 'Ice Age (court métrage)', 'TMDB film 367326 : court métrage vérifié'],
      [158307, 'tv', 'Ice Age: Scrat Tales', 2022, 'Ice Age (série animée)', 'TMDB série 158307 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 8354 et fiches vérifiées des courts métrages et séries', source: collectionUrl(8354, 'ice-age-collection'),
    continuity: 'univers Ice Age', category: 'animation', studios: ['20th Century Studios'],
  }),
  define({
    slug: 'cars', name: 'Cars',
    description: 'Flash McQueen et l’univers de Cars.',
    collectionIds: [87118], collectionNames: ['Cars Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    works: [
      [920, 'movie', 'Cars', 2006], [49013, 'movie', 'Cars 2', 2011],
      [260514, 'movie', 'Cars 3', 2017],
      [151960, 'movie', 'Planes', 2013, 'Cars (spin-off Planes)', 'TMDB film 151960 : spin-off vérifié'],
      [218836, 'movie', 'Planes: Fire & Rescue', 2014, 'Cars (spin-off Planes)', 'TMDB film 218836 : suite vérifiée'],
      [13934, 'movie', 'Mater and the Ghostlight', 2006, 'Cars (court métrage)', 'TMDB film 13934 : court métrage vérifié'],
      [114502, 'tv', 'Cars on the Road', 2022, 'Cars (série animée)', 'TMDB série 114502 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 87118 et fiches vérifiées', source: collectionUrl(87118, 'cars-collection'),
    continuity: 'univers Cars', category: 'animation', studios: ['Pixar', 'Disney'],
  }),
  define({
    slug: 'finding-nemo', name: 'Le Monde de Nemo',
    description: 'Les aventures de Nemo et Dory.',
    collectionIds: [137697], collectionNames: ['Finding Nemo Collection', 'Le Monde de Nemo - Saga'], trustCollectionParts: true,
    works: [
      [12, 'movie', 'Finding Nemo', 2003],
      [127380, 'movie', 'Le Monde de Dory', 2016, 'univers Finding Nemo', 'TMDB film 127380 et collection 137697 vérifiés'],
    ],
    evidence: 'TMDB collection officielle 137697 (nom anglais et français) et fiches vérifiées', source: collectionUrl(137697, 'finding-nemo-collection'),
    continuity: 'univers Finding Nemo', category: 'animation', studios: ['Pixar', 'Disney'],
  }),
  define({
    slug: 'monsters-inc', name: 'Monstres & Cie',
    description: 'Les monstres de Monstropolis.',
    collectionIds: [137696], collectionNames: ['Monsters Inc Collection', 'Monsters, Inc. Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [585, 'movie', 'Monsters, Inc.', 2001], [62211, 'movie', 'Monsters University', 2013],
      [90461, 'tv', 'Monsters at Work', 2021, 'Monstres & Cie (série animée)', 'TMDB série 90461 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 137696', source: collectionUrl(137696, 'monsters-inc-collection'),
    continuity: 'univers Monstres & Cie', category: 'animation', studios: ['Pixar', 'Disney'],
  }),
  define({
    slug: 'despicable-me', name: 'Moi, moche et méchant',
    description: 'Gru, les Minions et leurs aventures.',
    collectionIds: [86066], collectionNames: ['Despicable Me Collection'], trustCollectionParts: true,
    works: [
      [20352, 'movie', 'Despicable Me', 2010], [93456, 'movie', 'Despicable Me 2', 2013],
      [324852, 'movie', 'Despicable Me 3', 2017], [519182, 'movie', 'Despicable Me 4', 2024],
      [211672, 'movie', 'Minions', 2015, 'Despicable Me (spin-off Minions)', 'TMDB film 211672 : spin-off vérifié'],
      [438148, 'movie', 'Minions: The Rise of Gru', 2022, 'Despicable Me (spin-off Minions)', 'TMDB film 438148 : suite vérifiée'],
      [1315772, 'movie', 'Minions & Monsters', 2026, 'Despicable Me (spin-off Minions)', 'TMDB film 1315772 : film vérifié'],
    ],
    evidence: 'TMDB collection officielle 86066', source: collectionUrl(86066, 'despicable-me-collection'),
    continuity: 'univers Despicable Me', category: 'animation', studios: ['Illumination', 'Universal Pictures'],
  }),
  define({
    slug: 'frozen', name: 'La Reine des neiges',
    description: 'L’univers d’Arendelle.',
    collectionIds: [386382], collectionNames: ['Frozen Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [109445, 'movie', 'Frozen', 2013], [330457, 'movie', 'Frozen II', 2019],
      [1024604, 'movie', 'La Reine des neiges III', 2027, 'Frozen (suite officielle)', 'TMDB film 1024604 : collection Frozen officielle, sortie 2027-11-24'],
      [134297, 'tv', 'Olaf Presents', 2021, 'Frozen (série animée)', 'TMDB série 134297 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 386382', source: collectionUrl(386382, 'frozen-collection'),
    continuity: 'univers Frozen', category: 'animation', studios: ['Disney'],
  }),
  define({
    slug: 'kung-fu-panda', name: 'Kung Fu Panda',
    description: 'Les aventures de Po et des Cinq Cyclones.',
    collectionIds: [77816], collectionNames: ['Kung Fu Panda Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [9502, 'movie', 'Kung Fu Panda', 2008], [49444, 'movie', 'Kung Fu Panda 2', 2011],
      [140300, 'movie', 'Kung Fu Panda 3', 2016], [1011985, 'movie', 'Kung Fu Panda 4', 2024],
      [39898, 'tv', 'Kung Fu Panda: Legends of Awesomeness', 2011, 'Kung Fu Panda (série animée)', 'TMDB série 39898 : série animée vérifiée'],
      [82747, 'tv', 'Kung Fu Panda: The Paws of Destiny', 2018, 'Kung Fu Panda (série animée)', 'TMDB série 82747 : série animée vérifiée'],
      [129959, 'tv', 'Kung Fu Panda: The Dragon Knight', 2022, 'Kung Fu Panda (série animée)', 'TMDB série 129959 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 77816', source: collectionUrl(77816, 'kung-fu-panda-collection'),
    continuity: 'univers Kung Fu Panda', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'how-to-train-your-dragon', name: 'Dragons',
    description: 'Harold et Krokmou à travers la franchise.',
    collectionIds: [89137], collectionNames: ['How to Train Your Dragon Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [10191, 'movie', 'How to Train Your Dragon', 2010], [82702, 'movie', 'How to Train Your Dragon 2', 2014],
      [166428, 'movie', 'How to Train Your Dragon: The Hidden World', 2019],
      [44305, 'tv', 'DreamWorks Dragons', 2012, 'Dragons (série animée)', 'TMDB série 44305 : série animée vérifiée'],
      [78173, 'tv', 'Dragons: Race to the Edge', 2015, 'Dragons (série animée)', 'TMDB série 78173 : suite animée vérifiée'],
      [94045, 'tv', 'DreamWorks Dragons: Rescue Riders', 2019, 'Dragons (série animée)', 'TMDB série 94045 : série animée vérifiée'],
      [136322, 'tv', 'DreamWorks Dragons: The Nine Realms', 2021, 'Dragons (série animée)', 'TMDB série 136322 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 89137', source: collectionUrl(89137, 'how-to-train-your-dragon-collection'),
    continuity: 'univers Dragons', category: 'animation', studios: ['DreamWorks Animation'],
  }),
  define({
    slug: 'hotel-transylvania', name: 'Hôtel Transylvanie',
    description: 'Dracula et sa famille de monstres.',
    collectionIds: [185103], collectionNames: ['Hotel Transylvania Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    trustCollectionParts: true,
    works: [
      [76492, 'movie', 'Hotel Transylvania', 2012], [159824, 'movie', 'Hotel Transylvania 2', 2015],
      [400155, 'movie', 'Hotel Transylvania 3: Summer Vacation', 2018],
      [585083, 'movie', 'Hotel Transylvania: Transformania', 2022],
      [1615938, 'movie', 'The Haunting of Hotel Transylvania', 2027, 'Hôtel Transylvanie (suite officielle)', 'TMDB film 1615938 : collection Hotel Transylvania officielle, sortie 2027-10-07'],
      [72442, 'tv', 'Hotel Transylvania: The Series', 2017, 'Hôtel Transylvanie (série animée)', 'TMDB série 72442 : série animée vérifiée'],
    ],
    evidence: 'TMDB collection officielle 185103 et série 72442 vérifiée', source: collectionUrl(185103, 'hotel-transylvania-collection'),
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
    allowedMediaTypes: ['movie', 'tv'],
    works: [
      [218, 'movie', 'The Terminator', 1984, 'Terminator (continuité originale)', 'TMDB film 218 : premier film de la franchise'],
      [280, 'movie', 'Terminator 2: Judgment Day', 1991, 'Terminator (continuité originale)', 'TMDB film 280 : suite vérifiée'],
      [296, 'movie', 'Terminator 3: Rise of the Machines', 2003, 'Terminator (continuité T3)', 'TMDB film 296 : suite vérifiée'],
      [534, 'movie', 'Terminator Salvation', 2009, 'Terminator (continuité Salvation)', 'TMDB film 534 : film vérifié'],
      [87101, 'movie', 'Terminator Genisys', 2015, 'Terminator (reboot Genisys)', 'TMDB film 87101 : reboot vérifié'],
      [290859, 'movie', 'Terminator: Dark Fate', 2019, 'Terminator (continuité Dark Fate)', 'TMDB film 290859 : film vérifié'],
      [433, 'tv', 'Terminator: The Sarah Connor Chronicles', 2008, 'Terminator (continuité télévision)', 'TMDB série 433 : série dérivée officielle vérifiée'],
    ],
    evidence: 'TMDB films et série vérifiés, collection officielle 528', source: collectionUrl(528, 'the-terminator-collection'),
    continuity: 'franchise Terminator (continuités distinctes)', category: 'science-fiction', studios: ['20th Century Studios'],
  }),

  // Anime : chaque entrée est une animation japonaise vérifiée sur sa fiche TMDB.
  // Les adaptations live-action et les simples résultats de recherche sont exclus.
  define({
    slug: 'naruto', name: 'Naruto',
    description: 'Naruto, Shippuden et la nouvelle génération.',
    collectionIds: [23616], collectionNames: ['Naruto Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [46260, 'tv', 'Naruto', 2002], [31910, 'tv', 'Naruto Shippūden', 2007],
      [70881, 'tv', 'Boruto: Naruto Next Generations', 2017],
      [16910, 'movie', 'Naruto the Movie: Legend of the Stone of Gelel', 2005, undefined, 'TMDB film 16910 : anime japonais vérifié'],
      [18861, 'movie', 'Naruto: Animal Pandemonium', 2006, undefined, 'TMDB film 18861 : anime japonais vérifié'],
      [36728, 'movie', 'Naruto Shippuden: The Will of Fire', 2009, undefined, 'TMDB film 36728 : anime japonais vérifié'],
      [317442, 'movie', 'The Last: Naruto the Movie', 2014, undefined, 'TMDB film 317442 : anime japonais vérifié'],
      [347201, 'movie', 'Boruto: Naruto the Movie', 2015, undefined, 'TMDB film 347201 : anime japonais vérifié'],
    ],
    evidence: 'TMDB séries 46260, 31910, 70881 et films animés vérifiés', source: workUrl('tv', 46260),
    continuity: 'univers Naruto/Boruto', category: 'anime', studios: ['Anime', 'Pierrot'], featured: true,
  }),
  define({
    slug: 'one-piece', name: 'One Piece',
    description: 'L’équipage au chapeau de paille et ses aventures.',
    collectionIds: [23456], collectionNames: ['One Piece Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [241709, 'tv', 'THE ONE PIECE', undefined, 'One Piece (remake anime WIT Studio)', 'TMDB série 241709 : remake animé officiel WIT Studio/Netflix vérifié'],
      [37854, 'tv', 'One Piece', 1999, 'One Piece (série 1999)', 'TMDB série 37854 : anime japonais vérifié'],
      [900667, 'movie', 'One Piece Film Red', 2022, undefined, 'TMDB film 900667 : anime japonais vérifié'],
      [176983, 'movie', 'One Piece Film: Z', 2012, undefined, 'TMDB film 176983 : anime japonais vérifié'],
      [374205, 'movie', 'One Piece Film: Gold', 2016, undefined, 'TMDB film 374205 : anime japonais vérifié'],
      [568012, 'movie', 'One Piece: Stampede', 2019, undefined, 'TMDB film 568012 : anime japonais vérifié'],
    ],
    evidence: 'TMDB anime 241709, 37854, 900667 et films vérifiés', source: workUrl('movie', 900667),
    continuity: 'univers One Piece', category: 'anime', studios: ['Anime', 'Toei Animation'], featured: true,
  }),
  define({
    slug: 'dragon-ball', name: 'Dragon Ball',
    description: 'Goku, ses amis et les différentes générations de Dragon Ball.',
    collectionIds: [386410], collectionNames: ['Dragon Ball Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [12609, 'tv', 'Dragon Ball', 1986], [12971, 'tv', 'Dragon Ball Z', 1989],
      [12697, 'tv', 'Dragon Ball GT', 1996, 'Dragon Ball (série anime exclusive)', 'TMDB série 12697 : anime vérifié'],
      [62715, 'tv', 'Dragon Ball Super', 2015],
      [236994, 'tv', 'Dragon Ball DAIMA', 2024, undefined, 'TMDB série 236994 : anime vérifié'],
      [503314, 'movie', 'Dragon Ball Super: Broly', 2018],
      [126963, 'movie', 'Dragon Ball Z: Battle of Gods', 2013, undefined, 'TMDB film 126963 : anime vérifié'],
      [303857, 'movie', 'Dragon Ball Z: Resurrection ‘F’', 2015, undefined, 'TMDB film 303857 : anime vérifié'],
      [610150, 'movie', 'Dragon Ball Super: Super Hero', 2022, undefined, 'TMDB film 610150 : anime vérifié'],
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
      [592350, 'movie', 'My Hero Academia: Heroes Rising', 2019, undefined, 'TMDB film 592350 : anime vérifié'],
      [768744, 'movie', 'My Hero Academia: World Heroes’ Mission', 2021, undefined, 'TMDB film 768744 : anime vérifié'],
      [1159311, 'movie', 'My Hero Academia: You’re Next', 2024, undefined, 'TMDB film 1159311 : anime vérifié'],
    ],
    evidence: 'TMDB série 65930 et film 505262 : animation japonaise', source: workUrl('tv', 65930),
    continuity: 'univers My Hero Academia', category: 'anime', studios: ['Anime', 'Bones'],
  }),
  define({
    slug: 'bleach', name: 'Bleach',
    description: 'Ichigo et les aventures des Shinigami.',
    collectionIds: [23497], collectionNames: ['Bleach Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    exclusions: [
      { id: 332002, media_type: 'tv', reason: 'fiche TMDB 332002 introuvable (404) : aucun Groupe d’entraînement publié' },
    ],
    works: [
      [30984, 'tv', 'Bleach', 2004], [15575, 'movie', 'Bleach: Memories of Nobody', 2006],
      [17165, 'movie', 'Bleach: Fade to Black', 2008],
      [17101, 'movie', 'Bleach: The DiamondDust Rebellion', 2007, undefined, 'TMDB film 17101 : anime vérifié'],
      [73245, 'movie', 'Bleach: Hell Verse', 2010, undefined, 'TMDB film 73245 : anime vérifié'],
    ],
    evidence: 'TMDB série 30984 et films 15575, 17101, 17165, 73245 : animation japonaise', source: workUrl('tv', 30984),
    continuity: 'univers Bleach', category: 'anime', studios: ['Anime', 'Pierrot'],
  }),
  define({
    slug: 'pokemon', name: 'Pokémon',
    description: 'Les aventures des dresseurs et de leurs Pokémon.',
    collectionIds: [661025], collectionNames: ['Pokémon: Advanced Generation Collection'],
    allowedMediaTypes: ['tv', 'movie'],
    exclusions: [{ id: 137773, media_type: 'movie', reason: 'origin_country US sur TMDB : animation japonaise non vérifiable' }],
    works: [
      [60572, 'tv', 'Pokémon', 1997], [67882, 'tv', 'Pokémon Generations', 2016],
      [10228, 'movie', 'Pokémon: The First Movie', 1998],
      [34067, 'movie', 'Pokémon : Lucario et le Mystère de Mew', 2005, 'Pokémon (génération Advanced)', 'TMDB film 34067 : anime japonais vérifié (collection 661025)'],
      [16808, 'movie', 'Pokémon Ranger et le Temple des Mers', 2006, 'Pokémon (génération Advanced)', 'TMDB film 16808 : anime japonais vérifié (collection 661025)'],
      [25961, 'movie', 'Pokémon : L’ascension de Darkrai', 2007, 'Pokémon (génération Diamond & Pearl)', 'TMDB film 25961 : anime japonais vérifié'],
      [39057, 'movie', 'Pokémon : Arceus et le Joyau de Vie', 2009, 'Pokémon (génération Diamond & Pearl)', 'TMDB film 39057 : anime japonais vérifié'],
      [150213, 'movie', 'Pokémon, le film : Kyurem VS la Lame de la Justice', 2012, 'Pokémon (génération Black & White)', 'TMDB film 150213 : anime japonais vérifié'],
      [227679, 'movie', 'Pokémon, le film : Genesect et l’éveil de la légende', 2013, 'Pokémon (génération Black & White)', 'TMDB film 227679 : anime japonais vérifié'],
      [303903, 'movie', 'Pokémon, le film : Diancie et le cocon de l’annihilation', 2014, 'Pokémon (génération XY)', 'TMDB film 303903 : anime japonais vérifié'],
      [350499, 'movie', 'Pokémon, le film : Hoopa et le choc des légendes', 2015, 'Pokémon (génération XY)', 'TMDB film 350499 : anime japonais vérifié'],
      [382190, 'movie', 'Pokémon, le film : Volcanion et la merveille mécanique', 2016, 'Pokémon (génération XY)', 'TMDB film 382190 : anime japonais vérifié'],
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
      [374856, 'movie', 'Detective Conan: The Darkest Nightmare', 2016, undefined, 'TMDB film 374856 : anime vérifié'],
      [566555, 'movie', 'Detective Conan: The Fist of Blue Sapphire', 2019, undefined, 'TMDB film 566555 : anime vérifié'],
    ],
    evidence: 'TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise', source: workUrl('tv', 30983),
    continuity: 'univers Détective Conan', category: 'anime', studios: ['Anime', 'TMS Entertainment'],
  }),
  define({
    slug: 'digimon', name: 'Digimon',
    description: 'Les enfants élus et leurs partenaires numériques.',
    allowedMediaTypes: ['tv', 'movie'],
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
      [890, 'tv', 'Neon Genesis Evangelion', 1995, 'continuité série originale'],
      [18491, 'movie', 'The End of Evangelion', 1997, 'continuité série originale', 'TMDB film 18491 : conclusion de la série vérifiée'],
      [15137, 'movie', 'Evangelion: 1.0 You Are (Not) Alone', 2007, 'Rebuild of Evangelion', 'TMDB film 15137 : premier Rebuild vérifié'],
      [22843, 'movie', 'Evangelion: 2.0 You Can (Not) Advance', 2009, 'Rebuild of Evangelion', 'TMDB film 22843 : deuxième Rebuild vérifié'],
      [75629, 'movie', 'Evangelion: 3.0 You Can (Not) Redo', 2012, 'Rebuild of Evangelion', 'TMDB film 75629 : troisième Rebuild vérifié'],
      [283566, 'movie', 'Evangelion: 3.0+1.0 Thrice Upon a Time', 2021, 'Rebuild of Evangelion'],
    ],
    evidence: 'TMDB série 890 et film 283566 : animation japonaise', source: workUrl('tv', 890),
    continuity: 'univers Evangelion', category: 'anime', studios: ['Anime', 'Gainax', 'Khara'],
  }),
  define({
    slug: 'fate', name: 'Fate',
    description: 'Les guerres du Graal et les différentes histoires Fate.',
    allowedMediaTypes: ['tv', 'movie'],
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
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [3570, 'tv', 'Sailor Moon', 1992], [61339, 'tv', 'Sailor Moon Crystal', 2014],
      [618851, 'movie', 'Sailor Moon Eternal', 2021, 'Sailor Moon Crystal (films)', 'TMDB film 618851 : anime vérifié'],
      [968868, 'movie', 'Sailor Moon Cosmos', 2023, 'Sailor Moon Crystal (films)', 'TMDB film 968868 : anime vérifié'],
    ],
    evidence: 'TMDB séries 3570 et 61339 : animation japonaise', source: workUrl('tv', 3570),
    continuity: 'univers Sailor Moon', category: 'anime', studios: ['Anime', 'Toei Animation'],
  }),
  define({
    slug: 'saint-seiya', name: 'Les Chevaliers du Zodiaque',
    description: 'Les chevaliers et les combats mythologiques.',
    collectionIds: [109079], collectionNames: ['Saint Seiya Collection'],
    allowedMediaTypes: ['tv', 'movie'],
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
    exclusions: [
      { id: 431572, media_type: 'movie', reason: 'film live-action Takashi Miike, pas un anime' },
    ],
    works: [
      [45790, 'tv', "JoJo's Bizarre Adventure", 2012],
      [387470, 'movie', 'JoJo’s Bizarre Adventure: Phantom Blood', 2007],
    ],
    evidence: 'TMDB série 45790 et film 387470 : animation japonaise', source: workUrl('tv', 45790),
    continuity: 'univers JoJo', category: 'anime', studios: ['Anime', 'David Production'],
  }),
  define({
    slug: 'fullmetal-alchemist', name: 'Fullmetal Alchemist',
    description: 'Les frères Elric et leur quête de la pierre philosophale.',
    allowedMediaTypes: ['tv', 'movie'],
    works: [
      [31911, 'tv', 'Fullmetal Alchemist: Brotherhood', 2009],
      [37863, 'tv', 'Fullmetal Alchemist', 2003, 'continuité série 2003'],
      [14003, 'movie', 'Fullmetal Alchemist: Conqueror of Shamballa', 2005, 'continuité série 2003', 'TMDB film 14003 : anime vérifié'],
    ],
    evidence: 'TMDB séries 31911 et 37863 : animation japonaise', source: workUrl('tv', 31911),
    continuity: 'univers Fullmetal Alchemist', category: 'anime', studios: ['Anime', 'Bones'],
  }),
  define({
    slug: 'inuyasha', name: 'Inuyasha',
    description: 'Inuyasha, Kagome et leurs suites.',
    collectionIds: [53154], collectionNames: ['Inuyasha Collection'],
    allowedMediaTypes: ['movie', 'tv'],
    exclusions: [{ id: 1435500, media_type: 'movie', reason: 'pièce de théâtre, pas un anime' }],
    works: [
      [42360, 'movie', 'Inuyasha the Movie: Affections Touching Across Time', 2001],
      [22537, 'movie', 'Inuyasha the Movie 2: The Castle Beyond the Looking Glass', 2002],
      [35610, 'tv', 'Inuyasha', 2000, undefined, 'TMDB série 35610 : anime vérifié'],
      [103254, 'tv', 'Yashahime: Princess Half-Demon', 2020, 'Inuyasha (suite)', 'TMDB série 103254 : anime vérifié'],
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
    allowedMediaTypes: ['movie', 'tv'],
    works: [
      [65942, 'tv', 'Re:ZERO -Starting Life in Another World-', 2016, undefined, 'TMDB série 65942 : anime vérifié'],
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
    collectionNames: [
      'The Chronicles of Narnia Collection', 'Le Monde de Narnia - Saga',
      'The Chronicles of Narnia BBC Collection',
    ],
    excludedTitles: ['The Lion, the Witch and the Wardrobe (1979)'],
    works: [
      [411, 'movie', 'The Chronicles of Narnia: The Lion, the Witch and the Wardrobe', 2005, 'adaptations cinéma Walden Media', 'TMDB film 411, collection officielle 420'],
      [2454, 'movie', 'The Chronicles of Narnia: Prince Caspian', 2008, 'adaptations cinéma Walden Media', 'TMDB film 2454, collection officielle 420'],
      [10140, 'movie', 'The Chronicles of Narnia: The Voyage of the Dawn Treader', 2010, 'adaptations cinéma Walden Media', 'TMDB film 10140, collection officielle 420'],
      [925380, 'movie', 'The Chronicles of Narnia: The Lion, the Witch & the Wardrobe', 1988, 'adaptations BBC en téléfilms', 'TMDB film 925380, collection BBC 925022 : téléfilm, pas un épisode'],
      [693737, 'movie', 'The Chronicles of Narnia: Prince Caspian & The Voyage of the Dawn Treader', 1989, 'adaptations BBC en téléfilms', 'TMDB film 693737, collection BBC 925022 : téléfilm, pas un épisode'],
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
