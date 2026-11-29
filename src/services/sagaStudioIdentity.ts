// Identité visuelle des studios/univers du filtre Sagas.
// Chaque logo est un fichier local vérifié, associé explicitement à une seule
// marque. Les marques sans logo officiel vérifié n'ont aucune image : l'interface
// affiche un repère neutre, jamais un monogramme présenté comme un logo.
import { ANIME_SEARCH_SEEDS, COLLECTION_SEEDS, FRANCHISE_SEARCH_SEEDS } from './sagaCatalogCore.ts';

export type StudioIdentity = {
  name: string;
  match: string[];
  src: string;
  verified: boolean;
};

const ALL_STUDIOS = Array.from(new Set([
  ...COLLECTION_SEEDS,
  ...FRANCHISE_SEARCH_SEEDS,
  ...ANIME_SEARCH_SEEDS,
].flatMap((seed) => seed.studios)));

const verifiedLogo = (name: string, file: string): StudioIdentity => ({
  name,
  match: [name.toLocaleLowerCase()],
  src: `/logos/studios/${file}`,
  verified: true,
});

// Correspondances strictes : un fichier ne peut pas représenter deux marques,
// et une société mère ne reçoit jamais le logo d'une filiale.
const VERIFIED_LOGOS: Record<string, string> = {
  '20th Century Studios': '20th-century-studios.png',
  '20th Television': '20th-television.png',
  '8bit': '8bit.png',
  'A-1 Pictures': 'a-1-pictures.png',
  'AMC': 'amc.png',
  'Bones': 'bones.png',
  'CloverWorks': 'cloverworks.png',
  'Compass International': 'compass-international.png',
  'Constantin Film': 'constantin-film.png',
  'DC': 'dc.png',
  'David Production': 'david-production.png',
  'Disney': 'disney.png',
  'DreamWorks Animation': 'dreamworks-animation.png',
  'EON Productions': 'eon-productions.png',
  'Gainax': 'gainax.png',
  'Hasbro': 'hasbro.png',
  'Illumination': 'illumination.png',
  'J.C.Staff': 'j-c-staff.png',
  'Khara': 'khara.png',
  'Lionsgate': 'lionsgate.png',
  'Lucasfilm': 'lucasfilm.png',
  'MAPPA': 'mappa.png',
  'Madhouse': 'madhouse.png',
  'Marvel': 'marvel.png',
  'Marvel Studios': 'marvel-studios.png',
  'Metro-Goldwyn-Mayer': 'metro-goldwyn-mayer.png',
  'New Line Cinema': 'new-line-cinema.png',
  'Nickelodeon': 'nickelodeon.png',
  'Paramount Pictures': 'paramount-pictures.png',
  'Pierrot': 'pierrot.png',
  'Pixar': 'pixar.png',
  'Production I.G': 'production-i-g.png',
  'Sony Pictures': 'sony-pictures.png',
  'Sony Pictures Animation': 'sony-pictures-animation.png',
  'Spin Master': 'spin-master.png',
  'Star Wars': 'star-wars.png',
  'Sunrise': 'sunrise.png',
  'TMS Entertainment': 'tms-entertainment.png',
  'The Pokémon Company': 'the-pokemon-company.jpg',
  'Toei Animation': 'toei-animation.png',
  'Universal Pictures': 'universal-pictures.png',
  'Warner Bros.': 'warner-bros.png',
  'White Fox': 'white-fox.png',
  'Wit Studio': 'wit-studio.png',
  'Wizarding World': 'wizarding-world.png',
  'ufotable': 'ufotable.png',
};

// Catégorie générique ou marque dont l'officialité n'a pas été démontrée.
const UNVERIFIED_BRANDS = new Set([
  'Anime',
  'Ghost House Pictures',
  'Lightstorm Entertainment',
  'OLM',
  'Walden Media',
]);

export const STUDIO_LOGOS: StudioIdentity[] = ALL_STUDIOS.map((name) => {
  const file = VERIFIED_LOGOS[name];
  if (file) return verifiedLogo(name, file);
  if (!UNVERIFIED_BRANDS.has(name) && !file) {
    throw new Error(`Identité de studio non déclarée : ${name}`);
  }
  return { name, match: [name.toLocaleLowerCase()], src: '', verified: false };
}).sort((left, right) => left.name.localeCompare(right.name));

export const getStudioLogo = (studio: string): string | undefined => {
  const entry = STUDIO_LOGOS.find((candidate) => candidate.match.includes(studio.toLocaleLowerCase()));
  return entry?.verified ? entry.src : undefined;
};
