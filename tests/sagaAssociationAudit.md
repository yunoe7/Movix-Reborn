# Audit des associations et des données affichées du catalogue Sagas (corrections de PR #227 et #228)

## Périmètre

- Branche initiale : `fix/saga-catalog-associations`, créée depuis `origin/audit/fix-saga-catalog` (PR [#227](https://github.com/yunoe7/Movix-Reborn/pull/227)), publiée dans la PR [#228](https://github.com/yunoe7/Movix-Reborn/pull/228).
- Branche de correction des données affichées : `fix/saga-displayed-data-audit`, créée depuis `audit/studios-and-complete-sagas` elle-même issue de `fix/saga-catalog-associations`. `main` n’a pas été modifié et aucune PR existante n’a été écrasée.
- Surface auditée : `sagaCatalogCore.ts`, `sagaDiscoveryService.ts`, `sagaAssociation.ts`, `studioIdentity.ts`, `sagaStudioIdentity.ts`, `Sagas.tsx`, `SagaDetails.tsx`, `SagaFeaturedBanner.tsx`, `public/logos/studios/`, tests Sagas et captures de l’application réelle.
- Règle directrice : une œuvre n’est publiée que si son appartenance est vérifiée par une relation explicite (collection TMDB officielle curatée ou entrée curatée avec identifiant TMDB et preuve). Un alias, un studio, un genre, une similarité de titre/affiche ou un résultat de recherche ne constituent jamais une preuve.
- Priorité : une saga courte et exacte plutôt qu’un catalogue large et approximatif.

## Modes de défaillance identifiés avant correction

| # | Défaillance | Reproduction dans le code initial | Correctif appliqué |
| --- | --- | --- | --- |
| 1 | Alias = preuve d’appartenance | `discoverSearchGroup()` acceptait tout `/search/multi` passant `matchesAliases()` | Résolution uniquement par `(media_type, id)` curaté ; l’alias ne sert qu’à décrire le groupe |
| 2 | Découverte non contrôlée de collections | `discoverCollectionSeed()` ajoutait tout résultat `/search/collection` dont le nom contenait un alias | IDs et noms officiels curatés ; validation stricte du nom de collection |
| 3 | Univers multiples fusionnés | `dc-universe` regroupait Batman, Superman, Titans, Doom Patrol, Peacemaker, Penguin | Séparation en `batman`, `superman`, `justice-league` ; `dc-universe` en attente ; `The Sandman` exclu |
| 4 | Médias mal typés | `/search/multi` pouvait fournir une série pour une saga film et inversement | `allowedMediaTypes` par saga ; rejet des types non autorisés |
| 5 | Animations asiatiques sur-classées | `isAnimeResult()` acceptait coréen/chinois avec genre 16 | Animation japonaise uniquement ; live-action, drama et dessin animé occidental exclus |
| 6 | Collection arbitraire consultable | `/sagas/collection-<id>` acceptait n’importe quel ID TMDB | `getCuratedCollectionIdentity()` ; aucun chargement du catalogue complet pour cette route |
| 7 | Cache validé seulement au niveau du groupe | `isValidCachedCatalog()` ne contrôlait pas les œuvres | Validation cache par œuvre, avec appartenance, type, titre et date |
| 8 | Logos générés présentés comme officiels | `sagaStudioIdentity.ts` produisait des monogrammes `data:` | 46 logos locaux vérifiés ; 9 identités publiées sans logo vérifié restent sans image ; repère neutre dans l’UI |
| 9 | Filiale/société mère confondues | Risque Warner Bros./New Line, Disney/Marvel, Sony/Sony Animation | Table stricte nom → fichier et unicité testée |
| 10 | Trop peu de preuves | Aucune clé TMDB dans le checkout initial | Les cas non vérifiés restent en attente, jamais inventés ; la clé locale ajoutée ensuite a permis de vérifier les 62 collections |
| 11 | Œuvres explicitement vérifiées ignorées | La collection primait sur les entrées curatées | Les œuvres curatées priment ; la collection n’est qu’un repli quand aucune œuvre n’est explicitement vérifiée |
| 12 | Cache persistant contaminé | Les anciennes clés `v1`–`v4` restaient lisibles et pouvaient réintroduire des œuds non curatés | Clé `v5`, suppression des clés historiques, rejet de tout groupe contenant une œuvre non validée |
| 13 | Rocky pollué par des homonymes | Un cache ou une recherche pouvait afficher *Manhunt in Space*, *The Rocky Horror Picture Show*, etc. | Neuf films curatés par ID, exclusions textuelles explicites, validation stricte du cache |
| 14 | Narnia mal typé | Les téléfilms BBC pouvaient être présentés comme des épisodes ou des séries | Six œuvres TMDB `movie` curatées, preuves « téléfilm BBC » enregistrées, types verrouillés |
| 15 | Catégories éditoriales affichées comme studios | `Anime` apparaissait dans « Studios & univers » | Identités vérifiées centralisées ; `Anime` retiré du filtre et des libellés de saga |
| 16 | Sociétés mères, diffuseurs ou éditeurs présentés comme producteurs | `Disney`, `Marvel`, `DC`, `AMC`, `Lionsgate`, `Paramount` pouvaient être attribués à tort | Corrections contextuelles curatées vers les entités réellement productrices ; rôles de diffusion/distribution séparés |
| 17 | ID non observé directement publié | Des IDs vus seulement en recherche, une fiche 404 ou des films planifiés pouvaient entrer dans le catalogue | Publication limitée aux fiches TMDB observées ; `332002` exclu, `114472`, `3122`, `105971`, `71412`, `217993` en attente |
| 18 | Continuités fusionnées | Animés, live-actions, reboots, originaux et remakes pouvaient être mêlés sous un même nom | `continuity` par œuvre, exclusions explicites, types `movie`/`tv` verrouillés |
| 19 | Collection mal nommée acceptée par ID | La collection `468552` était utilisée pour Justice League alors qu’elle est *Wonder Woman Collection* | Collection retirée ; six œuvres Justice League curatées par ID et preuve |

## Méthode

1. Tests de non-régression écrits avant les corrections (commit `c122029a`, état rouge confirmé).
2. Référentiel centralisé `sagaAssociation.ts` : slug stable, nom officiel, alias non probants, collections vérifiées (ID + nom), œuvres autorisées, exclusions, types de média, continuité, studios, relations explicites, source et preuve.
3. Découverte TMDB réécrite : plus de `/search/multi` ni `/search/collection` comme preuve ; résolution par IDs curatés, validation de collection par ID **et** nom, filtrage pièce par pièce.
4. Classification anime durcie : japonais + animation vérifiés ; les adaptations live-action sont exclues explicitement quand elles ont été identifiées.
5. Logos locaux assignés un-à-un, monogrammes supprimés, fallback neutre (icône) pour les marques non vérifiées.
6. Contrôles : tests Node, ESLint ciblé, TypeScript ciblé, build de production, planches de contrôle visuel des logos.
7. Passe « données affichées » : clé de cache versionnée `v5`, purge des clés `v1`–`v4`, validation stricte de chaque œuvre lue depuis le cache, aucune pièce de collection non curatée acceptée.
8. Identités studio centralisées : raison sociale, nature juridique, activité, alias, relations et sources ; libellés corrigés par saga dans `normalizeStudioLabels()`.
9. Validation visuelle dans l’application réelle : catalogue complet et fiches Rocky, Narnia, Star Wars, L’Âge de glace, Naruto et One Piece avec un cache `v5` contrôlé, plus vérification de la suppression d’un cache `v4` contaminé.
10. Vérification directe des fiches TMDB dans le navigateur pour les IDs ajoutés ; les pages 404 et les simples résultats de recherche restent en attente.
11. Passe anime : tests rouges écrits avant l’ajout des 131 œuvres ; chaque candidat vérifié par appel direct à l’API TMDB (type, ID, année, langue, genre, affiche, collection ou titre officiel de franchise), puis contrôle du rendu réel dans les huit fiches saga.

## Validation API TMDB réelle (clé locale)

- Configuration : `VITE_TMDB_API_KEY` renseigné dans `.env.local` à la racine, fichier ignoré par Git (`git check-ignore` confirme la règle `*.local`). Aucune valeur de clé n’est consignée dans ce rapport, les captures, les commits ou les logs.
- Serveur : Vite relancé après création du fichier, sur `http://127.0.0.1:5173` ; la variable est bien visible dans l’application (présence confirmée, longueur attendue, jamais affichée).
- Appels directs depuis la page, avec la clé lue par l’application : `/movie/1366` → 200 (*Rocky*, 1976, collection 1575), `/tv/82856` → 200 (*The Mandalorian*, 2019), `/collection/1575` → 200 (*Rocky - Saga*, 6 pièces).
- `/collection/137697?language=fr-FR` → 200 (*Le Monde de Nemo - Saga*, 2 pièces) et `/movie/127380` → 200 (*Le Monde de Dory*, 2016) : ces deux fiches manquantes dans le catalogue ont été ajoutées.
- `/movie/17963` → 200 (*L’Aventure inédite de Scrat*, sortie 2004, fiche TMDB ouverte dans le navigateur) : l’année curatée erronée (2002) a été corrigée.
- Les 62 collections curatées ont été interrogées en `fr-FR` et `en-US` : toutes répondent 200. Leurs noms officiels des deux langues sont désormais reconnus par `isVerifiedCollection()` ; auparavant les noms français (« Saw - Saga », « Les Indestructibles - Saga », etc.) étaient rejetés et quatre sagas uniquement issues de collections n’étaient pas publiées.
- Après purge du cache `v5` et reconstruction depuis TMDB : 63 groupes, 584 œuvres affichées (553 œuvres curatées + 31 pièces de collections), 0 œuvre curatée manquante, 0 groupe absent, 0 erreur console, 0 image TMDB cassée sur les pages contrôlées.
- Échantillons Films (8 IDs) et Séries (8 IDs) : toutes les fiches TMDB répondent 200 avec un ID cohérent et une affiche présente.
- Passe anime : 166 candidats issus de fiches TMDB et de collections officielles ont été interrogés un par un avec la clé locale ; 162 ont satisfait tous les contrôles (HTTP 200, ID, type, langue japonaise, genre animation, année, affiche, appartenance). Les quatre autres étaient des étiquettes de relation à corriger, pas des fiches invalides. Après déduplication, 131 œuvres vérifiées manquantes ont été ajoutées dans 19 sagas.
- `movie/137773` (*Pokémon: The Mastermind of Mirage Pokémon*) a le genre animation et la langue japonaise mais `origin_country: ["US"]` sur TMDB : il n’est donc pas retenu comme anime japonais vérifiable. Il est exclu explicitement de `pokemon` et vérifié absent du rendu après reconstruction du cache.

## Comptes finaux

| Mesure | Valeur |
| --- | ---: |
| Graines de sagas auditées | 103 |
| Sagas publiées avec preuve | 63 |
| Sagas en attente (non publiées) | 40 |
| Collections TMDB curatées (IDs uniques) | 62 |
| Sagas utilisant des pièces de collections vérifiées | 23 |
| Sagas avec au moins une collection curatée | 47 |
| Sagas avec œuvres explicitement vérifiées | 59 |
| Œuvres explicitement vérifiées | 553 |
| Films explicitement vérifiés | 436 |
| Séries/animes explicitement vérifiés | 117 |
| Ajouts de la dernière passe (depuis `f8d8a4b0`) | 420 œuvres dans 52 sagas |
| Retraits de la dernière passe | 1 œuvre, 1 collection |
| Sagas autorisant `tv` | 48 |
| Exclusions par ID encodées | 10 |
| Titres explicitement interdits | 10 |
| Œuvres cross-listées avec preuve | 1 |
| Identités studio/franchise déclarées | 57 |
| Identités publiées dans le filtre | 44 |
| Logos officiels locaux restaurés | 46 |
| Identités publiées sans logo vérifié | 9 |

Sagas sans œuvre explicite (repli sur collection curatée) : `saw`, `scream`, `halloween`, `the-incredibles`.

Cross-listing explicite : `movie:209112` dans `batman` + `superman`. Il est étiqueté « DCEU (cross-list Batman/Superman) » dans les deux sagas, sans fusion des univers.

Par catégorie (œuvres explicitement vérifiées) :

| Catégorie | Sagas | Films | Séries/animes |
| --- | ---: | ---: | ---: |
| science-fiction | 5 | 44 | 10 |
| fantasy | 3 | 23 | 1 |
| superheroes | 7 | 79 | 21 |
| action | 4 | 47 | 1 |
| adventure | 1 | 7 | 2 |
| horror | 5 | 16 | 0 |
| animation | 12 | 57 | 15 |
| anime | 26 | 163 | 67 |

Les sagas sans œuvres explicites utilisent exclusivement des collections TMDB curatées (ID + nom officiel) ; leurs pièces sont filtrées à l’exécution et ne sont pas comptées ici. Les 31 pièces de collections observées avec la clé locale s’ajoutent à ces 553 entrées pour donner 584 œuvres affichées.

## Sagas publiées et sources d’appartenance

| Slug | Nom officiel | Catégorie | Médias | Œuvres explicites | Collections | Source |
| --- | --- | --- | --- | ---: | --- | --- |
| `star-wars` | Star Wars | science-fiction | movie+tv | 23 | 10 | <https://www.themoviedb.org/collection/10-star-wars-collection> |
| `wizarding-world` | Le Monde des sorciers | fantasy | movie | 11 | 1241, 435259 | <https://www.themoviedb.org/collection/1241-harry-potter-collection> |
| `spider-man` | Spider-Man | superheroes | movie+tv | 13 | 556, 125574, 531241 | <https://www.themoviedb.org/collection/556-spider-man-collection> |
| `marvel-cinematic-universe` | Marvel Cinematic Universe | superheroes | movie+tv | 39 | 86311, 131292, 131296, 131295 | <https://www.themoviedb.org/collection/86311-the-avengers-collection> |
| `x-men` | X-Men | superheroes | movie+tv | 17 | 748 | <https://www.themoviedb.org/collection/748-x-men-collection> |
| `batman` | Batman | superheroes | movie+tv | 15 | 120794, 263, 948485 | <https://www.themoviedb.org/collection/120794-batman-collection> |
| `superman` | Superman | superheroes | movie+tv | 10 | 8537 | <https://www.themoviedb.org/collection/8537-superman-collection> |
| `justice-league` | Justice League | superheroes | movie+tv | 6 | — | <https://www.themoviedb.org/movie/141052> |
| `middle-earth` | Terre du Milieu | fantasy | movie+tv | 7 | 119, 121938 | <https://www.themoviedb.org/collection/119-the-lord-of-the-rings-collection> |
| `mission-impossible` | Mission: Impossible | action | movie+tv | 9 | 87359 | <https://www.themoviedb.org/collection/87359-mission-impossible-collection> |
| `jurassic-world` | Jurassic Park & World | adventure | movie+tv | 9 | 328 | <https://www.themoviedb.org/collection/328-jurassic-park-collection> |
| `alien` | Alien | science-fiction | movie+tv | 8 | 8091 | <https://www.themoviedb.org/collection/8091-alien-collection> |
| `predator` | Predator | science-fiction | movie | 7 | 399 | <https://www.themoviedb.org/collection/399-predator-collection> |
| `die-hard` | Die Hard | action | movie | 5 | 1570 | <https://www.themoviedb.org/collection/1570-die-hard-collection> |
| `transformers` | Transformers | science-fiction | movie+tv | 9 | 8650 | <https://www.themoviedb.org/collection/8650-transformers-collection> |
| `rocky` | Rocky & Creed | action | movie | 9 | 1575, 553717 | <https://www.themoviedb.org/collection/1575-rocky-collection> |
| `james-bond` | James Bond | action | movie | 25 | 645 | <https://www.themoviedb.org/collection/645-james-bond-collection> |
| `resident-evil` | Resident Evil | horror | movie | 6 | 17255 | <https://www.themoviedb.org/collection/17255-resident-evil-collection> |
| `the-conjuring` | Conjuring | horror | movie | 10 | 313086 | <https://www.themoviedb.org/collection/313086-the-conjuring-collection> |
| `saw` | Saw | horror | movie | 0 | 656 | <https://www.themoviedb.org/collection/656-saw-collection> |
| `scream` | Scream | horror | movie | 0 | 2602 | <https://www.themoviedb.org/collection/2602-scream-collection> |
| `halloween` | Halloween | horror | movie | 0 | 91361 | <https://www.themoviedb.org/collection/91361-halloween-collection> |
| `shrek` | Shrek | animation | movie | 7 | 2150 | <https://www.themoviedb.org/collection/2150-shrek-collection> |
| `puss-in-boots` | Le Chat potté | animation | movie+tv | 3 | 94602 | <https://www.themoviedb.org/collection/94602-puss-in-boots-collection> |
| `toy-story` | Toy Story | animation | movie+tv | 7 | 10194 | <https://www.themoviedb.org/collection/10194-toy-story-collection> |
| `ice-age` | L’Âge de glace | animation | movie+tv | 14 | 8354 | <https://www.themoviedb.org/collection/8354-ice-age-collection> |
| `cars` | Cars | animation | movie+tv | 7 | 87118 | <https://www.themoviedb.org/collection/87118-cars-collection> |
| `finding-nemo` | Le Monde de Nemo | animation | movie | 2 | 137697 | <https://www.themoviedb.org/collection/137697-finding-nemo-collection> |
| `monsters-inc` | Monstres & Cie | animation | movie+tv | 3 | 137696 | <https://www.themoviedb.org/collection/137696-monsters-inc-collection> |
| `despicable-me` | Moi, moche et méchant | animation | movie | 7 | 86066 | <https://www.themoviedb.org/collection/86066-despicable-me-collection> |
| `frozen` | La Reine des neiges | animation | movie+tv | 3 | 386382 | <https://www.themoviedb.org/collection/386382-frozen-collection> |
| `kung-fu-panda` | Kung Fu Panda | animation | movie+tv | 7 | 77816 | <https://www.themoviedb.org/collection/77816-kung-fu-panda-collection> |
| `how-to-train-your-dragon` | Dragons | animation | movie+tv | 7 | 89137 | <https://www.themoviedb.org/collection/89137-how-to-train-your-dragon-collection> |
| `hotel-transylvania` | Hôtel Transylvanie | animation | movie+tv | 5 | 185103 | <https://www.themoviedb.org/collection/185103-hotel-transylvania-collection> |
| `the-incredibles` | Les Indestructibles | superheroes | movie | 0 | 468222 | <https://www.themoviedb.org/collection/468222-the-incredibles-collection> |
| `terminator` | Terminator | science-fiction | movie+tv | 7 | 528 | <https://www.themoviedb.org/collection/528-the-terminator-collection> |
| `naruto` | Naruto | anime | movie+tv | 15 | 23616 | <https://www.themoviedb.org/tv/46260> |
| `one-piece` | One Piece | anime | movie+tv | 16 | 23456 | <https://www.themoviedb.org/movie/900667> |
| `dragon-ball` | Dragon Ball | anime | movie+tv | 27 | 386410 | <https://www.themoviedb.org/tv/12609> |
| `demon-slayer` | Demon Slayer | anime | movie+tv | 5 | — | <https://www.themoviedb.org/tv/85937> |
| `attack-on-titan` | L’Attaque des Titans | anime | movie+tv | 8 | 383987 | <https://www.themoviedb.org/tv/1429> |
| `jujutsu-kaisen` | Jujutsu Kaisen | anime | movie+tv | 3 | — | <https://www.themoviedb.org/tv/95479> |
| `my-hero-academia` | My Hero Academia | anime | movie+tv | 5 | — | <https://www.themoviedb.org/tv/65930> |
| `bleach` | Bleach | anime | movie+tv | 5 | 23497 | <https://www.themoviedb.org/tv/30984> |
| `pokemon` | Pokémon | anime | movie+tv | 16 | 661025 | <https://www.themoviedb.org/tv/60572> |
| `detective-conan` | Détective Conan | anime | movie+tv | 33 | 39199 | <https://www.themoviedb.org/tv/30983> |
| `digimon` | Digimon | anime | movie+tv | 17 | — | <https://www.themoviedb.org/tv/31654> |
| `sword-art-online` | Sword Art Online | anime | movie+tv | 5 | — | <https://www.themoviedb.org/tv/45782> |
| `evangelion` | Neon Genesis Evangelion | anime | movie+tv | 8 | 96850, 210303 | <https://www.themoviedb.org/tv/890> |
| `fate` | Fate | anime | movie+tv | 11 | — | <https://www.themoviedb.org/tv/61415> |
| `sailor-moon` | Sailor Moon | anime | movie+tv | 9 | 263101, 1096766, 824215, 968880 | <https://www.themoviedb.org/tv/3570> |
| `saint-seiya` | Les Chevaliers du Zodiaque | anime | movie+tv | 12 | 109079 | <https://www.themoviedb.org/tv/42444> |
| `jojos-bizarre-adventure` | JoJo’s Bizarre Adventure | anime | movie+tv | 3 | — | <https://www.themoviedb.org/tv/45790> |
| `fullmetal-alchemist` | Fullmetal Alchemist | anime | movie+tv | 4 | — | <https://www.themoviedb.org/tv/31911> |
| `inuyasha` | Inuyasha | anime | movie+tv | 6 | 53154 | <https://www.themoviedb.org/movie/42360> |
| `tokyo-ghoul` | Tokyo Ghoul | anime | movie+tv | 2 | — | <https://www.themoviedb.org/tv/61374> |
| `spy-x-family` | Spy × Family | anime | movie+tv | 2 | — | <https://www.themoviedb.org/tv/120089> |
| `haikyu` | Haikyu!! | anime | movie+tv | 4 | — | <https://www.themoviedb.org/tv/60863> |
| `blue-lock` | Blue Lock | anime | movie+tv | 2 | — | <https://www.themoviedb.org/tv/131041> |
| `black-clover` | Black Clover | anime | movie+tv | 4 | — | <https://www.themoviedb.org/tv/73223> |
| `the-seven-deadly-sins` | Seven Deadly Sins | anime | movie+tv | 5 | — | <https://www.themoviedb.org/tv/62104> |
| `re-zero` | Re:Zero | anime | movie+tv | 3 | — | <https://www.themoviedb.org/movie/532321> |
| `narnia` | The Chronicles of Narnia | fantasy | movie | 6 | 420, 925022 | <https://www.themoviedb.org/collection/420-the-chronicles-of-narnia-collection> |

## Œuvres explicitement vérifiées

553 entrées curatées. Chaque ligne porte l’identifiant TMDB, le type de média, le titre, l’année, la continuité et la preuve enregistrée. « Ajouté » signifie une entrée absente du commit `f8d8a4b0` ; « Conservé » désigne une entrée déjà présente à ce commit.

| Saga | Type | ID | Titre | Année | Continuité | Preuve | Statut |
| --- | --- | ---: | --- | ---: | --- | --- | --- |
| `star-wars` | movie | 11 | Star Wars | 1977 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Conservé |
| `star-wars` | movie | 1891 | The Empire Strikes Back | 1980 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Conservé |
| `star-wars` | movie | 1892 | Return of the Jedi | 1983 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Conservé |
| `star-wars` | movie | 1893 | Star Wars: Episode I - The Phantom Menace | 1999 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Conservé |
| `star-wars` | movie | 1894 | Star Wars: Episode II - Attack of the Clones | 2002 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Ajouté |
| `star-wars` | movie | 1895 | Star Wars: Episode III - Revenge of the Sith | 2005 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Ajouté |
| `star-wars` | movie | 140607 | Star Wars: The Force Awakens | 2015 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Conservé |
| `star-wars` | movie | 181808 | Star Wars: The Last Jedi | 2017 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Ajouté |
| `star-wars` | movie | 181812 | Star Wars: The Rise of Skywalker | 2019 | galaxie Star Wars (continuité cinéma) | TMDB collection officielle 10 et fiches vérifiées des films et séries canoniques | Ajouté |
| `star-wars` | movie | 330459 | Rogue One: A Star Wars Story | 2016 | Star Wars canon (anthologie) | TMDB film 330459 : A Star Wars Story vérifié | Ajouté |
| `star-wars` | movie | 348350 | Solo: A Star Wars Story | 2018 | Star Wars canon (anthologie) | TMDB film 348350 : A Star Wars Story vérifié | Ajouté |
| `star-wars` | movie | 12180 | Star Wars: The Clone Wars | 2008 | Star Wars canon (animation) | TMDB film 12180 : film d’animation canonique vérifié | Ajouté |
| `star-wars` | movie | 74849 | Star Wars Holiday Special | 1978 | Star Wars hors canon | TMDB film 74849 : special télévisé vérifié | Ajouté |
| `star-wars` | movie | 1884 | Caravan of Courage: An Ewok Adventure | 1984 | Star Wars hors canon | TMDB film 1884 : téléfilm Ewok vérifié | Ajouté |
| `star-wars` | movie | 10372 | Ewoks: The Battle for Endor | 1985 | Star Wars hors canon | TMDB film 10372 : téléfilm Ewok vérifié | Ajouté |
| `star-wars` | movie | 1228710 | The Mandalorian and Grogu | 2026 | Star Wars canon (live-action) | TMDB film 1228710 : suite de The Mandalorian vérifiée | Ajouté |
| `star-wars` | tv | 82856 | The Mandalorian | 2019 | Star Wars canon (live-action) | TMDB série 82856 : série live-action Star Wars vérifiée | Ajouté |
| `star-wars` | tv | 115036 | The Book of Boba Fett | 2021 | Star Wars canon (live-action) | TMDB série 115036 : série live-action Star Wars vérifiée | Ajouté |
| `star-wars` | tv | 92830 | Obi-Wan Kenobi | 2022 | Star Wars canon (live-action) | TMDB série 92830 : série live-action Star Wars vérifiée | Ajouté |
| `star-wars` | tv | 83867 | Andor | 2022 | Star Wars canon (live-action) | TMDB série 83867 : série live-action Star Wars vérifiée | Ajouté |
| `star-wars` | tv | 114461 | Star Wars: Ahsoka | 2023 | Star Wars canon (live-action) | TMDB série 114461 : série live-action Star Wars vérifiée | Ajouté |
| `star-wars` | tv | 114479 | Star Wars: The Acolyte | 2024 | Star Wars canon (live-action) | TMDB série 114479 : série live-action Star Wars vérifiée | Ajouté |
| `star-wars` | tv | 202879 | Star Wars: Skeleton Crew | 2024 | Star Wars canon (live-action) | TMDB série 202879 : série live-action Star Wars vérifiée | Ajouté |
| `wizarding-world` | movie | 671 | Harry Potter and the Philosopher's Stone | 2001 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 672 | Harry Potter and the Chamber of Secrets | 2002 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 673 | Harry Potter and the Prisoner of Azkaban | 2004 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 674 | Harry Potter and the Goblet of Fire | 2005 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 675 | Harry Potter and the Order of the Phoenix | 2007 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 767 | Harry Potter and the Half-Blood Prince | 2009 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 12444 | Harry Potter and the Deathly Hallows: Part 1 | 2010 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 12445 | Harry Potter and the Deathly Hallows: Part 2 | 2011 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 259316 | Fantastic Beasts and Where to Find Them | 2016 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Conservé |
| `wizarding-world` | movie | 338952 | Fantastic Beasts: The Crimes of Grindelwald | 2018 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Ajouté |
| `wizarding-world` | movie | 338953 | Fantastic Beasts: The Secrets of Dumbledore | 2022 | Monde des sorciers (continuité cinéma) | TMDB collections officielles 1241 et 435259 | Ajouté |
| `spider-man` | movie | 557 | Spider-Man | 2002 | Spider-Man (continuité Raimi) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 558 | Spider-Man 2 | 2004 | Spider-Man (continuité Raimi) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 559 | Spider-Man 3 | 2007 | Spider-Man (continuité Raimi) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 1930 | The Amazing Spider-Man | 2012 | Spider-Man (continuité Webb) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 102382 | The Amazing Spider-Man 2 | 2014 | Spider-Man (continuité Webb) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 315635 | Spider-Man: Homecoming | 2017 | Spider-Man (continuité MCU) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 429617 | Spider-Man: Far From Home | 2019 | Spider-Man (continuité MCU) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 634649 | Spider-Man: No Way Home | 2021 | Spider-Man (continuité MCU) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 969681 | Spider-Man: Brand New Day | 2026 | Spider-Man (continuité MCU) | TMDB collections officielles 556, 125574, 531241 et fiches vérifiées | Ajouté |
| `spider-man` | movie | 324857 | Spider-Man: Into the Spider-Verse | 2018 | Spider-Verse (animation) | TMDB film 324857 : film d’animation Spider-Verse vérifié | Ajouté |
| `spider-man` | movie | 569094 | Spider-Man: Across the Spider-Verse | 2023 | Spider-Verse (animation) | TMDB film 569094 : suite animée vérifiée | Ajouté |
| `spider-man` | tv | 888 | Spider-Man | 1994 | Spider-Man (animation 1994) | TMDB série 888 : série animée Spider-Man vérifiée | Ajouté |
| `spider-man` | tv | 1664 | Spider-Man: The New Animated Series | 2003 | Spider-Man (animation 2003) | TMDB série 1664 : série animée distincte vérifiée | Ajouté |
| `marvel-cinematic-universe` | movie | 1726 | Iron Man | 2008 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 1724 | The Incredible Hulk | 2008 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 10138 | Iron Man 2 | 2010 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 1771 | Captain America: The First Avenger | 2011 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 10195 | Thor | 2011 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 24428 | The Avengers | 2012 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 68721 | Iron Man 3 | 2013 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 76338 | Thor: The Dark World | 2013 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 100402 | Captain America: The Winter Soldier | 2014 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 118340 | Guardians of the Galaxy | 2014 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 102899 | Ant-Man | 2015 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 99861 | Avengers: Age of Ultron | 2015 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 284052 | Doctor Strange | 2016 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 271110 | Captain America: Civil War | 2016 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 283995 | Guardians of the Galaxy Vol. 2 | 2017 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 284053 | Thor: Ragnarok | 2017 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 299536 | Avengers: Infinity War | 2018 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 284054 | Black Panther | 2018 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 363088 | Ant-Man and the Wasp | 2018 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 299534 | Avengers: Endgame | 2019 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 299537 | Captain Marvel | 2019 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 497698 | Black Widow | 2021 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 453395 | Doctor Strange in the Multiverse of Madness | 2022 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 505642 | Black Panther: Wakanda Forever | 2022 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 609681 | The Marvels | 2023 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 447365 | Guardians of the Galaxy Vol. 3 | 2023 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 640146 | Ant-Man and the Wasp: Quantumania | 2023 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 566525 | Shang-Chi and the Legend of the Ten Rings | 2021 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 524434 | Eternals | 2021 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 616037 | Thor: Love and Thunder | 2022 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | movie | 822119 | Captain America: Brave New World | 2025 | Marvel Cinematic Universe | TMDB collections officielles 86311, 131292, 131296, 131295 et fiches vérifiées | Ajouté |
| `marvel-cinematic-universe` | tv | 85271 | WandaVision | 2021 | MCU (série live-action) | TMDB série 85271 : série MCU vérifiée | Ajouté |
| `marvel-cinematic-universe` | tv | 88396 | The Falcon and the Winter Soldier | 2021 | MCU (série live-action) | TMDB série 88396 : série MCU vérifiée | Ajouté |
| `marvel-cinematic-universe` | tv | 84958 | Loki | 2021 | MCU (série live-action) | TMDB série 84958 : série MCU vérifiée | Ajouté |
| `marvel-cinematic-universe` | tv | 91363 | What If...? | 2021 | MCU (animation) | TMDB série 91363 : série animée MCU vérifiée | Ajouté |
| `marvel-cinematic-universe` | tv | 88329 | Hawkeye | 2021 | MCU (série live-action) | TMDB série 88329 : série MCU vérifiée | Ajouté |
| `marvel-cinematic-universe` | tv | 92749 | Moon Knight | 2022 | MCU (série live-action) | TMDB série 92749 : série MCU vérifiée | Ajouté |
| `marvel-cinematic-universe` | tv | 92782 | Ms. Marvel | 2022 | MCU (série live-action) | TMDB série 92782 : série MCU vérifiée | Ajouté |
| `marvel-cinematic-universe` | tv | 92783 | She-Hulk: Attorney at Law | 2022 | MCU (série live-action) | TMDB série 92783 : série MCU vérifiée | Ajouté |
| `x-men` | movie | 36657 | X-Men | 2000 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 36658 | X-Men 2 | 2003 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 36668 | X-Men: The Last Stand | 2006 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 2080 | X-Men Origins: Wolverine | 2009 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 49538 | X-Men: First Class | 2011 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 76170 | The Wolverine | 2013 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 127585 | X-Men: Days of Future Past | 2014 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 246655 | X-Men: Apocalypse | 2016 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 293660 | Deadpool | 2016 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 263115 | Logan | 2017 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 383498 | Deadpool 2 | 2018 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 320288 | X-Men: Dark Phoenix | 2019 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 340102 | The New Mutants | 2020 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | movie | 533535 | Deadpool & Wolverine | 2024 | franchise cinématographique X-Men | TMDB collection officielle 748 et fiches vérifiées | Ajouté |
| `x-men` | tv | 4574 | X-Men | 1992 | X-Men (animation 1992) | TMDB série 4574 : série animée vérifiée | Ajouté |
| `x-men` | tv | 668 | X-Men: Evolution | 2000 | X-Men (animation 2000) | TMDB série 668 : série animée vérifiée | Ajouté |
| `x-men` | tv | 69629 | The Gifted | 2017 | X-Men (télévision, continuité distincte) | TMDB série 69629 : série X-Men vérifiée | Ajouté |
| `batman` | movie | 268 | Batman | 1989 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 364 | Batman Returns | 1992 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 414 | Batman Forever | 1995 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 415 | Batman & Robin | 1997 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 272 | Batman Begins | 2005 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 155 | The Dark Knight | 2008 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 49026 | The Dark Knight Rises | 2012 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 209112 | Batman v Superman: Dawn of Justice | 2016 | DCEU (cross-list Batman/Superman) | TMDB film 209112 : film Batman vérifié | Ajouté |
| `batman` | movie | 475557 | Joker | 2019 | Joker (continuité autonome) | TMDB film 475557 : spin-off Batman vérifié | Ajouté |
| `batman` | movie | 414906 | The Batman | 2022 | franchise Batman au cinéma (incarnations séparées) | TMDB collections officielles 120794, 263, 948485 et fiches vérifiées | Ajouté |
| `batman` | movie | 889737 | Joker: Folie à Deux | 2024 | Joker (continuité autonome) | TMDB film 889737 : suite du spin-off vérifiée | Ajouté |
| `batman` | tv | 2098 | Batman: The Animated Series | 1992 | DC Animated Universe | TMDB série 2098 : série animée Batman vérifiée | Ajouté |
| `batman` | tv | 2022 | The Batman | 2004 | Batman (animation 2004) | TMDB série 2022 : série animée vérifiée | Ajouté |
| `batman` | tv | 60708 | Gotham | 2014 | Batman (préquel télévisé) | TMDB série 60708 : série préquel Batman vérifiée | Ajouté |
| `batman` | tv | 194764 | The Penguin | 2024 | The Batman (continuité télévisée) | TMDB série 194764 : suite de The Batman vérifiée | Ajouté |
| `superman` | movie | 1924 | Superman | 1978 | franchise Superman au cinéma | TMDB collection officielle 8537 et fiches vérifiées | Ajouté |
| `superman` | movie | 8536 | Superman II | 1980 | franchise Superman au cinéma | TMDB collection officielle 8537 et fiches vérifiées | Ajouté |
| `superman` | movie | 9531 | Superman III | 1983 | franchise Superman au cinéma | TMDB collection officielle 8537 et fiches vérifiées | Ajouté |
| `superman` | movie | 11411 | Superman IV: The Quest for Peace | 1987 | franchise Superman au cinéma | TMDB collection officielle 8537 et fiches vérifiées | Ajouté |
| `superman` | movie | 1452 | Superman Returns | 2006 | Superman (continuité post-Reeve) | TMDB film 1452 : suite vérifiée | Ajouté |
| `superman` | movie | 49521 | Man of Steel | 2013 | DCEU | TMDB film 49521 : reboot Superman vérifié | Ajouté |
| `superman` | movie | 209112 | Batman v Superman: Dawn of Justice | 2016 | DCEU (cross-list Batman/Superman) | TMDB film 209112 : film Superman vérifié | Ajouté |
| `superman` | movie | 1061474 | Superman | 2025 | DCU | TMDB film 1061474 : film DCU vérifié | Ajouté |
| `superman` | tv | 4604 | Smallville | 2001 | Smallville (continuité distincte) | TMDB série 4604 : série Superman vérifiée | Ajouté |
| `superman` | tv | 4303 | Superman: The Animated Series | 1996 | DC Animated Universe | TMDB série 4303 : série animée vérifiée | Ajouté |
| `justice-league` | movie | 141052 | Justice League | 2017 | DCEU | TMDB film 141052 : film Justice League vérifié | Ajouté |
| `justice-league` | movie | 791373 | Zack Snyder's Justice League | 2021 | DCEU (montage alternatif) | TMDB film 791373 : montage officiel vérifié | Ajouté |
| `justice-league` | movie | 408220 | Justice League Dark | 2017 | DC Animated Movie Universe | TMDB film 408220 : film animé vérifié | Ajouté |
| `justice-league` | movie | 618344 | Justice League Dark: Apokolips War | 2020 | DC Animated Movie Universe | TMDB film 618344 : film animé vérifié | Ajouté |
| `justice-league` | tv | 1618 | Justice League | 2001 | DC Animated Universe | TMDB série 1618 : série animée vérifiée | Ajouté |
| `justice-league` | tv | 84200 | Justice League Unlimited | 2004 | DC Animated Universe | TMDB série 84200 : suite animée vérifiée | Ajouté |
| `middle-earth` | movie | 120 | The Lord of the Rings: The Fellowship of the Ring | 2001 | Terre du Milieu (adaptations cinématographiques) | TMDB collections officielles 119 et 121938, série 84773 vérifiée | Ajouté |
| `middle-earth` | movie | 121 | The Lord of the Rings: The Two Towers | 2002 | Terre du Milieu (adaptations cinématographiques) | TMDB collections officielles 119 et 121938, série 84773 vérifiée | Ajouté |
| `middle-earth` | movie | 122 | The Lord of the Rings: The Return of the King | 2003 | Terre du Milieu (adaptations cinématographiques) | TMDB collections officielles 119 et 121938, série 84773 vérifiée | Ajouté |
| `middle-earth` | movie | 49051 | The Hobbit: An Unexpected Journey | 2012 | Terre du Milieu (adaptations cinématographiques) | TMDB collections officielles 119 et 121938, série 84773 vérifiée | Ajouté |
| `middle-earth` | movie | 57158 | The Hobbit: The Desolation of Smaug | 2013 | Terre du Milieu (adaptations cinématographiques) | TMDB collections officielles 119 et 121938, série 84773 vérifiée | Ajouté |
| `middle-earth` | movie | 122917 | The Hobbit: The Battle of the Five Armies | 2014 | Terre du Milieu (adaptations cinématographiques) | TMDB collections officielles 119 et 121938, série 84773 vérifiée | Ajouté |
| `middle-earth` | tv | 84773 | The Lord of the Rings: The Rings of Power | 2022 | Terre du Milieu (préquel télévisé) | TMDB série 84773 : série vérifiée | Ajouté |
| `mission-impossible` | movie | 954 | Mission: Impossible | 1996 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | movie | 955 | Mission: Impossible II | 2000 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | movie | 956 | Mission: Impossible III | 2006 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | movie | 56292 | Mission: Impossible - Ghost Protocol | 2011 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | movie | 177677 | Mission: Impossible - Rogue Nation | 2015 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | movie | 353081 | Mission: Impossible - Fallout | 2018 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | movie | 575264 | Mission: Impossible - Dead Reckoning Part One | 2023 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | movie | 575265 | Mission: Impossible - The Final Reckoning | 2025 | franchise Mission: Impossible | TMDB collection officielle 87359 et série 4357 vérifiée | Ajouté |
| `mission-impossible` | tv | 4357 | Mission: Impossible | 1966 | Mission: Impossible (série originelle) | TMDB série 4357 : série d’origine vérifiée | Ajouté |
| `jurassic-world` | movie | 329 | Jurassic Park | 1993 | Jurassic Park / Jurassic World | TMDB collection officielle 328 et séries 93741, 237512 vérifiées | Ajouté |
| `jurassic-world` | movie | 330 | The Lost World: Jurassic Park | 1997 | Jurassic Park / Jurassic World | TMDB collection officielle 328 et séries 93741, 237512 vérifiées | Ajouté |
| `jurassic-world` | movie | 331 | Jurassic Park III | 2001 | Jurassic Park / Jurassic World | TMDB collection officielle 328 et séries 93741, 237512 vérifiées | Ajouté |
| `jurassic-world` | movie | 135397 | Jurassic World | 2015 | Jurassic Park / Jurassic World | TMDB collection officielle 328 et séries 93741, 237512 vérifiées | Ajouté |
| `jurassic-world` | movie | 351286 | Jurassic World: Fallen Kingdom | 2018 | Jurassic Park / Jurassic World | TMDB collection officielle 328 et séries 93741, 237512 vérifiées | Ajouté |
| `jurassic-world` | movie | 507086 | Jurassic World Dominion | 2022 | Jurassic Park / Jurassic World | TMDB collection officielle 328 et séries 93741, 237512 vérifiées | Ajouté |
| `jurassic-world` | movie | 1234821 | Jurassic World Rebirth | 2025 | Jurassic Park / Jurassic World | TMDB collection officielle 328 et séries 93741, 237512 vérifiées | Ajouté |
| `jurassic-world` | tv | 93741 | Jurassic World Camp Cretaceous | 2020 | Jurassic World (animation) | TMDB série 93741 : série animée vérifiée | Ajouté |
| `jurassic-world` | tv | 237512 | Jurassic World: Chaos Theory | 2024 | Jurassic World (animation) | TMDB série 237512 : suite animée vérifiée | Ajouté |
| `alien` | movie | 348 | Alien | 1979 | univers Alien (continuité cinéma) | TMDB collection officielle 8091 | Conservé |
| `alien` | movie | 679 | Aliens | 1986 | univers Alien (continuité cinéma) | TMDB collection officielle 8091 | Conservé |
| `alien` | movie | 8077 | Alien³ | 1992 | univers Alien (continuité cinéma) | TMDB collection officielle 8091 | Conservé |
| `alien` | movie | 8078 | Alien Resurrection | 1997 | univers Alien (continuité cinéma) | TMDB collection officielle 8091 | Conservé |
| `alien` | movie | 70981 | Prometheus | 2012 | Alien (continuité préquel) | TMDB film 70981 : préquel Alien vérifié | Ajouté |
| `alien` | movie | 126889 | Alien: Covenant | 2017 | Alien (continuité préquel) | TMDB film 126889 : suite de Prometheus vérifiée | Ajouté |
| `alien` | movie | 945961 | Alien: Romulus | 2024 | univers Alien (continuité cinéma) | TMDB collection officielle 8091 | Conservé |
| `alien` | tv | 157239 | Alien: Earth | 2025 | Alien (continuité télévision) | TMDB série 157239 : série Alien vérifiée | Ajouté |
| `predator` | movie | 106 | Predator | 1987 | univers Predator | TMDB collection officielle 399 | Conservé |
| `predator` | movie | 169 | Predator 2 | 1990 | univers Predator | TMDB collection officielle 399 | Ajouté |
| `predator` | movie | 34851 | Predators | 2010 | univers Predator | TMDB collection officielle 399 | Conservé |
| `predator` | movie | 346910 | The Predator | 2018 | univers Predator | TMDB collection officielle 399 | Ajouté |
| `predator` | movie | 766507 | Prey | 2022 | univers Predator | TMDB collection officielle 399 | Conservé |
| `predator` | movie | 1376434 | Predator: Killer of Killers | 2025 | Predator (continuité animation) | TMDB film 1376434 : film d’animation Predator vérifié | Ajouté |
| `predator` | movie | 1242898 | Predator: Badlands | 2025 | univers Predator | TMDB collection officielle 399 | Ajouté |
| `die-hard` | movie | 562 | Die Hard | 1988 | univers Die Hard | TMDB collection officielle 1570 | Conservé |
| `die-hard` | movie | 1573 | Die Hard 2 | 1990 | univers Die Hard | TMDB collection officielle 1570 | Conservé |
| `die-hard` | movie | 1572 | Die Hard with a Vengeance | 1995 | univers Die Hard | TMDB collection officielle 1570 | Conservé |
| `die-hard` | movie | 1571 | Live Free or Die Hard | 2007 | univers Die Hard | TMDB collection officielle 1570 | Conservé |
| `die-hard` | movie | 47964 | A Good Day to Die Hard | 2013 | univers Die Hard | TMDB collection officielle 1570 | Conservé |
| `transformers` | movie | 1858 | Transformers | 2007 | Transformers (continuité cinéma Paramount) | TMDB collection officielle 8650 et fiches vérifiées | Ajouté |
| `transformers` | movie | 8373 | Transformers: Revenge of the Fallen | 2009 | Transformers (continuité cinéma Paramount) | TMDB collection officielle 8650 et fiches vérifiées | Ajouté |
| `transformers` | movie | 38356 | Transformers: Dark of the Moon | 2011 | Transformers (continuité cinéma Paramount) | TMDB collection officielle 8650 et fiches vérifiées | Ajouté |
| `transformers` | movie | 91314 | Transformers: Age of Extinction | 2014 | Transformers (continuité cinéma Paramount) | TMDB collection officielle 8650 et fiches vérifiées | Ajouté |
| `transformers` | movie | 335988 | Transformers: The Last Knight | 2017 | Transformers (continuité cinéma Paramount) | TMDB collection officielle 8650 et fiches vérifiées | Ajouté |
| `transformers` | movie | 424783 | Bumblebee | 2018 | Transformers (reboot) | TMDB film 424783 : film vérifié | Ajouté |
| `transformers` | movie | 667538 | Transformers: Rise of the Beasts | 2023 | Transformers (reboot) | TMDB film 667538 : suite vérifiée | Ajouté |
| `transformers` | movie | 698687 | Transformers One | 2024 | Transformers (animation, préquel) | TMDB film 698687 : film animé vérifié | Ajouté |
| `transformers` | tv | 32910 | Transformers: Prime | 2010 | Transformers (animation, continuité distincte) | TMDB série 32910 : série animée vérifiée | Ajouté |
| `rocky` | movie | 1366 | Rocky | 1976 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 1367 | Rocky II | 1979 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 1371 | Rocky III | 1982 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 1374 | Rocky IV | 1985 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 1375 | Rocky V | 1990 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 1246 | Rocky Balboa | 2006 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 312221 | Creed | 2015 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 480530 | Creed II | 2018 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `rocky` | movie | 677179 | Creed III | 2023 | continuité Rocky/Creed | TMDB collections officielles 1575 (6 films Rocky) et 553717 (3 films Creed) | Conservé |
| `james-bond` | movie | 646 | Dr. No | 1962 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Conservé |
| `james-bond` | movie | 657 | From Russia with Love | 1963 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Conservé |
| `james-bond` | movie | 658 | Goldfinger | 1964 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Conservé |
| `james-bond` | movie | 660 | Thunderball | 1965 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 667 | You Only Live Twice | 1967 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 668 | On Her Majesty's Secret Service | 1969 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 681 | Diamonds Are Forever | 1971 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 253 | Live and Let Die | 1973 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 682 | The Man with the Golden Gun | 1974 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 691 | The Spy Who Loved Me | 1977 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 698 | Moonraker | 1979 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 699 | For Your Eyes Only | 1981 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 700 | Octopussy | 1983 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 707 | A View to a Kill | 1985 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 708 | The Living Daylights | 1987 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 709 | Licence to Kill | 1989 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 710 | GoldenEye | 1995 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 714 | Tomorrow Never Dies | 1997 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 36643 | The World Is Not Enough | 1999 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 36669 | Die Another Day | 2002 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 36557 | Casino Royale | 2006 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 10764 | Quantum of Solace | 2008 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 37724 | Skyfall | 2012 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 206647 | Spectre | 2015 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `james-bond` | movie | 370172 | No Time to Die | 2021 | James Bond (continuité EON) | TMDB collection officielle 645 : tous les films EON vérifiés | Ajouté |
| `resident-evil` | movie | 1576 | Resident Evil | 2002 | Resident Evil (saga cinéma Anderson) | TMDB collection officielle 17255 | Conservé |
| `resident-evil` | movie | 1577 | Resident Evil: Apocalypse | 2004 | Resident Evil (saga cinéma Anderson) | TMDB collection officielle 17255 | Conservé |
| `resident-evil` | movie | 7737 | Resident Evil: Extinction | 2007 | Resident Evil (saga cinéma Anderson) | TMDB collection officielle 17255 | Conservé |
| `resident-evil` | movie | 35791 | Resident Evil: Afterlife | 2010 | Resident Evil (saga cinéma Anderson) | TMDB collection officielle 17255 | Ajouté |
| `resident-evil` | movie | 71679 | Resident Evil: Retribution | 2012 | Resident Evil (saga cinéma Anderson) | TMDB collection officielle 17255 | Ajouté |
| `resident-evil` | movie | 173897 | Resident Evil: The Final Chapter | 2016 | Resident Evil (saga cinéma Anderson) | TMDB collection officielle 17255 | Ajouté |
| `the-conjuring` | movie | 138843 | The Conjuring | 2013 | Conjuring Universe | TMDB collection officielle 313086 | Conservé |
| `the-conjuring` | movie | 259693 | The Conjuring 2 | 2016 | Conjuring Universe | TMDB collection officielle 313086 | Ajouté |
| `the-conjuring` | movie | 250546 | Annabelle | 2014 | Conjuring Universe (spin-off Annabelle) | TMDB film 250546 : spin-off vérifié | Ajouté |
| `the-conjuring` | movie | 396422 | Annabelle: Creation | 2017 | Conjuring Universe (spin-off Annabelle) | TMDB film 396422 : préquel vérifié | Ajouté |
| `the-conjuring` | movie | 521029 | Annabelle Comes Home | 2019 | Conjuring Universe (spin-off Annabelle) | TMDB film 521029 : suite vérifiée | Ajouté |
| `the-conjuring` | movie | 439079 | The Nun | 2018 | Conjuring Universe (spin-off La Nonne) | TMDB film 439079 : spin-off vérifié | Ajouté |
| `the-conjuring` | movie | 480414 | The Curse of La Llorona | 2019 | Conjuring Universe | TMDB film 480414 : film de l’univers vérifié | Ajouté |
| `the-conjuring` | movie | 423108 | The Conjuring: The Devil Made Me Do It | 2021 | Conjuring Universe | TMDB collection officielle 313086 | Ajouté |
| `the-conjuring` | movie | 968051 | The Nun II | 2023 | Conjuring Universe (spin-off La Nonne) | TMDB film 968051 : suite vérifiée | Ajouté |
| `the-conjuring` | movie | 1038392 | The Conjuring: The Last Rites | 2025 | Conjuring Universe | TMDB collection officielle 313086 | Ajouté |
| `shrek` | movie | 808 | Shrek | 2001 | univers Shrek | TMDB collection officielle 2150 | Conservé |
| `shrek` | movie | 809 | Shrek 2 | 2004 | univers Shrek | TMDB collection officielle 2150 | Conservé |
| `shrek` | movie | 810 | Shrek the Third | 2007 | univers Shrek | TMDB collection officielle 2150 | Ajouté |
| `shrek` | movie | 10192 | Shrek Forever After | 2010 | univers Shrek | TMDB collection officielle 2150 | Ajouté |
| `shrek` | movie | 13394 | Shrek the Halls | 2007 | Shrek (special télévisé) | TMDB film 13394 : special vérifié | Ajouté |
| `shrek` | movie | 48466 | Scared Shrekless | 2010 | Shrek (special télévisé) | TMDB film 48466 : special vérifié | Ajouté |
| `shrek` | movie | 82530 | The Pig Who Cried Werewolf | 2011 | Shrek (court métrage) | TMDB film 82530 : court métrage vérifié | Ajouté |
| `puss-in-boots` | movie | 417859 | Puss in Boots | 2011 | univers Chat potté | TMDB collection officielle 94602 | Conservé |
| `puss-in-boots` | movie | 315162 | Puss in Boots: The Last Wish | 2022 | univers Chat potté | TMDB collection officielle 94602 | Ajouté |
| `puss-in-boots` | tv | 61886 | The Adventures of Puss in Boots | 2015 | Chat potté (série animée) | TMDB série 61886 : série animée vérifiée | Ajouté |
| `toy-story` | movie | 862 | Toy Story | 1995 | univers Toy Story | TMDB collection officielle 10194 et séries 3744, 323849 vérifiées | Conservé |
| `toy-story` | movie | 863 | Toy Story 2 | 1999 | univers Toy Story | TMDB collection officielle 10194 et séries 3744, 323849 vérifiées | Ajouté |
| `toy-story` | movie | 10193 | Toy Story 3 | 2010 | univers Toy Story | TMDB collection officielle 10194 et séries 3744, 323849 vérifiées | Ajouté |
| `toy-story` | movie | 301528 | Toy Story 4 | 2019 | univers Toy Story | TMDB collection officielle 10194 et séries 3744, 323849 vérifiées | Ajouté |
| `toy-story` | movie | 1084244 | Toy Story 5 | 2026 | univers Toy Story | TMDB collection officielle 10194 et séries 3744, 323849 vérifiées | Ajouté |
| `toy-story` | tv | 3744 | Buzz Lightyear of Star Command | 2000 | Toy Story (série animée) | TMDB série 3744 : série dérivée vérifiée | Ajouté |
| `toy-story` | tv | 323849 | Forky Asks a Question | 2019 | Toy Story (série animée) | TMDB série 323849 : série animée vérifiée | Ajouté |
| `ice-age` | movie | 425 | Ice Age | 2002 | univers Ice Age | TMDB collection officielle 8354 et fiches vérifiées des courts métrages et séries | Conservé |
| `ice-age` | movie | 950 | Ice Age: The Meltdown | 2006 | univers Ice Age | TMDB collection officielle 8354 et fiches vérifiées des courts métrages et séries | Ajouté |
| `ice-age` | movie | 8355 | Ice Age: Dawn of the Dinosaurs | 2009 | univers Ice Age | TMDB collection officielle 8354 et fiches vérifiées des courts métrages et séries | Conservé |
| `ice-age` | movie | 57800 | Ice Age: Continental Drift | 2012 | univers Ice Age | TMDB collection officielle 8354 et fiches vérifiées des courts métrages et séries | Ajouté |
| `ice-age` | movie | 278154 | Ice Age: Collision Course | 2016 | univers Ice Age | TMDB collection officielle 8354 et fiches vérifiées des courts métrages et séries | Ajouté |
| `ice-age` | movie | 774825 | The Ice Age Adventures of Buck Wild | 2022 | Ice Age (spin-off) | TMDB film 774825 : spin-off vérifié | Ajouté |
| `ice-age` | movie | 79218 | Ice Age: A Mammoth Christmas | 2011 | Ice Age (special télévisé) | TMDB film 79218 : special vérifié | Ajouté |
| `ice-age` | movie | 387893 | Ice Age: The Great Egg-Scapade | 2016 | Ice Age (special télévisé) | TMDB film 387893 : special vérifié | Ajouté |
| `ice-age` | movie | 17963 | L’Aventure inédite de Scrat | 2004 | Ice Age (court métrage) | TMDB film 17963 : court métrage vérifié (sortie 2004 observée) | Ajouté |
| `ice-age` | movie | 46247 | No Time for Nuts | 2006 | Ice Age (court métrage) | TMDB film 46247 : court métrage vérifié | Ajouté |
| `ice-age` | movie | 55692 | Scrat's Continental Crack-Up | 2010 | Ice Age (court métrage) | TMDB film 55692 : court métrage vérifié | Ajouté |
| `ice-age` | movie | 98857 | Scrat's Continental Crack-Up: Part 2 | 2011 | Ice Age (court métrage) | TMDB film 98857 : court métrage vérifié | Ajouté |
| `ice-age` | movie | 367326 | Cosmic Scrat-tastrophe | 2015 | Ice Age (court métrage) | TMDB film 367326 : court métrage vérifié | Ajouté |
| `ice-age` | tv | 158307 | Ice Age: Scrat Tales | 2022 | Ice Age (série animée) | TMDB série 158307 : série animée vérifiée | Ajouté |
| `cars` | movie | 920 | Cars | 2006 | univers Cars | TMDB collection officielle 87118 et fiches vérifiées | Conservé |
| `cars` | movie | 49013 | Cars 2 | 2011 | univers Cars | TMDB collection officielle 87118 et fiches vérifiées | Conservé |
| `cars` | movie | 260514 | Cars 3 | 2017 | univers Cars | TMDB collection officielle 87118 et fiches vérifiées | Ajouté |
| `cars` | movie | 151960 | Planes | 2013 | Cars (spin-off Planes) | TMDB film 151960 : spin-off vérifié | Ajouté |
| `cars` | movie | 218836 | Planes: Fire & Rescue | 2014 | Cars (spin-off Planes) | TMDB film 218836 : suite vérifiée | Ajouté |
| `cars` | movie | 13934 | Mater and the Ghostlight | 2006 | Cars (court métrage) | TMDB film 13934 : court métrage vérifié | Ajouté |
| `cars` | tv | 114502 | Cars on the Road | 2022 | Cars (série animée) | TMDB série 114502 : série animée vérifiée | Ajouté |
| `finding-nemo` | movie | 12 | Finding Nemo | 2003 | univers Finding Nemo | TMDB collection officielle 137697 (nom anglais et français) et fiches vérifiées | Conservé |
| `finding-nemo` | movie | 127380 | Le Monde de Dory | 2016 | univers Finding Nemo | TMDB film 127380 et collection 137697 vérifiés | Ajouté |
| `monsters-inc` | movie | 585 | Monsters, Inc. | 2001 | univers Monstres & Cie | TMDB collection officielle 137696 | Conservé |
| `monsters-inc` | movie | 62211 | Monsters University | 2013 | univers Monstres & Cie | TMDB collection officielle 137696 | Ajouté |
| `monsters-inc` | tv | 90461 | Monsters at Work | 2021 | Monstres & Cie (série animée) | TMDB série 90461 : série animée vérifiée | Ajouté |
| `despicable-me` | movie | 20352 | Despicable Me | 2010 | univers Despicable Me | TMDB collection officielle 86066 | Conservé |
| `despicable-me` | movie | 93456 | Despicable Me 2 | 2013 | univers Despicable Me | TMDB collection officielle 86066 | Ajouté |
| `despicable-me` | movie | 324852 | Despicable Me 3 | 2017 | univers Despicable Me | TMDB collection officielle 86066 | Ajouté |
| `despicable-me` | movie | 519182 | Despicable Me 4 | 2024 | univers Despicable Me | TMDB collection officielle 86066 | Ajouté |
| `despicable-me` | movie | 211672 | Minions | 2015 | Despicable Me (spin-off Minions) | TMDB film 211672 : spin-off vérifié | Ajouté |
| `despicable-me` | movie | 438148 | Minions: The Rise of Gru | 2022 | Despicable Me (spin-off Minions) | TMDB film 438148 : suite vérifiée | Ajouté |
| `despicable-me` | movie | 1315772 | Minions & Monsters | 2026 | Despicable Me (spin-off Minions) | TMDB film 1315772 : film vérifié | Ajouté |
| `frozen` | movie | 109445 | Frozen | 2013 | univers Frozen | TMDB collection officielle 386382 | Conservé |
| `frozen` | movie | 330457 | Frozen II | 2019 | univers Frozen | TMDB collection officielle 386382 | Ajouté |
| `frozen` | tv | 134297 | Olaf Presents | 2021 | Frozen (série animée) | TMDB série 134297 : série animée vérifiée | Ajouté |
| `kung-fu-panda` | movie | 9502 | Kung Fu Panda | 2008 | univers Kung Fu Panda | TMDB collection officielle 77816 | Conservé |
| `kung-fu-panda` | movie | 49444 | Kung Fu Panda 2 | 2011 | univers Kung Fu Panda | TMDB collection officielle 77816 | Ajouté |
| `kung-fu-panda` | movie | 140300 | Kung Fu Panda 3 | 2016 | univers Kung Fu Panda | TMDB collection officielle 77816 | Ajouté |
| `kung-fu-panda` | movie | 1011985 | Kung Fu Panda 4 | 2024 | univers Kung Fu Panda | TMDB collection officielle 77816 | Ajouté |
| `kung-fu-panda` | tv | 39898 | Kung Fu Panda: Legends of Awesomeness | 2011 | Kung Fu Panda (série animée) | TMDB série 39898 : série animée vérifiée | Ajouté |
| `kung-fu-panda` | tv | 82747 | Kung Fu Panda: The Paws of Destiny | 2018 | Kung Fu Panda (série animée) | TMDB série 82747 : série animée vérifiée | Ajouté |
| `kung-fu-panda` | tv | 129959 | Kung Fu Panda: The Dragon Knight | 2022 | Kung Fu Panda (série animée) | TMDB série 129959 : série animée vérifiée | Ajouté |
| `how-to-train-your-dragon` | movie | 10191 | How to Train Your Dragon | 2010 | univers Dragons | TMDB collection officielle 89137 | Conservé |
| `how-to-train-your-dragon` | movie | 82702 | How to Train Your Dragon 2 | 2014 | univers Dragons | TMDB collection officielle 89137 | Ajouté |
| `how-to-train-your-dragon` | movie | 166428 | How to Train Your Dragon: The Hidden World | 2019 | univers Dragons | TMDB collection officielle 89137 | Ajouté |
| `how-to-train-your-dragon` | tv | 44305 | DreamWorks Dragons | 2012 | Dragons (série animée) | TMDB série 44305 : série animée vérifiée | Ajouté |
| `how-to-train-your-dragon` | tv | 78173 | Dragons: Race to the Edge | 2015 | Dragons (série animée) | TMDB série 78173 : suite animée vérifiée | Ajouté |
| `how-to-train-your-dragon` | tv | 94045 | DreamWorks Dragons: Rescue Riders | 2019 | Dragons (série animée) | TMDB série 94045 : série animée vérifiée | Ajouté |
| `how-to-train-your-dragon` | tv | 136322 | DreamWorks Dragons: The Nine Realms | 2021 | Dragons (série animée) | TMDB série 136322 : série animée vérifiée | Ajouté |
| `hotel-transylvania` | movie | 76492 | Hotel Transylvania | 2012 | univers Hotel Transylvania | TMDB collection officielle 185103 et série 72442 vérifiée | Ajouté |
| `hotel-transylvania` | movie | 159824 | Hotel Transylvania 2 | 2015 | univers Hotel Transylvania | TMDB collection officielle 185103 et série 72442 vérifiée | Ajouté |
| `hotel-transylvania` | movie | 400155 | Hotel Transylvania 3: Summer Vacation | 2018 | univers Hotel Transylvania | TMDB collection officielle 185103 et série 72442 vérifiée | Ajouté |
| `hotel-transylvania` | movie | 585083 | Hotel Transylvania: Transformania | 2022 | univers Hotel Transylvania | TMDB collection officielle 185103 et série 72442 vérifiée | Ajouté |
| `hotel-transylvania` | tv | 72442 | Hotel Transylvania: The Series | 2017 | Hôtel Transylvanie (série animée) | TMDB série 72442 : série animée vérifiée | Ajouté |
| `terminator` | movie | 218 | The Terminator | 1984 | Terminator (continuité originale) | TMDB film 218 : premier film de la franchise | Ajouté |
| `terminator` | movie | 280 | Terminator 2: Judgment Day | 1991 | Terminator (continuité originale) | TMDB film 280 : suite vérifiée | Ajouté |
| `terminator` | movie | 296 | Terminator 3: Rise of the Machines | 2003 | Terminator (continuité T3) | TMDB film 296 : suite vérifiée | Ajouté |
| `terminator` | movie | 534 | Terminator Salvation | 2009 | Terminator (continuité Salvation) | TMDB film 534 : film vérifié | Conservé |
| `terminator` | movie | 87101 | Terminator Genisys | 2015 | Terminator (reboot Genisys) | TMDB film 87101 : reboot vérifié | Ajouté |
| `terminator` | movie | 290859 | Terminator: Dark Fate | 2019 | Terminator (continuité Dark Fate) | TMDB film 290859 : film vérifié | Conservé |
| `terminator` | tv | 433 | Terminator: The Sarah Connor Chronicles | 2008 | Terminator (continuité télévision) | TMDB série 433 : série dérivée officielle vérifiée | Ajouté |
| `naruto` | tv | 46260 | Naruto | 2002 | univers Naruto/Boruto | TMDB séries 46260, 31910, 70881 et films animés vérifiés | Conservé |
| `naruto` | tv | 31910 | Naruto Shippūden | 2007 | univers Naruto/Boruto | TMDB séries 46260, 31910, 70881 et films animés vérifiés | Conservé |
| `naruto` | tv | 70881 | Boruto: Naruto Next Generations | 2017 | univers Naruto/Boruto | TMDB séries 46260, 31910, 70881 et films animés vérifiés | Conservé |
| `naruto` | movie | 16910 | Naruto the Movie: Legend of the Stone of Gelel | 2005 | univers Naruto/Boruto | TMDB film 16910 : anime japonais vérifié | Ajouté |
| `naruto` | movie | 18861 | Naruto: Animal Pandemonium | 2006 | univers Naruto/Boruto | TMDB film 18861 : anime japonais vérifié | Ajouté |
| `naruto` | movie | 36728 | Naruto Shippuden: The Will of Fire | 2009 | univers Naruto/Boruto | TMDB film 36728 : anime japonais vérifié | Ajouté |
| `naruto` | movie | 317442 | The Last: Naruto the Movie | 2014 | univers Naruto/Boruto | TMDB film 317442 : anime japonais vérifié | Ajouté |
| `naruto` | movie | 347201 | Boruto: Naruto the Movie | 2015 | univers Naruto/Boruto | TMDB film 347201 : anime japonais vérifié | Ajouté |
| `naruto` | movie | 16907 | Naruto the Movie: Ninja Clash in the Land of Snow | 2004 | univers Naruto/Boruto | TMDB movie 16907 : animation japonaise vérifiée, collection 23616 | Ajouté |
| `naruto` | movie | 20982 | Naruto Shippuden the Movie | 2007 | univers Naruto/Boruto | TMDB movie 20982 : animation japonaise vérifiée, collection 23616 | Ajouté |
| `naruto` | movie | 17581 | Naruto Shippuden the Movie: Bonds | 2008 | univers Naruto/Boruto | TMDB movie 17581 : animation japonaise vérifiée, collection 23616 | Ajouté |
| `naruto` | movie | 50723 | Naruto Shippuden the Movie: The Lost Tower | 2010 | univers Naruto/Boruto | TMDB movie 50723 : animation japonaise vérifiée, collection 23616 | Ajouté |
| `naruto` | movie | 75624 | Naruto Shippuden the Movie: Blood Prison | 2011 | univers Naruto/Boruto | TMDB movie 75624 : animation japonaise vérifiée, collection 23616 | Ajouté |
| `naruto` | movie | 118406 | Road to Ninja: Naruto the Movie | 2012 | univers Naruto/Boruto | TMDB movie 118406 : animation japonaise vérifiée, collection 23616 | Ajouté |
| `naruto` | movie | 699249 | Naruto OVA 6: The Cross Roads | 2009 | univers Naruto/Boruto (OVA) | TMDB movie 699249 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `one-piece` | tv | 241709 | THE ONE PIECE | — | univers One Piece | TMDB série 241709 : anime japonais vérifié | Conservé |
| `one-piece` | tv | 37854 | One Piece | 1999 | One Piece (série 1999) | TMDB série 37854 : anime japonais vérifié | Ajouté |
| `one-piece` | movie | 900667 | One Piece Film Red | 2022 | univers One Piece | TMDB film 900667 : anime japonais vérifié | Conservé |
| `one-piece` | movie | 176983 | One Piece Film: Z | 2012 | univers One Piece | TMDB film 176983 : anime japonais vérifié | Ajouté |
| `one-piece` | movie | 374205 | One Piece Film: Gold | 2016 | univers One Piece | TMDB film 374205 : anime japonais vérifié | Ajouté |
| `one-piece` | movie | 568012 | One Piece: Stampede | 2019 | univers One Piece | TMDB film 568012 : anime japonais vérifié | Ajouté |
| `one-piece` | movie | 19576 | One Piece: The Movie | 2000 | univers One Piece | TMDB movie 19576 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 23446 | One Piece: Clockwork Island Adventure | 2001 | univers One Piece | TMDB movie 23446 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 44725 | One Piece: Chopper's Kingdom in the Strange Animal Island | 2002 | univers One Piece | TMDB movie 44725 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 44727 | One Piece: Dead End Adventure | 2003 | univers One Piece | TMDB movie 44727 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 44728 | One Piece: Curse of the Sacred Sword | 2004 | univers One Piece | TMDB movie 44728 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 44729 | One Piece: Baron Omatsuri and the Secret Island | 2005 | univers One Piece | TMDB movie 44729 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 44730 | One Piece: Giant Mecha Soldier of Karakuri Castle | 2006 | univers One Piece | TMDB movie 44730 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 25278 | One Piece: The Desert Princess and the Pirates: Adventure in Alabasta | 2007 | univers One Piece | TMDB movie 25278 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 44731 | One Piece: Episode of Chopper Plus: Bloom in the Winter, Miracle Cherry Blossom | 2008 | univers One Piece | TMDB movie 44731 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `one-piece` | movie | 41498 | One Piece Film: Strong World | 2010 | univers One Piece | TMDB movie 41498 : animation japonaise vérifiée, collection 23456 | Ajouté |
| `dragon-ball` | tv | 12609 | Dragon Ball | 1986 | univers Dragon Ball | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise | Conservé |
| `dragon-ball` | tv | 12971 | Dragon Ball Z | 1989 | univers Dragon Ball | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise | Conservé |
| `dragon-ball` | tv | 12697 | Dragon Ball GT | 1996 | Dragon Ball (série anime exclusive) | TMDB série 12697 : anime vérifié | Ajouté |
| `dragon-ball` | tv | 62715 | Dragon Ball Super | 2015 | univers Dragon Ball | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise | Conservé |
| `dragon-ball` | tv | 236994 | Dragon Ball DAIMA | 2024 | univers Dragon Ball | TMDB série 236994 : anime vérifié | Ajouté |
| `dragon-ball` | movie | 503314 | Dragon Ball Super: Broly | 2018 | univers Dragon Ball | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise | Conservé |
| `dragon-ball` | movie | 126963 | Dragon Ball Z: Battle of Gods | 2013 | univers Dragon Ball | TMDB film 126963 : anime vérifié | Ajouté |
| `dragon-ball` | movie | 303857 | Dragon Ball Z: Resurrection ‘F’ | 2015 | univers Dragon Ball | TMDB film 303857 : anime vérifié | Ajouté |
| `dragon-ball` | movie | 610150 | Dragon Ball Super: Super Hero | 2022 | univers Dragon Ball | TMDB film 610150 : anime vérifié | Ajouté |
| `dragon-ball` | tv | 61709 | Dragon Ball Z Kai | 2009 | univers Dragon Ball | TMDB tv 61709 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39144 | Dragon Ball: Curse of the Blood Rubies | 1986 | univers Dragon Ball | TMDB movie 39144 : animation japonaise vérifiée, collection 386410 | Ajouté |
| `dragon-ball` | movie | 39145 | Dragon Ball: Sleeping Princess in Devil's Castle | 1987 | univers Dragon Ball | TMDB movie 39145 : animation japonaise vérifiée, collection 386410 | Ajouté |
| `dragon-ball` | movie | 116776 | Dragon Ball: Mystical Adventure | 1988 | univers Dragon Ball | TMDB movie 116776 : animation japonaise vérifiée, collection 386410 | Ajouté |
| `dragon-ball` | movie | 39148 | Dragon Ball: The Path to Power | 1996 | univers Dragon Ball | TMDB movie 39148 : animation japonaise vérifiée, collection 386410 | Ajouté |
| `dragon-ball` | movie | 28609 | Dragon Ball Z: Dead Zone | 1989 | univers Dragon Ball | TMDB movie 28609 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39101 | Dragon Ball Z: The Tree of Might | 1990 | univers Dragon Ball | TMDB movie 39101 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39102 | Dragon Ball Z: Lord Slug | 1991 | univers Dragon Ball | TMDB movie 39102 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 24752 | Dragon Ball Z: Cooler's Revenge | 1991 | univers Dragon Ball | TMDB movie 24752 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39103 | Dragon Ball Z: The Return of Cooler | 1992 | univers Dragon Ball | TMDB movie 39103 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39104 | Dragon Ball Z: Super Android 13! | 1992 | univers Dragon Ball | TMDB movie 39104 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 34433 | Dragon Ball Z: Broly - The Legendary Super Saiyan | 1993 | univers Dragon Ball | TMDB movie 34433 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39105 | Dragon Ball Z: Bojack Unbound | 1993 | univers Dragon Ball | TMDB movie 39105 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39323 | Dragon Ball Z: Bardock - The Father of Goku | 1990 | univers Dragon Ball | TMDB movie 39323 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39324 | Dragon Ball Z: The History of Trunks | 1993 | univers Dragon Ball | TMDB movie 39324 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 44251 | Dragon Ball Z: Broly - Second Coming | 1994 | univers Dragon Ball | TMDB movie 44251 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39107 | Dragon Ball Z: Fusion Reborn | 1995 | univers Dragon Ball | TMDB movie 39107 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `dragon-ball` | movie | 39108 | Dragon Ball Z: Wrath of the Dragon | 1995 | univers Dragon Ball | TMDB movie 39108 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `demon-slayer` | tv | 85937 | Demon Slayer: Kimetsu no Yaiba | 2019 | univers Demon Slayer | TMDB série 85937 et films 635302, 1311031 : animation japonaise | Conservé |
| `demon-slayer` | movie | 635302 | Demon Slayer: Mugen Train | 2020 | univers Demon Slayer | TMDB série 85937 et films 635302, 1311031 : animation japonaise | Conservé |
| `demon-slayer` | movie | 1311031 | Demon Slayer: Infinity Castle | 2025 | univers Demon Slayer | TMDB série 85937 et films 635302, 1311031 : animation japonaise | Conservé |
| `demon-slayer` | movie | 1067282 | Demon Slayer: Kimetsu no Yaiba -To the Swordsmith Village- | 2023 | univers Demon Slayer (film compilation) | TMDB movie 1067282 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `demon-slayer` | movie | 1216221 | Demon Slayer: Kimetsu no Yaiba -To the Hashira Training- | 2024 | univers Demon Slayer (film compilation) | TMDB movie 1216221 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `attack-on-titan` | tv | 1429 | Attack on Titan | 2013 | univers anime Attack on Titan | TMDB série 1429 et films animés 330081, 714194, 1333100 | Conservé |
| `attack-on-titan` | movie | 330081 | Attack on Titan: Wings of Freedom | 2015 | univers anime Attack on Titan | TMDB série 1429 et films animés 330081, 714194, 1333100 | Conservé |
| `attack-on-titan` | movie | 714194 | Attack on Titan: Chronicle | 2020 | univers anime Attack on Titan | TMDB série 1429 et films animés 330081, 714194, 1333100 | Conservé |
| `attack-on-titan` | movie | 1333100 | Attack on Titan: THE LAST ATTACK | 2024 | univers anime Attack on Titan | TMDB série 1429 et films animés 330081, 714194, 1333100 | Conservé |
| `attack-on-titan` | tv | 63510 | Attack on Titan: Junior High | 2015 | univers anime Attack on Titan (spin-off) | TMDB tv 63510 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `attack-on-titan` | tv | 224499 | Attack on Titan: Chibi Theater | 2013 | univers anime Attack on Titan (spin-off) | TMDB tv 224499 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `attack-on-titan` | movie | 379088 | Attack on Titan: Crimson Bow and Arrow | 2014 | univers anime Attack on Titan (film compilation) | TMDB movie 379088 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `attack-on-titan` | movie | 492999 | Attack on Titan: The Roar of Awakening | 2018 | univers anime Attack on Titan (film compilation) | TMDB movie 492999 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `jujutsu-kaisen` | tv | 95479 | Jujutsu Kaisen | 2020 | univers Jujutsu Kaisen | TMDB série 95479 et film 810693 : animation japonaise | Conservé |
| `jujutsu-kaisen` | movie | 810693 | Jujutsu Kaisen 0 | 2021 | univers Jujutsu Kaisen | TMDB série 95479 et film 810693 : animation japonaise | Conservé |
| `jujutsu-kaisen` | movie | 1539104 | JUJUTSU KAISEN: Execution | 2025 | univers Jujutsu Kaisen (film compilation) | TMDB movie 1539104 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `my-hero-academia` | tv | 65930 | My Hero Academia | 2016 | univers My Hero Academia | TMDB série 65930 et film 505262 : animation japonaise | Conservé |
| `my-hero-academia` | movie | 505262 | My Hero Academia: Two Heroes | 2018 | univers My Hero Academia | TMDB série 65930 et film 505262 : animation japonaise | Conservé |
| `my-hero-academia` | movie | 592350 | My Hero Academia: Heroes Rising | 2019 | univers My Hero Academia | TMDB film 592350 : anime vérifié | Ajouté |
| `my-hero-academia` | movie | 768744 | My Hero Academia: World Heroes’ Mission | 2021 | univers My Hero Academia | TMDB film 768744 : anime vérifié | Ajouté |
| `my-hero-academia` | movie | 1159311 | My Hero Academia: You’re Next | 2024 | univers My Hero Academia | TMDB film 1159311 : anime vérifié | Ajouté |
| `bleach` | tv | 30984 | Bleach | 2004 | univers Bleach | TMDB série 30984 et films 15575, 17101, 17165, 73245 : animation japonaise | Conservé |
| `bleach` | movie | 15575 | Bleach: Memories of Nobody | 2006 | univers Bleach | TMDB série 30984 et films 15575, 17101, 17165, 73245 : animation japonaise | Conservé |
| `bleach` | movie | 17165 | Bleach: Fade to Black | 2008 | univers Bleach | TMDB série 30984 et films 15575, 17101, 17165, 73245 : animation japonaise | Conservé |
| `bleach` | movie | 17101 | Bleach: The DiamondDust Rebellion | 2007 | univers Bleach | TMDB film 17101 : anime vérifié | Ajouté |
| `bleach` | movie | 73245 | Bleach: Hell Verse | 2010 | univers Bleach | TMDB film 73245 : anime vérifié | Ajouté |
| `pokemon` | tv | 60572 | Pokémon | 1997 | univers Pokémon | TMDB séries 60572, 67882 et film 10228 : animation japonaise | Conservé |
| `pokemon` | tv | 67882 | Pokémon Generations | 2016 | univers Pokémon | TMDB séries 60572, 67882 et film 10228 : animation japonaise | Conservé |
| `pokemon` | movie | 10228 | Pokémon: The First Movie | 1998 | univers Pokémon | TMDB séries 60572, 67882 et film 10228 : animation japonaise | Conservé |
| `pokemon` | movie | 12599 | Pokémon the Movie 2000 | 1999 | univers Pokémon | TMDB movie 12599 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 10991 | Pokémon 3: The Movie | 2000 | univers Pokémon | TMDB movie 10991 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 12600 | Pokémon 4Ever | 2001 | univers Pokémon | TMDB movie 12600 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 33875 | Pokémon Heroes | 2002 | univers Pokémon | TMDB movie 33875 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 36218 | Pokémon: Jirachi Wish Maker | 2003 | univers Pokémon | TMDB movie 36218 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 34065 | Pokémon: Destiny Deoxys | 2004 | univers Pokémon | TMDB movie 34065 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 47292 | Pokémon: Giratina and the Sky Warrior | 2008 | univers Pokémon | TMDB movie 47292 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 50087 | Pokémon: Zoroark - Master of Illusions | 2010 | univers Pokémon | TMDB movie 50087 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | tv | 61295 | Pokémon Origins | 2013 | univers Pokémon (special) | TMDB tv 61295 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 436931 | Pokémon the Movie: I Choose You! | 2017 | univers Pokémon | TMDB movie 436931 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 494407 | Pokémon the Movie: The Power of Us | 2018 | univers Pokémon | TMDB movie 494407 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | movie | 662708 | Pokémon the Movie: Secrets of the Jungle | 2020 | univers Pokémon | TMDB movie 662708 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `pokemon` | tv | 220150 | Pokémon Horizons | 2023 | univers Pokémon (série Horizons) | TMDB tv 220150 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `detective-conan` | tv | 30983 | Detective Conan | 1996 | univers Détective Conan | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise | Conservé |
| `detective-conan` | tv | 195053 | Case Closed: Zero's Tea Time | 2022 | univers Détective Conan | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise | Conservé |
| `detective-conan` | movie | 28764 | Detective Conan: The Raven Chaser | 2009 | univers Détective Conan | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise | Conservé |
| `detective-conan` | movie | 662638 | Detective Conan: The Scarlet Bullet | 2021 | univers Détective Conan | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise | Conservé |
| `detective-conan` | movie | 374856 | Detective Conan: The Darkest Nightmare | 2016 | univers Détective Conan | TMDB film 374856 : anime vérifié | Ajouté |
| `detective-conan` | movie | 566555 | Detective Conan: The Fist of Blue Sapphire | 2019 | univers Détective Conan | TMDB film 566555 : anime vérifié | Ajouté |
| `detective-conan` | movie | 21422 | Detective Conan: The Time Bombed Skyscraper | 1997 | univers Détective Conan | TMDB movie 21422 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 21452 | Case Closed: The Fourteenth Target | 1998 | univers Détective Conan | TMDB movie 21452 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 28808 | Detective Conan: The Last Wizard of the Century | 1999 | univers Détective Conan | TMDB movie 28808 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 20677 | Detective Conan: Captured in Her Eyes | 2000 | univers Détective Conan | TMDB movie 20677 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 32022 | Case Closed: Countdown to Heaven | 2001 | univers Détective Conan | TMDB movie 32022 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 26662 | Detective Conan: The Phantom of Baker Street | 2002 | univers Détective Conan | TMDB movie 26662 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 39202 | Detective Conan: Crossroad in the Ancient Capital | 2003 | univers Détective Conan | TMDB movie 39202 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 39203 | Detective Conan: Magician of the Silver Sky | 2004 | univers Détective Conan | TMDB movie 39203 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 39204 | Detective Conan: Strategy Above the Depths | 2005 | univers Détective Conan | TMDB movie 39204 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 39205 | Detective Conan: The Private Eyes' Requiem | 2006 | univers Détective Conan | TMDB movie 39205 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 39206 | Detective Conan: Jolly Roger in the Deep Azure | 2007 | univers Détective Conan | TMDB movie 39206 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 39207 | Detective Conan: Full Score of Fear | 2008 | univers Détective Conan | TMDB movie 39207 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 97375 | Detective Conan: The Lost Ship in the Sky | 2010 | univers Détective Conan | TMDB movie 97375 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 77617 | Detective Conan: Quarter of Silence | 2011 | univers Détective Conan | TMDB movie 77617 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 122583 | Detective Conan: The Eleventh Striker | 2012 | univers Détective Conan | TMDB movie 122583 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 228805 | Detective Conan: Private Eye in the Distant Sea | 2013 | univers Détective Conan | TMDB movie 228805 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 257512 | Detective Conan: Dimensional Sniper | 2014 | univers Détective Conan | TMDB movie 257512 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 316873 | Detective Conan: Sunflowers of Inferno | 2015 | univers Détective Conan | TMDB movie 316873 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 438058 | Case Closed: The Crimson Love Letter | 2017 | univers Détective Conan | TMDB movie 438058 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 493006 | Case Closed: Zero the Enforcer | 2018 | univers Détective Conan | TMDB movie 493006 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 903939 | Detective Conan: The Bride of Halloween | 2022 | univers Détective Conan | TMDB movie 903939 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 1047041 | Detective Conan: Black Iron Submarine | 2023 | univers Détective Conan | TMDB movie 1047041 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 1209217 | Detective Conan: The Million-Dollar Pentagram | 2024 | univers Détective Conan | TMDB movie 1209217 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 1396965 | Detective Conan: One-Eyed Flashback | 2025 | univers Détective Conan | TMDB movie 1396965 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 1545621 | Detective Conan: Fallen Angel of the Highway | 2026 | univers Détective Conan | TMDB movie 1545621 : animation japonaise vérifiée, collection 39199 | Ajouté |
| `detective-conan` | movie | 573364 | Detective Conan: Episode One - The Great Detective Turned Small | 2017 | univers Détective Conan (special TV) | TMDB movie 573364 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `detective-conan` | movie | 769922 | Detective Conan: The Scarlet School Trip | 2019 | univers Détective Conan (special TV) | TMDB movie 769922 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | tv | 31654 | Digimon: Digital Monsters | 1999 | univers Digimon | TMDB séries 31654, 98034 et 286791 : animation japonaise | Conservé |
| `digimon` | tv | 98034 | Digimon Adventure: | 2020 | univers Digimon | TMDB séries 31654, 98034 et 286791 : animation japonaise | Conservé |
| `digimon` | tv | 286791 | Digimon Beatbreak | 2025 | univers Digimon | TMDB séries 31654, 98034 et 286791 : animation japonaise | Conservé |
| `digimon` | tv | 9302 | Digimon Tamers | 2001 | univers Digimon | TMDB tv 9302 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | tv | 8991 | Digimon Frontier | 2002 | univers Digimon | TMDB tv 8991 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | tv | 39980 | Digimon Data Squad | 2006 | univers Digimon | TMDB tv 39980 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | tv | 37851 | Digimon Fusion | 2010 | univers Digimon | TMDB tv 37851 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | tv | 68099 | Digimon Universe: App Monsters | 2016 | univers Digimon | TMDB tv 68099 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | tv | 134843 | Digimon Ghost Game | 2021 | univers Digimon | TMDB tv 134843 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | movie | 357400 | Digimon Adventure tri. Part 1: Reunion | 2015 | Digimon Adventure tri. | TMDB movie 357400 : animation japonaise vérifiée, collection 357402 | Ajouté |
| `digimon` | movie | 372752 | Digimon Adventure tri. Part 2: Determination | 2016 | Digimon Adventure tri. | TMDB movie 372752 : animation japonaise vérifiée, collection 357402 | Ajouté |
| `digimon` | movie | 378106 | Digimon Adventure tri. Part 3: Confession | 2016 | Digimon Adventure tri. | TMDB movie 378106 : animation japonaise vérifiée, collection 357402 | Ajouté |
| `digimon` | movie | 422347 | Digimon Adventure tri. Part 4: Loss | 2017 | Digimon Adventure tri. | TMDB movie 422347 : animation japonaise vérifiée, collection 357402 | Ajouté |
| `digimon` | movie | 461758 | Digimon Adventure tri. Part 5: Coexistence | 2017 | Digimon Adventure tri. | TMDB movie 461758 : animation japonaise vérifiée, collection 357402 | Ajouté |
| `digimon` | movie | 481760 | Digimon Adventure tri. Part 6: Future | 2018 | Digimon Adventure tri. | TMDB movie 481760 : animation japonaise vérifiée, collection 357402 | Ajouté |
| `digimon` | movie | 571265 | Digimon Adventure: Last Evolution Kizuna | 2020 | univers Digimon | TMDB movie 571265 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `digimon` | movie | 872976 | Digimon Adventure 02: The Beginning | 2023 | univers Digimon | TMDB movie 872976 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `sword-art-online` | tv | 45782 | Sword Art Online | 2012 | univers Sword Art Online | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise | Conservé |
| `sword-art-online` | movie | 413594 | Sword Art Online: Ordinal Scale | 2017 | univers Sword Art Online | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise | Conservé |
| `sword-art-online` | movie | 761898 | Sword Art Online Progressive: Aria of a Starless Night | 2021 | univers Sword Art Online | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise | Conservé |
| `sword-art-online` | movie | 893712 | Sword Art Online Progressive: Scherzo of Deep Night | 2022 | univers Sword Art Online | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise | Conservé |
| `sword-art-online` | tv | 78204 | Sword Art Online Alternative: Gun Gale Online | 2018 | univers Sword Art Online (spin-off) | TMDB tv 78204 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `evangelion` | tv | 890 | Neon Genesis Evangelion | 1995 | continuité série originale | TMDB série 890 et film 283566 : animation japonaise | Conservé |
| `evangelion` | movie | 18491 | The End of Evangelion | 1997 | continuité série originale | TMDB film 18491 : conclusion de la série vérifiée | Ajouté |
| `evangelion` | movie | 15137 | Evangelion: 1.0 You Are (Not) Alone | 2007 | Rebuild of Evangelion | TMDB film 15137 : premier Rebuild vérifié | Ajouté |
| `evangelion` | movie | 22843 | Evangelion: 2.0 You Can (Not) Advance | 2009 | Rebuild of Evangelion | TMDB film 22843 : deuxième Rebuild vérifié | Ajouté |
| `evangelion` | movie | 75629 | Evangelion: 3.0 You Can (Not) Redo | 2012 | Rebuild of Evangelion | TMDB film 75629 : troisième Rebuild vérifié | Ajouté |
| `evangelion` | movie | 283566 | Evangelion: 3.0+1.0 Thrice Upon a Time | 2021 | Rebuild of Evangelion | TMDB série 890 et film 283566 : animation japonaise | Conservé |
| `evangelion` | movie | 21832 | Neon Genesis Evangelion: Death and Rebirth | 1997 | continuité série originale | TMDB movie 21832 : animation japonaise vérifiée, collection 96850 | Ajouté |
| `evangelion` | tv | 99639 | Petit Eva: Evangelion@School | 2007 | Evangelion (spin-off chibi) | TMDB tv 99639 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | tv | 61415 | Fate/stay night [Unlimited Blade Works] | 2014 | univers Fate (séries vérifiées) | TMDB séries 61415, 45845 et 72304 : animation japonaise | Conservé |
| `fate` | tv | 45845 | Fate/Zero | 2011 | univers Fate (séries vérifiées) | TMDB séries 61415, 45845 et 72304 : animation japonaise | Conservé |
| `fate` | tv | 72304 | Fate/Apocrypha | 2017 | univers Fate (séries vérifiées) | TMDB séries 61415, 45845 et 72304 : animation japonaise | Conservé |
| `fate` | tv | 37858 | Fate/stay night | 2006 | univers Fate (séries vérifiées) | TMDB tv 37858 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | movie | 46304 | Fate/stay night: Unlimited Blade Works | 2010 | univers Fate (séries vérifiées) | TMDB movie 46304 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | tv | 90677 | Fate/Grand Order Absolute Demonic Front: Babylonia | 2019 | univers Fate (Fate/Grand Order) | TMDB tv 90677 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | movie | 637202 | Fate/Grand Order the Movie: Divine Realm of the Round Table: Camelot 1 Wandering; Agateram | 2020 | univers Fate (Fate/Grand Order) | TMDB movie 637202 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | movie | 637462 | Fate/Grand Order the Movie: Divine Realm of the Round Table: Camelot 2 Paladin; Agateram | 2021 | univers Fate (Fate/Grand Order) | TMDB movie 637462 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | movie | 829920 | Fate/Grand Order Final Singularity – Grand Temple of Time: Solomon | 2021 | univers Fate (Fate/Grand Order) | TMDB movie 829920 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | tv | 76123 | Fate/Extra Last Encore | 2018 | univers Fate (spin-off) | TMDB tv 76123 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fate` | tv | 63576 | Fate/kaleid liner Prisma Illya | 2013 | univers Fate (spin-off) | TMDB tv 63576 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `sailor-moon` | tv | 3570 | Sailor Moon | 1992 | univers Sailor Moon | TMDB séries 3570 et 61339 : animation japonaise | Conservé |
| `sailor-moon` | tv | 61339 | Sailor Moon Crystal | 2014 | univers Sailor Moon | TMDB séries 3570 et 61339 : animation japonaise | Conservé |
| `sailor-moon` | movie | 618851 | Sailor Moon Eternal | 2021 | Sailor Moon Crystal (films) | TMDB film 618851 : anime vérifié | Ajouté |
| `sailor-moon` | movie | 968868 | Sailor Moon Cosmos | 2023 | Sailor Moon Crystal (films) | TMDB film 968868 : anime vérifié | Ajouté |
| `sailor-moon` | movie | 37100 | Sailor Moon R: The Movie - The Promise of the Rose | 1993 | univers Sailor Moon | TMDB movie 37100 : animation japonaise vérifiée, collection 263101 | Ajouté |
| `sailor-moon` | movie | 30575 | Sailor Moon S the Movie: Hearts in Ice | 1994 | univers Sailor Moon | TMDB movie 30575 : animation japonaise vérifiée, collection 263101 | Ajouté |
| `sailor-moon` | movie | 28460 | Sailor Moon SuperS: The Movie - Black Dream Hole | 1995 | univers Sailor Moon | TMDB movie 28460 : animation japonaise vérifiée, collection 263101 | Ajouté |
| `sailor-moon` | movie | 784500 | Pretty Guardian Sailor Moon Eternal the Movie Part 2 | 2021 | univers Sailor Moon | TMDB movie 784500 : animation japonaise vérifiée, collection 824215 | Ajouté |
| `sailor-moon` | movie | 968870 | Pretty Guardian Sailor Moon Cosmos the Movie Part 2 | 2023 | univers Sailor Moon | TMDB movie 968870 : animation japonaise vérifiée, collection 968880 | Ajouté |
| `saint-seiya` | tv | 42444 | Saint Seiya | 1986 | univers Saint Seiya | TMDB séries 42444 et 67199 : animation japonaise | Conservé |
| `saint-seiya` | tv | 67199 | Saint Seiya: The Hades Chapter | 2002 | univers Saint Seiya | TMDB séries 42444 et 67199 : animation japonaise | Conservé |
| `saint-seiya` | movie | 83090 | Saint Seiya: Evil Goddess Eris | 1987 | univers Saint Seiya | TMDB movie 83090 : animation japonaise vérifiée, collection 109079 | Ajouté |
| `saint-seiya` | movie | 83091 | Saint Seiya: The Heated Battle of the Gods | 1988 | univers Saint Seiya | TMDB movie 83091 : animation japonaise vérifiée, collection 109079 | Ajouté |
| `saint-seiya` | movie | 66105 | Saint Seiya: Legend of Crimson Youth | 1988 | univers Saint Seiya | TMDB movie 66105 : animation japonaise vérifiée, collection 109079 | Ajouté |
| `saint-seiya` | movie | 83088 | Saint Seiya: Warriors of the Final Holy Battle | 1989 | univers Saint Seiya | TMDB movie 83088 : animation japonaise vérifiée, collection 109079 | Ajouté |
| `saint-seiya` | tv | 61389 | Saint Seiya: The Lost Canvas | 2009 | univers Saint Seiya (prequel) | TMDB tv 61389 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `saint-seiya` | tv | 44317 | Saint Seiya Omega | 2012 | univers Saint Seiya (suite) | TMDB tv 44317 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `saint-seiya` | movie | 287590 | Saint Seiya: Legend of Sanctuary | 2014 | univers Saint Seiya | TMDB movie 287590 : animation japonaise vérifiée, collection 109079 | Ajouté |
| `saint-seiya` | tv | 62428 | Saint Seiya: Soul of Gold | 2015 | univers Saint Seiya (spin-off) | TMDB tv 62428 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `saint-seiya` | tv | 78122 | Saint Seiya: Saintia Sho | 2018 | univers Saint Seiya (spin-off) | TMDB tv 78122 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `saint-seiya` | movie | 50253 | Saint Seiya Heaven Chapter: Overture | 2004 | univers Saint Seiya | TMDB movie 50253 : animation japonaise vérifiée, collection 109079 | Ajouté |
| `jojos-bizarre-adventure` | tv | 45790 | JoJo's Bizarre Adventure | 2012 | univers JoJo | TMDB série 45790 et film 387470 : animation japonaise | Conservé |
| `jojos-bizarre-adventure` | movie | 387470 | JoJo’s Bizarre Adventure: Phantom Blood | 2007 | univers JoJo | TMDB série 45790 et film 387470 : animation japonaise | Conservé |
| `jojos-bizarre-adventure` | tv | 118443 | Thus Spoke Kishibe Rohan | 2017 | univers JoJo (spin-off) | TMDB tv 118443 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `fullmetal-alchemist` | tv | 31911 | Fullmetal Alchemist: Brotherhood | 2009 | univers Fullmetal Alchemist | TMDB séries 31911 et 37863 : animation japonaise | Conservé |
| `fullmetal-alchemist` | tv | 37863 | Fullmetal Alchemist | 2003 | continuité série 2003 | TMDB séries 31911 et 37863 : animation japonaise | Conservé |
| `fullmetal-alchemist` | movie | 14003 | Fullmetal Alchemist: Conqueror of Shamballa | 2005 | continuité série 2003 | TMDB film 14003 : anime vérifié | Ajouté |
| `fullmetal-alchemist` | movie | 80518 | Fullmetal Alchemist: The Sacred Star of Milos | 2011 | Fullmetal Alchemist (Brotherhood) | TMDB movie 80518 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `inuyasha` | movie | 42360 | Inuyasha the Movie: Affections Touching Across Time | 2001 | univers Inuyasha | TMDB films 42360 et 22537 : animation japonaise | Conservé |
| `inuyasha` | movie | 22537 | Inuyasha the Movie 2: The Castle Beyond the Looking Glass | 2002 | univers Inuyasha | TMDB films 42360 et 22537 : animation japonaise | Conservé |
| `inuyasha` | tv | 35610 | Inuyasha | 2000 | univers Inuyasha | TMDB série 35610 : anime vérifié | Ajouté |
| `inuyasha` | tv | 103254 | Yashahime: Princess Half-Demon | 2020 | Inuyasha (suite) | TMDB série 103254 : anime vérifié | Ajouté |
| `inuyasha` | movie | 34295 | Inuyasha the Movie 3: Swords of an Honorable Ruler | 2003 | univers Inuyasha | TMDB movie 34295 : animation japonaise vérifiée, collection 53154 | Ajouté |
| `inuyasha` | movie | 34297 | Inuyasha the Movie 4: Fire on the Mystic Island | 2004 | univers Inuyasha | TMDB movie 34297 : animation japonaise vérifiée, collection 53154 | Ajouté |
| `tokyo-ghoul` | tv | 61374 | Tokyo Ghoul | 2014 | univers Tokyo Ghoul | TMDB série 61374 et film 483685 : animation japonaise | Conservé |
| `tokyo-ghoul` | movie | 483685 | Tokyo Ghoul: Jack | 2015 | univers Tokyo Ghoul | TMDB série 61374 et film 483685 : animation japonaise | Conservé |
| `spy-x-family` | tv | 120089 | SPY x FAMILY | 2022 | univers Spy × Family | TMDB série 120089 et film 1062807 : animation japonaise | Conservé |
| `spy-x-family` | movie | 1062807 | SPY x FAMILY CODE: White | 2023 | univers Spy × Family | TMDB série 120089 et film 1062807 : animation japonaise | Conservé |
| `haikyu` | tv | 60863 | Haikyu!! | 2014 | univers Haikyu!! | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise | Conservé |
| `haikyu` | movie | 347183 | Haikyu!! The End and the Beginning | 2015 | univers Haikyu!! | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise | Conservé |
| `haikyu` | movie | 461762 | Haikyu!! Talent and Sense | 2017 | univers Haikyu!! | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise | Conservé |
| `haikyu` | movie | 1012201 | Haikyu!! The Dumpster Battle | 2024 | univers Haikyu!! | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise | Conservé |
| `blue-lock` | tv | 131041 | BLUE LOCK | 2022 | univers Blue Lock | TMDB série 131041 et film 1104844 : animation japonaise | Conservé |
| `blue-lock` | movie | 1104844 | BLUE LOCK THE MOVIE –EPISODE NAGI– | 2024 | univers Blue Lock | TMDB série 131041 et film 1104844 : animation japonaise | Conservé |
| `black-clover` | tv | 73223 | Black Clover | 2017 | univers Black Clover | TMDB série 73223 et film 812225 : animation japonaise | Conservé |
| `black-clover` | movie | 812225 | Black Clover: Sword of the Wizard King | 2023 | univers Black Clover | TMDB série 73223 et film 812225 : animation japonaise | Conservé |
| `black-clover` | tv | 97067 | Squishy! Black Clover | 2019 | univers Black Clover (spin-off) | TMDB tv 97067 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `black-clover` | movie | 1828693 | Black Clover: Spade Kingdom Raid Arc | 2026 | univers Black Clover (film compilation) | TMDB movie 1828693 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `the-seven-deadly-sins` | tv | 62104 | The Seven Deadly Sins | 2014 | univers Seven Deadly Sins | TMDB série 62104 et film 1064835 : animation japonaise | Conservé |
| `the-seven-deadly-sins` | movie | 1064835 | The Seven Deadly Sins: Grudge of Edinburgh Part 2 | 2023 | univers Seven Deadly Sins | TMDB série 62104 et film 1064835 : animation japonaise | Conservé |
| `the-seven-deadly-sins` | movie | 989937 | The Seven Deadly Sins: Grudge of Edinburgh Part 1 | 2022 | univers Seven Deadly Sins (film) | TMDB movie 989937 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `the-seven-deadly-sins` | tv | 218843 | The Seven Deadly Sins: Four Knights of the Apocalypse | 2023 | univers Seven Deadly Sins (suite) | TMDB tv 218843 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `the-seven-deadly-sins` | movie | 843241 | The Seven Deadly Sins: Cursed by Light | 2021 | univers Seven Deadly Sins (film) | TMDB movie 843241 : animation japonaise vérifiée et titre officiel de la franchise | Ajouté |
| `re-zero` | tv | 65942 | Re:ZERO -Starting Life in Another World- | 2016 | univers Re:Zero | TMDB série 65942 : anime vérifié | Ajouté |
| `re-zero` | movie | 532321 | Re:ZERO -Memory Snow- | 2018 | univers Re:Zero | TMDB films 532321 et 566451 : animation japonaise | Conservé |
| `re-zero` | movie | 566451 | Re:ZERO -The Frozen Bond- | 2019 | univers Re:Zero | TMDB films 532321 et 566451 : animation japonaise | Conservé |
| `narnia` | movie | 411 | The Chronicles of Narnia: The Lion, the Witch and the Wardrobe | 2005 | adaptations cinéma Walden Media | TMDB film 411, collection officielle 420 | Conservé |
| `narnia` | movie | 2454 | The Chronicles of Narnia: Prince Caspian | 2008 | adaptations cinéma Walden Media | TMDB film 2454, collection officielle 420 | Conservé |
| `narnia` | movie | 10140 | The Chronicles of Narnia: The Voyage of the Dawn Treader | 2010 | adaptations cinéma Walden Media | TMDB film 10140, collection officielle 420 | Conservé |
| `narnia` | movie | 925380 | The Chronicles of Narnia: The Lion, the Witch & the Wardrobe | 1988 | adaptations BBC en téléfilms | TMDB film 925380, collection BBC 925022 : téléfilm, pas un épisode | Conservé |
| `narnia` | movie | 693737 | The Chronicles of Narnia: Prince Caspian & The Voyage of the Dawn Treader | 1989 | adaptations BBC en téléfilms | TMDB film 693737, collection BBC 925022 : téléfilm, pas un épisode | Conservé |
| `narnia` | movie | 903676 | The Chronicles of Narnia: The Silver Chair | 1990 | adaptations BBC en téléfilms | TMDB film 903676, collection BBC 925022 : téléfilm, pas un épisode | Conservé |

## Ajouts vérifiés de la dernière passe

420 œuvres réparties sur 52 sagas depuis `f8d8a4b0`. Le détail titre/année/preuve figure dans le tableau ci-dessus ; les identifiants sont rappelés ici par saga.

| Saga | Nb | Identifiants |
| --- | ---: | --- |
| `star-wars` | 18 | `movie:1894`, `movie:1895`, `movie:181808`, `movie:181812`, `movie:330459`, `movie:348350`, `movie:12180`, `movie:74849`, `movie:1884`, `movie:10372`, `movie:1228710`, `tv:82856`, `tv:115036`, `tv:92830`, `tv:83867`, `tv:114461`, `tv:114479`, `tv:202879` |
| `wizarding-world` | 2 | `movie:338952`, `movie:338953` |
| `spider-man` | 13 | `movie:557`, `movie:558`, `movie:559`, `movie:1930`, `movie:102382`, `movie:315635`, `movie:429617`, `movie:634649`, `movie:969681`, `movie:324857`, `movie:569094`, `tv:888`, `tv:1664` |
| `marvel-cinematic-universe` | 39 | `movie:1726`, `movie:1724`, `movie:10138`, `movie:1771`, `movie:10195`, `movie:24428`, `movie:68721`, `movie:76338`, `movie:100402`, `movie:118340`, `movie:102899`, `movie:99861`, `movie:284052`, `movie:271110`, `movie:283995`, `movie:284053`, `movie:299536`, `movie:284054`, `movie:363088`, `movie:299534`, `movie:299537`, `movie:497698`, `movie:453395`, `movie:505642`, `movie:609681`, `movie:447365`, `movie:640146`, `movie:566525`, `movie:524434`, `movie:616037`, `movie:822119`, `tv:85271`, `tv:88396`, `tv:84958`, `tv:91363`, `tv:88329`, `tv:92749`, `tv:92782`, `tv:92783` |
| `x-men` | 17 | `movie:36657`, `movie:36658`, `movie:36668`, `movie:2080`, `movie:49538`, `movie:76170`, `movie:127585`, `movie:246655`, `movie:293660`, `movie:263115`, `movie:383498`, `movie:320288`, `movie:340102`, `movie:533535`, `tv:4574`, `tv:668`, `tv:69629` |
| `batman` | 15 | `movie:268`, `movie:364`, `movie:414`, `movie:415`, `movie:272`, `movie:155`, `movie:49026`, `movie:209112`, `movie:475557`, `movie:414906`, `movie:889737`, `tv:2098`, `tv:2022`, `tv:60708`, `tv:194764` |
| `superman` | 10 | `movie:1924`, `movie:8536`, `movie:9531`, `movie:11411`, `movie:1452`, `movie:49521`, `movie:209112`, `movie:1061474`, `tv:4604`, `tv:4303` |
| `justice-league` | 6 | `movie:141052`, `movie:791373`, `movie:408220`, `movie:618344`, `tv:1618`, `tv:84200` |
| `middle-earth` | 7 | `movie:120`, `movie:121`, `movie:122`, `movie:49051`, `movie:57158`, `movie:122917`, `tv:84773` |
| `mission-impossible` | 9 | `movie:954`, `movie:955`, `movie:956`, `movie:56292`, `movie:177677`, `movie:353081`, `movie:575264`, `movie:575265`, `tv:4357` |
| `jurassic-world` | 9 | `movie:329`, `movie:330`, `movie:331`, `movie:135397`, `movie:351286`, `movie:507086`, `movie:1234821`, `tv:93741`, `tv:237512` |
| `alien` | 3 | `movie:70981`, `movie:126889`, `tv:157239` |
| `predator` | 4 | `movie:169`, `movie:346910`, `movie:1376434`, `movie:1242898` |
| `transformers` | 9 | `movie:1858`, `movie:8373`, `movie:38356`, `movie:91314`, `movie:335988`, `movie:424783`, `movie:667538`, `movie:698687`, `tv:32910` |
| `james-bond` | 22 | `movie:660`, `movie:667`, `movie:668`, `movie:681`, `movie:253`, `movie:682`, `movie:691`, `movie:698`, `movie:699`, `movie:700`, `movie:707`, `movie:708`, `movie:709`, `movie:710`, `movie:714`, `movie:36643`, `movie:36669`, `movie:36557`, `movie:10764`, `movie:37724`, `movie:206647`, `movie:370172` |
| `resident-evil` | 3 | `movie:35791`, `movie:71679`, `movie:173897` |
| `the-conjuring` | 9 | `movie:259693`, `movie:250546`, `movie:396422`, `movie:521029`, `movie:439079`, `movie:480414`, `movie:423108`, `movie:968051`, `movie:1038392` |
| `shrek` | 5 | `movie:810`, `movie:10192`, `movie:13394`, `movie:48466`, `movie:82530` |
| `puss-in-boots` | 2 | `movie:315162`, `tv:61886` |
| `toy-story` | 6 | `movie:863`, `movie:10193`, `movie:301528`, `movie:1084244`, `tv:3744`, `tv:323849` |
| `ice-age` | 12 | `movie:950`, `movie:57800`, `movie:278154`, `movie:774825`, `movie:79218`, `movie:387893`, `movie:17963`, `movie:46247`, `movie:55692`, `movie:98857`, `movie:367326`, `tv:158307` |
| `cars` | 5 | `movie:260514`, `movie:151960`, `movie:218836`, `movie:13934`, `tv:114502` |
| `finding-nemo` | 1 | `movie:127380` |
| `monsters-inc` | 2 | `movie:62211`, `tv:90461` |
| `despicable-me` | 6 | `movie:93456`, `movie:324852`, `movie:519182`, `movie:211672`, `movie:438148`, `movie:1315772` |
| `frozen` | 2 | `movie:330457`, `tv:134297` |
| `kung-fu-panda` | 6 | `movie:49444`, `movie:140300`, `movie:1011985`, `tv:39898`, `tv:82747`, `tv:129959` |
| `how-to-train-your-dragon` | 6 | `movie:82702`, `movie:166428`, `tv:44305`, `tv:78173`, `tv:94045`, `tv:136322` |
| `hotel-transylvania` | 5 | `movie:76492`, `movie:159824`, `movie:400155`, `movie:585083`, `tv:72442` |
| `terminator` | 5 | `movie:218`, `movie:280`, `movie:296`, `movie:87101`, `tv:433` |
| `naruto` | 12 | `movie:16910`, `movie:18861`, `movie:36728`, `movie:317442`, `movie:347201`, `movie:16907`, `movie:20982`, `movie:17581`, `movie:50723`, `movie:75624`, `movie:118406`, `movie:699249` |
| `one-piece` | 14 | `tv:37854`, `movie:176983`, `movie:374205`, `movie:568012`, `movie:19576`, `movie:23446`, `movie:44725`, `movie:44727`, `movie:44728`, `movie:44729`, `movie:44730`, `movie:25278`, `movie:44731`, `movie:41498` |
| `dragon-ball` | 23 | `tv:12697`, `tv:236994`, `movie:126963`, `movie:303857`, `movie:610150`, `tv:61709`, `movie:39144`, `movie:39145`, `movie:116776`, `movie:39148`, `movie:28609`, `movie:39101`, `movie:39102`, `movie:24752`, `movie:39103`, `movie:39104`, `movie:34433`, `movie:39105`, `movie:39323`, `movie:39324`, `movie:44251`, `movie:39107`, `movie:39108` |
| `demon-slayer` | 2 | `movie:1067282`, `movie:1216221` |
| `attack-on-titan` | 4 | `tv:63510`, `tv:224499`, `movie:379088`, `movie:492999` |
| `jujutsu-kaisen` | 1 | `movie:1539104` |
| `my-hero-academia` | 3 | `movie:592350`, `movie:768744`, `movie:1159311` |
| `bleach` | 2 | `movie:17101`, `movie:73245` |
| `pokemon` | 13 | `movie:12599`, `movie:10991`, `movie:12600`, `movie:33875`, `movie:36218`, `movie:34065`, `movie:47292`, `movie:50087`, `tv:61295`, `movie:436931`, `movie:494407`, `movie:662708`, `tv:220150` |
| `detective-conan` | 29 | `movie:374856`, `movie:566555`, `movie:21422`, `movie:21452`, `movie:28808`, `movie:20677`, `movie:32022`, `movie:26662`, `movie:39202`, `movie:39203`, `movie:39204`, `movie:39205`, `movie:39206`, `movie:39207`, `movie:97375`, `movie:77617`, `movie:122583`, `movie:228805`, `movie:257512`, `movie:316873`, `movie:438058`, `movie:493006`, `movie:903939`, `movie:1047041`, `movie:1209217`, `movie:1396965`, `movie:1545621`, `movie:573364`, `movie:769922` |
| `digimon` | 14 | `tv:9302`, `tv:8991`, `tv:39980`, `tv:37851`, `tv:68099`, `tv:134843`, `movie:357400`, `movie:372752`, `movie:378106`, `movie:422347`, `movie:461758`, `movie:481760`, `movie:571265`, `movie:872976` |
| `sword-art-online` | 1 | `tv:78204` |
| `evangelion` | 6 | `movie:18491`, `movie:15137`, `movie:22843`, `movie:75629`, `movie:21832`, `tv:99639` |
| `fate` | 8 | `tv:37858`, `movie:46304`, `tv:90677`, `movie:637202`, `movie:637462`, `movie:829920`, `tv:76123`, `tv:63576` |
| `sailor-moon` | 7 | `movie:618851`, `movie:968868`, `movie:37100`, `movie:30575`, `movie:28460`, `movie:784500`, `movie:968870` |
| `saint-seiya` | 10 | `movie:83090`, `movie:83091`, `movie:66105`, `movie:83088`, `tv:61389`, `tv:44317`, `movie:287590`, `tv:62428`, `tv:78122`, `movie:50253` |
| `jojos-bizarre-adventure` | 1 | `tv:118443` |
| `fullmetal-alchemist` | 2 | `movie:14003`, `movie:80518` |
| `inuyasha` | 4 | `tv:35610`, `tv:103254`, `movie:34295`, `movie:34297` |
| `black-clover` | 2 | `tv:97067`, `movie:1828693` |
| `the-seven-deadly-sins` | 3 | `movie:989937`, `tv:218843`, `movie:843241` |
| `re-zero` | 1 | `tv:65942` |

## Retraits, exclusions et corrections

### Retraits

| Saga | Type | ID | Titre | Motif |
| --- | --- | ---: | --- | --- |
| `jojos-bizarre-adventure` | movie | 431572 | JoJo's Bizarre Adventure: Diamond Is Unbreakable ÔÇô Chapter 1 | Fiche TMDB observée comme film live-action, pas comme anime japonais |
| `justice-league` | collection | 468552 | — | Collection TMDB mal nommée (*Wonder Woman Collection*) ; remplacée par des œuvres curatées |

### Exclusions encodées

| Saga | Type | ID | Motif |
| --- | --- | ---: | --- |
| `marvel-cinematic-universe` | movie | 129 | crossover Alien/Predator, sans rapport avec le MCU |
| `batman` | titre | — | The Sandman |
| `rocky` | titre | — | Manhunt in Space |
| `rocky` | titre | — | Beyond the Moon |
| `rocky` | titre | — | Silver Needle in the Sky |
| `rocky` | titre | — | Crash of the Moons |
| `rocky` | titre | — | The Gypsy Moon |
| `rocky` | titre | — | Forbidden Moon |
| `rocky` | titre | — | Menace from Outer Space |
| `rocky` | titre | — | The Rocky Horror Picture Show |
| `james-bond` | movie | 12208 | Casino Royale 1967 : film non EON, continuité distincte |
| `james-bond` | movie | 36670 | Never Say Never Again : film non EON, continuité distincte |
| `attack-on-titan` | movie | 295830 | film live-action, pas un anime |
| `bleach` | tv | 332002 | fiche TMDB 332002 introuvable (404) : aucun Groupe d’entraînement publié |
| `pokemon` | movie | 137773 | origin_country US sur TMDB : animation japonaise non vérifiable |
| `jojos-bizarre-adventure` | movie | 431572 | film live-action Takashi Miike, pas un anime |
| `inuyasha` | movie | 1435500 | pièce de théâtre, pas un anime |
| `tokyo-ghoul` | movie | 433945 | film live-action, pas un anime |
| `blue-lock` | movie | 1319456 | concert/événement, pas un anime |
| `narnia` | titre | — | The Lion, the Witch and the Wardrobe (1979) |

### Corrections ciblées

- `dc-universe` supprimé du catalogue : trop large et non vérifiable comme un seul univers. Batman, Superman et Justice League sont publiés séparément par collections officielles ou œuvres curatées ; les Titans, Doom Patrol, Peacemaker et Penguin restent en attente.
- `The Sandman` explicitement exclu de Batman (exclusion textuelle) : ambiguïté d’alias, pas une relation vérifiée avec la franchise Batman cinéma.
- Rocky & Creed : huit titres signalés (*Manhunt in Space*, *Beyond the Moon*, *Silver Needle in the Sky*, *Crash of the Moons*, *The Gypsy Moon*, *Forbidden Moon*, *Menace from Outer Space*, *The Rocky Horror Picture Show*) sont exclus par titre en plus de l’exclusion par ID. Les neuf films publiés sont les seuls acceptés.
- Narnia : les trois téléfilms BBC de 1988–1990 restent des `movie` TMDB ; aucune série ou épisode n’est mêlé aux six films curatés. Le nom français de la collection 420 (`Le Monde de Narnia - Saga`) est reconnu en plus du nom anglais.
- `Alien` et `Predator` restent deux sagas distinctes ; un crossover n’est admis que par une entrée curatée, jamais par rapprochement de titres ou de studios. Le faux positif `Alien vs. Predator` dans le MCU est exclu.
- Anime : `Attack on Titan` live-action (TMDB 295830), `Tokyo Ghoul` live-action (TMDB 433945), `BLUE LOCK – 3RD STAGE` (TMDB 1319456), `Inuyasha` pièce de théâtre (TMDB 1435500), le film live-action JoJo (TMDB 431572) et `movie/137773` (*Pokémon: The Mastermind of Mirage Pokémon*, `origin_country` US malgré la langue japonaise et le genre animation) sont explicitement exclus. `Mob Psycho 100` (TMDB 1035108) reste en attente. Les dessins animés occidentaux ne sont pas classés anime.
- Justice League : la collection `468552` est retirée car elle porte le nom *Wonder Woman Collection*. Les six œuvres publiées sont curatées par ID, dont `movie:141052` utilisé comme source de la fiche.
- Recherche et collections : aucun résultat `/search/multi` ou `/search/collection` n’est accepté comme preuve. Les noms de collections sont vérifiés en plus des IDs.
- Collections localisées : les 62 collections curatées acceptent désormais leur nom officiel anglais **et** français observé via l’API réelle. Quatre sagas uniquement issues de collections (`saw`, `scream`, `halloween`, `the-incredibles`) n’étaient pas publiées en `fr-FR` et le sont à nouveau.
- Le Monde de Nemo : la collection `137697` porte le nom officiel français *Le Monde de Nemo - Saga* ; le film `127380` (*Le Monde de Dory*, 2016) a été ajouté après vérification directe de sa fiche et de sa collection.
- L’Âge de glace : le court métrage `17963` est daté de 2004 sur TMDB et non de 2002 ; l’année curatée a été corrigée pour qu’il ne soit plus rejeté par la validation stricte.
- Doublons : déduplication par `(media_type, id)` lors des fusions, du rendu et de la lecture du cache ; le seul cross-listage conservé (`movie:209112`) est explicitement étiqueté.
- Titres/dates : normalisation du titre localisé et du titre original, tri chronological par repères curatés puis date ; une incohérence d’année rejette l’œuvre.

### Affiches, IDs et cache

- Affiches : `pickSagaPoster()` est utilisé dans la bannière et les détails ; un backdrop n’est jamais replié en affiche. Les affiches manquantes restent sans image plutôt que d’être inventées.
- IDs : seules les fiches TMDB observées directement dans le navigateur sont publiées. `tv/332002` renvoie « Page Not Found » et est exclu de Bleach ; `movie/431572` est un film live-action et est exclu de JoJo. Les IDs `114472`, `3122`, `105971`, `71412`, `217993`, vus seulement en recherche ou non vérifiés, ne sont pas publiés.
- IDs futurs : `1228710`, `1084244` et `1315772` ont été observés comme des films TMDB existants datés de 2026 ; ils restent signalés comme œuvres à venir et ne sont pas traités comme des sorties déjà disponibles.
- Cache : version `v5` par défaut (`movix_saga_franchise_index_v5_<langue>`), suppression des clés `v1`–`v4`, validation stricte de chaque œuvre lue depuis le cache et rejet de tout groupe contenant une œuvre non curatée.
- Logos : monogrammes `data:` supprimés ; chaque marque vérifiée possède un fichier local unique et distinct ; les 9 identités publiées sans logo vérifié affichent une icône neutre.

## Cas en attente (non publiés)

40 slugs restent en attente faute de preuve suffisante dans ce checkout :

`avatar`, `back-to-the-future`, `bourne`, `chainsaw-man`, `childs-play`, `dc-universe`, `divergent`, `dr-stone`, `evil-dead`, `fairy-tail`, `fast-and-furious`, `final-destination`, `friday-the-13th`, `ghostbusters`, `gundam`, `hunger-games`, `hunter-x-hunter`, `insidious`, `john-wick`, `mad-max`, `madagascar`, `matrix`, `maze-runner`, `men-in-black`, `mob-psycho-100`, `nightmare-on-elm-street`, `one-punch-man`, `paranormal-activity`, `paw-patrol`, `pirates-caribbean`, `planet-of-the-apes`, `power-rangers`, `rambo`, `scooby-doo`, `star-trek`, `the-simpsons`, `the-thundermans`, `the-walking-dead`, `twilight`, `vinland-saga`

Ils ne produisent aucune fiche saga et aucune association. Cela inclut les univers explicitement demandés mais non vérifiables ici (ex. `fast-and-furious`, `star-trek`, `the-walking-dead`, `power-rangers`, `scooby-doo`, `the-simpsons`, `avatar`, `gundam`, `vinland-saga`, `dr-stone`, `one-punch-man`, `mob-psycho-100`, `chainsaw-man`, `fairy-tail`, `hunter-x-hunter`). Une recherche complémentaire a recensé des candidats pour une partie de ces slugs, mais leurs identifiants n’ont été observés que dans des résultats de recherche : conformément à la règle directrice, ils ne sont pas publiés. `dr-stone`, `mob-psycho-100`, `one-punch-man` et `vinland-saga` restent aussi en attente faute de deuxième œuvre TMDB distincte vérifiée (les saisons et les adaptations scéniques ne comptent pas).

## Logos restaurés et sources

Sources : fichiers Wikimedia Commons téléchargés localement dans `public/logos/studios/`. La licence exacte est indiquée sur chaque fiche source ; les marques restent la propriété de leurs titulaires. Aucun logo n’est présenté comme artwork Movix.

Contrôle visuel reproductible : `node tests/logo-review/generate.mjs` génère 3 planches (16 logos maximum par planche) ; les 46 images ont été chargées et capturées dans le navigateur, avec vérification du chargement, des dimensions et de l’opacité, puis appariement au nom de fichier source exact.

| Marque / univers | Fichier local | Fiche source |
| --- | --- | --- |
| 20th Century Studios | `20th-century-studios.png` | <https://commons.wikimedia.org/wiki/File:20th_Century_Studios_(2020).svg> |
| 20th Television | `20th-television.png` | <https://commons.wikimedia.org/wiki/File:20th_Television_2020.svg> |
| 8bit | `8bit.png` | <https://commons.wikimedia.org/wiki/File:8bit_studio_logo_new.png> |
| A-1 Pictures | `a-1-pictures.png` | <https://commons.wikimedia.org/wiki/File:A-1_Pictures_Logo.svg> |
| AMC | `amc.png` | <https://commons.wikimedia.org/wiki/File:AMC_logo_2019.svg> |
| Bones | `bones.png` | <https://commons.wikimedia.org/wiki/File:Bones_logo.svg> |
| CloverWorks | `cloverworks.png` | <https://commons.wikimedia.org/wiki/File:CloverWorks_Logo.svg> |
| Compass International | `compass-international.png` | <https://commons.wikimedia.org/wiki/File:Compass_International_Pictures_logo.svg> |
| Constantin Film | `constantin-film.png` | <https://commons.wikimedia.org/wiki/File:Logo_Constantin_Film.svg> |
| David Production | `david-production.png` | <https://commons.wikimedia.org/wiki/File:David_Production_logo.svg> |
| DC | `dc.png` | <https://commons.wikimedia.org/wiki/File:DC_Comics_logo.svg> |
| Disney | `disney.png` | <https://commons.wikimedia.org/wiki/File:The_Walt_Disney_company_logo.svg> |
| DreamWorks Animation | `dreamworks-animation.png` | <https://commons.wikimedia.org/wiki/File:DreamWorks_Animation_SKG_logo.svg> |
| EON Productions | `eon-productions.png` | <https://commons.wikimedia.org/wiki/File:EON_Productions_logo.svg> |
| Gainax | `gainax.png` | <https://commons.wikimedia.org/wiki/File:GAINAX.svg> |
| Hasbro | `hasbro.png` | <https://commons.wikimedia.org/wiki/File:Hasbro_logo.svg> |
| Illumination | `illumination.png` | <https://commons.wikimedia.org/wiki/File:Illumination_Entertainment_logo.svg> |
| J.C.Staff | `j-c-staff.png` | <https://commons.wikimedia.org/wiki/File:J.C.Staff_Logo.svg> |
| Khara | `khara.png` | <https://commons.wikimedia.org/wiki/File:Khara_Logo.png> |
| Lionsgate | `lionsgate.png` | <https://commons.wikimedia.org/wiki/File:Lionsgate_Logo.svg> |
| Lucasfilm | `lucasfilm.png` | <https://commons.wikimedia.org/wiki/File:Lucasfilm_logo.svg> |
| Madhouse | `madhouse.png` | <https://commons.wikimedia.org/wiki/File:Madhouse_studio_logo.svg> |
| MAPPA | `mappa.png` | <https://commons.wikimedia.org/wiki/File:MAPPA_Logo.svg> |
| Marvel | `marvel.png` | <https://commons.wikimedia.org/wiki/File:Marvel_logo_(version_2).svg> |
| Marvel Studios | `marvel-studios.png` | <https://commons.wikimedia.org/wiki/File:Marvel_Studios_logo.svg> |
| Metro-Goldwyn-Mayer | `metro-goldwyn-mayer.png` | <https://commons.wikimedia.org/wiki/File:Metro-Goldwyn-Mayer_logo.svg> |
| New Line Cinema | `new-line-cinema.png` | <https://commons.wikimedia.org/wiki/File:New_Line_Cinema_2024.svg> |
| Nickelodeon | `nickelodeon.png` | <https://commons.wikimedia.org/wiki/File:Nickelodeon_2023_logo_(outline).svg> |
| Paramount Pictures | `paramount-pictures.png` | <https://commons.wikimedia.org/wiki/File:Paramount_Pictures_2019_logo.svg> |
| Pierrot | `pierrot.png` | <https://commons.wikimedia.org/wiki/File:Studio_Pierrot_logo.png> |
| Pixar | `pixar.png` | <https://commons.wikimedia.org/wiki/File:Pixar_logo.svg> |
| Production I.G | `production-i-g.png` | <https://commons.wikimedia.org/wiki/File:Production_I.G_Logo.svg> |
| Sony Pictures | `sony-pictures.png` | <https://commons.wikimedia.org/wiki/File:Sony_Pictures_logo.svg> |
| Sony Pictures Animation | `sony-pictures-animation.png` | <https://commons.wikimedia.org/wiki/File:Sony_Pictures_Animation_2018_logo.svg> |
| Spin Master | `spin-master.png` | <https://commons.wikimedia.org/wiki/File:Spin_Master_logo.png> |
| Star Wars | `star-wars.png` | <https://commons.wikimedia.org/wiki/File:Star_wars2.svg> |
| Sunrise | `sunrise.png` | <https://commons.wikimedia.org/wiki/File:Sunrise-Logo.svg> |
| The Pokémon Company | `the-pokemon-company.jpg` | <https://commons.wikimedia.org/wiki/File:Logo_of_The_Pokémon_Company.jpg> |
| TMS Entertainment | `tms-entertainment.png` | <https://commons.wikimedia.org/wiki/File:TMS_Entertainment_logo.svg> |
| Toei Animation | `toei-animation.png` | <https://commons.wikimedia.org/wiki/File:Toei_animation_logo.PNG> |
| ufotable | `ufotable.png` | <https://commons.wikimedia.org/wiki/File:Ufotable_logo.svg> |
| Universal Pictures | `universal-pictures.png` | <https://commons.wikimedia.org/wiki/File:Universal-Pictures-Logo.svg> |
| Warner Bros. | `warner-bros.png` | <https://commons.wikimedia.org/wiki/File:Warner_Bros._(2019)_logo.svg> |
| White Fox | `white-fox.png` | <https://commons.wikimedia.org/wiki/File:White_Fox_Logo.png> |
| Wit Studio | `wit-studio.png` | <https://commons.wikimedia.org/wiki/File:Wit_studio.svg> |
| Wizarding World | `wizarding-world.png` | <https://commons.wikimedia.org/wiki/File:Wizarding_World_logo.svg> |

Logos indisponibles (aucune image officielle vérifiée, aucun monogramme) :

- Identités publiées : 20th Century Animation, Brandywine Productions, Columbia Pictures, DC Studios, Marvel Entertainment, OLM, Twisted Pictures, Walt Disney Animation Studios, Walden Media. L’UI affiche une icône neutre.
- Identités non publiées conservées pour les anciens caches : Ghost House Pictures, Lightstorm Entertainment.
- `Anime` n’est plus une identité du filtre : c’est une catégorie éditoriale, pas une marque.

## Identités « Studios & univers » vérifiées

`src/services/studioIdentity.ts` est désormais la source unique des libellés affichés. Chaque fiche porte une raison sociale, une nature (`film studio`, `television studio`, `animation studio`, `production company`, `parent/group`, `broadcaster/channel`, `franchise/universe`, `publisher/licensor`, `distributor`), une activité, des alias, des relations typées et des sources consultées. Une fiche non publiée reste utilisable uniquement pour reconnaître un ancien libellé de cache ou retrouver un logo vérifié ; elle n’alimente pas le filtre.

| Cas | Ancien libellé | Libellé publié | Rôle retenu |
| --- | --- | --- | --- |
| MCU | Disney | *retiré* | Disney est le groupe parent, Marvel Studios produit |
| Spider-Man | Marvel, Sony Pictures | Columbia Pictures | production Columbia avec Marvel Entertainment ; Sony Pictures est le groupe |
| X-Men | Marvel | Marvel Entertainment | titulaire de droits et coproducteur avec 20th Century Studios |
| DC | DC | DC Studios | production cinéma/télévision ; DC Comics reste éditeur/titulaire de droits |
| Alien | 20th Century Studios | Brandywine Productions | société de production ; 20th Century Studios n’est pas crédité comme producteur ici |
| Terminator | 20th Century Studios | *retiré* | distribution seule ; Lightstorm n’est pas publié faute de logo vérifié |
| Transformers | Paramount Pictures | *retiré* | Paramount distribue ; Hasbro détient la franchise |
| Conjuring | Warner Bros. | New Line Cinema | production New Line dans Warner Bros. |
| Saw | Lionsgate | Twisted Pictures | production Twisted ; Lionsgate distribue |
| Ice Age | 20th Century Studios | 20th Century Animation | studio d’animation producteur |
| Pixar | Disney | *retiré* | Pixar est le studio producteur vérifié |
| Frozen | Disney | Walt Disney Animation Studios | studio d’animation producteur |
| Narnia | Disney | Walden Media | société productrice des adaptations |
| Anime | Anime | *retiré* | catégorie éditoriale, ni studio ni univers |

Les cas spéciaux demandés sont respectés : `20th Century Studios` et `20th Television` ont deux fiches distinctes ; `AMC` est une chaîne et non le producteur de *The Walking Dead* ; `8bit` est bien un studio d’animation japonais ; `Nickelodeon`, `Spin Master`, `Disney`, `Sony Pictures`, `Marvel`, `DC` et `Lionsgate` ne sont pas présentés comme producteurs directs quand une filiale ou un coproducteur vérifié existe. La diffusion, la distribution et l’appartenance à un groupe sont enregistrées comme relations distinctes, jamais comme production.

## Validation visuelle dans l’application réelle

- Commande de relance : `$env:VITE_SITE_URL='https://movix.example.test'; npm run dev -- --host 127.0.0.1 --port 5173`, puis ouvrir `http://127.0.0.1:5173/sagas`.
- Prérequis : dépendances installées et clé TMDB locale dans `.env.local` pour la passe API réelle ; la passe « sans clé » précédente reste conservée comme contrôle de repli.
- Données utilisées : 63 groupes et 584 œuvres affichées reconstruits depuis TMDB dans le cache `v5` ; une clé `v4` contaminée contenant *Manhunt in Space* a volontairement été ajoutée avant la première passe de validation et supprimée ensuite.
- Résultat attendu : le filtre n’affiche aucun libellé `Anime` ; Rocky contient exactement 9 films ; Narnia contient 6 films et aucun épisode ; les téléfilms BBC restent marqués `FILM` ; les sagas cinéma, TV et anime ajoutées affichent leurs films et séries distincts ; `movie/137773` n’apparaît pas dans Pokémon ; seules des clés `v5` restent en localStorage.
- Résultat observé : conforme. Le catalogue affiche « 44 univers » sans `Anime`, avec une bannière Star Wars « 31 films · 8 séries » après reconstruction réelle. Les fiches vérifient : Rocky & Creed « 9 films », Le Monde de Narnia « 6 films », Star Wars « 16 films · 7 séries » (passe sans clé), L’Âge de glace « 13 films · 1 série », Le Monde de Nemo « 2 films » et Saw « 10 films ». Après la passe anime : Naruto « 12 films · 3 séries », One Piece « 14 films · 2 séries », Dragon Ball « 21 films · 6 séries », Détective Conan « 31 films · 2 séries », Digimon « 8 films · 9 séries », Fate « 4 films · 7 séries », Les Chevaliers du Zodiaque « 6 films · 6 séries » et Pokémon « 12 films · 4 séries ». Aucun des huit titres interdits n’apparaît, aucune image cassée et aucune erreur console sur ces huit fiches. Après rechargement, seules des clés `movix_saga_franchise_index_v5_*` sont présentes.
- Captures (21 fichiers) : `tests/saga-visual/catalog-after.png`, `tests/saga-visual/catalog-full-after.png`, `tests/saga-visual/final-ice-age.png`, `tests/saga-visual/final-narnia.png`, `tests/saga-visual/final-naruto.png`, `tests/saga-visual/final-one-piece.png`, `tests/saga-visual/final-rocky.png`, `tests/saga-visual/final-star-wars.png`, `tests/saga-visual/ice-age-after.png`, `tests/saga-visual/narnia-after.png`, `tests/saga-visual/naruto-after.png`, `tests/saga-visual/rocky-after.png`, `tests/saga-visual/tmdb-detective-conan.png`, `tests/saga-visual/tmdb-dragon-ball.png`, `tests/saga-visual/tmdb-finding-nemo.png`, `tests/saga-visual/tmdb-ice-age.png`, `tests/saga-visual/tmdb-movies.png`, `tests/saga-visual/tmdb-pokemon.png`, `tests/saga-visual/tmdb-sagas-catalog.png`, `tests/saga-visual/tmdb-saw.png`, `tests/saga-visual/tmdb-tv-shows.png`.
- Limite : aucune capture « avant » fiable n’est disponible dans ce checkout ; l’état contaminé initial dépendait d’un cache déployé distant. La clé `v4` contaminée recréée localement a servi à vérifier la purge et le rejet, pas à simuler une capture avant/après complète.

## Tests et résultats

| Contrôle | Commande | Résultat |
| --- | --- | --- |
| Tests Sagas (première passe) | `node --test tests/sagaCatalogIntegrity.test.ts tests/sagaAssociationIntegrity.test.ts tests/sagaStudioLogoIntegrity.test.ts` | 38/38 réussis |
| Tests Sagas (passe données affichées) | `node --test tests/studioCatalogAudit.test.ts tests/sagaStudioLogoIntegrity.test.ts tests/sagaDisplayedDataAudit.test.ts tests/sagaAssociationIntegrity.test.ts tests/sagaCatalogIntegrity.test.ts` | 58/58 réussis |
| ESLint ciblé | `npx eslint src/services/studioIdentity.ts src/services/sagaStudioIdentity.ts src/services/sagaAssociation.ts src/services/sagaCatalogCore.ts src/services/sagaDiscoveryService.ts tests/studioCatalogAudit.test.ts tests/sagaDisplayedDataAudit.test.ts` | 0 erreur |
| TypeScript | `npx tsc --noEmit -p tsconfig.app.json --pretty false` | 229 erreurs préexistantes hors périmètre ; 0 erreur dans les fichiers Sagas/Studios |
| Build | `$env:VITE_SITE_URL='https://movix.example.test'; npm run build` | exit 0 (warnings de taille de chunk préexistants) |
| Logos | `node tests/logo-review/generate.mjs` + captures navigateur | 3 planches, 46 logos chargés |
| Application réelle | serveur Vite local + clé TMDB locale + cache `v5` contrôlé | catalogue, films, séries, 3 fiches saga initiales et 8 fiches anime vérifiés avec l’API réelle ; 584 œuvres affichées, 0 manquante, 0 image cassée, 0 erreur console ; cache `v4` purgé, captures archivées |

Une clé `VITE_TMDB_API_KEY` est désormais présente uniquement dans `.env.local` (ignoré par Git). Les décomptes TMDB live, les affiches distantes et les pièces dynamiques de collections ont été validés lors de la passe réelle décrite plus haut ; aucune valeur de clé n’apparaît dans ce rapport.

## Fichiers modifiés

Branche `fix/saga-displayed-data-audit` (depuis `405fd53c`) :

- `src/services/sagaAssociation.ts`
- `src/services/sagaCatalogCore.ts`
- `src/services/sagaDiscoveryService.ts`
- `src/services/sagaStudioIdentity.ts`
- `src/services/studioIdentity.ts`
- `tests/sagaAssociationAudit.md`
- `tests/sagaCatalogIntegrity.test.ts`
- `tests/sagaDisplayedDataAudit.test.ts`
- `tests/studioCatalogAudit.test.ts`
- `tests/saga-visual/*.png` (21 captures, dont le catalogue complet, les fiches finales Rocky, Narnia, Star Wars, L’Âge de glace, Le Monde de Nemo, Saw, Dragon Ball, Détective Conan et Pokémon, ainsi que les pages Films et Séries)

Fichiers déjà portés par la PR #228 et conservés dans cette branche : `src/pages/Sagas.tsx`, `src/pages/SagaDetails.tsx`, `src/components/SagaFeaturedBanner.tsx`, `tests/sagaAssociationIntegrity.test.ts`, `tests/sagaStudioLogoIntegrity.test.ts`, `tests/logo-review/generate.mjs`, `tests/logo-review/.gitignore` et `public/logos/studios/*` (46 fichiers locaux).

## Commits et PR

### PR #228 — associations vérifiées

- `c122029a` — test(saga): figer les regles d’appartenance avant correction (état rouge).
- `240c3174` — feat(saga): publier uniquement les appartenances verifiees.
- `57caf5c6` — feat(saga): restaurer les logos officiels locaux.
- `f38cfabb` — fix(saga): charger une collection sans catalogue complet.
- `405fd53c` — docs(saga): documenter l’audit final des associations.
- PR de correction : [#228](https://github.com/yunoe7/Movix-Reborn/pull/228), base `audit/fix-saga-catalog`, en référence explicite à la PR [#227](https://github.com/yunoe7/Movix-Reborn/pull/227).

### PR suivante — données affichées, studios et cache

- Branche : `fix/saga-displayed-data-audit`.
- `577c6f70` — test(saga): figer les donnees affichees et les identites avant correction (état rouge).
- `b7795af9` — fix(saga): purger le cache et corriger Rocky et Narnia.
- `d5a93cf9` — fix(saga): documenter les identites de studios et corriger les libelles.
- `f8d8a4b0` — test(saga): figer les œuvres vérifiées manquantes avant correction (état rouge).
- `82e51757` — fix(saga): finaliser les œuvres vérifiées et le rapport d’audit.
- `6f4f621d` — chore(saga): synchroniser la branche avec la base auditée.
- `1421720c` — docs(saga): renseigner la PR finale dans le rapport.
- `aeb32be2` — fix(saga): valider les collections TMDB en français et corriger les fiches observées (tests rouges TMDB, noms localisés, année du court métrage 17963, captures API réelle).
- `49d3c68a` — docs(saga): consigner le commit final de validation TMDB.
- `9bc355c4` — feat(saga): publier les œuvres anime vérifiées via l’API TMDB (tests rouges puis 131 œuvres vérifiées ajoutées dans 19 sagas, exclusion explicite de `movie/137773`, rapport et trois captures complémentaires).
- `fe10f41d` — docs(saga): consigner le commit de la passe anime.
- PR initiale : [#229](https://github.com/yunoe7/Movix-Reborn/pull/229), base `audit/fix-saga-catalog`, en référence explicite aux PR [#228](https://github.com/yunoe7/Movix-Reborn/pull/228) et [#227](https://github.com/yunoe7/Movix-Reborn/pull/227). Elle a été fusionnée par `yunoe7` le 29 novembre 2026 à 19:20 UTC, alors que la passe anime était encore en cours : son état livré s’arrête à `49d3c68a`.
- PR de suivi : [#230](https://github.com/yunoe7/Movix-Reborn/pull/230), base `audit/fix-saga-catalog`, ouverte et non fusionnée ; elle contient les commits de la passe anime (`9bc355c4`, `fe10f41d`) et la documentation de suivi.
- Aucune fusion automatique de la part de l’agent ; PR #227 et PR #228 n’ont pas été modifiées ni écrasées.
