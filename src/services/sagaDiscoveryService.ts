import axios from 'axios';
import { getTmdbLanguage } from '../i18n';

const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY || '';
const CACHE_KEY = 'movix_saga_franchise_index_v2_' + getTmdbLanguage().toLowerCase();
const POSTER_CACHE_KEY = CACHE_KEY + '_poster_artwork';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;

export type SagaCategory =
  | 'action'
  | 'adventure'
  | 'fantasy'
  | 'science-fiction'
  | 'superheroes'
  | 'animation'
  | 'horror'
  | 'comedy'
  | 'anime';

export type SagaOrder = 'release' | 'chronological';

export interface SagaMediaItem {
  id: number;
  media_type: 'movie' | 'tv';
  title: string;
  original_title?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string | null;
  vote_average: number;
  popularity: number;
  original_language?: string;
  origin_country?: string[];
  genre_ids?: number[];
}

export interface SagaGroup {
  slug: string;
  name: string;
  description: string;
  category: SagaCategory;
  studios: string[];
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  items: SagaMediaItem[];
  source: 'tmdb-collection' | 'franchise-search' | 'mixed';
  collectionIds: number[];
  featured: boolean;
  chronologicalHints?: string[];
  isAnime: boolean;
}

export const SAGA_CATEGORY_META: Array<{ id: SagaCategory; label: string; description: string }> = [
  { id: 'action', label: 'Action', description: 'Les grandes franchises d’action et d’aventure' },
  { id: 'adventure', label: 'Aventure', description: 'Des voyages et des univers à explorer' },
  { id: 'fantasy', label: 'Fantastique', description: 'Magie, mondes imaginaires et grandes épopées' },
  { id: 'science-fiction', label: 'Science-fiction', description: 'Des univers futuristes et des mondes lointains' },
  { id: 'superheroes', label: 'Super-héros', description: 'Les univers de comics et leurs héros' },
  { id: 'animation', label: 'Animation', description: 'Les grandes franchises animées' },
  { id: 'horror', label: 'Horreur', description: 'Les sagas qui donnent des frissons' },
  { id: 'comedy', label: 'Comédie', description: 'Des univers drôles à retrouver' },
  { id: 'anime', label: 'Anime & manga', description: 'Les franchises d’animation japonaise et asiatique' },
];

type CollectionSeed = {
  slug: string;
  name: string;
  category: SagaCategory;
  studios: string[];
  queries: string[];
  ids?: number[];
  aliases?: string[];
  description: string;
  featured?: boolean;
  chronologicalHints?: string[];
};

type SearchGroupSeed = {
  slug: string;
  name: string;
  category: SagaCategory;
  studios: string[];
  queries: string[];
  aliases: string[];
  description: string;
  animeOnly?: boolean;
  featured?: boolean;
  chronologicalHints?: string[];
};

