/**
 * Ancien fallback de route autonome.
 *
 * La barre globale `TopProgressBar` écoute déjà tous les chargements de chunk
 * (`lazyWithRetry`) et vit au niveau App. Afficher une seconde barre ici
 * produisait deux indicateurs superposés au même endroit. Le fallback reste
 * monté pendant l'import mais ne dessine plus rien : la Transition de route
 * et le skeleton éventuel suffisent à garder la page stable.
 */
export const RouteProgressBar = () => null;
