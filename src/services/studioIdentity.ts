// Référentiel des identités « Studios & univers » affichées dans le filtre Sagas.
// Une entrée n'est publiée que si sa nature juridique, son activité, ses alias,
// ses œuvres et ses sources ont été vérifiés. Les catégories éditoriales
// (notamment « Anime ») ne sont jamais des studios.
export type StudioKind =
  | 'film studio'
  | 'television studio'
  | 'animation studio'
  | 'production company'
  | 'parent/group'
  | 'broadcaster/channel'
  | 'franchise/universe'
  | 'publisher/licensor'
  | 'distributor'
  | 'editorial category'
  | 'invalid';

export type StudioRelationRole =
  | 'production'
  | 'co-production'
  | 'franchise'
  | 'distributor'
  | 'broadcaster'
  | 'licensor'
  | 'parent';

export type StudioRelation = {
  slug: string;
  role: StudioRelationRole;
  note?: string;
};

export type StudioIdentity = {
  /** Libellé affiché dans le filtre. */
  name: string;
  /** Raison sociale ou dénomination officielle vérifiée. */
  officialName: string;
  kind: StudioKind;
  activity: string;
  aliases: string[];
  relations: StudioRelation[];
  sources: string[];
  verified: boolean;
  published: boolean;
  /** Fichier local vérifié dans public/logos/studios ou URL officielle vérifiée, ou absent. */
  logo?: string;
};

const W = (article: string): string => `https://en.wikipedia.org/wiki/${article}`;

const rel = (slug: string, role: StudioRelationRole, note?: string): StudioRelation => ({ slug, role, note });

const identity = (entry: StudioIdentity): StudioIdentity => entry;

/**
 * Corrections curatées, appliquées au moment où une définition de saga est
 * construite. Une correspondance de titre ou un résultat de recherche ne peut
 * jamais introduire une de ces relations.
 * `null` retire un libellé qui ne décrit pas un producteur vérifié.
 */
const STUDIO_LABEL_CORRECTIONS: Record<string, Record<string, string[] | null>> = {
  'marvel-cinematic-universe': { Disney: null },
  'spider-man': { Marvel: ['Columbia Pictures'], 'Sony Pictures': null },
  'x-men': { Marvel: ['Marvel Entertainment'] },
  batman: { DC: ['DC Studios'] },
  superman: { DC: ['DC Studios'] },
  'justice-league': { DC: ['DC Studios'] },
  'middle-earth': { 'Warner Bros.': null },
  alien: { '20th Century Studios': ['Brandywine Productions'] },
  terminator: { '20th Century Studios': null },
  transformers: { 'Paramount Pictures': null },
  'the-conjuring': { 'Warner Bros.': ['New Line Cinema'] },
  saw: { Lionsgate: ['Twisted Pictures'] },
  scream: { 'Paramount Pictures': null },
  'ice-age': { '20th Century Studios': ['20th Century Animation'] },
  'despicable-me': { 'Universal Pictures': null },
  frozen: { Disney: ['Walt Disney Animation Studios'] },
  'toy-story': { Disney: null },
  cars: { Disney: null },
  'finding-nemo': { Disney: null },
  'monsters-inc': { Disney: null },
  'the-incredibles': { Disney: null },
  narnia: { Disney: null },
};

/** Retire les catégories éditoriales et applique les relations vérifiées. */
export function normalizeStudioLabels(slug: string, labels: string[]): string[] {
  const corrections = STUDIO_LABEL_CORRECTIONS[slug] || {};
  const corrected = labels.flatMap((label) => {
    if (label === 'Anime') return [];
    if (Object.prototype.hasOwnProperty.call(corrections, label)) return corrections[label] || [];
    return [label];
  });
  return Array.from(new Set(corrected)).sort((left, right) => left.localeCompare(right));
}