const COLLECTION_SEEDS: CollectionSeed[] = [
  {
    slug: 'star-wars', name: 'Star Wars', category: 'science-fiction', studios: ['Lucasfilm', 'Star Wars'],
    ids: [10], queries: ['Star Wars', 'Star Wars: The Skywalker Saga'],
    aliases: ['Star Wars'], featured: true,
    description: 'La galaxie Star Wars, de ses trilogies à ses aventures dérivées.',
    chronologicalHints: ['episode i', 'episode ii', 'episode iii', 'solo', 'rogue one', 'episode iv', 'episode v', 'episode vi', 'episode vii', 'episode viii', 'episode ix'],
  },
  {
    slug: 'wizarding-world', name: 'Le Monde des sorciers', category: 'fantasy', studios: ['Warner Bros.', 'Wizarding World'],
    ids: [1241], queries: ['Harry Potter', 'Fantastic Beasts'],
    aliases: ['Harry Potter', 'Fantastic Beasts'], featured: true,
    description: 'Harry Potter et les autres histoires du Monde des sorciers.',
    chronologicalHints: ['fantastic beasts', 'sorcerer', 'philosopher', 'chamber of secrets', 'prisoner of azkaban', 'goblet of fire', 'order of the phoenix', 'half-blood prince', 'deathly hallows'],
  },
  {
    slug: 'spider-man', name: 'Spider-Man', category: 'superheroes', studios: ['Marvel', 'Sony Pictures'],
    ids: [531241], queries: ['Spider-Man'],
    aliases: ['Spider-Man', 'Spider Man'], featured: true,
    description: 'Les différentes incarnations de Spider-Man au cinéma.',
  },
  {
    slug: 'marvel-cinematic-universe', name: 'Marvel Cinematic Universe', category: 'superheroes', studios: ['Marvel Studios', 'Disney'],
    ids: [86311, 131295, 131296, 131292],
    queries: ['The Avengers', 'Iron Man', 'Thor', 'Captain America', 'Guardians of the Galaxy', 'Black Panther', 'Doctor Strange', 'Ant-Man', 'Captain Marvel'],
    aliases: ['Avengers', 'Iron Man', 'Thor', 'Captain America', 'Guardians of the Galaxy', 'Black Panther', 'Doctor Strange', 'Ant-Man', 'Captain Marvel'],
    featured: true, description: 'Les films et séries de l’univers cinématographique Marvel.',
    chronologicalHints: ['captain america: the first avenger', 'captain marvel', 'iron man', 'iron man 2', 'the incredible hulk', 'thor', 'the avengers', 'thor: the dark world', 'captain america: the winter soldier', 'guardians of the galaxy', 'avengers: age of ultron', 'ant-man', 'captain america: civil war', 'black widow', 'black panther', 'doctor strange', 'thor: ragnarok', 'ant-man and the wasp', 'avengers: infinity war', 'avengers: endgame', 'shang-chi', 'eternals', 'spider-man: far from home', 'spider-man: no way home'],
  },
  {
    slug: 'x-men', name: 'X-Men', category: 'superheroes', studios: ['Marvel', '20th Century Studios'],
    ids: [748], queries: ['X-Men'], aliases: ['X-Men', 'Wolverine', 'Deadpool'],
    description: 'Les mutants et leurs différentes générations.',
  },
  {
    slug: 'middle-earth', name: 'Terre du Milieu', category: 'fantasy', studios: ['Warner Bros.', 'New Line Cinema'],
    ids: [119, 121938], queries: ['The Lord of the Rings', 'The Hobbit'],
    aliases: ['The Lord of the Rings', 'The Hobbit'], featured: true,
    description: 'Le Seigneur des anneaux et Le Hobbit réunis dans un même univers.',
    chronologicalHints: ['an unexpected journey', 'the desolation of smaug', 'the battle of the five armies', 'the fellowship of the ring', 'the two towers', 'the return of the king'],
  },
  {
    slug: 'fast-and-furious', name: 'Fast & Furious', category: 'action', studios: ['Universal Pictures'],
    ids: [8250, 9485], queries: ['Fast & Furious', 'The Fast and the Furious'],
    aliases: ['Fast & Furious', 'Fast and Furious'], featured: true,
    description: 'La famille, les moteurs et les opérations à grande vitesse.',
  },
  {
    slug: 'mission-impossible', name: 'Mission: Impossible', category: 'action', studios: ['Paramount Pictures'],
    ids: [87359], queries: ['Mission: Impossible'], aliases: ['Mission Impossible'],
    description: 'Les missions impossibles d’Ethan Hunt.',
  },
  {
    slug: 'jurassic-world', name: 'Jurassic Park & World', category: 'adventure', studios: ['Universal Pictures'],
    ids: [945], queries: ['Jurassic Park', 'Jurassic World'], aliases: ['Jurassic Park', 'Jurassic World'],
    description: 'Les aventures au cœur des parcs peuplés de dinosaures.',
  },
  {
    slug: 'pirates-caribbean', name: 'Pirates des Caraïbes', category: 'adventure', studios: ['Disney'],
    ids: [295], queries: ['Pirates of the Caribbean', 'Pirates des Caraïbes'],
    aliases: ['Pirates of the Caribbean', 'Pirates des Caraïbes'],
    description: 'Les aventures fantastiques de Jack Sparrow.',
  },
  {
    slug: 'matrix', name: 'Matrix', category: 'science-fiction', studios: ['Warner Bros.'],
    ids: [2344], queries: ['The Matrix'], aliases: ['The Matrix'],
    description: 'La réalité n’est peut-être pas celle que l’on croit.',
  },
  {
    slug: 'alien', name: 'Alien', category: 'science-fiction', studios: ['20th Century Studios'],
    ids: [8091], queries: ['Alien'], aliases: ['Alien'],
    description: 'La saga de science-fiction et d’horreur autour du Xénomorphe.',
  },
  {
    slug: 'terminator', name: 'Terminator', category: 'science-fiction', studios: ['20th Century Studios'],
    ids: [528], queries: ['The Terminator', 'Terminator'], aliases: ['Terminator'],
    description: 'La lutte contre les machines et le futur qu’elles cherchent à imposer.',
  },
  {
    slug: 'die-hard', name: 'Die Hard', category: 'action', studios: ['20th Century Studios'],
    ids: [1570], queries: ['Die Hard'], aliases: ['Die Hard'],
    description: 'Les films d’action autour de John McClane.',
  },
  {
    slug: 'shrek', name: 'Shrek', category: 'animation', studios: ['DreamWorks Animation'],
    ids: [8917], queries: ['Shrek'], aliases: ['Shrek', 'Puss in Boots'],
    description: 'L’univers de Shrek et du Chat potté.',
  },
  { slug: 'james-bond', name: 'James Bond', category: 'action', studios: ['EON Productions'], queries: ['James Bond', '007'], aliases: ['James Bond', '007'], description: 'Les missions de l’agent secret le plus célèbre.' },
  { slug: 'rocky', name: 'Rocky & Creed', category: 'action', studios: ['Metro-Goldwyn-Mayer'], queries: ['Rocky', 'Creed'], aliases: ['Rocky', 'Creed'], description: 'Les combats et les héritiers de la saga Rocky.' },
  { slug: 'rambo', name: 'Rambo', category: 'action', studios: ['Lionsgate'], queries: ['Rambo'], aliases: ['Rambo'], description: 'Les films de la saga Rambo.' },
  { slug: 'bourne', name: 'Jason Bourne', category: 'action', studios: ['Universal Pictures'], queries: ['Jason Bourne', 'The Bourne'], aliases: ['Bourne'], description: 'Les thrillers d’espionnage autour de Jason Bourne.' },
  { slug: 'john-wick', name: 'John Wick', category: 'action', studios: ['Lionsgate'], queries: ['John Wick'], aliases: ['John Wick'], description: 'L’univers de John Wick et de sa confrérie.' },
  { slug: 'hunger-games', name: 'Hunger Games', category: 'science-fiction', studios: ['Lionsgate'], queries: ['The Hunger Games', 'Hunger Games'], aliases: ['Hunger Games'], featured: true, description: 'Les révoltes et les jeux de Panem.' },
  { slug: 'twilight', name: 'Twilight', category: 'fantasy', studios: ['Lionsgate'], ids: [33514], queries: ['The Twilight Saga', 'Twilight'], aliases: ['Twilight'], description: 'La saga fantastique Twilight.' },
  { slug: 'maze-runner', name: 'Le Labyrinthe', category: 'science-fiction', studios: ['20th Century Studios'], queries: ['The Maze Runner', 'Maze Runner'], aliases: ['Maze Runner'], description: 'Les épreuves et les mystères du Labyrinthe.' },
  { slug: 'divergent', name: 'Divergente', category: 'science-fiction', studios: ['Lionsgate'], queries: ['Divergent'], aliases: ['Divergent'], description: 'La dystopie de Divergente.' },
  { slug: 'narnia', name: 'Le Monde de Narnia', category: 'fantasy', studios: ['Disney', 'Walden Media'], queries: ['The Chronicles of Narnia', 'Narnia'], aliases: ['Narnia'], description: 'Les royaumes et les aventures de Narnia.' },
  { slug: 'back-to-the-future', name: 'Retour vers le futur', category: 'science-fiction', studios: ['Universal Pictures'], queries: ['Back to the Future', 'Retour vers le futur'], aliases: ['Back to the Future', 'Retour vers le futur'], description: 'Les voyages dans le temps de Marty et Doc.' },
  { slug: 'ghostbusters', name: 'SOS Fantômes', category: 'comedy', studios: ['Sony Pictures'], queries: ['Ghostbusters'], aliases: ['Ghostbusters'], description: 'Les chasseurs de fantômes et leur univers.' },
  { slug: 'planet-of-the-apes', name: 'La Planète des singes', category: 'science-fiction', studios: ['20th Century Studios'], queries: ['Planet of the Apes'], aliases: ['Planet of the Apes'], description: 'Les différentes époques de La Planète des singes.' },
  { slug: 'transformers', name: 'Transformers', category: 'science-fiction', studios: ['Hasbro', 'Paramount Pictures'], queries: ['Transformers'], aliases: ['Transformers'], description: 'Les Autobots et les Decepticons.' },
  { slug: 'predator', name: 'Predator', category: 'science-fiction', studios: ['20th Century Studios'], queries: ['Predator'], aliases: ['Predator'], description: 'Les affrontements contre les chasseurs extraterrestres.' },
  { slug: 'mad-max', name: 'Mad Max', category: 'action', studios: ['Warner Bros.'], queries: ['Mad Max'], aliases: ['Mad Max'], description: 'Les routes dévastées de l’univers Mad Max.' },
  { slug: 'men-in-black', name: 'Men in Black', category: 'science-fiction', studios: ['Sony Pictures'], queries: ['Men in Black'], aliases: ['Men in Black'], description: 'Les agents chargés de surveiller les extraterrestres.' },
  { slug: 'toy-story', name: 'Toy Story', category: 'animation', studios: ['Pixar', 'Disney'], queries: ['Toy Story'], aliases: ['Toy Story'], featured: true, description: 'Les aventures de Woody, Buzz et de leurs amis.' },
  { slug: 'ice-age', name: 'L’Âge de glace', category: 'animation', studios: ['20th Century Studios'], queries: ['Ice Age'], aliases: ['Ice Age'], description: 'La bande de l’Âge de glace.' },
  { slug: 'kung-fu-panda', name: 'Kung Fu Panda', category: 'animation', studios: ['DreamWorks Animation'], queries: ['Kung Fu Panda'], aliases: ['Kung Fu Panda'], description: 'Les aventures de Po et des Cinq Cyclones.' },
  { slug: 'how-to-train-your-dragon', name: 'Dragons', category: 'animation', studios: ['DreamWorks Animation'], queries: ['How to Train Your Dragon', 'Dragons'], aliases: ['How to Train Your Dragon'], description: 'Harold et Krokmou à travers les films de la franchise.' },
  { slug: 'madagascar', name: 'Madagascar', category: 'animation', studios: ['DreamWorks Animation'], queries: ['Madagascar'], aliases: ['Madagascar'], description: 'Alex, Marty, Melman, Gloria et les pingouins.' },
  { slug: 'despicable-me', name: 'Moi, moche et méchant', category: 'animation', studios: ['Illumination', 'Universal Pictures'], queries: ['Despicable Me', 'Minions'], aliases: ['Despicable Me', 'Minions'], description: 'Gru, les Minions et leurs aventures.' },
  { slug: 'cars', name: 'Cars', category: 'animation', studios: ['Pixar', 'Disney'], queries: ['Cars'], aliases: ['Cars'], description: 'Flash McQueen et l’univers de Cars.' },
  { slug: 'finding-nemo', name: 'Le Monde de Nemo', category: 'animation', studios: ['Pixar', 'Disney'], queries: ['Finding Nemo', 'Finding Dory'], aliases: ['Finding Nemo', 'Finding Dory'], description: 'Les aventures de Nemo et Dory.' },
  { slug: 'the-incredibles', name: 'Les Indestructibles', category: 'superheroes', studios: ['Pixar', 'Disney'], queries: ['The Incredibles'], aliases: ['The Incredibles'], description: 'La famille Parr et ses aventures de super-héros.' },
  { slug: 'monsters-inc', name: 'Monstres & Cie', category: 'animation', studios: ['Pixar', 'Disney'], queries: ['Monsters Inc', 'Monsters University'], aliases: ['Monsters Inc', 'Monsters University'], description: 'Les monstres de Monstropolis.' },
  { slug: 'frozen', name: 'La Reine des neiges', category: 'animation', studios: ['Disney'], queries: ['Frozen'], aliases: ['Frozen'], description: 'L’univers d’Arendelle.' },
  { slug: 'hotel-transylvania', name: 'Hôtel Transylvanie', category: 'animation', studios: ['Sony Pictures Animation'], queries: ['Hotel Transylvania'], aliases: ['Hotel Transylvania'], description: 'Dracula et sa famille de monstres.' },
  { slug: 'puss-in-boots', name: 'Le Chat potté', category: 'animation', studios: ['DreamWorks Animation'], queries: ['Puss in Boots'], aliases: ['Puss in Boots'], description: 'Les aventures du Chat potté.' },
  { slug: 'the-conjuring', name: 'Conjuring', category: 'horror', studios: ['Warner Bros.'], queries: ['The Conjuring', 'Annabelle'], aliases: ['The Conjuring', 'Annabelle'], featured: true, description: 'L’univers horrifique de Conjuring et de ses dérivés.' },
  { slug: 'insidious', name: 'Insidious', category: 'horror', studios: ['Sony Pictures'], queries: ['Insidious'], aliases: ['Insidious'], description: 'Les films de la saga Insidious.' },
  { slug: 'saw', name: 'Saw', category: 'horror', studios: ['Lionsgate'], queries: ['Saw'], aliases: ['Saw'], description: 'Les pièges et les énigmes de la saga Saw.' },
  { slug: 'scream', name: 'Scream', category: 'horror', studios: ['Paramount Pictures'], queries: ['Scream'], aliases: ['Scream'], description: 'Les films de la saga Scream.' },
  { slug: 'halloween', name: 'Halloween', category: 'horror', studios: ['Compass International'], queries: ['Halloween'], aliases: ['Halloween'], description: 'Michael Myers et les différents chapitres d’Halloween.' },
  { slug: 'evil-dead', name: 'Evil Dead', category: 'horror', studios: ['Ghost House Pictures'], queries: ['Evil Dead'], aliases: ['Evil Dead'], description: 'La saga horrifique Evil Dead.' },
  { slug: 'final-destination', name: 'Destination finale', category: 'horror', studios: ['New Line Cinema'], queries: ['Final Destination'], aliases: ['Final Destination'], description: 'Les films de Destination finale.' },
  { slug: 'resident-evil', name: 'Resident Evil', category: 'horror', studios: ['Constantin Film'], queries: ['Resident Evil'], aliases: ['Resident Evil'], description: 'L’univers Resident Evil au cinéma.' },
  { slug: 'paranormal-activity', name: 'Paranormal Activity', category: 'horror', studios: ['Paramount Pictures'], queries: ['Paranormal Activity'], aliases: ['Paranormal Activity'], description: 'Les phénomènes paranormaux de la franchise.' },
  { slug: 'childs-play', name: 'Chucky', category: 'horror', studios: ['Universal Pictures'], queries: ['Childs Play', 'Child’s Play', 'Chucky'], aliases: ['Childs Play', 'Chucky'], description: 'La saga de la poupée Chucky.' },
  { slug: 'nightmare-on-elm-street', name: 'Les Griffes de la nuit', category: 'horror', studios: ['New Line Cinema'], queries: ['A Nightmare on Elm Street'], aliases: ['Nightmare on Elm Street'], description: 'Freddy Krueger et les cauchemars d’Elm Street.' },
  { slug: 'friday-the-13th', name: 'Vendredi 13', category: 'horror', studios: ['Paramount Pictures'], queries: ['Friday the 13th'], aliases: ['Friday the 13th'], description: 'Les films de la saga Vendredi 13.' },
];

