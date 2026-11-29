/** Replacements d'image locaux : un échec réseau ne doit pas déclencher un
 *  second appel réseau vers un service de placeholder externe. */
const svgDataUrl = (width: number, height: number, label: string, background: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="100%" height="100%" fill="${background}"/>` +
    `<text x="50%" y="50%" fill="#9aa5b1" font-size="28" font-family="Arial, sans-serif" ` +
    `text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`,
  )}`;

export const POSTER_PLACEHOLDER = svgDataUrl(500, 750, 'MOVIX', '#111827');
export const HISTORY_POSTER_PLACEHOLDER = svgDataUrl(150, 225, 'MOVIX', '#1f1f1f');
export const SEARCH_POSTER_PLACEHOLDER = svgDataUrl(200, 300, 'MOVIX', '#1f2937');
