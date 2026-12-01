# Audit et optimisation WatchParty

Date de l’audit : 2026-12-01 (phases 1 à 3)
Branche isolée : `codex/watchparty-sync-audit`
Base : `main` au commit `53c9051b51fba98dcf82b0602b47c7dd647b96d5` (dernière tête publiée observée avant le travail).

## Résumé

L’architecture WatchParty comporte déjà les mécanismes principaux de synchronisation et de reprise : état de lecture autoritaire côté serveur, commandes de lecture ordonnées, snapshots de salle, reconnexion Socket.IO, calibration d’horloge, lecteurs HLS et synchronisation classique/Pro. Les mutations durables sont sérialisées et consignées dans un journal append-only avec séquence, puis compactées dans un snapshot ; les heartbeats de position sont transitoires. L’état de lecture conserve une séquence monotone et un `mediaEpoch`, ce qui permet d’écarter des commandes ou schedules obsolètes après changement de média. L’audit n’a pas mis en évidence de régression de ces mécanismes dans les parcours exécutés.

Un défaut UI précis a été reproduit : après la perte du transport, Socket.IO relançait la connexion, mais l’indicateur affichait « Déconnecté » pendant toute la tentative. L’état client distingue maintenant la reconnexion automatique de la déconnexion définitive avec l’état `reconnecting`. En phase 3, le scénario a reproduit des retours `seek` inutiles depuis un invité après l’application distante. La correction distingue les seeks distants différés des gestes locaux et retente la cible autoritaire lorsqu’un ancien seek distant se termine après un état plus récent. Aucun contrat API ni protocole réseau n’a été modifié.

## Périmètre inspecté

- `src/pages/WatchPartyPage.tsx` : connexion, état de lecture, reprise, HLS, commandes et indicateur réseau.
- `src/utils/watchparty.ts`, `src/utils/watchpartySync.ts`, `src/workers/watchpartySync.worker.ts` : utilitaires de synchronisation client.
- `API/watchpartyAPI/watchparty.js` et la documentation WatchParty : état serveur, événements, persistance, permissions et reconnexion.
- Scénarios de navigateur et suites de fiabilité existantes du serveur et du client.

Les suites existantes vérifient également l’autorisation des commandes côté serveur, l’identité et le transfert du rôle hôte, la déduplication et l’ordre des commandes, la restauration après crash, les mutations en vol, les schedules dépassés, l’expulsion et les changements rapides de média. Les formats existants de médias directs et HLS restent inchangés.

## Changement effectué

`src/pages/WatchPartyPage.tsx` ajoute l’état `reconnecting`. Les évènements `disconnect` et `connect_error` utilisent `socket.active` pour distinguer une reconnexion automatique d’une session réellement inactive. L’interface montre alors « Reconnexion… » avec l’indicateur ambre. La connexion réussie remet l’état à « Connecté », et un arrêt explicite reste « Déconnecté ».

Le test navigateur `tests/watchpartyPublicRooms.browser.mjs` ajoute un scénario E2E à trois participants et un serveur statique capable de servir les requêtes HTTP Range nécessaires aux seeks dans un vrai fichier vidéo. Le test simule un refus d’autoplay, une latence WebSocket de 120 ms dans chaque direction pour le participant mobile, des play/pause et seeks simultanés, deux changements rapides de média, un transfert de rôle hôte, la coupure puis reconnexion de deux invités, et vérifie une arrivée tardive ainsi que la mise en page mobile. Un scénario de mesure supplémentaire suit les événements média et Socket.IO sur neuf seeks MP4 à trois niveaux de latence.

## Mesures navigateur

Mesures de la dernière exécution du scénario sur Chrome local, build de production, vidéo locale directe :

| Mesure | Résultat observé | Interprétation |
| --- | ---: | --- |
| Play → lecture côté invité | 1 918 ms | Inclut le refus d’autoplay et l’activation manuelle ; ne mesure pas la propagation réseau isolément. |
| Arrivée mobile tardive | 22 ms | Boucle de mesure terminée ; dérive entre les trois lecteurs : 0,421 s, latence simulée de 120 ms par direction sur mobile. |
| Seek hôte → trois lecteurs | 2 906 ms | Dérive stabilisée à 0,058 s. |
| Seeks simultanés vers 6 s et 14 s | 426 ms | Arbitrage final cohérent, dérive mesurée : 0,000 s. |
| Play puis pause simultanés depuis deux invités | 131 ms | Les trois lecteurs convergent à la même action finale. |
| Reconnexion simultanée de deux invités | 1 139 ms | Les deux retrouvent le dernier média en pause à la position 0. |
| Changement rapide de média | — | Deux changements rapprochés ; les trois lecteurs gardent la dernière source et l’état pause/position 0. |
| Transfert du rôle hôte | — | Un second navigateur devient hôte et l’ancien perd les commandes réservées. |
| Débordement horizontal viewport 390 × 844 | Aucun | `scrollWidth <= clientWidth`. |