const FRANCHISE_SEARCH_SEEDS: SearchGroupSeed[] = [
  {
    slug: 'star-wars', name: 'Star Wars', category: 'science-fiction', studios: ['Lucasfilm', 'Star Wars'],
    queries: ['The Mandalorian', 'Andor', 'Ahsoka', 'Obi-Wan Kenobi', 'Star Wars: The Clone Wars', 'Star Wars Rebels'],
    aliases: ['The Mandalorian', 'Andor', 'Ahsoka', 'Obi-Wan Kenobi', 'The Clone Wars', 'Star Wars Rebels'],
    description: 'Les films et séries de la galaxie Star Wars.',
  },
  {
    slug: 'marvel-cinematic-universe', name: 'Marvel Cinematic Universe', category: 'superheroes', studios: ['Marvel Studios', 'Disney'],
    queries: ['Loki', 'WandaVision', 'Hawkeye', 'Moon Knight', 'Ms. Marvel', 'The Falcon and the Winter Soldier', 'She-Hulk'],
    aliases: ['Loki', 'WandaVision', 'Hawkeye', 'Moon Knight', 'Ms. Marvel', 'The Falcon and the Winter Soldier', 'She-Hulk'],
    description: 'Les films et séries de l’univers cinématographique Marvel.',
  },
  {
    slug: 'dc-universe', name: 'Univers DC', category: 'superheroes', studios: ['DC', 'Warner Bros.'],
    queries: ['Peacemaker', 'The Penguin', 'Doom Patrol', 'Titans', 'The Sandman'],
    aliases: ['Peacemaker', 'The Penguin', 'Doom Patrol', 'Titans', 'The Sandman'],
    description: 'Les séries et films inspirés des univers DC.',
  },
  {
    slug: 'middle-earth', name: 'Terre du Milieu', category: 'fantasy', studios: ['Warner Bros.', 'New Line Cinema'],
    queries: ['The Lord of the Rings: The Rings of Power'],
    aliases: ['The Rings of Power'],
    description: 'Les récits de la Terre du Milieu au cinéma et à la télévision.',
  },
  {
    slug: 'the-walking-dead', name: 'The Walking Dead', category: 'horror', studios: ['AMC'],
    queries: ['The Walking Dead', 'Fear the Walking Dead', 'The Walking Dead: Daryl Dixon', 'Dead City'],
    aliases: ['The Walking Dead', 'Fear the Walking Dead', 'Daryl Dixon', 'Dead City'],
    description: 'La franchise post-apocalyptique The Walking Dead.',
  },
  {
    slug: 'star-trek', name: 'Star Trek', category: 'science-fiction', studios: ['Paramount Pictures'],
    queries: ['Star Trek', 'Star Trek: Discovery', 'Star Trek: Picard', 'Strange New Worlds'],
    aliases: ['Star Trek', 'Star Trek: Discovery', 'Star Trek: Picard', 'Strange New Worlds'],
    description: 'Les séries et films de l’univers Star Trek.',
  },
  {
    slug: 'power-rangers', name: 'Power Rangers', category: 'action', studios: ['Hasbro'],
    queries: ['Power Rangers'],
    aliases: ['Power Rangers'],
    description: 'Les différentes équipes de Power Rangers.',
  },
  { slug: 'the-thundermans', name: 'The Thundermans', category: 'comedy', studios: ['Nickelodeon'], queries: ['The Thundermans', 'The Thundermans Return'], aliases: ['The Thundermans'], description: 'La famille Thunderman, entre série et films.' },
  { slug: 'paw-patrol', name: 'La Pat’ Patrouille', category: 'animation', studios: ['Spin Master', 'Nickelodeon'], queries: ['PAW Patrol', 'PAW Patrol: The Movie', 'PAW Patrol: The Mighty Movie'], aliases: ['PAW Patrol', 'Pat’ Patrouille'], description: 'Ryder et les chiots héroïques de la Grande Vallée.' },
  { slug: 'the-simpsons', name: 'Les Simpson', category: 'animation', studios: ['20th Television', 'Disney'], queries: ['The Simpsons', 'The Simpsons Movie'], aliases: ['The Simpsons', 'Simpsons'], description: 'La famille Simpson et les histoires de Springfield.' },
  { slug: 'scooby-doo', name: 'Scooby-Doo', category: 'animation', studios: ['Warner Bros.'], queries: ['Scooby-Doo', 'Scooby Doo'], aliases: ['Scooby-Doo', 'Scooby Doo'], description: 'Scooby-Doo et la bande de Mystères et Cie.' },
  { slug: 'avatar', name: 'Avatar', category: 'science-fiction', studios: ['20th Century Studios', 'Lightstorm Entertainment'], queries: ['Avatar', 'Avatar: The Way of Water'], aliases: ['Avatar'], description: 'L’univers de Pandora et les aventures des Na’vi.' },
];

