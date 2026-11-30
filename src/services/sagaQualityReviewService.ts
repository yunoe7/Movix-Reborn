// Résolution prudence des logos et contrôles de qualité de la phase 2.
// Aucune image n'est remplacée ici : on choisit uniquement une source vérifiée
// pour le rapport de maintenance.

export interface SagaLogoRecord {
  slug: string;
  path?: string | null;
  work?: string | null;
  language?: string | null;
  width?: number | null;
  height?: number | null;
  source: string;
  transparent?: boolean | null;
  score?: number | null;
  valid?: boolean;
}

const languageRank = (language?: string | null): number => {
  const value = String(language || '').toLowerCase();
  if (value === 'fr') return 3;
  if (value === 'en') return 2;
  if (!value || value === 'null') return 1;
  return 0;
};

export interface TmdbLogoCandidate {
  file_path?: string | null;
  iso_639_1?: string | null;
  vote_average?: number | null;
  width?: number | null;
  height?: number | null;
}

/**
 * Classe tous les logos TMDB candidats d'une saga avant d'en choisir un.
 * Le rang linguistique prime sur l'ordre des œuvres et sur les votes : une
 * interface FR ne doit pas afficher un logo anglais trouvé sur une œuvre
 * précédente alors qu'un logo français existe sur une œuvre suivante.
 */
export function pickBestTmdbLogo<T extends TmdbLogoCandidate>(
  logos: T[],
  preferredLanguage: string = 'fr',
): T | null {
  const preferred = String(preferredLanguage || 'fr').split('-')[0].toLowerCase();
  const rank = (logo: T): number => {
    const language = String(logo.iso_639_1 || '').toLowerCase();
    if (language === preferred) return 0;
    if (language === 'en') return 1;
    if (!language || language === 'null') return 2;
    return 3;
  };
  return [...logos]
    .filter((logo) => Boolean(logo.file_path))
    .sort((left, right) => (
      rank(left) - rank(right)
      || Number(right.vote_average || 0) - Number(left.vote_average || 0)
      || Number(right.width || 0) - Number(left.width || 0)
      || Number(right.height || 0) - Number(left.height || 0)
    ))[0] || null;
}

/**
 * Choisit le logo d'une saga parmi plusieurs artefacts, en refusant les entrées
 * périmées, les chemins absents, les logos d'une autre saga et les images
 * explicitement marquées comme non transparentes ou trop petites.
 */
export function pickVerifiedLogo(
  records: SagaLogoRecord[],
  slug: string,
): SagaLogoRecord | null {
  const candidates = records.filter((record) => {
    if (record.slug !== slug || record.valid === false) return false;
    if (typeof record.path !== 'string' || !record.path.startsWith('/')) return false;
    if (record.transparent === false) return false;
    if (typeof record.width === 'number' && record.width > 0 && record.width < 240) return false;
    if (typeof record.height === 'number' && record.height > 0 && record.height < 50) return false;
    return true;
  });
  candidates.sort((left, right) => (
    (right.score || 0) - (left.score || 0)
    || languageRank(right.language) - languageRank(left.language)
    || (Number(right.width) || 0) - (Number(left.width) || 0)
    || left.source.localeCompare(right.source)
  ));
  return candidates[0] || null;
}