Le scénario n’a pas de répétitions statistiques : ces durées décrivent une exécution contrôlée locale et ne représentent pas un SLO de production ou des réseaux mobiles réels. Le seek standard a nécessité environ 2,9 s avant d’atteindre la dérive mesurée de moins de 0,1 s dans cette exécution ; c’est le principal signal de latence à surveiller. Les seeks concurrents, eux, ont convergé en environ 0,43 s.

## Phase 3 — Seek et synchronisation

### Cause et méthode de mesure

Le scénario historique de phase 2 a mesuré 2 906 ms sur un seul seek et 2 499–2 672 ms dans deux exécutions ultérieures du scénario à trois participants. Il mesurait la convergence par dérive, pas un unique temps réseau. Les nouvelles mesures séparent la fin du seek local, l’émission Socket.IO, l’acceptation/horodatage serveur, l’arrivée au proxy des paquets invités, le `seeked` HTML côté invités et trois échantillons consécutifs de stabilité.

Le défaut reproductible identifié est un rebroadcast : un `seeked` généré par l’application d’un état distant passait par le même handler que le geste utilisateur. Lorsqu’il arrivait après la fenêtre de suppression de 250 ms, il pouvait émettre un nouveau `playback:update` avec `reason: seek`. Une suite rapide de seeks a également montré un événement média obsolète pouvant ramener le lecteur hôte à une position précédente. La correction conserve les positions distantes en attente par source média, ignore leurs événements `seeked` tardifs et réapplique la cible la plus récente lorsque l’ancien seek distant se termine après elle.

### Mesures MP4

Neuf répétitions (trois par palier) sur le MP4 local, Chrome desktop comme hôte, Chrome desktop et viewport mobile 390 × 844 comme invités. La latence artificielle est appliquée dans les deux sens à chaque participant. Les valeurs sont des médianes de groupe ; la « réception invité » est horodatée à l’arrivée sur le proxy Playwright, avant le transfert retardé vers Chrome. Les événements reçus par le lecteur incluent donc la latence simulée dans la durée jusqu’à `seeked`.

| Latence injectée par direction | Seek local médian | Émission après `seeked` | Mise à jour → état serveur | État serveur → `seeked` invité | Seek → stabilité | Dérive finale | Rebroadcast invité |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 ms | 30 ms | 0 ms | 1 ms | 66–95 ms | 395 ms | 0 s | 0 |
| 50 ms | 52 ms | 0 ms | 59 ms | 176 ms | 533 ms | 0 s | 0 |
| 150 ms | 51 ms | 0 ms | 152 ms | 256 ms | 715 ms | 0 s | 0 |

Une exécution ciblée a passé 9/9 après la correction du rebroadcast. Après l’ajout de la garde destinée aux événements distants qui se terminent en retard, l’exécution ciblée suivante n’a pas observé d’ACK accepté pour le seek 14 s ; des heartbeats hôte ultérieurs portaient 14 s. La suite complète répète ce cas de position régressive à 13 s. Ces résultats n’expliquent donc pas exactement les 2,5–2,9 s du scénario précédent : sous une session de trois navigateurs, les mises à jour successives et les heartbeats peuvent produire un rejet `STALE_SEQUENCE`, un retour à une ancienne position ou une mise à jour par heartbeat. Les mesures localisent le délai avant la publication du bon état, mais ne permettent pas encore de valider une optimisation.

### HLS, Safari et limites

La suite HLS locale vérifie le téléchargement du chunk, la playlist, l’abandon d’un import obsolète et les erreurs. Son segment est une fixture courte/non décodable ; elle ne permet pas de mesurer un seek HLS réel. Le dépôt ne contient pas de flux HLS de test décodable. Chrome sous Windows ne fournit pas le lecteur HLS natif Safari, et aucun appareil Safari physique/WebKit n’est disponible. Aucun temps de seek HLS ou Safari natif n’est donc revendiqué.