const ANIME_SEARCH_SEEDS: SearchGroupSeed[] = [
  { slug: 'naruto', name: 'Naruto', category: 'anime', studios: ['Anime', 'Pierrot'], queries: ['Naruto', 'Naruto Shippuden', 'Boruto: Naruto Next Generations', 'The Last: Naruto the Movie', 'Boruto: Naruto the Movie'], aliases: ['Naruto', 'Naruto Shippuden', 'Boruto'], animeOnly: true, featured: true, description: 'Naruto, Shippuden et la nouvelle génération.' },
  { slug: 'one-piece', name: 'One Piece', category: 'anime', studios: ['Anime', 'Toei Animation'], queries: ['One Piece', 'One Piece Film: Red', 'One Piece Film: Z', 'One Piece Stampede'], aliases: ['One Piece'], animeOnly: true, featured: true, description: 'L’équipage au chapeau de paille et ses aventures.' },
  { slug: 'dragon-ball', name: 'Dragon Ball', category: 'anime', studios: ['Anime', 'Toei Animation'], queries: ['Dragon Ball', 'Dragon Ball Z', 'Dragon Ball Super', 'Dragon Ball Daima', 'Dragon Ball Super: Broly'], aliases: ['Dragon Ball'], animeOnly: true, featured: true, description: 'Goku, ses amis et les différentes générations de Dragon Ball.' },
  { slug: 'demon-slayer', name: 'Demon Slayer', category: 'anime', studios: ['Anime', 'ufotable'], queries: ['Demon Slayer: Kimetsu no Yaiba', 'Demon Slayer: Mugen Train'], aliases: ['Demon Slayer', 'Kimetsu no Yaiba'], animeOnly: true, featured: true, description: 'Le parcours de Tanjiro et des pourfendeurs de démons.' },
  { slug: 'attack-on-titan', name: 'L’Attaque des Titans', category: 'anime', studios: ['Anime', 'MAPPA', 'Wit Studio'], queries: ['Attack on Titan', 'Attack on Titan: The Last Attack'], aliases: ['Attack on Titan'], animeOnly: true, description: 'L’histoire des Titans et de l’humanité derrière les murs.' },
  { slug: 'jujutsu-kaisen', name: 'Jujutsu Kaisen', category: 'anime', studios: ['Anime', 'MAPPA'], queries: ['Jujutsu Kaisen', 'Jujutsu Kaisen 0'], aliases: ['Jujutsu Kaisen'], animeOnly: true, description: 'Yuji Itadori et le monde de l’exorcisme.' },
  { slug: 'my-hero-academia', name: 'My Hero Academia', category: 'anime', studios: ['Anime', 'Bones'], queries: ['My Hero Academia', 'My Hero Academia: Two Heroes', 'My Hero Academia: Heroes Rising'], aliases: ['My Hero Academia'], animeOnly: true, description: 'Les élèves de Yuei et les héros de demain.' },
  { slug: 'bleach', name: 'Bleach', category: 'anime', studios: ['Anime', 'Pierrot'], queries: ['Bleach', 'Bleach: Thousand-Year Blood War'], aliases: ['Bleach'], animeOnly: true, description: 'Ichigo et les aventures des Shinigami.' },
  { slug: 'pokemon', name: 'Pokémon', category: 'anime', studios: ['Anime', 'The Pokémon Company'], queries: ['Pokémon', 'Pokemon'], aliases: ['Pokémon', 'Pokemon'], animeOnly: true, description: 'Les aventures des dresseurs et de leurs Pokémon.' },
  { slug: 'detective-conan', name: 'Détective Conan', category: 'anime', studios: ['Anime', 'TMS Entertainment'], queries: ['Detective Conan', 'Case Closed'], aliases: ['Detective Conan', 'Case Closed'], animeOnly: true, description: 'Les enquêtes de Conan Edogawa.' },
  { slug: 'digimon', name: 'Digimon', category: 'anime', studios: ['Anime', 'Toei Animation'], queries: ['Digimon Adventure', 'Digimon'], aliases: ['Digimon'], animeOnly: true, description: 'Les enfants élus et leurs partenaires numériques.' },
  { slug: 'sword-art-online', name: 'Sword Art Online', category: 'anime', studios: ['Anime', 'A-1 Pictures'], queries: ['Sword Art Online'], aliases: ['Sword Art Online'], animeOnly: true, description: 'Les mondes virtuels de Kirito et Asuna.' },
  { slug: 'gundam', name: 'Gundam', category: 'anime', studios: ['Anime', 'Sunrise'], queries: ['Mobile Suit Gundam', 'Gundam'], aliases: ['Gundam'], animeOnly: true, description: 'Les grandes chroniques de l’univers Gundam.' },
  { slug: 'evangelion', name: 'Neon Genesis Evangelion', category: 'anime', studios: ['Anime', 'Gainax', 'Khara'], queries: ['Neon Genesis Evangelion', 'Evangelion'], aliases: ['Evangelion'], animeOnly: true, description: 'L’univers Evangelion et ses différentes versions.' },
  { slug: 'fate', name: 'Fate', category: 'anime', studios: ['Anime', 'ufotable'], queries: ['Fate/stay night', 'Fate/Zero', 'Fate/Grand Order'], aliases: ['Fate'], animeOnly: true, description: 'Les guerres du Graal et les différentes histoires Fate.' },
  { slug: 'sailor-moon', name: 'Sailor Moon', category: 'anime', studios: ['Anime', 'Toei Animation'], queries: ['Sailor Moon'], aliases: ['Sailor Moon'], animeOnly: true, description: 'Usagi et les guerrières Sailor.' },
  { slug: 'saint-seiya', name: 'Les Chevaliers du Zodiaque', category: 'anime', studios: ['Anime', 'Toei Animation'], queries: ['Saint Seiya', 'Knights of the Zodiac'], aliases: ['Saint Seiya', 'Knights of the Zodiac'], animeOnly: true, description: 'Les chevaliers et les combats mythologiques.' },
  { slug: 'jojos-bizarre-adventure', name: 'JoJo’s Bizarre Adventure', category: 'anime', studios: ['Anime', 'David Production'], queries: ['JoJo’s Bizarre Adventure', 'JoJo Bizarre Adventure'], aliases: ['JoJo'], animeOnly: true, description: 'Les différentes générations de la famille Joestar.' },
  { slug: 'hunter-x-hunter', name: 'Hunter × Hunter', category: 'anime', studios: ['Anime', 'Madhouse'], queries: ['Hunter x Hunter'], aliases: ['Hunter x Hunter'], animeOnly: true, description: 'Gon et les aventures des Hunters.' },
  { slug: 'fullmetal-alchemist', name: 'Fullmetal Alchemist', category: 'anime', studios: ['Anime', 'Bones'], queries: ['Fullmetal Alchemist', 'Fullmetal Alchemist: Brotherhood'], aliases: ['Fullmetal Alchemist'], animeOnly: true, description: 'Les frères Elric et leur quête de la pierre philosophale.' },
  { slug: 'inuyasha', name: 'Inuyasha', category: 'anime', studios: ['Anime', 'Sunrise'], queries: ['Inuyasha', 'Yashahime'], aliases: ['Inuyasha', 'Yashahime'], animeOnly: true, description: 'Inuyasha, Kagome et leurs suites.' },
  { slug: 'fairy-tail', name: 'Fairy Tail', category: 'anime', studios: ['Anime', 'A-1 Pictures'], queries: ['Fairy Tail', 'Fairy Tail: 100 Years Quest'], aliases: ['Fairy Tail'], animeOnly: true, description: 'Les aventures de la guilde Fairy Tail.' },
  { slug: 'tokyo-ghoul', name: 'Tokyo Ghoul', category: 'anime', studios: ['Anime', 'Pierrot'], queries: ['Tokyo Ghoul'], aliases: ['Tokyo Ghoul'], animeOnly: true, description: 'L’univers sombre de Tokyo Ghoul.' },
  { slug: 'chainsaw-man', name: 'Chainsaw Man', category: 'anime', studios: ['Anime', 'MAPPA'], queries: ['Chainsaw Man'], aliases: ['Chainsaw Man'], animeOnly: true, description: 'Denji et les chasseurs de démons.' },
  { slug: 'spy-x-family', name: 'Spy × Family', category: 'anime', studios: ['Anime', 'Wit Studio', 'CloverWorks'], queries: ['Spy x Family'], aliases: ['Spy x Family'], animeOnly: true, description: 'La famille Forger et ses missions secrètes.' },
  { slug: 'haikyu', name: 'Haikyu!!', category: 'anime', studios: ['Anime', 'Production I.G'], queries: ['Haikyu', 'Haikyuu'], aliases: ['Haikyu', 'Haikyuu'], animeOnly: true, description: 'Les matchs et la progression de Karasuno.' },
  { slug: 'vinland-saga', name: 'Vinland Saga', category: 'anime', studios: ['Anime', 'Wit Studio', 'MAPPA'], queries: ['Vinland Saga'], aliases: ['Vinland Saga'], animeOnly: true, description: 'Les voyages et les conflits de l’ère viking.' },
  { slug: 'blue-lock', name: 'Blue Lock', category: 'anime', studios: ['Anime', '8bit'], queries: ['Blue Lock'], aliases: ['Blue Lock'], animeOnly: true, description: 'Le projet Blue Lock et les jeunes attaquants.' },
  { slug: 'black-clover', name: 'Black Clover', category: 'anime', studios: ['Anime', 'Pierrot'], queries: ['Black Clover'], aliases: ['Black Clover'], animeOnly: true, description: 'Asta et les chevaliers-mages du royaume de Clover.' },
  { slug: 'the-seven-deadly-sins', name: 'Seven Deadly Sins', category: 'anime', studios: ['Anime', 'A-1 Pictures'], queries: ['The Seven Deadly Sins', 'Nanatsu no Taizai'], aliases: ['Seven Deadly Sins', 'Nanatsu no Taizai'], animeOnly: true, description: 'Les aventures des sept chevaliers légendaires.' },
  { slug: 'dr-stone', name: 'Dr. Stone', category: 'anime', studios: ['Anime', 'TMS Entertainment'], queries: ['Dr. Stone'], aliases: ['Dr. Stone'], animeOnly: true, description: 'Senku et la reconstruction de la civilisation par la science.' },
];

