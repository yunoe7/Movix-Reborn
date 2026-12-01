# Audit des logos « Studios & univers »

Date : 1 décembre 2026
Branche : `codex/uniform-studio-card-background`
Périmètre : filtre « Studios & univers » de `src/pages/Sagas.tsx` et des 44 identités publiées par `src/services/studioIdentity.ts`.

## Résultat

- 44 marques publiées inspectées, plus la tuile « Tous les univers ».
- 10 logos auparavant affectés par des SVG 1×1 qui incorporaient une image distante Brandfetch. Ils ont été remplacés par des fichiers locaux existants vérifiés.
- 9 marques n’avaient aucun logo défini ; 5 ont reçu une ressource vérifiée. Il reste 4 identités sans logo assigné, documentées ci-dessous.
- 40 marques sur 44 ont maintenant un logo explicitement assigné. Aucune carte ne dépend d’une URL distante.
- 5 nouveaux fichiers ont été récupérés localement : DC Studios, OLM, Walt Disney Animation Studios, Walden Media et Paramount Pictures. Tous les autres logos corrigés ou ajoutés réutilisent des ressources déjà présentes dans le dépôt.
- La gestion d’erreur masque une image si son chargement échoue. Une marque sans ressource confirmée conserve sa tuile uniforme vide : aucun monogramme, pictogramme ou logo d’une autre marque n’est substitué.

## Corrections des logos défectueux

Les dix entrées ci-dessous pointaient auparavant vers des wrappers SVG de 1×1 px qui chargeaient leur contenu depuis un CDN externe. Les références ont été remplacées par ces images locales :

| Marque | Ressource utilisée |
| --- | --- |
| 20th Century Studios | `public/logos/studios/20th-century-studios.png` |
| 8bit | `public/logos/studios/8bit.png` |
| A-1 Pictures | `public/logos/studios/a-1-pictures.png` |
| Bones | `public/logos/studios/bones.png` |
| CloverWorks | `public/logos/studios/cloverworks.png` |
| Lucasfilm | `public/logos/studios/lucasfilm.png` |
| MAPPA | `public/logos/studios/mappa.png` |
| Marvel Studios | `public/logos/studios/marvel-studios.png` |
| Paramount Pictures | `public/logos/studios/paramount-pictures-current.png` |
| Pixar | `public/logos/studios/pixar.png` |