La latence réseau est un délai fixe injecté, sans jitter, perte de paquets ni variation de débit. Les temps des captures Socket.IO sont des temps proxy ; ils ne constituent pas une instrumentation horloge serveur dédiée. Les mesures sont locales et ne valent pas garantie de service.

## Vérifications exécutées

- `npm run build` : le lancement sans environnement a échoué car `VITE_SITE_URL` est requis par la configuration du dépôt ; relancé avec `VITE_SITE_URL=https://movix.example`, le build réussit. Avertissements existants de chunks minifiés dépassant 600 kB, imports CSS dynamiques et utilitaires CSS ambigus, indépendants du changement WatchParty.
- `node --test --test-concurrency=1 tests/watchpartyPublicRooms.browser.mjs` : dernière exécution 6/7 réussis. Les scénarios salles publiques/privées, synchronisation à trois participants, changement de sources et HLS passent. Le scénario de neuf seeks a passé 9/9 lors d’une exécution intermédiaire après correction du rebroadcast ; sur le code actuel, le scénario ciblé n’obtient pas d’ACK accepté au seek 14 s. La suite complète échoue au même seek : le lecteur revient à 13 s et les heartbeats hôte continuent alors de publier 13 s. Cette validation reste ouverte.
- Le rapport navigateur final relève 0 exception de page et 38 messages console `Failed to load resource: net::ERR_FAILED`, tous associés aux requêtes externes bloquées par les stubs E2E. Aucun spam `postMessage` n’a été observé ; le serveur API a répondu pendant tout le scénario.
- Suites Node WatchParty serveur/client (11 fichiers ciblés, socket, fiabilité, persistance/durabilité, synchronisation classique/Pro, intention client, votes) : code 0 lors de l’exécution avec accès aux ports locaux.
- `npx eslint src/pages/WatchPartyPage.tsx tests/watchpartyPublicRooms.browser.mjs` : 0 erreur, 9 avertissements préexistants dans `WatchPartyPage.tsx` (variables inutilisées et dépendances de hooks).
- Comparaison TypeScript de `main` propre et de la branche avec mêmes versions/lockfile : 235 diagnostics dans chaque copie, même multiensemble après normalisation des positions, 0 introduit et 0 résolu après correction de cette phase. Le diagnostic `err` inutilisé dans `WatchPartyPage.tsx` est identique sur les deux copies. Le relevé antérieur de 249 venait d’un arbre `node_modules` altéré par une installation temporaire `--no-save`; avec le lockfile, les 14 diagnostics supplémentaires disparaissent.

Commande TypeScript exécutée dans chaque copie :

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npx tsc --noEmit -p tsconfig.app.json
```

Commande des suites API/client ciblées :

```powershell
node --test --test-reporter=dot --test-concurrency=1 `
  API/watchpartyAPI/__tests__/watchpartySocket.test.mjs `
  tests/watchpartyPublicRooms.test.mjs `
  tests/watchpartyVidRiftMessaging.test.mjs `
  tests/watchpartyReliability.test.mjs `
  tests/watchpartyPersistence.test.mjs `
  tests/watchpartyDurability.test.mjs `
  tests/watchpartySyncReliability.test.mjs `
  tests/watchpartySyncProEngine.test.mjs `
  tests/watchpartyClientReliability.test.mjs `
  tests/watchpartyClientIntent.test.mjs `
  tests/watchpartyVoteMajority.test.mjs
```

Artefacts de la phase 2 : `watchparty-e2e-audit-phase2/report.json`, `build.log`, `watchparty-api.log`, `trace.zip` et `lobby-second-browser.png` dans le répertoire d’artefacts local associé à l’exécution.

Pendant l’itération du scénario, trois assertions du harnais ont d’abord produit des faux négatifs : réception d’un ancien `control:state` avant le changement demandé, échantillonnage du seek avant sa convergence, et attente d’une nouvelle WebSocket alors que Socket.IO peut reprendre via polling. Le harnais filtre désormais le mode demandé, attend une convergence mesurée sur 8 secondes au plus et vérifie l’état restauré des deux clients indépendamment du transport utilisé. L’exécution finale passe sans assertion désactivée sur les comportements testés.

Commande utilisée sous PowerShell (les ports peuvent être changés s’ils sont occupés) :