const normalizeText = (value: string): string => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const asNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= values.length) return;
      try {
        results[index] = await mapper(values[index]);
      } catch {
        results[index] = undefined as R;
      }
    }
  });
  await Promise.all(workers);
  return results;
}

function safeReadCache(cacheKey = CACHE_KEY): SagaGroup[] | null {
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timestamp?: number; groups?: SagaGroup[] };
    if (!parsed || Date.now() - asNumber(parsed.timestamp) > CACHE_TTL_MS || !Array.isArray(parsed.groups)) return null;
    return parsed.groups;
  } catch {
    return null;
  }
}

function safeWriteCache(groups: SagaGroup[], cacheKey = CACHE_KEY): void {
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), groups }));
  } catch {
    // Le cache est facultatif : le catalogue reste fonctionnel si le stockage est plein.
  }
}

function createGroup(seed: CollectionSeed | SearchGroupSeed): SagaGroup {
  return {
    slug: seed.slug,
    name: seed.name,
    description: seed.description,
    category: seed.category,
    studios: [...seed.studios],
    poster_path: null,
    backdrop_path: null,
    overview: '',
    items: [],
    source: 'tmdb-collection',
    collectionIds: [],
    featured: Boolean(seed.featured),
    chronologicalHints: seed.chronologicalHints,
    isAnime: seed.category === 'anime',
  };
}

