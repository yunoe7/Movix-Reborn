# Audit des associations du catalogue Sagas (correction de PR #227)

## Périmètre

- Branche : `fix/saga-catalog-associations`, créée depuis `origin/audit/fix-saga-catalog` (PR [#227](https://github.com/yunoe7/Movix-Reborn/pull/227)). `main` n’a pas été modifié.
- Surface auditée : `sagaCatalogCore.ts`, `sagaDiscoveryService.ts`, `sagaAssociation.ts`, `Sagas.tsx`, `SagaDetails.tsx`, `SagaFeaturedBanner.tsx`, `sagaStudioIdentity.ts`, `public/logos/studios/`, tests Sagas.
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
| 8 | Logos générés présentés comme officiels | `sagaStudioIdentity.ts` produisait des monogrammes `data:` | 46 logos locaux vérifiés ; 4 marques sans logo restent sans image ; repère neutre dans l’UI |
| 9 | Filiale/société mère confondues | Risque Warner Bros./New Line, Disney/Marvel, Sony/Sony Animation | Table stricte nom → fichier et unicité testée |
| 10 | Trop peu de preuves | Aucune clé TMDB dans ce checkout | Les cas non vérifiés restent en attente, jamais inventés |
| 11 | Œuvres explicitement vérifiées ignorées | La collection primait sur les entrées curatées | Les œuvres curatées priment ; la collection n’est qu’un repli quand aucune œuvre n’est explicitement vérifiée |

## Méthode

1. Tests de non-régression écrits avant les corrections (commit `c122029a`, état rouge confirmé).
2. Référentiel centralisé `sagaAssociation.ts` : slug stable, nom officiel, alias non probants, collections vérifiées (ID + nom), œuvres autorisées, exclusions, types de média, continuité, studios, relations explicites, source et preuve.
3. Découverte TMDB réécrite : plus de `/search/multi` ni `/search/collection` comme preuve ; résolution par IDs curatés, validation de collection par ID **et** nom, filtrage pièce par pièce.
4. Classification anime durcie : japonais + animation vérifiés ; les adaptations live-action sont exclues explicitement quand elles ont été identifiées.
5. Logos locaux assignés un-à-un, monogrammes supprimés, fallback neutre (icône) pour les marques non vérifiées.
6. Contrôles : tests Node, ESLint ciblé, TypeScript ciblé, build de production, planches de contrôle visuel des logos.

## Comptes finaux

| Mesure | Valeur |
| --- | ---: |
| Graines de sagas auditées | 103 |
| Sagas publiées avec preuve | 62 |
| Sagas en attente (non publiées) | 41 |
| Collections TMDB curatées (IDs uniques) | 61 |
| Sagas utilisant des pièces de collections vérifiées | 24 |
| Œuvres explicitement vérifiées | 122 |
| Films explicitement vérifiés | 85 |
| Séries/animes explicitement vérifiés | 37 |
| Exclusions explicites encodées | 5 |
| Identités studio/franchise déclarées | 51 |
| Logos officiels locaux restaurés | 46 |
| Marques sans logo vérifié | 5 |

Par catégorie (œuvres explicitement vérifiées) :

| Catégorie | Sagas | Films | Séries/animes |
| --- | ---: | ---: | ---: |
| action | 4 | 11 | 0 |
| adventure | 1 | 0 | 0 |
| animation | 12 | 14 | 0 |
| anime | 26 | 32 | 37 |
| fantasy | 2 | 9 | 0 |
| horror | 5 | 4 | 0 |
| science-fiction | 5 | 15 | 0 |
| superheroes | 7 | 0 | 0 |

Les sagas sans œuvres explicites utilisent exclusivement des collections TMDB curatées (ID + nom officiel) ; leurs pièces sont filtrées à l’exécution et ne sont pas comptées ici faute de clé TMDB locale.

## Sagas publiées et sources d’appartenance

| Slug | Nom officiel | Catégorie | Médias | Œuvres explicites | Collections | Source |
| --- | --- | --- | --- | ---: | --- | --- |
| `star-wars` | Star Wars | science-fiction | movie | 5 | 10 | <https://www.themoviedb.org/collection/10-star-wars-collection> |
| `wizarding-world` | Le Monde des sorciers | fantasy | movie | 9 | 1241, 435259 | <https://www.themoviedb.org/collection/1241-harry-potter-collection> |
| `spider-man` | Spider-Man | superheroes | movie | 0 | 556, 125574, 531241 | <https://www.themoviedb.org/collection/556-spider-man-collection> |
| `marvel-cinematic-universe` | Marvel Cinematic Universe | superheroes | movie | 0 | 86311, 131292, 131296, 131295 | <https://www.themoviedb.org/collection/86311-the-avengers-collection> |
| `x-men` | X-Men | superheroes | movie | 0 | 748 | <https://www.themoviedb.org/collection/748-x-men-collection> |
| `batman` | Batman | superheroes | movie | 0 | 120794, 263, 948485 | <https://www.themoviedb.org/collection/120794-batman-collection> |
| `superman` | Superman | superheroes | movie | 0 | 8537 | <https://www.themoviedb.org/collection/8537-superman-collection> |
| `justice-league` | Justice League | superheroes | movie | 0 | 468552 | <https://www.themoviedb.org/collection/468552-justice-league-collection> |
| `middle-earth` | Terre du Milieu | fantasy | movie | 0 | 119, 121938 | <https://www.themoviedb.org/collection/119-the-lord-of-the-rings-collection> |
| `mission-impossible` | Mission: Impossible | action | movie | 0 | 87359 | <https://www.themoviedb.org/collection/87359-mission-impossible-collection> |
| `jurassic-world` | Jurassic Park & World | adventure | movie | 0 | 328 | <https://www.themoviedb.org/collection/328-jurassic-park-collection> |
| `alien` | Alien | science-fiction | movie | 5 | 8091 | <https://www.themoviedb.org/collection/8091-alien-collection> |
| `predator` | Predator | science-fiction | movie | 3 | 399 | <https://www.themoviedb.org/collection/399-predator-collection> |
| `die-hard` | Die Hard | action | movie | 5 | 1570 | <https://www.themoviedb.org/collection/1570-die-hard-collection> |
| `transformers` | Transformers | science-fiction | movie | 0 | 8650 | <https://www.themoviedb.org/collection/8650-transformers-collection> |
| `rocky` | Rocky & Creed | action | movie | 3 | 1575, 553717 | <https://www.themoviedb.org/collection/1575-rocky-collection> |
| `james-bond` | James Bond | action | movie | 3 | 645 | <https://www.themoviedb.org/collection/645-james-bond-collection> |
| `resident-evil` | Resident Evil | horror | movie | 3 | 17255 | <https://www.themoviedb.org/collection/17255-resident-evil-collection> |
| `the-conjuring` | Conjuring | horror | movie | 1 | 313086 | <https://www.themoviedb.org/collection/313086-the-conjuring-collection> |
| `saw` | Saw | horror | movie | 0 | 656 | <https://www.themoviedb.org/collection/656-saw-collection> |
| `scream` | Scream | horror | movie | 0 | 2602 | <https://www.themoviedb.org/collection/2602-scream-collection> |
| `halloween` | Halloween | horror | movie | 0 | 91361 | <https://www.themoviedb.org/collection/91361-halloween-collection> |
| `shrek` | Shrek | animation | movie | 2 | 2150 | <https://www.themoviedb.org/collection/2150-shrek-collection> |
| `puss-in-boots` | Le Chat potté | animation | movie | 1 | 94602 | <https://www.themoviedb.org/collection/94602-puss-in-boots-collection> |
| `toy-story` | Toy Story | animation | movie | 1 | 10194 | <https://www.themoviedb.org/collection/10194-toy-story-collection> |
| `ice-age` | L’Âge de glace | animation | movie | 2 | 8354 | <https://www.themoviedb.org/collection/8354-ice-age-collection> |
| `cars` | Cars | animation | movie | 2 | 87118 | <https://www.themoviedb.org/collection/87118-cars-collection> |
| `finding-nemo` | Le Monde de Nemo | animation | movie | 1 | 137697 | <https://www.themoviedb.org/collection/137697-finding-nemo-collection> |
| `monsters-inc` | Monstres & Cie | animation | movie | 1 | 137696 | <https://www.themoviedb.org/collection/137696-monsters-inc-collection> |
| `despicable-me` | Moi, moche et méchant | animation | movie | 1 | 86066 | <https://www.themoviedb.org/collection/86066-despicable-me-collection> |
| `frozen` | La Reine des neiges | animation | movie | 1 | 386382 | <https://www.themoviedb.org/collection/386382-frozen-collection> |
| `kung-fu-panda` | Kung Fu Panda | animation | movie | 1 | 77816 | <https://www.themoviedb.org/collection/77816-kung-fu-panda-collection> |
| `how-to-train-your-dragon` | Dragons | animation | movie | 1 | 89137 | <https://www.themoviedb.org/collection/89137-how-to-train-your-dragon-collection> |
| `hotel-transylvania` | Hôtel Transylvanie | animation | movie | 0 | 185103 | <https://www.themoviedb.org/collection/185103-hotel-transylvania-collection> |
| `the-incredibles` | Les Indestructibles | superheroes | movie | 0 | 468222 | <https://www.themoviedb.org/collection/468222-the-incredibles-collection> |
| `terminator` | Terminator | science-fiction | movie | 2 | 528 | <https://www.themoviedb.org/collection/528-the-terminator-collection> |
| `naruto` | Naruto | anime | tv | 3 | 23616 | <https://www.themoviedb.org/tv/46260> |
| `one-piece` | One Piece | anime | tv+movie | 2 | 23456 | <https://www.themoviedb.org/movie/900667> |
| `dragon-ball` | Dragon Ball | anime | tv+movie | 4 | 386410 | <https://www.themoviedb.org/tv/12609> |
| `demon-slayer` | Demon Slayer | anime | tv+movie | 3 | — | <https://www.themoviedb.org/tv/85937> |
| `attack-on-titan` | L’Attaque des Titans | anime | tv+movie | 4 | 383987 | <https://www.themoviedb.org/tv/1429> |
| `jujutsu-kaisen` | Jujutsu Kaisen | anime | tv+movie | 2 | — | <https://www.themoviedb.org/tv/95479> |
| `my-hero-academia` | My Hero Academia | anime | tv+movie | 2 | — | <https://www.themoviedb.org/tv/65930> |
| `bleach` | Bleach | anime | tv+movie | 3 | 23497 | <https://www.themoviedb.org/tv/30984> |
| `pokemon` | Pokémon | anime | tv+movie | 3 | 661025 | <https://www.themoviedb.org/tv/60572> |
| `detective-conan` | Détective Conan | anime | tv+movie | 4 | 39199 | <https://www.themoviedb.org/tv/30983> |
| `digimon` | Digimon | anime | tv | 3 | — | <https://www.themoviedb.org/tv/31654> |
| `sword-art-online` | Sword Art Online | anime | tv+movie | 4 | — | <https://www.themoviedb.org/tv/45782> |
| `evangelion` | Neon Genesis Evangelion | anime | tv+movie | 2 | 96850, 210303 | <https://www.themoviedb.org/tv/890> |
| `fate` | Fate | anime | tv | 3 | — | <https://www.themoviedb.org/tv/61415> |
| `sailor-moon` | Sailor Moon | anime | tv | 2 | 263101, 1096766, 824215, 968880 | <https://www.themoviedb.org/tv/3570> |
| `saint-seiya` | Les Chevaliers du Zodiaque | anime | tv | 2 | 109079 | <https://www.themoviedb.org/tv/42444> |
| `jojos-bizarre-adventure` | JoJo’s Bizarre Adventure | anime | tv+movie | 3 | — | <https://www.themoviedb.org/tv/45790> |
| `fullmetal-alchemist` | Fullmetal Alchemist | anime | tv | 2 | — | <https://www.themoviedb.org/tv/31911> |
| `inuyasha` | Inuyasha | anime | movie | 2 | 53154 | <https://www.themoviedb.org/movie/42360> |
| `tokyo-ghoul` | Tokyo Ghoul | anime | tv+movie | 2 | — | <https://www.themoviedb.org/tv/61374> |
| `spy-x-family` | Spy × Family | anime | tv+movie | 2 | — | <https://www.themoviedb.org/tv/120089> |
| `haikyu` | Haikyu!! | anime | tv+movie | 4 | — | <https://www.themoviedb.org/tv/60863> |
| `blue-lock` | Blue Lock | anime | tv+movie | 2 | — | <https://www.themoviedb.org/tv/131041> |
| `black-clover` | Black Clover | anime | tv+movie | 2 | — | <https://www.themoviedb.org/tv/73223> |
| `the-seven-deadly-sins` | Seven Deadly Sins | anime | tv+movie | 2 | — | <https://www.themoviedb.org/tv/62104> |
| `re-zero` | Re:Zero | anime | movie | 2 | — | <https://www.themoviedb.org/movie/532321> |

## Œuvres explicitement vérifiées

Chaque ligne correspond à un ID TMDB observé, à son type de média et à une preuve enregistrée dans `sagaAssociation.ts`.

| Saga | Type | ID | Titre | Année | Preuve |
| --- | --- | ---: | --- | ---: | --- |
| `star-wars` | movie | 11 | Star Wars | 1977 | TMDB collection officielle 10 |
| `star-wars` | movie | 1891 | The Empire Strikes Back | 1980 | TMDB collection officielle 10 |
| `star-wars` | movie | 1892 | Return of the Jedi | 1983 | TMDB collection officielle 10 |
| `star-wars` | movie | 1893 | Star Wars: Episode I - The Phantom Menace | 1999 | TMDB collection officielle 10 |
| `star-wars` | movie | 140607 | Star Wars: The Force Awakens | 2015 | TMDB collection officielle 10 |
| `wizarding-world` | movie | 671 | Harry Potter and the Philosopher's Stone | 2001 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 672 | Harry Potter and the Chamber of Secrets | 2002 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 673 | Harry Potter and the Prisoner of Azkaban | 2004 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 674 | Harry Potter and the Goblet of Fire | 2005 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 675 | Harry Potter and the Order of the Phoenix | 2007 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 767 | Harry Potter and the Half-Blood Prince | 2009 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 12444 | Harry Potter and the Deathly Hallows: Part 1 | 2010 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 12445 | Harry Potter and the Deathly Hallows: Part 2 | 2011 | TMDB collections officielles 1241 et 435259 |
| `wizarding-world` | movie | 259316 | Fantastic Beasts and Where to Find Them | 2016 | TMDB collections officielles 1241 et 435259 |
| `alien` | movie | 348 | Alien | 1979 | TMDB collection officielle 8091 |
| `alien` | movie | 679 | Aliens | 1986 | TMDB collection officielle 8091 |
| `alien` | movie | 8077 | Alien³ | 1992 | TMDB collection officielle 8091 |
| `alien` | movie | 8078 | Alien Resurrection | 1997 | TMDB collection officielle 8091 |
| `alien` | movie | 945961 | Alien: Romulus | 2024 | TMDB collection officielle 8091 |
| `predator` | movie | 106 | Predator | 1987 | TMDB collection officielle 399 |
| `predator` | movie | 34851 | Predators | 2010 | TMDB collection officielle 399 |
| `predator` | movie | 766507 | Prey | 2022 | TMDB collection officielle 399 |
| `die-hard` | movie | 562 | Die Hard | 1988 | TMDB collection officielle 1570 |
| `die-hard` | movie | 1573 | Die Hard 2 | 1990 | TMDB collection officielle 1570 |
| `die-hard` | movie | 1572 | Die Hard with a Vengeance | 1995 | TMDB collection officielle 1570 |
| `die-hard` | movie | 1571 | Live Free or Die Hard | 2007 | TMDB collection officielle 1570 |
| `die-hard` | movie | 47964 | A Good Day to Die Hard | 2013 | TMDB collection officielle 1570 |
| `rocky` | movie | 1366 | Rocky | 1976 | TMDB collections officielles 1575 et 553717 |
| `rocky` | movie | 1367 | Rocky II | 1979 | TMDB collections officielles 1575 et 553717 |
| `rocky` | movie | 312221 | Creed | 2015 | TMDB collections officielles 1575 et 553717 |
| `james-bond` | movie | 646 | Dr. No | 1962 | TMDB collection officielle 645 |
| `james-bond` | movie | 657 | From Russia with Love | 1963 | TMDB collection officielle 645 |
| `james-bond` | movie | 658 | Goldfinger | 1964 | TMDB collection officielle 645 |
| `resident-evil` | movie | 1576 | Resident Evil | 2002 | TMDB collection officielle 17255 |
| `resident-evil` | movie | 1577 | Resident Evil: Apocalypse | 2004 | TMDB collection officielle 17255 |
| `resident-evil` | movie | 7737 | Resident Evil: Extinction | 2007 | TMDB collection officielle 17255 |
| `the-conjuring` | movie | 138843 | The Conjuring | 2013 | TMDB collection officielle 313086 |
| `shrek` | movie | 808 | Shrek | 2001 | TMDB collection officielle 2150 |
| `shrek` | movie | 809 | Shrek 2 | 2004 | TMDB collection officielle 2150 |
| `puss-in-boots` | movie | 417859 | Puss in Boots | 2011 | TMDB collection officielle 94602 |
| `toy-story` | movie | 862 | Toy Story | 1995 | TMDB collection officielle 10194 |
| `ice-age` | movie | 425 | Ice Age | 2002 | TMDB collection officielle 8354 |
| `ice-age` | movie | 8355 | Ice Age: Dawn of the Dinosaurs | 2009 | TMDB collection officielle 8354 |
| `cars` | movie | 920 | Cars | 2006 | TMDB collection officielle 87118 |
| `cars` | movie | 49013 | Cars 2 | 2011 | TMDB collection officielle 87118 |
| `finding-nemo` | movie | 12 | Finding Nemo | 2003 | TMDB collection officielle 137697 |
| `monsters-inc` | movie | 585 | Monsters, Inc. | 2001 | TMDB collection officielle 137696 |
| `despicable-me` | movie | 20352 | Despicable Me | 2010 | TMDB collection officielle 86066 |
| `frozen` | movie | 109445 | Frozen | 2013 | TMDB collection officielle 386382 |
| `kung-fu-panda` | movie | 9502 | Kung Fu Panda | 2008 | TMDB collection officielle 77816 |
| `how-to-train-your-dragon` | movie | 10191 | How to Train Your Dragon | 2010 | TMDB collection officielle 89137 |
| `terminator` | movie | 534 | Terminator Salvation | 2009 | TMDB films 534 et 290859, collection officielle 528 |
| `terminator` | movie | 290859 | Terminator: Dark Fate | 2019 | TMDB films 534 et 290859, collection officielle 528 |
| `naruto` | tv | 46260 | Naruto | 2002 | TMDB séries 46260, 31910 et 70881 : animation japonaise |
| `naruto` | tv | 31910 | Naruto Shippūden | 2007 | TMDB séries 46260, 31910 et 70881 : animation japonaise |
| `naruto` | tv | 70881 | Boruto: Naruto Next Generations | 2017 | TMDB séries 46260, 31910 et 70881 : animation japonaise |
| `one-piece` | tv | 241709 | THE ONE PIECE | — | TMDB série 241709 : anime japonais vérifié |
| `one-piece` | movie | 900667 | One Piece Film Red | 2022 | TMDB film 900667 : anime japonais vérifié |
| `dragon-ball` | tv | 12609 | Dragon Ball | 1986 | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise |
| `dragon-ball` | tv | 12971 | Dragon Ball Z | 1989 | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise |
| `dragon-ball` | tv | 62715 | Dragon Ball Super | 2015 | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise |
| `dragon-ball` | movie | 503314 | Dragon Ball Super: Broly | 2018 | TMDB séries 12609, 12971, 62715 et film 503314 : animation japonaise |
| `demon-slayer` | tv | 85937 | Demon Slayer: Kimetsu no Yaiba | 2019 | TMDB série 85937 et films 635302, 1311031 : animation japonaise |
| `demon-slayer` | movie | 635302 | Demon Slayer: Mugen Train | 2020 | TMDB série 85937 et films 635302, 1311031 : animation japonaise |
| `demon-slayer` | movie | 1311031 | Demon Slayer: Infinity Castle | 2025 | TMDB série 85937 et films 635302, 1311031 : animation japonaise |
| `attack-on-titan` | tv | 1429 | Attack on Titan | 2013 | TMDB série 1429 et films animés 330081, 714194, 1333100 |
| `attack-on-titan` | movie | 330081 | Attack on Titan: Wings of Freedom | 2015 | TMDB série 1429 et films animés 330081, 714194, 1333100 |
| `attack-on-titan` | movie | 714194 | Attack on Titan: Chronicle | 2020 | TMDB série 1429 et films animés 330081, 714194, 1333100 |
| `attack-on-titan` | movie | 1333100 | Attack on Titan: THE LAST ATTACK | 2024 | TMDB série 1429 et films animés 330081, 714194, 1333100 |
| `jujutsu-kaisen` | tv | 95479 | Jujutsu Kaisen | 2020 | TMDB série 95479 et film 810693 : animation japonaise |
| `jujutsu-kaisen` | movie | 810693 | Jujutsu Kaisen 0 | 2021 | TMDB série 95479 et film 810693 : animation japonaise |
| `my-hero-academia` | tv | 65930 | My Hero Academia | 2016 | TMDB série 65930 et film 505262 : animation japonaise |
| `my-hero-academia` | movie | 505262 | My Hero Academia: Two Heroes | 2018 | TMDB série 65930 et film 505262 : animation japonaise |
| `bleach` | tv | 30984 | Bleach | 2004 | TMDB série 30984 et films 15575, 17165 : animation japonaise |
| `bleach` | movie | 15575 | Bleach: Memories of Nobody | 2006 | TMDB série 30984 et films 15575, 17165 : animation japonaise |
| `bleach` | movie | 17165 | Bleach: Fade to Black | 2008 | TMDB série 30984 et films 15575, 17165 : animation japonaise |
| `pokemon` | tv | 60572 | Pokémon | 1997 | TMDB séries 60572, 67882 et film 10228 : animation japonaise |
| `pokemon` | tv | 67882 | Pokémon Generations | 2016 | TMDB séries 60572, 67882 et film 10228 : animation japonaise |
| `pokemon` | movie | 10228 | Pokémon: The First Movie | 1998 | TMDB séries 60572, 67882 et film 10228 : animation japonaise |
| `detective-conan` | tv | 30983 | Detective Conan | 1996 | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise |
| `detective-conan` | tv | 195053 | Case Closed: Zero's Tea Time | 2022 | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise |
| `detective-conan` | movie | 28764 | Detective Conan: The Raven Chaser | 2009 | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise |
| `detective-conan` | movie | 662638 | Detective Conan: The Scarlet Bullet | 2021 | TMDB séries 30983, 195053 et films 28764, 662638 : animation japonaise |
| `digimon` | tv | 31654 | Digimon: Digital Monsters | 1999 | TMDB séries 31654, 98034 et 286791 : animation japonaise |
| `digimon` | tv | 98034 | Digimon Adventure: | 2020 | TMDB séries 31654, 98034 et 286791 : animation japonaise |
| `digimon` | tv | 286791 | Digimon Beatbreak | 2025 | TMDB séries 31654, 98034 et 286791 : animation japonaise |
| `sword-art-online` | tv | 45782 | Sword Art Online | 2012 | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise |
| `sword-art-online` | movie | 413594 | Sword Art Online: Ordinal Scale | 2017 | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise |
| `sword-art-online` | movie | 761898 | Sword Art Online Progressive: Aria of a Starless Night | 2021 | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise |
| `sword-art-online` | movie | 893712 | Sword Art Online Progressive: Scherzo of Deep Night | 2022 | TMDB série 45782 et films 413594, 761898, 893712 : animation japonaise |
| `evangelion` | tv | 890 | Neon Genesis Evangelion | 1995 | TMDB série 890 et film 283566 : animation japonaise |
| `evangelion` | movie | 283566 | Evangelion: 3.0+1.0 Thrice Upon a Time | 2021 | TMDB série 890 et film 283566 : animation japonaise |
| `fate` | tv | 61415 | Fate/stay night [Unlimited Blade Works] | 2014 | TMDB séries 61415, 45845 et 72304 : animation japonaise |
| `fate` | tv | 45845 | Fate/Zero | 2011 | TMDB séries 61415, 45845 et 72304 : animation japonaise |
| `fate` | tv | 72304 | Fate/Apocrypha | 2017 | TMDB séries 61415, 45845 et 72304 : animation japonaise |
| `sailor-moon` | tv | 3570 | Sailor Moon | 1992 | TMDB séries 3570 et 61339 : animation japonaise |
| `sailor-moon` | tv | 61339 | Sailor Moon Crystal | 2014 | TMDB séries 3570 et 61339 : animation japonaise |
| `saint-seiya` | tv | 42444 | Saint Seiya | 1986 | TMDB séries 42444 et 67199 : animation japonaise |
| `saint-seiya` | tv | 67199 | Saint Seiya: The Hades Chapter | 2002 | TMDB séries 42444 et 67199 : animation japonaise |
| `jojos-bizarre-adventure` | tv | 45790 | JoJo's Bizarre Adventure | 2012 | TMDB série 45790 et films 387470, 431572 : animation japonaise |
| `jojos-bizarre-adventure` | movie | 387470 | JoJo’s Bizarre Adventure: Phantom Blood | 2007 | TMDB série 45790 et films 387470, 431572 : animation japonaise |
| `jojos-bizarre-adventure` | movie | 431572 | JoJo's Bizarre Adventure: Diamond Is Unbreakable – Chapter 1 | 2017 | TMDB série 45790 et films 387470, 431572 : animation japonaise |
| `fullmetal-alchemist` | tv | 31911 | Fullmetal Alchemist: Brotherhood | 2009 | TMDB séries 31911 et 37863 : animation japonaise |
| `fullmetal-alchemist` | tv | 37863 | Fullmetal Alchemist | 2003 | TMDB séries 31911 et 37863 : animation japonaise |
| `inuyasha` | movie | 42360 | Inuyasha the Movie: Affections Touching Across Time | 2001 | TMDB films 42360 et 22537 : animation japonaise |
| `inuyasha` | movie | 22537 | Inuyasha the Movie 2: The Castle Beyond the Looking Glass | 2002 | TMDB films 42360 et 22537 : animation japonaise |
| `tokyo-ghoul` | tv | 61374 | Tokyo Ghoul | 2014 | TMDB série 61374 et film 483685 : animation japonaise |
| `tokyo-ghoul` | movie | 483685 | Tokyo Ghoul: Jack | 2015 | TMDB série 61374 et film 483685 : animation japonaise |
| `spy-x-family` | tv | 120089 | SPY x FAMILY | 2022 | TMDB série 120089 et film 1062807 : animation japonaise |
| `spy-x-family` | movie | 1062807 | SPY x FAMILY CODE: White | 2023 | TMDB série 120089 et film 1062807 : animation japonaise |
| `haikyu` | tv | 60863 | Haikyu!! | 2014 | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise |
| `haikyu` | movie | 347183 | Haikyu!! The End and the Beginning | 2015 | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise |
| `haikyu` | movie | 461762 | Haikyu!! Talent and Sense | 2017 | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise |
| `haikyu` | movie | 1012201 | Haikyu!! The Dumpster Battle | 2024 | TMDB série 60863 et films 347183, 461762, 1012201 : animation japonaise |
| `blue-lock` | tv | 131041 | BLUE LOCK | 2022 | TMDB série 131041 et film 1104844 : animation japonaise |
| `blue-lock` | movie | 1104844 | BLUE LOCK THE MOVIE –EPISODE NAGI– | 2024 | TMDB série 131041 et film 1104844 : animation japonaise |
| `black-clover` | tv | 73223 | Black Clover | 2017 | TMDB série 73223 et film 812225 : animation japonaise |
| `black-clover` | movie | 812225 | Black Clover: Sword of the Wizard King | 2023 | TMDB série 73223 et film 812225 : animation japonaise |
| `the-seven-deadly-sins` | tv | 62104 | The Seven Deadly Sins | 2014 | TMDB série 62104 et film 1064835 : animation japonaise |
| `the-seven-deadly-sins` | movie | 1064835 | The Seven Deadly Sins: Grudge of Edinburgh Part 2 | 2023 | TMDB série 62104 et film 1064835 : animation japonaise |
| `re-zero` | movie | 532321 | Re:ZERO -Memory Snow- | 2018 | TMDB films 532321 et 566451 : animation japonaise |
| `re-zero` | movie | 566451 | Re:ZERO -The Frozen Bond- | 2019 | TMDB films 532321 et 566451 : animation japonaise |

## Associations wrong / retirées et corrections

- `dc-universe` supprimé du catalogue : trop large et non vérifiable comme un seul univers. Batman, Superman et Justice League sont publiés séparément par collections officielles ; les Titans, Doom Patrol, Peacemaker et Penguin restent en attente.
- `The Sandman` explicitement exclu de Batman (exclusion textuelle) : ambiguïté d’alias, pas une relation vérifiée avec la franchise Batman cinéma.
- `Alien` et `Predator` restent deux sagas distinctes ; un crossover n’est admis que par une entrée curatée, jamais par rapprochement de titres ou de studios. Le faux positif `Alien vs. Predator` dans le MCU est exclu.
- Anime : `Attack on Titan` live-action (TMDB 295830), `Tokyo Ghoul` live-action (TMDB 433945), `BLUE LOCK – 3RD STAGE` (TMDB 1319456) et `Inuyasha` pièce de théâtre (TMDB 1435500) sont explicitement exclus. `Mob Psycho 100` (TMDB 1035108) est identifié comme une adaptation live-action à exclure si le groupe est publié ; il reste en attente. Les dessins animés occidentaux ne sont pas classés anime.
- Recherche et collections : aucun résultat `/search/multi` ou `/search/collection` n’est accepté comme preuve. Les noms de collections sont vérifiés en plus des IDs.
- Doublons : déduplication par `(media_type, id)` lors des fusions, du rendu et de la lecture du cache.
- Titres/dates : normalisation du titre localisé et du titre original, tri chronological par repères curatés puis date ; une incohérence d’année rejette l’œuvre.
- Affiches : `pickSagaPoster()` utilisé dans la bannière et les détails ; un backdrop n’est jamais replié en affiche.
- Logos : monogrammes `data:` supprimés ; chaque marque vérifiée possède un fichier local unique et distinct ; les 4 marques non vérifiées n’affichent aucun logo.

## Œuvres ajoutées / remplacées

- 35 définitions cinéma/collection étaient publiées avant cette passe ; la correction en publie 62.
- Ajouts ciblés : `terminator` (2 films explicitement vérifiés) et 26 univers anime publiés uniquement à partir d’IDs TMDB japonais animation observés : `naruto`, `one-piece`, `dragon-ball`, `demon-slayer`, `attack-on-titan`, `jujutsu-kaisen`, `my-hero-academia`, `bleach`, `pokemon`, `detective-conan`, `digimon`, `sword-art-online`, `evangelion`, `fate`, `sailor-moon`, `saint-seiya`, `jojos-bizarre-adventure`, `fullmetal-alchemist`, `inuyasha`, `tokyo-ghoul`, `spy-x-family`, `haikyu`, `blue-lock`, `black-clover`, `the-seven-deadly-sins`, `re-zero`.
- Les séries anime et films d’animation japonaise sont typés `tv` ou `movie` selon leur fiche TMDB ; les films live-action ou événementiels ne sont pas substitués aux anime.

## Cas en attente (non publiés)

41 slugs restent en attente faute de preuve suffisante dans ce checkout :

`avatar`, `back-to-the-future`, `bourne`, `chainsaw-man`, `childs-play`, `dc-universe`, `divergent`, `dr-stone`, `evil-dead`, `fairy-tail`, `fast-and-furious`, `final-destination`, `friday-the-13th`, `ghostbusters`, `gundam`, `hunger-games`, `hunter-x-hunter`, `insidious`, `john-wick`, `mad-max`, `madagascar`, `matrix`, `maze-runner`, `men-in-black`, `mob-psycho-100`, `narnia`, `nightmare-on-elm-street`, `one-punch-man`, `paranormal-activity`, `paw-patrol`, `pirates-caribbean`, `planet-of-the-apes`, `power-rangers`, `rambo`, `scooby-doo`, `star-trek`, `the-simpsons`, `the-thundermans`, `the-walking-dead`, `twilight`, `vinland-saga`

Ils ne produisent aucune fiche saga et aucune association. Cela inclut les univers explicitement demandés mais non vérifiables ici (ex. `fast-and-furious`, `star-trek`, `the-walking-dead`, `power-rangers`, `scooby-doo`, `the-simpsons`, `avatar`, `gundam`, `vinland-saga`, `dr-stone`, `one-punch-man`, `mob-psycho-100`, `chainsaw-man`, `fairy-tail`, `hunter-x-hunter`).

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

- Anime : catégorie générique, pas une marque ; l’UI affiche une icône neutre.
- Ghost House Pictures : société ou marque dont le logo officiel n’a pas été vérifié ; l’UI affiche une icône neutre.
- Lightstorm Entertainment : société ou marque dont le logo officiel n’a pas été vérifié ; l’UI affiche une icône neutre.
- OLM : société ou marque dont le logo officiel n’a pas été vérifié ; l’UI affiche une icône neutre.
- Walden Media : société ou marque dont le logo officiel n’a pas été vérifié ; l’UI affiche une icône neutre.

## Tests et résultats

| Contrôle | Commande | Résultat |
| --- | --- | --- |
| Tests Sagas | `node --test tests/sagaCatalogIntegrity.test.ts tests/sagaAssociationIntegrity.test.ts tests/sagaStudioLogoIntegrity.test.ts` | 38/38 réussis |
| ESLint ciblé | `npx eslint <fichiers Sagas modifiés>` | 0 erreur |
| TypeScript | `npx tsc --noEmit -p tsconfig.app.json` | 0 erreur Sagas ; 229 erreurs préexistantes hors périmètre |
| Build | `VITE_SITE_URL=https://movix.example.test npm run build` | exit 0 (warnings de taille de chunk préexistants) |
| Logos | `node tests/logo-review/generate.mjs` + captures navigateur | 3 planches, 46 logos chargés |

Aucune clé `VITE_TMDB_API_KEY` n’est présente dans ce checkout : les décomptes TMDB live, les affiches distantes et les pièces dynamiques de collections n’ont pas pu être validés ici. Aucun ID ni logo n’a été inventé pour compenser.

## Fichiers modifiés

- `src/services/sagaAssociation.ts` (nouveau)
- `src/services/sagaCatalogCore.ts`
- `src/services/sagaDiscoveryService.ts`
- `src/services/sagaStudioIdentity.ts`
- `src/pages/Sagas.tsx`
- `src/pages/SagaDetails.tsx`
- `src/components/SagaFeaturedBanner.tsx`
- `tests/sagaAssociationIntegrity.test.ts`
- `tests/sagaCatalogIntegrity.test.ts`
- `tests/sagaStudioLogoIntegrity.test.ts`
- `tests/sagaAssociationAudit.md`
- `tests/logo-review/generate.mjs`, `tests/logo-review/.gitignore`
- `public/logos/studios/*` (46 fichiers locaux)

## Commits et PR

- `c122029a` — test(saga): figer les regles d’appartenance avant correction (état rouge).
- `240c3174` — feat(saga): publier uniquement les appartenances verifiees.
- `57caf5c6` — feat(saga): restaurer les logos officiels locaux.
- `f38cfabb` — fix(saga): charger une collection sans catalogue complet.
- Documentation finale : commit courant sur `fix/saga-catalog-associations`.
- PR de correction : [#228](https://github.com/yunoe7/Movix-Reborn/pull/228), base `audit/fix-saga-catalog`, en référence explicite à la PR [#227](https://github.com/yunoe7/Movix-Reborn/pull/227).
