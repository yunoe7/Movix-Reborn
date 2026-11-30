# Optimisation globale — bilan

## Base et isolation

- Branche : `perf/global-optimization`.
- Base : `origin/main` au commit `8817478da4c91d94a72fe9285a9d90378357f44b`, intitulé `Revert PR #237 – restore site stability`.
- Worktree indépendant géré par Codex, hors du checkout d’origine.
- Le checkout d’origine est resté sur `audit/catalogue-classification-complete`, commit `17e328b6c17d5bcf8cb7fc8fa14fa79f341ccd2d`.
- La trace externe `movix-checkout-preservation.json` enregistre ses 586 entrées d’état, les empreintes SHA-256 des fichiers et l’inventaire récursif des dossiers non suivis.

## Audit et décision

Le frontend utilise déjà le chargement différé des routes, le découpage moderne/legacy, des préchargements de routes et des replis de compatibilité. La page d’entrée conserve l’accueil, le header et les fournisseurs globaux nécessaires.

Le header importait cependant `NotificationsPopup` même lorsqu’il était fermé. Ce panneau n’est monté qu’après ouverture de la cloche. L’import est maintenant différé avec `React.lazy`, et les deux variantes gardent une annonce de chargement accessible pendant le chargement du chunk. Aucun contrat API ni logique de notifications n’a changé.

Les autres modules ont été inspectés. Je n’ai pas trouvé de gain backend mesurable sans métriques de production ou base MySQL/Redis de référence. WatchParty conserve sa persistance et ses timers ; le proxy aiohttp conserve son modèle asynchrone ; le Worker Cloudflare garde sa politique deny-all ; l’app, l’extension, le userscript et le moteur WASM n’ont pas été modifiés. Les outils Android et Rust ne sont pas installés ici.

## Phase 2 — routes Admin et WatchParty

L’audit du graphe et des composants a identifié deux coûts évitables au premier affichage : `AdminDashboard` importait statiquement ses 22 panneaux alors qu’un seul est monté à la fois, et `WatchPartyPage` importait `hls.js` dès l’ouverture, y compris pour consulter le lobby ou lire une source directe. Les panneaux Admin sont maintenant des imports différés (y compris l’aperçu) avec un statut de chargement sous la coque existante. Le lecteur HLS est importé quand une URL `.m3u8` est sélectionnée; l’iPad conserve le lecteur Safari natif, et les autres médias gardent le même chemin direct.

| Chunk d’entrée | Avant phase 2 | Après phase 2 | Écart brut |
| --- | ---: | ---: | ---: |
| Admin moderne | 920 419 o | 18 365 o | −902 054 o (−98,0 %) |
| Admin legacy | 996 309 o | 38 895 o | −957 414 o (−96,1 %) |
| WatchParty moderne | 632 922 o | 122 815 o | −510 107 o (−80,6 %) |
| WatchParty legacy | 666 990 o | 150 586 o | −516 404 o (−77,4 %) |

Le build émet maintenant `AdminMonetizationSettings` à 419 644 o moderne et le chunk `hls` à 509 660 o moderne (legacy : 429 525 o et 516 036 o). Ces fichiers ne sont nécessaires qu’à l’ouverture de la section Admin correspondante ou à la lecture HLS. Ce découpage réduit les octets du premier chargement de ces routes; il ne réduit pas le poids total si l’utilisateur ouvre toutes les sections ou démarre un flux HLS. Les tailles sont celles des fichiers buildés, pas une mesure de temps utilisateur, de TTFB ou de Core Web Vitals. Le coût d’import au clic et les Web Vitals de production restent à mesurer dans un environnement navigateur autorisé.

Les pages Accueil, Films, Séries et Sagas ainsi que les hooks image, requêtes et caches ont été examinés. Films et Séries effectuent de nombreuses requêtes parallèles de genres, plus des requêtes de visuels de genres; je n’ai pas fusionné ni supprimé ces appels sans une mesure E2E de rendu avec des réponses TMDB de référence, car le jeu de données alimente plusieurs carrousels et le slider. Le scénario catalogue existant contrôle déjà lazy loading, déduplication et images; il passe dans cette branche. Aucun changement spéculatif de cache ou de rendu n’a été ajouté.

## Phase 3 — cycle HLS et validation navigateur

L’E2E WatchParty a mis en évidence deux problèmes reproductibles dans le cycle de vie du lecteur différé. Le composant reste monté lors d’un passage du salon au lobby; comme l’effet ne dépendait que de l’URL média, son nettoyage pouvait ne pas s’exécuter. De plus, un événement fatal tardif d’une ancienne instance HLS pouvait afficher une erreur après un changement de source. L’effet dépend maintenant aussi de `roomId`, ne démarre que dans un salon actif, et ignore les événements des instances détruites. Les erreurs HLS ont leur propre état et disparaissent au changement de média, sans écraser les erreurs de connexion ou de salon.

