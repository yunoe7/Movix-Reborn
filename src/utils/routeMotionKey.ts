/** Clé stable : changer l'ID d'une fiche ne rerend pas toute la coque de route. */
export const getRouteMotionKey = (pathname: string): string => {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && ['movie', 'tv', 'person', 'sagas', 'provider'].includes(parts[0])) {
    return `/${parts[0]}/${parts[1]}`;
  }
  return pathname || '/';
};