Paramount utilise le logo actuel sans l’ancien sous-titre « A Viacom Company ». Le fichier a été récupéré à partir de la fiche Brandfetch de [Paramount Pictures](https://brandfetch.com/paramountpictures.com) et vérifié visuellement.

## Logos ajoutés à des identités auparavant sans ressource

| Identité | Ressource | Provenance |
| --- | --- | --- |
| DC Studios | `public/logos/studios/dc-studios.svg` | Logo exact décrit comme utilisé depuis juillet 2024 ; source du fichier et statut domaine public indiqués sur [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:DC_Studios_logo.svg). DC confirme le choix de marque dans cet [article officiel](https://www.dc.com/blog/2024/07/30/all-the-dc-news-you-missed-at-san-diego-comic-con-2024). Le fichier porte aussi l’avertissement de marque commerciale Commons. |
| Marvel Entertainment | `public/logos/studios/marvel.png` | Wordmark Marvel local déjà présent, correspondant à l’identité de l’éditeur ; le logo propre à Marvel Studios reste dans `marvel-studios.png`. |
| OLM | `public/logos/studios/olm-group.png` | Fichier récupéré de la fiche [Brandfetch OLM](https://brandfetch.com/olm.co.jp), correspondant à [OLM, Inc.](https://www.olm.co.jp/about). |
| Walt Disney Animation Studios | `public/logos/studios/walt-disney-animation-studios.svg` | Fichier récupéré de la fiche [Brandfetch Disney Animation](https://brandfetch.com/disneyanimation.com), identité du [studio officiel](https://www.disneyanimation.com/). |
| Walden Media | `public/logos/studios/walden-media.svg` | Fichier récupéré de la fiche [Brandfetch Walden Media](https://brandfetch.com/walden.com), cohérent avec le [site officiel](https://www.walden.com/). |

## Identités encore sans logo

Ces tuiles n’affichent volontairement aucune image de remplacement. Les libellés restent visibles sous les cartes.

| Identité | Motif |
| --- | --- |
| 20th Century Animation | Aucun fichier standalone exact et confirmé n’a été trouvé. Les résultats visuels disponibles incluent des concepts de fans ; utiliser le logo parent 20th Century Studios confondrait deux identités. Voir le [site officiel du studio parent](https://www.20thcenturystudios.com/). |
| Brandywine Productions | Aucune source officielle du producteur d’Alien ne confirme un fichier de logo utilisable. Le domaine homonyme `brandywine.com` appartient à un gestionnaire d’actifs financiers, et la variante montrée par un annuaire tiers n’a pas de provenance d’usage confirmée. |
| Columbia Pictures | Sony confirme l’identité du studio et publie des visuels de marque, mais son [centre d’aide officiel](https://www.sonypictures.com/corp/help.html) demande d’adresser les demandes d’utilisation du logo à son équipe logo ; aucune autorisation n’a été obtenue. La marque reste donc sans image. |
| Twisted Pictures | Le [registre USPTO](https://www.uspto.gov/web/trademarks/tmog/20051206_OG.pdf#page=94) confirme le dessin de marque (barre à clous et fil barbelé) et son titulaire. Le téléchargement de l’image de dossier TSDR exige désormais une clé d’API USPTO ; aucun fichier officiel dont l’usage peut être vérifié n’a pu être récupéré. Le logo de Lionsgate n’est pas utilisé comme substitut. |

## Validation visuelle

Le build de production a été servi localement avec le jeu de données navigateur couvrant les 44 identités publiées et parcouru de la première à la dernière carte.

- Desktop : 44 marques + « Tous les univers », parcourues sur 6 captures successives.
- Mobile : mêmes cartes et parcours horizontal complet, sur 26 captures successives.
- Images : 0 image en échec après le parcours, 0 débordement, toutes les images avec `object-fit: contain`.
- Géométrie : toutes les tuiles mesurées font 176×116 px, rayon de 16 px et fond calculé `rgb(240, 240, 240)` sur les deux tailles d’écran.
- Artefacts et mesures reproductibles : `C:\Users\Administrator\.codex\visualizations\2026\11\30\01a22d37-1ffa-70b3-8c79-60593cc5090a\studio-card-background\logos-audit\visual-audit.json` et les captures `desktop-carousel-*.png` / `mobile-carousel-*.png` dans le même dossier.
- Avant : `C:\Users\Administrator\.codex\visualizations\2026\11\30\01a22d37-1ffa-70b3-8c79-60593cc5090a\studio-card-background\desktop-studios.png` montre le défaut initial, dont Lucasfilm cassé.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Vérification des 44 identités publiées, chemins et formats | Réussie : 40 ressources assignées existantes, 0 ressource absente, 0 URL distante, 0 wrapper 1×1 restant dans les entrées publiées. |
| `VITE_SITE_URL=https://movix.invalid`, `VITE_TMDB_API_KEY=fixture-key`, `npm run build` | Réussi. Avertissements préexistants sur les classes Tailwind ambiguës, l’import CSS dynamique inefficace et les gros chunks. |
| `npx tsc --noEmit --pretty false` | Réussi. |
| `npx eslint src/pages/Sagas.tsx src/services/studioIdentity.ts src/services/sagaStudioIdentity.ts tests/sagasFlow.browser.mjs` | Réussi. |
| `node tests/sagasFlow.browser.mjs` | Réussi : 25 contrôles sur 5 viewports, incluant la présence du logo TMDB du héros, la progression, la chronologie, les connexions et le responsive. |

Le premier échec provenait du build : `src/services/sagaDiscoveryService.ts::fetchSagaLogo` retourne immédiatement `null` si `VITE_TMDB_API_KEY` est vide ; le mock `/images` de l’E2E n’était alors jamais appelé. Le build qui a échoué avait `VITE_SITE_URL`, mais pas la clé fixture. Le test conserve l’assertion `logoCount === 1` et vérifie maintenant aussi qu’une requête `/movie/11/images` a atteint le mock, avec un message indiquant la clé à utiliser si elle manque.

Commande de relance PowerShell : définir `VITE_SITE_URL=https://movix.invalid` et `VITE_TMDB_API_KEY=fixture-key`, puis lancer `npm run build` et `node tests/sagasFlow.browser.mjs`. Le test démarre Vite Preview et Chrome local ; ses traces et captures sont enregistrées hors dépôt dans `...\studio-card-background\logos-e2e-reprise`.

## Préservation du dépôt

Les changements sont limités à l’affichage des logos, au référentiel des chemins de logos et à ce rapport. Aucun contrat API, association studio/univers/titre, donnée métier, fonctionnalité, fusion, push ou déploiement n’a été modifié/effectué.

Le checkout source `C:\Users\Administrator\Desktop\Movix-Reborn` est toujours sur `audit/catalogue-classification-complete`, au commit `17e328b6c17d5bcf8cb7fc8fa14fa79f341ccd2d`, avec 586 entrées de statut. Comparaison avec l’instantané de préservation : les 568 fichiers empreintés correspondent, 0 fichier n’est absent et 0 empreinte n’a changé.

## Prochaines étapes

1. Réexaminer les quatre identités sans image si une source officielle ou une autorisation d’usage devient disponible ; d’ici là, laisser leurs tuiles vides.
2. Garder la clé TMDB fixture lors de tout nouveau build E2E ; le contrôle préliminaire et l’assertion `logoCount === 1` sont tous deux actifs.
3. La revue finale du diff et les validations sont terminées ; ouvrir une PR vers `main` depuis cette branche.
