# Audit des associations du catalogue Sagas (PR #227)

## Périmètre

- Branche : `fix/saga-catalog-associations`, créée depuis `origin/audit/fix-saga-catalog` (PR #227).
- Surface auditée : `sagaCatalogCore.ts`, `sagaDiscoveryService.ts`, `Sagas.tsx`, `SagaDetails.tsx`, `sagaStudioIdentity.ts`, `tests/sagaCatalogIntegrity.test.ts`.
- Règle directrice : une œuvre n’est publiée que si son appartenance est vérifiée par une relation explicite (collection TMDB officielle curatée ou entrée curatée avec identifiant TMDB et preuve). Un alias, un studio, un genre ou un résultat de recherche ne constituent jamais une preuve.

## Modes de défaillance identifiés avant correction

| # | Défaillance | Reproduction dans le code actuel | Correctif prévu |
| --- | --- | --- | --- |
| 1 | Alias = preuve d’appartenance | `discoverSearchGroup()` accepte tout `/search/multi` passant `matchesAliases()` | Remplacer par une résolution par identifiant curaté ; l’alias ne sert qu’à décrire le groupe |
| 2 | Découverte non contrôlée de collections | `discoverCollectionSeed()` ajoute tout résultat `/search/collection` dont le nom contient un alias | Ne garder que les IDs de collections explicitement vérifiés et vérifier leur nom officiel |
| 3 | Univers multiples fusionnés | `dc-universe` regroupe Batman, Superman, Titans, Doom Patrol, Peacemaker, Penguin | Séparer par continuité vérifiée ; mettre en attente les groupes sans preuve |
| 4 | Médias mal typés | `/search/multi` peut fournir une série pour une saga film et inversement | Résolution par `(media_type, id)` curaté ; rejet des types non autorisés |
| 5 | Animations asiatiques sur-classées | `isAnimeResult()` accepte coréen/chinois avec genre 16 | Limiter aux animations japonaises ; un drama ou un film live-action reste hors anime |
| 6 | Collection arbitraire consultable | `/sagas/collection-<id>` accepte n’importe quel ID TMDB | Résoudre uniquement les IDs curatés, sans charger tout le catalogue |
| 7 | Cache validé seulement au niveau du groupe | `isValidCachedCatalog()` ne contrôle pas les œuvres | Valider chaque œuvre (ID, type, titre, date) et l’appartenance |
| 8 | Logos générés présentés comme officiels | `sagaStudioIdentity.ts` produit des monogrammes `data:` | Remplacer par des fichiers locaux vérifiés ; fallback textuel neutre |
| 9 | Filiale/société mère confondues | Risque d’attribution croisée Warner Bros./New Line, Disney/Marvel | Table stricte nom → fichier, unicité testée |
| 10 | Trop peu de preuves | Aucune clé TMDB dans ce checkout | Les cas non vérifiés sont listés publiquement en attente, jamais inventés |

## Méthode

1. Écrire les tests de non-régression avant les corrections (ils échouent actuellement).
2. Introduire un référentiel d’appartenance centralisé : identifiant stable, nom officiel, alias non probants, collections vérifiées, œuvres autorisées, exclusions, types de média, continuité, studios, relations explicites.
3. Ne diffuser que les groupes dont l’appartenance est vérifiée. Les autres restent en attente et sont documentés.
4. Remplacer les monogrammes par des logos locaux vérifiés, ou par un fallback textuel neutre.
5. Exécuter ESLint ciblé, TypeScript ciblé, tests Node et build de production.

## État des tests avant correction

`node --test tests/sagaAssociationIntegrity.test.ts tests/sagaStudioLogoIntegrity.test.ts` échoue sur l’absence du référentiel d’appartenance et sur les logos générés. Les tests existants `tests/sagaCatalogIntegrity.test.ts` ont été durcis sur l’anime japonais, la validation cache par œuvre et l’absence de monogramme.

Ce document sera complété avec les sources des logos, les IDs vérifiés, les counts finaux et les cas en attente avant la demande de review.
