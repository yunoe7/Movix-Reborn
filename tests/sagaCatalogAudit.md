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

## 6. Corrections apportées

| # | Correction | Fichiers |
| --- | --- | --- |
| 1 | Plus aucun backdrop n'est utilisé comme affiche : `updateGroupArtwork`, carte à la une, bandeau d'accueil et fiche saga passent par `pickSagaPoster` | `sagaCatalogCore.ts`, `Sagas.tsx`, `SagaFeaturedBanner.tsx`, `SagaDetails.tsx` |
| 2 | Les 24 entrées Brandfetch (dont plusieurs partagées entre studios distincts) sont remplacées par 50 logos SVG locaux déterministes (monogramme + nom), un par studio/univers | `sagaStudioIdentity.ts`, `Sagas.tsx` |
| 3 | Recherche normalisée (diacritiques, casse, titres originaux) et filtres catégorie/studio/recherche centralisés et combinables | `sagaCatalogCore.ts`, `Sagas.tsx` |
| 4 | Limites de requêtes portées de 2/3 à 6/5 par graine, pour atteindre les volets tardifs | `sagaCatalogCore.ts`, `sagaDiscoveryService.ts` |
| 5 | `The Sandman` retiré de la franchise DC (univers autonome) ; 7 branches cinéma DC ajoutées (Batman, Superman, Wonder Woman, Justice League, The Flash, Aquaman, Suicide Squad) | `sagaCatalogCore.ts` |
| 6 | 3 sagas anime majeures ajoutées : One-Punch Man, Mob Psycho 100, Re:Zero | `sagaCatalogCore.ts` |
| 7 | Cache validé structurellement (TTL, slug, items, studios, catégorie, drapeaux) et clé bumpée `v2` → `v3` | `sagaCatalogCore.ts`, `sagaDiscoveryService.ts` |
| 8 | `/sagas/collection-<id>` réutilise les métadonnées curatées (catégorie, studios, repères chronologiques) quand l'ID est connu ; détection anime étendue au coréen | `sagaCatalogCore.ts`, `sagaDiscoveryService.ts`, `SagaDetails.tsx` |
| 9 | Chargement initial et retry unifiés, garde anti-mises-à-jour après démontage ; 4 textes codés en dur traduits FR/EN | `Sagas.tsx`, `fr.json`, `en.json` |
| 10 | Payloads TMDB typés (`TmdbRaw`) : zéro `any` dans les fichiers Saga modifiés | `sagaCatalogCore.ts`, `sagaDiscoveryService.ts` |

Chevauchements conservés et documentés comme légitimes : `puss-in-boots` ↔ `shrek`, Spider-Man ↔ MCU, Alien ↔ Predator. Aucun ID TMDB nouveau n'a été inventé.

## 7. État final du catalogue (statique)

- 57 graines de collections TMDB, 12 graines de franchises films/séries, 34 graines anime : **103 définitions, 100 slugs uniques** (3 fusions explicites : Star Wars, MCU, Terre du Milieu).
- **9 catégories**, **21 identifiants TMDB explicites** (tous préexistants), **50 studios/univers**, 13 graines mises en avant, 199 requêtes de découverte.
- Les doublons internes sont bloqués par la clé `(media_type, id)` ; les chevauchements inter-sagas cités plus haut restent volontaires.

## 8. Vérifications exécutées

- `node --test tests/sagaCatalogIntegrity.test.ts` : **18/18 réussis**. Les tests ont été écrits avant les corrections : 6 échecs initiaux reproduisaient les défauts (affiche=backdrop, rotation sur fixtures vides, logos partagés, recherche, limites de requêtes, couverture DC/anime), puis 18/18 après correction.
- `npx eslint` sur les 7 fichiers modifiés : **0 erreur**. Le `npm run lint` global reste rouge sur des erreurs préexistantes hors périmètre (API, app React Native, composants non liés aux sagas).
- `npx tsc -p tsconfig.app.json --noEmit` : **0 erreur dans les fichiers Saga**. La vérification globale reste rouge sur des erreurs préexistantes non liées.
- `npm run build` avec `VITE_SITE_URL=https://movix.example.test` : **succès** (exit 0 ; avertissements Vite préexistants sur la taille des chunks et les imports dynamiques).

## 9. Non vérifiable dans ce checkout

- Aucune clé `VITE_TMDB_API_KEY` ni fichier `.env` : le nombre exact de films, séries et animés renvoyés par TMDB, les titres/frises/affiches définitifs et les identifiants de collections non présentes dans le code ne peuvent pas être constatés. Aucun chiffre ni ID n'a été inventé pour combler ce vide.
- Aucun scénario E2E navigateur n'a été lancé : aucun test `tests/*.browser.*` ne couvre `/sagas`, et le protocole du dépôt interdit d'ouvrir un panneau navigateur ou un serveur de dev sans demande explicite. Le rendu responsive/loading/error n'est donc pas validé visuellement ; seule la logique qui le pilote est couverte par les tests ci-dessus.
