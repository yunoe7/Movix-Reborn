// Identité visuelle des studios/univers du filtre Sagas.
// Les logos distants Brandfetch étaient attribués à plusieurs studios distincts
// (et non vérifiables dans ce checkout) : chaque univers reçoit donc un logo SVG
// local, déterministe et unique, généré à partir de son monogramme.
import { ANIME_SEARCH_SEEDS, COLLECTION_SEEDS, FRANCHISE_SEARCH_SEEDS } from './sagaCatalogCore.ts';

export type StudioIdentity = {
  name: string;
  match: string[];
  src: string;
};

export const getStudioMonogram = (studio: string): string => {
  const cleaned = studio.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.slice(0, 2).map((word) => word.slice(0, 1)).join('').toUpperCase();
  return (words[0] || studio).slice(0, 3).toUpperCase();
};

const escapeXml = (value: string): string => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

const makeLocalLogo = (studio: string): string => {
  const monogram = escapeXml(getStudioMonogram(studio));
  const title = escapeXml(studio);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 80" role="img">'
    + '<title>' + title + '</title>'
    + '<rect width="160" height="80" rx="14" fill="#f0f0f0"/>'
    + '<text x="80" y="54" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="700" fill="#252525">'
    + monogram + '</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};

const ALL_STUDIOS = Array.from(new Set([
  ...COLLECTION_SEEDS,
  ...FRANCHISE_SEARCH_SEEDS,
  ...ANIME_SEARCH_SEEDS,
].flatMap((seed) => seed.studios))).sort((a, b) => a.localeCompare(b));

export const STUDIO_LOGOS: StudioIdentity[] = ALL_STUDIOS.map((name) => ({
  name,
  match: [name.toLocaleLowerCase()],
  src: makeLocalLogo(name),
}));

export const getStudioLogo = (studio: string): string | undefined =>
  STUDIO_LOGOS.find((entry) => entry.match.includes(studio.toLocaleLowerCase()))?.src;