function normalizeMedia(raw: any, mediaType: 'movie' | 'tv'): SagaMediaItem | null {
  const id = asNumber(raw?.id);
  if (!id) return null;
  const title = String(raw.title || raw.name || raw.original_title || raw.original_name || '').trim();
  if (!title) return null;
  return {
    id,
    media_type: mediaType,
    title,
    original_title: raw.original_title || raw.original_name || undefined,
    overview: String(raw.overview || ''),
    poster_path: raw.poster_path || null,
    backdrop_path: raw.backdrop_path || null,
    release_date: raw.release_date || raw.first_air_date || null,
    vote_average: asNumber(raw.vote_average),
    popularity: asNumber(raw.popularity),
    original_language: raw.original_language || undefined,
    origin_country: Array.isArray(raw.origin_country) ? raw.origin_country : undefined,
    genre_ids: Array.isArray(raw.genre_ids) ? raw.genre_ids.map(asNumber) : undefined,
  };
}

function isAnimeResult(raw: any): boolean {
  const language = String(raw?.original_language || '').toLowerCase();
  const countries: string[] = Array.isArray(raw?.origin_country) ? raw.origin_country : [];
  const genreIds: number[] = Array.isArray(raw?.genre_ids)
    ? raw.genre_ids.map(asNumber)
    : Array.isArray(raw?.genres)
      ? raw.genres.map((genre: any) => asNumber(genre?.id))
      : [];

  // Le pays/la langue seuls ne suffisent pas : on exclut les films live-action
  // chinois, japonais et les dramas qui étaient auparavant mélangés aux animés.
  if (!genreIds.includes(16)) return false;
  return language === 'ja'
    || (language === 'zh' && (countries.includes('CN') || countries.includes('TW')))
    || (language === 'ko' && countries.includes('KR'));
}

function matchesAliases(raw: any, aliases: string[]): boolean {
  const candidates = [
    raw?.title,
    raw?.name,
    raw?.original_title,
    raw?.original_name,
  ]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map((value) => normalizeText(value).replace(/^(the|a|an)\s+/, ''))
    .filter(Boolean);

  if (candidates.length === 0) return false;

  return aliases.some((alias) => {
    const needle = normalizeText(alias).replace(/^(the|a|an)\s+/, '');
    if (needle.length < 3) return false;
    return candidates.some((title) => {
      const paddedTitle = ' ' + title.replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
      const paddedNeedle = ' ' + needle.replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
      return paddedTitle.includes(paddedNeedle);
    });
  });
}

function mediaReleaseSort(a: SagaMediaItem, b: SagaMediaItem): number {
  const left = a.release_date || '9999-12-31';
  const right = b.release_date || '9999-12-31';
  return left.localeCompare(right) || a.title.localeCompare(b.title);
}

function mergeMediaItems(target: SagaGroup, items: SagaMediaItem[]): void {
  const known = new Set(target.items.map((item) => item.media_type + ':' + item.id));
  items.forEach((item) => {
    const key = item.media_type + ':' + item.id;
    if (!known.has(key)) {
      target.items.push(item);
      known.add(key);
    }
  });
  target.items.sort(mediaReleaseSort);
}

function updateGroupArtwork(group: SagaGroup, collection?: any): void {
  const firstWithPoster = group.items.find((item) => item.poster_path);
  const firstWithBackdrop = group.items.find((item) => item.backdrop_path);
  group.poster_path = collection?.poster_path || group.poster_path || firstWithPoster?.poster_path || firstWithBackdrop?.backdrop_path || null;
  group.backdrop_path = collection?.backdrop_path || group.backdrop_path || firstWithBackdrop?.backdrop_path || null;
  group.overview = collection?.overview || group.overview || firstWithPoster?.overview || group.description;
}