Le scénario navigateur WatchParty a été étendu et passe 5/5 : salons public/privé entre deux navigateurs avec l’API locale, direct↔HLS et changements rapides, événement fatal tardif, import dynamique en attente annulé au retour lobby, échec d’import, absence de Hls.js avec fallback natif non supporté, iPad Safari natif, et chargement du chunk HLS réel. Il charge également un vrai chunk compilé et intercepte la playlist pour éviter toute source externe. Dans ce run, Resource Timing mesure le chunk à 509 960 octets transférés en 4 ms; la durée playlist est d’environ 1,9 ms mais `transferSize` vaut 0, mesure non exploitable du poids (réponse interceptée/cache). Ce temps et ces octets locaux ne représentent pas une mesure de production ni un Web Vital.

Validation WatchParty additionnelle : les scénarios serveur et persistance passent 79/79 avec `node --test --test-concurrency=1` sur `tests/watchparty*.test.mjs`; le scénario socket serveur ciblé passe 25/25. Le test browser a reçu deux corrections de fixture fondées sur les résultats observés : répertoire de cache propre par exécution et configuration explicite du caractère public/privé. Le mode de réutilisation de build vérifie désormais que les assets contiennent l’URL d’API courante, afin de ne pas réutiliser un bundle compilé pour un autre port.

Les parcours existants repassent : Sagas 25 vérifications aux viewports desktop/tablette/mobile et reduced-motion; catalogue 8/8 (images, déduplication et carrousel); header/autocomplete; Admin. Limite Admin : son harness construit des stubs génériques pour les panneaux; il vérifie les routes, rôles, navigation et responsive, mais ne prouve pas l’exécution réelle de chaque panneau avec ses APIs. Aucun contrat API n’a été changé.

La suite HLS ciblée des lecteurs (`hlsNetworkFallback`, `hlsCasting`, `hlsSafariStartup`, `nativeHlsStartup`, `liveTvHlsRecovery`) donne 41/42. L’échec restant est `hlsCasting.test.mjs`: son extracteur évalue `buildCurrentCastSource` sans injecter toutes ses dépendances de module (`isMP4Source`, puis `normalizeUqloadEmbedUrl`). Le test ciblé et le composant Cast ne font pas partie des changements de cette phase; aucune dépendance artificielle n’a été ajoutée au harnais. Les transitions du lecteur HLS WatchParty modifié sont couvertes par l’E2E navigateur ci-dessus.

Le build de production et `npx tsc --noEmit --pretty false` passent. ESLint sur les fichiers modifiés n’émet aucune erreur mais conserve 9 avertissements préexistants dans `WatchPartyPage.tsx` (variables d’erreur non utilisées et dépendances de hooks hors de la zone modifiée). Les avertissements de chunks >600 ko et l’import CSS inefficace décrits plus haut persistent. La validation locale a utilisé des ports loopback et des médias interceptés; aucune API distante ni donnée utilisateur n’a été sollicitée.

## Mesures de bundle

Build racine avec `VITE_SITE_URL=https://movix.online npm run build`. Les tailles gzip/Brotli sont calculées localement sur les fichiers générés. La ligne « entrée » ne représente que le module index, pas tous les fichiers d’une navigation complète.

| Mesure | Avant | Après | Écart |
| --- | ---: | ---: | ---: |
| Entrée moderne, brut | 782 377 o | 744 154 o | −38 223 o (−4,9 %) |
| Entrée moderne, gzip | 238 514 o | 227 797 o | −10 717 o (−4,5 %) |
| Entrée moderne, Brotli | 213 547 o | 203 767 o | −9 780 o (−4,6 %) |
| Entrée legacy, brut | 1 301 677 o | 1 260 560 o | −41 117 o (−3,2 %) |
| Ensemble JS émis, brut | 14 151 283 o | 14 155 738 o | +4 455 o (+0,03 %) |
| Ensemble JS émis, gzip | 4 051 354 o | 4 054 735 o | +3 381 o (+0,08 %) |
| Ensemble JS émis, Brotli | 3 706 464 o | 3 710 954 o | +4 490 o (+0,12 %) |

Le contenu séparé pèse 37 245 o brut / 10 875 o gzip en moderne et 41 579 o brut / 12 407 o gzip en legacy. Il n’est demandé qu’à l’ouverture du panneau. Le total de tous les chunks augmente légèrement à cause de l’enveloppe du chunk différé ; le gain mesuré concerne le module d’entrée. Aucun temps de navigation réel, compteur réseau complet ou Core Web Vital n’a été mesuré.

## Fichiers du changement

- `src/components/Header.tsx` — import différé et fallback accessible pour les variantes bureau et mobile.
- `src/components/AdminDashboard.tsx` — import différé des panneaux Admin et annonce de chargement.
- `src/pages/WatchPartyPage.tsx` — import HLS à la demande, uniquement quand une source `.m3u8` est active.
- `tests/watchpartyPublicRooms.browser.mjs` — isolation du fixture serveur et couverture HLS différée réelle et simulée.
- `tests/headerAutocomplete.browser.mjs` — point de couverture du panneau notifications bureau/mobile et mock de `isHiddenOnTv` ajouté au mock `registry` existant, requis par l’export courant du header.
- `GLOBAL_OPTIMIZATION_REPORT.md` — ce bilan.

