# Audit de la section Saga — 29 novembre 2026

Branche : `audit/fix-saga-catalog` (créée depuis `origin/main` après `git fetch`).
Périmètre : catalogue Sagas & franchises, page d'accueil, pages de détail film et saga, i18n FR/EN.

## 1. Cartographie

| Couche | Fichier | Rôle |
| --- | --- | --- |
| Données / découverte | `src/services/sagaDiscoveryService.ts` | 57 graines de collections TMDB, 12 graines de recherches "franchise", 31 graines anime ; cache localStorage 12 h ; fusion, dédup, artwork, rotation quotidienne |
| Page catalogue | `src/pages/Sagas.tsx` | Bandeau à la une, recherche, filtres catégorie/studio, rails par catégorie, états loading/erreur, logos studios |
| Page détail | `src/pages/SagaDetails.tsx` | Ordre de sortie / chronologique, carousel, lien vers chaque fiche |
| Bandeau accueil | `src/components/SagaFeaturedBanner.tsx` | Rotation quotidienne deterministic du même index |
| Lien film → saga | `src/pages/MovieDetails.tsx` | `/sagas/collection-<id>` via `belongs_to_collection` |
| Carousel catalogue | `src/components/EmblaCarousel.tsx` | `media_type === 'collection'` → `/sagas/collection-<id>` |
| Navigation | `src/routing/registry.tsx`, `src/components/Header.tsx` | Routes `/sagas`, `/sagas/:slug`, entrée de menu |
| Traductions | `src/i18n/locales/fr.json`, `en.json` | Clés `sagas.*` (FR/EN synchronisées avant correction) |

Flux : `TMDB /search/collection` + `/collection/:id` + `/search/multi` → normalisation → fusion par slug →
déduplication par `(media_type, id)` → cache local → recherche/filtres → carousel.

## 2. Inventaire statique (avant correction)

- 57 graines de collections TMDB, 12 graines de franchises (films/séries), 31 graines anime.
- 100 définitions de graines, 97 slugs uniques (`star-wars`, `marvel-cinematic-universe`, `middle-earth` existent dans deux listes pour fusionner films + séries).
- 9 catégories : action, aventure, fantastique, science-fiction, super-héros, animation, horreur, comédie, anime.
- Identifiants TMDB explicites présents dans le code : 10 (Star Wars), 1241 (Harry Potter), 531241 (Spider-Man), 86311 / 131295 / 131296 / 131292 (MCU), 748 (X-Men), 119 / 121938 (Terre du Milieu), 8250 / 9485 (Fast & Furious), 87359 (Mission: Impossible), 945 (Jurassic Park), 295 (Pirates), 2344 (Matrix), 8091 (Alien), 528 (Terminator), 1570 (Die Hard), 8917 (Shrek), 33514 (Twilight). Aucun identifiant nouveau n'est inventé pendant cet audit.
- Le nombre réel d'œuvres par saga dépend de la réponse TMDB : aucun `.env` n'est présent dans ce checkout, donc la clé `VITE_TMDB_API_KEY` est absente et le catalogue live ne peut pas être généré ici.

## 3. Modes de défaillance identifiés