export const STUDIO_IDENTITIES: StudioIdentity[] = [
  identity({
    name: '20th Century Animation', officialName: '20th Century Animation',
    kind: 'animation studio',
    activity: 'Division d’animation de 20th Century Studios, producteur des films d’animation Ice Age.',
    aliases: ['Fox Animation Studios'],
    relations: [rel('ice-age', 'production', 'Studio d’animation attitré de la saga')],
    sources: [W('20th_Century_Studios')], verified: true, published: true,
  }),
  identity({
    name: '20th Century Studios', officialName: '20th Century Studios',
    kind: 'film studio',
    activity: 'Studio de cinéma de Walt Disney Studios, producteur et distributeur de Predator et Die Hard.',
    aliases: ['Twentieth Century Fox', '20th Century Fox'],
    relations: [rel('predator', 'production'), rel('die-hard', 'production')],
    sources: [W('20th_Century_Studios')], verified: true, published: true,
    logo: 'brandfetch-20th-century-studios.svg',
  }),
  identity({
    name: '20th Television', officialName: '20th Television',
    kind: 'television studio',
    activity: 'Studio de production télévisée de Walt Disney Studios, distinct de 20th Century Studios.',
    aliases: ['20th Century Fox Television'],
    relations: [],
    sources: [W('20th_Television')], verified: true, published: false,
    logo: '20th-television.png',
  }),
  identity({
    name: '8bit', officialName: 'Eightbit co., Ltd. (Animation Studio Eightbit)',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, responsable de la série Blue Lock.',
    aliases: ['Animation Studio Eightbit', 'Eightbit'],
    relations: [rel('blue-lock', 'production')],
    sources: [W('Eight_Bit_(studio)')], verified: true, published: true,
    logo: 'brandfetch-8bit.svg',
  }),
  identity({
    name: 'A-1 Pictures', officialName: 'A-1 Pictures, Inc.',
    kind: 'animation studio',
    activity: 'Studio d’animation japonais, filiale d’Aniplex, producteur de Sword Art Online et Seven Deadly Sins.',
    aliases: [],
    relations: [
      rel('sword-art-online', 'production'), rel('the-seven-deadly-sins', 'production'),
      rel('fate', 'production', 'Fate/Apocrypha uniquement'),
    ],
    sources: [W('A-1_Pictures'), W('Fate/Apocrypha')], verified: true, published: true,
    logo: 'brandfetch-a1-pictures.svg',
  }),
  identity({
    name: 'AMC', officialName: 'AMC (AMC Global Media)',
    kind: 'broadcaster/channel',
    activity: 'Chaîne de télévision ; la production de The Walking Dead relève d’AMC Studios.',
    aliases: ['American Movie Classics'], relations: [],
    sources: [W('AMC_(TV_channel)')], verified: true, published: false,
    logo: 'amc.png',
  }),
  identity({
    name: 'Bones', officialName: 'Bones Inc.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de My Hero Academia et des deux adaptations Fullmetal Alchemist.',
    aliases: [],
    relations: [rel('my-hero-academia', 'production'), rel('fullmetal-alchemist', 'production')],
    sources: [W('Bones_(studio)')], verified: true, published: true,
    logo: 'brandfetch-bones.svg',
  }),
  identity({
    name: 'Brandywine Productions', officialName: 'Brandywine Productions',
    kind: 'production company',
    activity: 'Société de production du premier film Alien et de ses suites.',
    aliases: [],
    relations: [rel('alien', 'production')],
    sources: [W('Alien_(film)')], verified: true, published: true,
  }),
  identity({
    name: 'CloverWorks', officialName: 'CloverWorks Inc.',
    kind: 'animation studio',
    activity: 'Studio d’animation japonais, filiale d’Aniplex, coproducteur de Spy × Family.',
    aliases: [],
    relations: [rel('spy-x-family', 'co-production')],
    sources: [W('CloverWorks'), W('Spy_%C3%97_Family_(TV_series)')], verified: true, published: true,
    logo: 'brandfetch-cloverworks.svg',
  }),
  identity({
    name: 'Columbia Pictures', officialName: 'Columbia Pictures',
    kind: 'film studio',
    activity: 'Studio de Sony Pictures, producteur des films Spider-Man avec Marvel Entertainment.',
    aliases: [],
    relations: [rel('spider-man', 'production')],
    sources: [W('Columbia_Pictures'), W('Spider-Man_in_film')], verified: true, published: true,
  }),
  identity({
    name: 'Compass International', officialName: 'Trancas International Films',
    kind: 'production company',
    activity: 'Producteur indépendant d’Halloween (1978), devenu Trancas International Films pour les suites.',
    aliases: ['Compass International Pictures', 'Trancas International Films'],
    relations: [rel('halloween', 'production')],
    sources: [W('Compass_International_Pictures')], verified: true, published: true,
    logo: 'compass-international.png',
  }),
  identity({
    name: 'Constantin Film', officialName: 'Constantin Film AG',
    kind: 'production company',
    activity: 'Producteur allemand principal des films Resident Evil en prises de vues réelles.',
    aliases: [],
    relations: [rel('resident-evil', 'production')],
    sources: [W('Constantin_Film'), W('Resident_Evil_(film_series)')], verified: true, published: true,
    logo: 'constantin-film.png',
  }),
  identity({
    name: 'DC', officialName: 'DC Comics / DC Studios',
    kind: 'franchise/universe',
    activity: 'Éditeur et détenteur de droits ; DC Studios produit les adaptations Warner Bros.',
    aliases: ['Detective Comics', 'DC Universe'], relations: [],
    sources: [W('DC_Comics'), W('DC_Studios')], verified: true, published: false,
    logo: 'dc.png',
  }),
  identity({
    name: 'DC Studios', officialName: 'DC Studios',
    kind: 'production company',
    activity: 'Division de Warner Bros. Discovery chargée de la production cinéma et télévision DC.',
    aliases: [],
    relations: [rel('batman', 'production'), rel('superman', 'production'), rel('justice-league', 'production')],
    sources: [W('DC_Studios')], verified: true, published: true,
  }),
  identity({
    name: 'David Production', officialName: 'David Production, Inc.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de JoJo’s Bizarre Adventure.',
    aliases: [],
    relations: [rel('jojos-bizarre-adventure', 'production')],
    sources: [W('David_Production')], verified: true, published: true,
    logo: 'david-production.png',
  }),
  identity({
    name: 'Disney', officialName: 'The Walt Disney Company',
    kind: 'parent/group',
    activity: 'Groupe parent ; la production est assurée par ses studios spécialisés.',
    aliases: ['Walt Disney Pictures'], relations: [],
    sources: [W('The_Walt_Disney_Company'), W('Walt_Disney_Studios_(division)')],
    verified: true, published: false, logo: 'disney.png',
  }),
  identity({
    name: 'DreamWorks Animation', officialName: 'DreamWorks Animation L.L.C.',
    kind: 'animation studio',
    activity: 'Studio d’animation de NBCUniversal, producteur de Shrek, Kung Fu Panda et Dragons.',
    aliases: ['DWA'],
    relations: [
      rel('shrek', 'production'), rel('puss-in-boots', 'production'),
      rel('kung-fu-panda', 'production'), rel('how-to-train-your-dragon', 'production'),
    ],
    sources: [W('DreamWorks_Animation')], verified: true, published: true,
    logo: 'dreamworks-animation.png',
  }),
  identity({
    name: 'EON Productions', officialName: 'Eon Productions Limited',
    kind: 'production company',
    activity: 'Société britannique productrice de la série officielle des films James Bond.',
    aliases: ['Eon Productions'],
    relations: [rel('james-bond', 'production')],
    sources: [W('Eon_Productions')], verified: true, published: true,
    logo: 'eon-productions.png',
  }),
  identity({
    name: 'Gainax', officialName: 'Gainax Co., Ltd.',
    kind: 'animation studio',
    activity: 'Studio japonais historique producteur de Neon Genesis Evangelion ; ses droits sont désormais liés à Khara.',
    aliases: [],
    relations: [rel('evangelion', 'production', 'Série originale')],
    sources: [W('Gainax')], verified: true, published: true,
    logo: 'gainax.png',
  }),
  identity({
    name: 'Ghost House Pictures', officialName: 'Ghost House Pictures',
    kind: 'production company',
    activity: 'Société de production horrifique liée au remake d’Evil Dead (2013).',
    aliases: [], relations: [],
    sources: [W('Ghost_House_Pictures')], verified: true, published: false,
  }),
  identity({
    name: 'Hasbro', officialName: 'Hasbro, Inc.',
    kind: 'parent/group',
    activity: 'Titulaire de la licence Transformers et coproducteur via sa division Hasbro Studios / Allspark.',
    aliases: ['Hasbro Studios', 'Allspark'],
    relations: [rel('transformers', 'franchise'), rel('transformers', 'parent', 'Paramount ne fait que distribuer')],
    sources: [W('Hasbro'), W('Transformers_(film_series)')], verified: true, published: true,
    logo: 'hasbro.png',
  }),
  identity({
    name: 'Illumination', officialName: 'Illumination (Illumination Entertainment)',
    kind: 'animation studio',
    activity: 'Studio d’animation producteur de Moi, moche et méchant ; Universal finance et distribue.',
    aliases: ['ILLUMINATION', 'Illumination Entertainment'],
    relations: [rel('despicable-me', 'production')],
    sources: [W('Illumination_(company)'), W('Despicable_Me')], verified: true, published: true,
    logo: 'illumination.png',
  }),
  identity({
    name: 'J.C.Staff', officialName: 'J.C.Staff Co., Ltd.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur des saisons récentes de One-Punch Man.',
    aliases: [], relations: [],
    sources: [W('J.C.Staff')], verified: true, published: false,
    logo: 'j-c-staff.png',
  }),
  identity({
    name: 'Khara', officialName: 'Khara, Inc. (Studio Khara)',
    kind: 'animation studio',
    activity: 'Studio japonais producteur des films Rebuild of Evangelion.',
    aliases: ['Studio Khara'],
    relations: [rel('evangelion', 'production', 'Films Rebuild')],
    sources: [W('Khara_(studio)')], verified: true, published: true,
    logo: 'khara.png',
  }),
  identity({
    name: 'Lightstorm Entertainment', officialName: 'Lightstorm Entertainment, Inc.',
    kind: 'production company',
    activity: 'Société de production de James Cameron, producteur d’Avatar ; 20th Century Studios distribue.',
    aliases: [], relations: [],
    sources: [W('Lightstorm_Entertainment'), W('Avatar_(franchise)')], verified: true, published: false,
  }),
  identity({
    name: 'Lionsgate', officialName: 'Lionsgate Films',
    kind: 'film studio',
    activity: 'Groupe de production et distribution ; Saw est produit par Twisted Pictures.',
    aliases: ['Lions Gate', 'Cinépix'], relations: [],
    sources: [W('Lionsgate_Films'), W('Saw_(franchise)')], verified: true, published: false,
    logo: 'brandfetch-lionsgate.svg',
  }),
  identity({
    name: 'Lucasfilm', officialName: 'Lucasfilm Ltd. LLC',
    kind: 'production company',
    activity: 'Société de production cinéma et télévision créée par George Lucas, productrice de Star Wars.',
    aliases: [],
    relations: [rel('star-wars', 'production')],
    sources: [W('Lucasfilm')], verified: true, published: true,
    logo: 'brandfetch-lucasfilm.svg',
  }),
  identity({
    name: 'MAPPA', officialName: 'MAPPA Co., Ltd.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de Jujutsu Kaisen et de la dernière saison d’Attack on Titan.',
    aliases: ['Maruyama Animation Produce Project Association'],
    relations: [rel('jujutsu-kaisen', 'production'), rel('attack-on-titan', 'production')],
    sources: [W('MAPPA'), W('Jujutsu_Kaisen_(TV_series)')], verified: true, published: true,
    logo: 'brandfetch-mappa.svg',
  }),
  identity({
    name: 'Madhouse', officialName: 'Madhouse, Inc.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de Hunter × Hunter et de la première saison de One-Punch Man.',
    aliases: ['MADHOUSE'], relations: [],
    sources: [W('Madhouse,_Inc.')], verified: true, published: false,
    logo: 'madhouse.png',
  }),
  identity({
    name: 'Marvel', officialName: 'Marvel Entertainment',
    kind: 'franchise/universe',
    activity: 'Éditeur et titulaire de droits ; la production du MCU relève de Marvel Studios.',
    aliases: ['Timely Comics', 'Atlas Comics', 'Marvel Comics'],
    relations: [],
    sources: [W('Marvel_Comics'), W('Marvel_Entertainment')], verified: true, published: false,
    logo: 'brandfetch-marvel.svg',
  }),
  identity({
    name: 'Marvel Entertainment', officialName: 'Marvel Entertainment',
    kind: 'publisher/licensor',
    activity: 'Titulaire des droits Marvel, coproducteur des films X-Men avec 20th Century Studios.',
    aliases: ['Marvel Comics'],
    relations: [rel('x-men', 'franchise'), rel('x-men', 'co-production')],
    sources: [W('Marvel_Entertainment'), W('X-Men_(film_series)')], verified: true, published: true,
  }),
  identity({
    name: 'Marvel Studios', officialName: 'Marvel Studios, LLC',
    kind: 'production company',
    activity: 'Studio producteur du Marvel Cinematic Universe, filiale de Walt Disney Studios.',
    aliases: ['Marvel Films'],
    relations: [rel('marvel-cinematic-universe', 'production')],
    sources: [W('Marvel_Studios')], verified: true, published: true,
    logo: 'brandfetch-marvel.svg',
  }),
  identity({
    name: 'Metro-Goldwyn-Mayer', officialName: 'Metro-Goldwyn-Mayer Studios Inc.',
    kind: 'film studio',
    activity: 'Ayant droit et distributeur tardif de Rocky ; les premiers films sont produits par Chartoff-Winkler et United Artists.',
    aliases: ['MGM'],
    relations: [rel('rocky', 'franchise'), rel('rocky', 'distributor', 'Les cinq premiers films sont distribués par United Artists')],
    sources: [W('Metro-Goldwyn-Mayer'), W('Rocky_(franchise)')], verified: true, published: true,
    logo: 'metro-goldwyn-mayer.png',
  }),
  identity({
    name: 'New Line Cinema', officialName: 'New Line Productions, Inc. (New Line Cinema)',
    kind: 'film studio',
    activity: 'Studio producteur du Seigneur des anneaux et de l’univers Conjuring, intégré à Warner Bros.',
    aliases: ['New Line Productions'],
    relations: [rel('middle-earth', 'production'), rel('the-conjuring', 'production')],
    sources: [W('New_Line_Cinema'), W('The_Lord_of_the_Rings_(film_series)'), W('The_Conjuring_Universe')],
    verified: true, published: true, logo: 'new-line-cinema.png',
  }),
  identity({
    name: 'Nickelodeon', officialName: 'Nickelodeon (Nickelodeon Group)',
    kind: 'broadcaster/channel',
    activity: 'Chaîne jeunesse ; la production de Pat’ Patrouille relève de Spin Master Entertainment et Guru Studio.',
    aliases: ['Nickelodeon Group'], relations: [],
    sources: [W('Nickelodeon'), W('Paw_Patrol')], verified: true, published: false,
    logo: 'nickelodeon.png',
  }),
  identity({
    name: 'OLM', officialName: 'OLM, Inc.',
    kind: 'animation studio',
    activity: 'Studio japonais producteur de la série animée Pokémon.',
    aliases: ['Oriental Light and Magic'],
    relations: [rel('pokemon', 'production')],
    sources: [W('OLM_(studio)'), W('Pok%C3%A9mon_(TV_series)')], verified: true, published: true,
  }),
  identity({
    name: 'Paramount Pictures', officialName: 'Paramount Pictures Corporation',
    kind: 'film studio',
    activity: 'Studio producteur et distributeur de Mission: Impossible.',
    aliases: ['Paramount'],
    relations: [rel('mission-impossible', 'production')],
    sources: [W('Paramount_Pictures'), W('Mission:_Impossible_(film_series)')], verified: true, published: true,
    logo: 'brandfetch-paramount.svg',
  }),
  identity({
    name: 'Pierrot', officialName: 'Studio Pierrot Co., Ltd.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de Naruto, Bleach, Tokyo Ghoul et Black Clover.',
    aliases: ['Studio Pierrot'],
    relations: [
      rel('naruto', 'production'), rel('bleach', 'production'),
      rel('tokyo-ghoul', 'production'), rel('black-clover', 'production'),
    ],
    sources: [W('Studio_Pierrot')], verified: true, published: true,
    logo: 'pierrot.png',
  }),
  identity({
    name: 'Pixar', officialName: 'Pixar Animation Studios',
    kind: 'animation studio',
    activity: 'Studio d’animation 3D de Walt Disney Studios, producteur de Toy Story, Cars et des films Pixar.',
    aliases: ['Pixar Animation Studios'],
    relations: [
      rel('toy-story', 'production'), rel('cars', 'production'), rel('finding-nemo', 'production'),
      rel('monsters-inc', 'production'), rel('the-incredibles', 'production'),
    ],
    sources: [W('Pixar'), W('Toy_Story')], verified: true, published: true,
    logo: 'brandfetch-pixar.svg',
  }),
  identity({
    name: 'Production I.G', officialName: 'Production I.G., Inc.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de Haikyu!!.',
    aliases: ['I.G Tatsunoko'],
    relations: [rel('haikyu', 'production')],
    sources: [W('Production_I.G')], verified: true, published: true,
    logo: 'https://cdn.brandfetch.io/iderr5siHv/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ',
  }),
  identity({
    name: 'Sony Pictures', officialName: 'Sony Pictures Entertainment Inc.',
    kind: 'parent/group',
    activity: 'Groupe Sony Pictures ; Sony Pictures Animation et Columbia Pictures en sont les studios spécialisés.',
    aliases: ['SPE'], relations: [],
    sources: [W('Sony_Pictures')], verified: true, published: false,
    logo: 'brandfetch-sony.svg',
  }),
  identity({
    name: 'Sony Pictures Animation', officialName: 'Sony Pictures Animation Inc.',
    kind: 'animation studio',
    activity: 'Studio d’animation de Sony, producteur de la franchise Hôtel Transylvanie.',
    aliases: ['Sony Animation', 'SPA'],
    relations: [rel('hotel-transylvania', 'production')],
    sources: [W('Sony_Pictures_Animation'), W('Hotel_Transylvania')], verified: true, published: true,
    logo: 'sony-pictures-animation.png',
  }),
  identity({
    name: 'Spin Master', officialName: 'Spin Master Entertainment',
    kind: 'parent/group',
    activity: 'Titulaire de la licence Pat’ Patrouille ; l’animation est confiée à Guru Studio.',
    aliases: ['Spin Master Entertainment'], relations: [],
    sources: [W('Spin_Master'), W('Paw_Patrol')], verified: true, published: false,
    logo: 'spin-master.png',
  }),
  identity({
    name: 'Star Wars', officialName: 'Star Wars',
    kind: 'franchise/universe',
    activity: 'Univers médiatique créé par George Lucas ; la production est assurée par Lucasfilm.',
    aliases: ['Star Wars universe'],
    relations: [rel('star-wars', 'franchise')],
    sources: [W('Star_Wars'), W('Lucasfilm')], verified: true, published: true,
    logo: 'star-wars.png',
  }),
  identity({
    name: 'Sunrise', officialName: 'Sunrise (Bandai Namco Filmworks)',
    kind: 'animation studio',
    activity: 'Marque d’animation de Bandai Namco Filmworks, productrice d’Inuyasha.',
    aliases: ['Nippon Sunrise', 'Sunrise Studio'],
    relations: [rel('inuyasha', 'production')],
    sources: [W('Sunrise_(studio)'), W('Inuyasha_(TV_series)')], verified: true, published: true,
    logo: 'https://commons.wikimedia.org/wiki/Special:FilePath/Sunrise-Logo.svg',
  }),
  identity({
    name: 'TMS Entertainment', officialName: 'TMS Entertainment Co., Ltd.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de Détective Conan.',
    aliases: ['Kyokuichi Corporation'],
    relations: [rel('detective-conan', 'production')],
    sources: [W('TMS_Entertainment')], verified: true, published: true,
    logo: 'tms-entertainment.png',
  }),
  identity({
    name: 'The Pokémon Company', officialName: 'The Pokémon Company',
    kind: 'parent/group',
    activity: 'Titulaire et licencieur de la marque Pokémon ; l’animation est produite par OLM.',
    aliases: ['Pokémon Center Co., Ltd.'],
    relations: [rel('pokemon', 'franchise'), rel('pokemon', 'licensor')],
    sources: [W('The_Pok%C3%A9mon_Company'), W('Pok%C3%A9mon_(TV_series)')],
    verified: true, published: true, logo: 'the-pokemon-company.jpg',
  }),
  identity({
    name: 'Toei Animation', officialName: 'Toei Animation Co., Ltd.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de One Piece, Dragon Ball, Digimon, Sailor Moon et Saint Seiya.',
    aliases: ['Nihon Dōga'],
    relations: [
      rel('one-piece', 'production'), rel('dragon-ball', 'production'), rel('digimon', 'production'),
      rel('sailor-moon', 'production'), rel('saint-seiya', 'production'),
    ],
    sources: [W('Toei_Animation')], verified: true, published: true,
    logo: 'https://commons.wikimedia.org/wiki/Special:FilePath/Toei_animation_logo.PNG',
  }),
  identity({
    name: 'Twisted Pictures', officialName: 'Twisted Pictures',
    kind: 'production company',
    activity: 'Société productrice des films Saw ; Lionsgate en assure la distribution.',
    aliases: [],
    relations: [rel('saw', 'production')],
    sources: [W('Saw_(franchise)')], verified: true, published: true,
  }),
  identity({
    name: 'Universal Pictures', officialName: 'Universal City Studios LLC (Universal Pictures)',
    kind: 'film studio',
    activity: 'Studio producteur et distributeur de Jurassic Park / Jurassic World.',
    aliases: ['Universal Studios'],
    relations: [rel('jurassic-world', 'production')],
    sources: [W('Universal_Pictures'), W('Jurassic_World')], verified: true, published: true,
    logo: 'https://cdn.brandfetch.io/id4AnmmNSk/theme/light/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ',
  }),
  identity({
    name: 'Walt Disney Animation Studios', officialName: 'Walt Disney Animation Studios',
    kind: 'animation studio',
    activity: 'Studio d’animation de Walt Disney Pictures, producteur de La Reine des neiges.',
    aliases: ['WDAS'],
    relations: [rel('frozen', 'production')],
    sources: [W('Walt_Disney_Animation_Studios'), W('Frozen_(2013_film)')],
    verified: true, published: true,
  }),
  identity({
    name: 'Walden Media', officialName: 'Walden Media, LLC',
    kind: 'production company',
    activity: 'Société productrice des adaptations cinématographiques des Chroniques de Narnia.',
    aliases: [],
    relations: [rel('narnia', 'production')],
    sources: [W('Walden_Media'), W('The_Chronicles_of_Narnia_(film_series)')],
    verified: true, published: true,
  }),
  identity({
    name: 'Warner Bros.', officialName: 'Warner Bros. Pictures',
    kind: 'film studio',
    activity: 'Studio producteur des films Batman, Superman et Justice League, et ayant droit du Monde des sorciers.',
    aliases: ['Warner Bros. Entertainment'],
    relations: [
      rel('batman', 'production'), rel('superman', 'production'), rel('justice-league', 'production'),
      rel('wizarding-world', 'franchise', 'Détenteur des droits et distributeur'),
    ],
    sources: [W('Warner_Bros.'), W('Wizarding_World')], verified: true, published: true,
    logo: 'https://cdn.brandfetch.io/idTzC5o569/theme/light/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ',
  }),
  identity({
    name: 'White Fox', officialName: 'White Fox Co., Ltd.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de Re:Zero.',
    aliases: [],
    relations: [rel('re-zero', 'production')],
    sources: [W('White_Fox')], verified: true, published: true,
    logo: 'white-fox.png',
  }),
  identity({
    name: 'Wit Studio', officialName: 'Wit Studio, Inc.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur d’Attack on Titan et coproducteur de Spy × Family.',
    aliases: ['WIT STUDIO'],
    relations: [rel('attack-on-titan', 'production'), rel('spy-x-family', 'co-production')],
    sources: [W('Wit_Studio'), W('Spy_%C3%97_Family_(TV_series)')], verified: true, published: true,
    logo: 'wit-studio.png',
  }),
  identity({
    name: 'Wizarding World', officialName: 'Wizarding World',
    kind: 'franchise/universe',
    activity: 'Univers médiatique Harry Potter / Fantastic Beasts, détenu et distribué par Warner Bros.',
    aliases: ['Harry Potter', 'Fantastic Beasts'],
    relations: [rel('wizarding-world', 'franchise')],
    sources: [W('Wizarding_World')], verified: true, published: true,
    logo: 'wizarding-world.png',
  }),
  identity({
    name: 'ufotable', officialName: 'ufotable, Inc.',
    kind: 'animation studio',
    activity: 'Studio japonais d’animation, producteur de Demon Slayer et des adaptations Fate verificadas.',
    aliases: ['Ufotable'],
    relations: [rel('demon-slayer', 'production'), rel('fate', 'production')],
    sources: [W('Ufotable'), W('Fate/Zero')], verified: true, published: true,
    logo: 'https://cdn.brandfetch.io/idLcYwwxy8/theme/dark/logo.svg?c=1bxk4v5egkju9n656rawbe0qyveDfM7wyIJ',
  }),
];

const IDENTITIES_BY_NAME = new Map(STUDIO_IDENTITIES.map((entry) => [entry.name.toLocaleLowerCase(), entry]));

export const getStudioIdentity = (label: string): StudioIdentity | undefined =>
  IDENTITIES_BY_NAME.get(label.toLocaleLowerCase());

export const getPublishedStudioIdentities = (): StudioIdentity[] =>
  STUDIO_IDENTITIES.filter((entry) => entry.published);