async function tmdbGet<T>(path: string, params: Record<string, unknown> = {}): Promise<T | null> {
  if (!TMDB_API_KEY) return null;
  try {
    const response = await axios.get<T>(TMDB_API + path, {
      params: { api_key: TMDB_API_KEY, language: getTmdbLanguage(), ...params },
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.data;
  } catch {
    return null;
  }
}

async function discoverCollectionSeed(seed: CollectionSeed): Promise<{ collections: any[]; seed: CollectionSeed }> {
  // Les IDs explicites sont des raccourcis, jamais une preuve d'appartenance.
  // On recherche aussi par nom, puis on revalide le vrai nom de chaque collection.
  const ids = new Set<number>(seed.ids || []);
  const searches = await mapWithConcurrency(seed.queries.slice(0, 2), 2, async (query) => {
    const response = await tmdbGet<{ results?: any[] }>('/search/collection', { query, include_adult: false, page: 1 });
    return Array.isArray(response?.results) ? response.results.slice(0, 5) : [];
  });
  searches.flat().forEach((collection: any) => {
    const id = asNumber(collection?.id);
    if (!id || !matchesAliases(collection, seed.aliases || [seed.name])) return;
    ids.add(id);
  });

  const details = await mapWithConcurrency(Array.from(ids).slice(0, 6), 4, async (id) => {
    return tmdbGet<any>('/collection/' + id);
  });
  const verified = details.filter((collection: any) =>
    collection
    && matchesAliases(collection, seed.aliases || [seed.name])
    && Array.isArray(collection.parts)
    && collection.parts.length >= 2
  );
  return { collections: verified, seed };
}

async function discoverSearchGroup(seed: SearchGroupSeed): Promise<{ seed: SearchGroupSeed; items: SagaMediaItem[] }> {
  const searchQueries = seed.queries.slice(0, seed.animeOnly ? 3 : 2);
  const responses = await mapWithConcurrency(searchQueries, 3, async (query) => {
    const response = await tmdbGet<{ results?: any[] }>('/search/multi', {
      query,
      include_adult: false,
      page: 1,
    });
    return Array.isArray(response?.results) ? response.results : [];
  });

  const items: SagaMediaItem[] = [];
  responses.flat().forEach((raw: any) => {
    if (raw?.media_type !== 'movie' && raw?.media_type !== 'tv') return;
    if (!matchesAliases(raw, seed.aliases)) return;
    if (seed.slug === 'avatar' && raw.media_type !== 'movie') return;
    if (seed.animeOnly && !isAnimeResult(raw)) return;
    const item = normalizeMedia(raw, raw.media_type);
    if (item) items.push(item);
  });
  return { seed, items };
}

function toCollectionMedia(parts: any[]): SagaMediaItem[] {
  return parts
    .map((part) => normalizeMedia(part, 'movie'))
    .filter((item): item is SagaMediaItem => Boolean(item))
    .sort(mediaReleaseSort);
}

function makeSlugFallback(name: string): string {
  return normalizeText(name).replace(/\s+/g, '-').replace(/^-|-$/g, '') || 'saga';
}

type PosterCache = { timestamp: number; paths: Record<string, string | null> };

function readPosterCache(): Record<string, string | null> {
  try {
    const raw = localStorage.getItem(POSTER_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PosterCache;
    if (!parsed || Date.now() - asNumber(parsed.timestamp) > CACHE_TTL_MS || !parsed.paths) return {};
    return parsed.paths;
  } catch {
    return {};
  }
}

function writePosterCache(paths: Record<string, string | null>): void {
  try {
    localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), paths }));
  } catch {
    // Le cache d'images reste facultatif.
  }
}

async function fetchMissingPoster(item: SagaMediaItem): Promise<string | null> {
  const endpoint = item.media_type === 'movie' ? '/movie/' : '/tv/';
  const language = getTmdbLanguage().split('-')[0];
  const images = await tmdbGet<{ posters?: Array<{ file_path?: string; iso_639_1?: string | null; vote_average?: number }> }>(
    endpoint + item.id + '/images',
    { include_image_language: language + ',en,null' },
  );
  const posters = Array.isArray(images?.posters) ? images.posters.filter((poster) => poster.file_path) : [];
  posters.sort((left, right) => {
    const rank = (poster: { iso_639_1?: string | null; vote_average?: number }) =>
      poster.iso_639_1 === language ? 0 : poster.iso_639_1 === 'en' ? 1 : poster.iso_639_1 == null ? 2 : 3;
    return rank(left) - rank(right) || asNumber(right.vote_average) - asNumber(left.vote_average);
  });
  return posters[0]?.file_path || null;
}

async function hydrateMissingPosters(groups: SagaGroup[]): Promise<void> {
  const posterCache = readPosterCache();
  const uniqueItems = new Map<string, SagaMediaItem>();
  groups.forEach((group) => group.items.forEach((item) => {
    if (!item.poster_path) uniqueItems.set(item.media_type + ':' + item.id, item);
  }));

  const pending = Array.from(uniqueItems.entries())
    .filter(([key]) => !(key in posterCache))
    .sort((left, right) => right[1].popularity - left[1].popularity)
    .slice(0, 48);

  const resolved = await mapWithConcurrency(pending, 3, async ([key, item]) => ({
    key,
    path: await fetchMissingPoster(item),
  }));
  resolved.forEach(({ key, path }) => { posterCache[key] = path; });

  groups.forEach((group) => group.items.forEach((item) => {
    const path = posterCache[item.media_type + ':' + item.id];
    if (!item.poster_path && path) item.poster_path = path;
  }));

  if (pending.length > 0) writePosterCache(posterCache);
}

