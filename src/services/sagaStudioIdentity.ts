// Identité visuelle des studios/univers affichés dans le filtre Sagas.
// Chaque logo est une ressource locale ou distante vérifiée, associée explicitement à une seule
// marque. Les marques sans logo officiel vérifié n'ont aucune image : l'interface
// conserve leur tuile uniforme vide, sans fabriquer de logo de remplacement.
import { getPublishedStudioIdentities, STUDIO_IDENTITIES, type StudioIdentity } from './studioIdentity.ts';

export type StudioLogo = {
  name: string;
  match: string[];
  src: string;
  verified: boolean;
};

const toLogo = (entry: StudioIdentity): StudioLogo => ({
  name: entry.name,
  match: [entry.name.toLocaleLowerCase(), ...entry.aliases.map((alias) => alias.toLocaleLowerCase())],
  src: entry.logo ? (entry.logo.startsWith('https://') ? entry.logo : `/logos/studios/${entry.logo}`) : '',
  verified: Boolean(entry.logo),
});

// Le filtre n'expose que les identités publiées, jamais les libellés historiques
// ou les catégories éditoriales conservés uniquement pour les anciens caches.
export const STUDIO_LOGOS: StudioLogo[] = getPublishedStudioIdentities()
  .map(toLogo)
  .sort((left, right) => left.name.localeCompare(right.name));

// Les libellés non publiés restent consultables pour reconnaître un ancien
// cache, sans jamais produire de faux logo ni réintroduire le libellé dans l'UI.
export const getStudioLogo = (studio: string): string | undefined => {
  const normalized = studio.toLocaleLowerCase();
  const entry = STUDIO_IDENTITIES.find((candidate) => (
    candidate.name.toLocaleLowerCase() === normalized
    || candidate.aliases.some((alias) => alias.toLocaleLowerCase() === normalized)
  ));
  return entry?.logo ? (entry.logo.startsWith('https://') ? entry.logo : `/logos/studios/${entry.logo}`) : undefined;
};