1. **Affiches interverties avec des backdrops** : `updateGroupArtwork` utilise `firstWithBackdrop.backdrop_path` comme `poster_path`. Une image 16:9 est donc affichée dans un conteneur 2:3 — vous demandez explicitement de ne jamais utiliser une image inadaptée comme affiche.
2. **Logos studios incorrects et partagés** : 24 URLs Brandfetch sont réparties sur 24 entrées, mais plusieurs studios distincts pointent vers le même fichier (`New Line Cinema` et `Warner Bros.` partagent `idTzC5o569` ; `Anime`, `ufotable` et `Crunchyroll` partagent `id0XKwSDEq` ; `A-1 Pictures`, `CloverWorks` et `Wit Studio` partagent `id0944pKEt`, etc.). Vérification réseau : `idTzC5o569/theme/light/logo.svg` renvoie le bouclier Warner Bros. Il est donc attribué à tort à New Line Cinema. De plus `getStudioLogo` fait une correspondance par sous-chaîne : `'anime'` correspond à toutes les graines anime, `'dc'` à n'importe quel studio contenant « dc ».
3. **Recherche non normalisée** : `Sagas.tsx` utilise `toLocaleLowerCase()` sans retirer les diacritiques et n'inclut pas les titres originaux. « detective conan » ne trouve pas « Détective Conan », « Pokemon » ne trouve un titre qu'au hasard des alias.
4. **Requêtes de découverte tronquées** : `/search/multi` n'utilise que les 2 premières requêtes des graines non-anime (3 pour l'anime). Les œuvres ajoutées en fin de liste (`Shang-Chi`, `Eternals`, films DC, etc.) ne sont donc jamais découvertes.
5. **Franchises absentes** : aucune graine ne couvre les films DC (Batman/Superman/Justice League) ni plusieurs sagas animées majeures, alors que la section se présente comme un catalogue de franchises.
6. **Cache non validé** : `safeReadCache` fait confiance à n'importe quel tableau JSON. Une version antérieure ou un stockage corrompu peut réinjecter des groupes sans `items`, sans `slug` ou avec des champs obsolètes pendant 12 h.
7. **Détail collection direct sans métadonnées** : `/sagas/collection-<id>` recrée un groupe générique (`category: adventure`, aucun `chronologicalHints`) même quand l'identifiant correspond à une saga curatée.
8. **Libellés d'interface non traduits** : « Défiler les studios… », « N univers », « N titres » sont codés en dur en français dans `Sagas.tsx` alors que les clés `sagas.*` existent en FR/EN.
9. **Doublons inter-sagas non contrôlés** : `puss-in-boots` est à la fois une collection autonome et un dérivé de `shrek` ; `Spider-Man` est dans MCU et dans sa propre saga ; `Alien` et `Predator` se croisent via `Alien vs. Predator`. Ce sont des chevauchements *justifiés* par des relations officielles, mais ils doivent être explicites et documentés, pas subis.
10. **Aucun test** du catalogue Saga : ni test isolé, ni scénario E2E ne couvre la fusion, le dédup, la classification anime, l'artwork, la rotation ou les filtres. Les régressions précédentes (`#225`) ont precisely porté sur ces points.

## 4. Ce que les E2E existants ne couvrent pas

Aucun scénario `tests/*.browser.*` n'ouvre `/sagas`. Les tests navigateur ne peuvent pas non plus être lancés dans ce checkout : pas de clé TMDB (donc pas de catalogue à afficher) et aucune demande explicite d'ouvrir un panneau navigateur ou un serveur de dev. Les défaillances 1 à 8 sont donc reproductibles sans réseau et sont couvertes par des tests isolés avec fixtures, écrits **avant** les corrections et avec des assertions indépendantes de l'implémentation (données et comportements observés, pas de regex sur le code).

## 5. Décisions

- Ne pas inventer d'identifiants TMDB : seuls les IDs déjà présents sont conservés ; les compléments se font par requêtes + alias validés par le nom renvoyé par TMDB.
- Ne pas supprimer les petites sagas ni fusionner des franchises distinctes. Les chevauchements listés au point 9 sont documentés comme légitimes.
- Remplacer les logos distants non vérifiables par une identité textuelle déterministe (monogramme + nom), autorisée explicitement comme fallback propre et cohérent. Aucune image distante cassée ou mal associée ne reste dans le filtre studios.
- Ne jamais utiliser un backdrop en lieu et place d'une affiche.
- Centraliser la logique pure dans `src/services/sagaCatalogCore.ts` pour la rendre testable sans navigateur, puis garder `sagaDiscoveryService.ts` comme seule couche d'accès TMDB/localStorage.