async function buildSagaCatalog(
  collectionSeeds: CollectionSeed[],
  searchSeeds: SearchGroupSeed[],
  cacheKey: string,
  forceRefresh: boolean,
): Promise<SagaGroup[]> {
  if (!forceRefresh) {
    const cached = safeReadCache(cacheKey);
    if (cached) {
      // Hydratation progressive : les premières images manquantes sont récupérées
      // au premier passage, puis les suivantes lors des ouvertures ultérieures.
      await hydrateMissingPosters(cached);
      cached.forEach((group) => updateGroupArtwork(group));
      safeWriteCache(cached, cacheKey);
      return cached;
    }
  }
  if (!TMDB_API_KEY) return [];

  const groups = new Map<string, SagaGroup>();
  const collectionResults = await mapWithConcurrency(collectionSeeds, 4, discoverCollectionSeed);

  collectionResults.forEach(({ collections, seed }) => {
    const group = groups.get(seed.slug) || createGroup(seed);
    collections.forEach((collection) => {
      const parts = Array.isArray(collection?.parts) ? collection.parts : [];
      const items = toCollectionMedia(parts);
      if (items.length < 2) return;
      const id = asNumber(collection.id);
      if (id && !group.collectionIds.includes(id)) group.collectionIds.push(id);
      mergeMediaItems(group, items);
      updateGroupArtwork(group, collection);
    });
    if (group.items.length >= 2) groups.set(seed.slug, group);
  });

  const searchResults = await mapWithConcurrency(searchSeeds, 4, discoverSearchGroup);
  searchResults.forEach(({ seed, items }) => {
    if (items.length < 2) return;
    const group = groups.get(seed.slug) || createGroup(seed);
    group.source = group.items.length > 0 ? 'mixed' : 'franchise-search';
    group.isAnime = group.isAnime || Boolean(seed.animeOnly);
    if (group.items.length === 0) group.description = seed.description;
    mergeMediaItems(group, items);
    if (seed.studios.length > 0) group.studios = Array.from(new Set([...group.studios, ...seed.studios]));
    if (seed.chronologicalHints?.length) group.chronologicalHints = seed.chronologicalHints;
    if (seed.featured) group.featured = true;
    updateGroupArtwork(group);
    if (group.items.length >= 2) groups.set(seed.slug, group);
  });

  const result = Array.from(groups.values())
    .filter((group) => group.items.length >= 2)
    .map((group) => ({
      ...group,
      items: [...group.items].sort(mediaReleaseSort),
      collectionIds: [...new Set(group.collectionIds)],
    }))
    .sort((a, b) => Number(b.featured) - Number(a.featured)
      || b.items.length - a.items.length
      || a.name.localeCompare(b.name));

  // Complète les affiches manquantes depuis TMDB, sans bloquer plus de 48 images
  // par index. Les chemins trouvés sont mis en cache et réutilisés partout.
  await hydrateMissingPosters(result);
  result.forEach((group) => updateGroupArtwork(group));
  safeWriteCache(result, cacheKey);
  return result;
}

export async function fetchSagaCatalog(forceRefresh = false): Promise<SagaGroup[]> {
  return buildSagaCatalog(
    COLLECTION_SEEDS,
    [...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS],
    CACHE_KEY,
    forceRefresh,
  );
}

/** Lightweight set used by the home hero: only featured franchises are resolved. */
export async function fetchFeaturedSagaCatalog(forceRefresh = false): Promise<SagaGroup[]> {
  const featuredCollectionSeeds = COLLECTION_SEEDS.filter((seed) => seed.featured);
  const featuredSlugs = new Set(featuredCollectionSeeds.map((seed) => seed.slug));
  const featuredSearchSeeds = [...FRANCHISE_SEARCH_SEEDS, ...ANIME_SEARCH_SEEDS].filter(
    (seed) => seed.featured || featuredSlugs.has(seed.slug),
  );
  return buildSagaCatalog(
    featuredCollectionSeeds,
    featuredSearchSeeds,
    CACHE_KEY + '_featured',
    forceRefresh,
  );
}

/**
 * Returns the same daily hero order for every visitor.
 * Each saga leads exactly once per cycle before the next cycle reshuffles the list.
 * The 24-hour slot is based on UTC day boundaries to keep the homepage consistent globally.
 */
export function getDailySagaRotation(groups: SagaGroup[], timestamp = Date.now()): SagaGroup[] {
  const unique = Array.from(new Map(groups.filter((group) => group.items.length >= 2).map((group) => [group.slug, group])).values())
    .sort((a, b) => a.slug.localeCompare(b.slug));
  const count = unique.length;
  if (count < 2) return unique;

  const dayNumber = Math.floor(timestamp / 86_400_000);
  const cycleNumber = Math.floor(dayNumber / count);
  const position = dayNumber % count;
  const seedText = cycleNumber + ':' + unique.map((group) => group.slug).join('|');
  let seed = 2166136261;
  for (let index = 0; index < seedText.length; index += 1) {
    seed ^= seedText.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }
  let randomState = seed >>> 0 || 1;
  const shuffled = [...unique];
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 0x1_0000_0000;
  };
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return [...shuffled.slice(position), ...shuffled.slice(0, position)];
}

export function sortSagaItems(group: SagaGroup, order: SagaOrder): SagaMediaItem[] {
  const items = [...group.items];
  if (order === 'chronological' && group.chronologicalHints?.length) {
    const hints = group.chronologicalHints.map(normalizeText);
    const score = (item: SagaMediaItem) => {
      const title = normalizeText(item.title + ' ' + (item.original_title || ''));
      const index = hints.findIndex((hint) => title.includes(hint) || hint.includes(title));
      return index < 0 ? Number.MAX_SAFE_INTEGER : index;
    };
    return items.sort((a, b) => score(a) - score(b) || mediaReleaseSort(a, b));
  }
  return items.sort(mediaReleaseSort);
}

export function getSagaCounts(group: SagaGroup): { movies: number; series: number; total: number } {
  const movies = group.items.filter((item) => item.media_type === 'movie').length;
  const series = group.items.filter((item) => item.media_type === 'tv').length;
  return { movies, series, total: movies + series };
}

export function getSagaSlugForTitle(title: string): string {
  return makeSlugFallback(title);
}


/** Fetch one exact TMDB collection even when its search term is not in the discovery seed list. */
export async function fetchSagaCollection(collectionId: number): Promise<SagaGroup | null> {
  if (!Number.isFinite(collectionId) || collectionId <= 0) return null;
  const collection = await tmdbGet<any>('/collection/' + collectionId);
  if (!collection || !Array.isArray(collection.parts)) return null;
  const items = toCollectionMedia(collection.parts);
  if (items.length < 2) return null;
  const name = String(collection.name || 'Collection');
  const animeItems = items.filter((item) => item.genre_ids?.includes(16)
    && (item.original_language === 'ja'
      || (item.original_language === 'zh' && (item.origin_country?.includes('CN') || item.origin_country?.includes('TW')))));
  const isAnime = animeItems.length >= Math.ceil(items.length / 2);
  const group: SagaGroup = {
    slug: 'collection-' + collectionId,
    name,
    description: String(collection.overview || 'Les films réunis dans cette collection.'),
    category: isAnime ? 'anime' : 'adventure',
    studios: isAnime ? ['Anime'] : [],
    poster_path: collection.poster_path || items.find((item) => item.poster_path)?.poster_path || null,
    backdrop_path: collection.backdrop_path || items.find((item) => item.backdrop_path)?.backdrop_path || null,
    overview: String(collection.overview || ''),
    items,
    source: 'tmdb-collection',
    collectionIds: [collectionId],
    featured: false,
    isAnime,
  };
  await hydrateMissingPosters([group]);
  updateGroupArtwork(group, collection);
  return group;
}