```powershell
$env:NODE_PATH='C:\Users\Administrator\Desktop\Movix-Reborn\node_modules'
$env:WATCHPARTY_E2E_BROWSER_CHANNEL='chrome'
$env:WATCHPARTY_E2E_ARTIFACT_DIR='C:\Users\Administrator\.codex\visualizations\2026\11\30\01a22d37-1ffa-70b3-8c79-60593cc5090a\watchparty-e2e-audit-phase2'
$env:WATCHPARTY_E2E_API_PORT='51076'
$env:WATCHPARTY_E2E_SITE_PORT='51077'
$env:VITE_SITE_URL='https://movix.example'
node --test --test-concurrency=1 tests/watchpartyPublicRooms.browser.mjs
```

Prérequis de cette exécution : dépendances front-end du lockfile installées dans le worktree ; dépendances `API/watchpartyAPI/package.json` installées sous ce module ; Playwright accessible par `NODE_PATH` ; Google Chrome installé. Le test démarre une API et un serveur statique locaux, construit le frontend quand `WATCHPARTY_E2E_SKIP_BUILD` n’est pas défini, et utilise le petit média versionné dans le dépôt. Le rapport E2E conserve les événements observés, la trace Playwright et la capture d’écran ; les sorties détaillées résident dans le répertoire d’artefacts configuré ci-dessus.

## Limites et suites possibles

- Les métriques mesurent Chrome local avec une latence WebSocket artificielle ; elles ne couvrent pas les pertes de paquets, la variabilité de latence ou les économies d’énergie des appareils réels.
- Le scénario inclut un flux HLS servi localement et les cas d’erreur existants, mais pas de test avec un fournisseur HLS de production.
- Les nombreuses erreurs TypeScript du dépôt doivent être traitées séparément avant de pouvoir utiliser TypeScript comme signal global fiable.
- Les mesures de play incluent volontairement l’action utilisateur exigée par l’autoplay ; pour caractériser séparément le temps de propagation, il faudra instrumenter les horodatages du serveur et du client dans un environnement contrôlé.
- Le scénario E2E exerce maintenant les seeks/actions simultanés, les changements rapides, le transfert d’hôte et la reconnexion de deux invités. Il ne couvre pas encore une session longue avec plusieurs cycles de départ/retour de chaque navigateur ni des pertes de paquets distribuées.
- Le scénario Safari/iPad est simulé dans Chrome par les tests existants ; aucune exécution sur un appareil Safari physique n’a été faite.
- Les métriques proviennent d’une seule exécution de navigateur par scénario ; il faut plusieurs répétitions et de vrais réseaux/appareils pour établir des percentiles et des garanties de stabilité.
- Le scénario complet répété montre encore un retour intermittent à l’ancienne position pendant une série de seeks à 150 ms par direction. Il faut tracer la séquence complète de commandes/ACK, corriger la course sans supprimer les assertions, puis refaire plusieurs exécutions complètes avant de qualifier le seek de stable.
- Ajouter une coupure réseau exactement pendant un seek puis vérifier le snapshot après reconnexion, et un changement de média au moment où un seek est encore en vol. La suite actuelle couvre les coupures/reconnexions et changements rapides séparément, pas ces deux entrelacements précis.
- Une seule exécution ciblée a validé 9/9 mesures sur la première correction ; les exécutions du code courant ne sont pas vertes. Ne pas traiter ces médianes comme un avant/après de production.

## État de livraison

Travail conservé sur la branche isolée `codex/watchparty-sync-audit`, créée depuis le commit `53c9051b51fba98dcf82b0602b47c7dd647b96d5`. Aucun push, PR, merge ou déploiement n’a été effectué.

## Conclusion

**Optimisation non concluante.** Les suites API passent, et le rebroadcast des seeks distants a été corrigé sans changement de contrat. Le scénario de mesure avait passé 9/9 avant le dernier ajustement, mais les validations sur le code courant restent à 6/7 dans la suite complète et le run ciblé n’a pas obtenu d’ACK accepté pour le seek 14 s. Les seeks successifs sous latence injectée peuvent encore faire régresser la position ; l’origine exacte de cette dernière course reste à isoler. Les validations HLS réellement décodable, Safari matériel et réseaux avec jitter/pertes restent à faire. Aucun push, PR, merge ou déploiement n’a été effectué.