## Vérifications

- Build Vite de production : terminé avec les chunks attendus. `VITE_SITE_URL` était fourni uniquement à la commande ; sans cette valeur le build refuse de démarrer.
- E2E Admin `node tests/adminConsole.browser.mjs` : réussi avant et après les modifications de phase 2; couverture desktop/mobile, rôles, recherche de navigation, chargement des sections, états d’erreur et garde d’accès. L’artefact après est dans `admin-phase2-after/` sous le dossier d’audit externe.
- E2E catalogue `node tests/catalogLoading.browser.mjs` : 8/8 réussis, incluant lazy sections, chargement/dédoublonnage de métadonnées, erreurs, changements de langue, carousel desktop et swipe mobile. Le fixture mesurait 45 cartes rendues sur 185, 90 images, 2 254 nœuds et 10,5 Mo de heap.
- E2E WatchParty salons `node --test tests/watchpartyPublicRooms.browser.mjs` : phase 2 n’a pas atteint les assertions dans le sandbox. **Mise à jour phase 3 :** après exécution autorisée sur loopback, 5/5 passent. Même mise à jour pour Sagas : preview local autorisé, 25 vérifications réussies. Les anciens blocages sandbox ne décrivent donc pas l’état de validation courant.
- E2E ciblé `node tests/headerAutocomplete.browser.mjs` : réussi. Il vérifie le debounce et l’annulation de recherche, l’ordre des réponses, puis l’ouverture du panneau notifications en variante `panel` à 1440 px et `sheet` à 390 px. Rapport et captures : `header-autocomplete-after/report.json`, `header.png`, `search-context.png` dans le dossier d’audit externe. Aucun compte ni appel API réel.
- `node --test tests/notificationUnreadCount.test.mjs` : 3/3 réussis.
- `node tests/cloudflareProxyPolicy.test.mjs` : 24/24 réussis, y compris les refus de cible et de redirection.
- Tests WatchParty ciblés (client, fiabilité, vote, durabilité) : 27/27 réussis après installation des dépendances déclarées par son manifeste dans le worktree.
- Tests Main API via `npm test` avec une valeur `JWT_SECRET` jetable locale : 129/130 réussis ; `routes/__tests__/sharedListsSchemaMigration.test.js` échoue par timeout sur `admin public route returns JSON and HTTP 200`.
- `node --check API/Mainapi/server.js` et `node --check API/watchpartyAPI/watchparty.js` : réussis. Analyse syntaxique des 97 sources Python du proxy : réussie.
- ESLint complet avant/après : 665 erreurs et 301 avertissements dans les deux cas. TypeScript avant/après : 235 erreurs identiques, aucun nouveau diagnostic.

## Éléments non résolus et limites

- Les panneaux Admin lourds et le lecteur HLS restent des téléchargements importants lorsqu’ils sont sollicités; le découpage améliore le premier affichage des routes mais ne promet pas un meilleur temps d’ouverture de ces fonctionnalités au premier clic.
- Le build signale encore l’import dynamique inefficace de `christmas-atmosphere.css`, qui est aussi importée statiquement. Je ne l’ai pas retiré : le style historique dépend aussi de la préférence locale de thème, et le changement pourrait retarder ou masquer ce thème.
- Le build signale toujours des chunks supérieurs à 600 ko. Les timings de plugin observés sont dominés par `vite:legacy-post-process` (environ 72 %) et `vite:build-import-analysis` (environ 24 %), sans gain d’exécution navigateur déduit de ces chiffres.
- `tests/pushNotificationDomain.test.mjs` : 3/8 réussis ; les cinq autres échouent parce que son `vm.runInNewContext` ne peut pas évaluer l’`import` présent dans `public/sw.js`. Ce fichier n’est pas modifié.
- `node app/scripts/build-userscript.js --check` signale que `app/src/injection/userscript-source.ts` est absent. Je n’ai pas généré cet artefact, puisque les sources userscript et mobile ne changent pas.
- `tests/headerNavigation.browser.py` reste non concluant : le navigateur ne trouve pas `#route` dans son fixture. Le scénario Node ciblé du header, qui passe, couvre l’interaction modifiée.
- Pas de validation native mobile/Android TV ou de compilation WASM : `adb`, `ANDROID_HOME`, Cargo et `rustup` sont absents.
- Pas de mesure SQL, Redis, API ou Core Web Vitals : aucun environnement de production ou jeu de données de référence n’était disponible.
- Pas de mesure browser-to-network des routes complètes : les serveurs preview/API locaux des scénarios Sagas et WatchParty ne sont pas joignables dans le sandbox. Les tailles de chunks sont vérifiées sur la sortie de build uniquement.
