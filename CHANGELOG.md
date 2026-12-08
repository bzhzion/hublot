# Changelog

Toutes les évolutions notables de `hublot` sont documentées ici.

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versionnage
[SemVer](https://semver.org/lang/fr/). La section `[Unreleased]` accumule au fil de l'eau et
est renommée en numéro de version au moment de poser le tag.

Ce fichier est créé le 2026-09-05, après la mise en service : les évolutions antérieures ne sont
pas reconstituées, ce qui serait de la réécriture d'historique plutôt que de la documentation.
L'historique git reste la source de vérité pour ce qui précède.

## [Unreleased]

## [0.1.15] - 2026-12-08

### Sécurité
- **`fill` ne renvoie plus le texte saisi quand la saisie échoue** : l'erreur de Playwright recopie l'appel (`fill("...")` dans son journal d'appel), et le broker la rendait telle quelle au client. Seule la première ligne est gardée (« locator.fill: Timeout 30000ms exceeded. »), et toute occurrence du texte, brute ou échappée en JSON, est remplacée. Trouvé en vrai le 2026-12-08 sur un champ caché de Vaultwarden (Clavaire masquait la valeur de son côté, mais pas une valeur de moins de 6 caractères).

### Documentation
- Skill : un identifiant, un mot de passe ou un code TOTP passe par `clavaire remplir` (commande de protocole `fill`), jamais par `hublot type`, qui mettrait la valeur en argument de commande.

## [0.1.14] - 2026-12-08

### Ajouté
- **Commande de protocole `fill`** (broker seulement, aucune commande CLI : une valeur passée en argument se lit dans la liste des processus) : saisit un texte dans un champ **seulement si la page ou le cadre visé est exactement à l'origine attendue** (`origin`, `https://hote[:port]` sans chemin), vérifiée au moment de saisir, puis revérifiée après. Le texte n'apparaît dans aucune réponse. Utilisée par Clavaire pour saisir identifiant, mot de passe et code TOTP sans que l'agent les voie.
- **Commande de protocole `capabilities`** : un client vérifie que le broker connaît `fill` avant d'envoyer une valeur. Un ancien broker ignorerait le champ `origin` d'une autre commande et saisirait n'importe où.

### Sécurité
- Une commande inconnue ne renvoie plus la requête entière dans son message d'erreur, seulement son nom : la requête porte le jeton du broker, et peut porter une valeur.

### Ajouté
- Distribution `pacman` (`pacman.breizhzion.com`, paquet `hublot-bin`) : `packaging/pacman/hublot-bin/PKGBUILD`, `scripts/preparer-pkgbuild.py`, publication via une clé dédiée à commande forcée (`AXOLOTL_PACMAN_KEY`).

### Modifié
- `publish-apt.yml` local supprimé : `release-linux.yml` appelle désormais le reusable workflow partagé de `bzhzion/workflows`, identique à celui de hae-app/oyant-desktop/beammeup/magic-osc/noisecrypt.

### Corrigé
- Publication apt et pacman : appel de `bzhzion/workflows-public` au lieu du dépôt privé `bzhzion/workflows`. Un dépôt public ne peut pas appeler un workflow réutilisable privé : GitHub refusait tout `release-linux.yml` (« workflow was not found ») et la release ne partait pas.
- `packaging/pacman/hublot-bin/PKGBUILD` : tri de version pour pacman, le tiret est retiré et non remplacé par `_` (qui trie après la version stable au lieu d'avant pour un `beta`/`rc`). Correction faite sur `bzhzion/justmakeq`, propagée ici.

### Corrigé

- Site : `/fr/` redirige vers l'accueil (`site/_redirects`). Cette adresse, citée par la
  newsletter Breizhzion d'octobre 2026, servait l'accueil sans aucun style.

### Modifié
- `.gitignore` : toute variante `.env.*` est ignorée, sauf `.env.example`. Une copie de sauvegarde `.env.bak-*` porte les mêmes secrets que `.env` (règle de parc du 2026-11-03).

- **Adresse de l'association : 34 rue Decomberousse, 69100 Villeurbanne** (le siège quitte le 4 rue Isabelle Sadoyan), dans `LICENSE.md`.
- **winget est mis à jour automatiquement à chaque tag**, comme BeamMeUp : le paquet
  `Breizhzion.Hublot` a été fusionné dans `microsoft/winget-pkgs` le 2026-10-24 (PR #431232), donc
  `publish-winget.yml` devient appelable par un nouveau job `winget` de `release-windows.yml`,
  seulement sur un push de tag et jamais pour une préversion. Il reste lançable à la main, avec un
  essai à blanc (`dry_run`) qui génère le manifeste sans ouvrir de PR.
- L'installateur donné à winget est la **copie versionnée de `dl.breizhzion.com`**, celle du
  manifeste accepté, et non plus l'asset GitHub ; son empreinte est comparée à celle de l'asset de
  la release avant publication. Un échec de `wingetcreate` fait désormais échouer l'étape.
- **Manifestes soumis au schéma 1.28.0**, celui qu'a exigé le modérateur, alors que `wingetcreate`
  (1.12.13) n'écrit que le 1.12.0 : génération sur disque, champ `ManifestVersion` relevé,
  validation contre les schémas JSON officiels, puis `wingetcreate submit`. L'essai à blanc
  parcourt tout sauf la soumission.

## [0.1.13] - 2026-10-21

### Ajouté

- **Politique de confidentialité** (`site/privacy.html`, publiée à `hublot.breizhzion.com/privacy`),
  écrite d'après la lecture de tout `src/` et de `installer.iss` : aucune télémétrie ni connexion
  sortante propre au programme, chaque fichier écrit avec son emplacement, sa protection et sa
  suppression, l'accès web distant avec ses limites (HTTP en clair, jeton dans l'adresse), les tiers
  (le navigateur piloté, les sites, l'agent). Demandée par anticipation : le modérateur winget de
  BeamMeUp en a exigé une pour un outil de même nature.
  ⚠️ **Constats faits en l'écrivant, non corrigés** : sous Linux, où `LOCALAPPDATA` n'existe pas, les
  données vont dans `~/AppData/Local/hublot`, un chemin de style Windows ; `remote.json` est écrit
  sans permissions, donc lisible par les autres comptes selon l'`umask`, alors que `token` est bien
  en `0600` ; et `broker.log` n'est jamais tourné. À l'inverse, `hublot web off` efface bien le
  jeton, ce que BeamMeUp ne fait pas.
- **Garde-fou `scripts/verifier-ecritures-disque.py`** qui bloque la publication winget (première
  étape de `publish-winget.yml`) et fait échouer la CI (job `politique`) quand la politique a pu
  devenir fausse : chaque nom de fichier construit dans le code doit figurer dans le **texte visible**
  de la page, et l'inventaire des points d'écriture, d'écoute et de connexion
  (`scripts/ecritures-disque.json`) doit correspondre au code. **Prouvé rouge** par trois mutations
  (une écriture, un nom non documenté, une connexion sortante). Il a d'abord laissé passer un nom
  générique parce que `.png` figurait dans un lien d'icône de l'en-tête : la comparaison porte
  désormais sur le texte visible seulement. Un fichier de cache Python (`.pyc`) avait été commité
  par erreur avec lui : retiré, et `__pycache__/` et `*.pyc` sont désormais ignorés.

### Modifié

- **Le README décrit enfin tous les fichiers** : jeton, onglets, réglages distants, chemin Linux, le
  fait que désinstaller ne les supprime pas, et le caractère non chiffré de l'accès distant.
- **README réduit à ce qui sert à un utilisateur** (419 lignes ramenées à ~140) : installation
  Windows et Linux, commandes groupées par usage, accès web distant, emplacement des fichiers. Les
  notes de développement (empaquetage SEA, pièges Inno Setup, CI de release, squelette winget) en
  ont été retirées, et la mention « Windows uniquement », fausse depuis le paquet apt, a disparu.

### Corrigé

- **Linux : le dossier de données n'est plus `~/AppData/Local/hublot`**, un chemin de style Windows
  (`LOCALAPPDATA` n'existe pas) : c'est `$XDG_CONFIG_HOME/hublot`, sinon `~/.config/hublot`. Un
  dossier laissé à l'ancien endroit est **déplacé tel quel** au premier lancement, profil et
  connexions compris, seulement si le nouveau n'existe pas encore. Windows inchangé.
- **`remote.json` est écrit en `0600`** (il porte le jeton de l'accès web distant) ; un fichier
  existant est resserré à sa prochaine écriture. Avant, il suivait l'`umask` et d'autres comptes
  locaux pouvaient le lire. Sans effet sous Windows, où le dossier du profil fait foi.
- **`broker.log` est borné** : au-delà de 1 Mio il est mis de côté en `broker.log.1` (une seule
  génération), soit environ 2 Mio au plus. Il grossissait sans limite.
- Le message « le broker ne répond pas » nomme le vrai chemin du journal.

Prouvé : 5 tests (`test/stockage.test.mjs`), dont celui des permissions **exécuté sous Linux**
(ignoré sous Windows) et **prouvé rouge** en retirant `mode` et `chmod` du code compilé. La
politique de confidentialité et le README décrivent déjà ce comportement (« 0.1.13 ») : ils
sont publiés avec ce tag.

## [0.1.7] - 2026-09-26

### Ajouté

- **Réduction de l'empreinte d'automatisation** : trois args Chrome ajoutés au lancement
  (`--disable-blink-features=AutomationControlled`, `--no-sandbox`, `--disable-web-security`)
  et un init script injecté sur le contexte (`src/broker/stealth.ts`) qui masque
  `navigator.webdriver`, pose `window.chrome.runtime` et corrige `navigator.languages`.
  Posé avant le script de branding pour garantir que les patches sont en place avant tout
  code de page. `rebrowser-playwright-core` couvrait déjà la couche CDP ; ces ajouts
  couvrent les signaux JS-level restants.

### Modifié

- **`actions/checkout` et `actions/setup-node` passent en v7** dans les workflows : les versions
  posées déclaraient `using: node20`, déprécié et déjà forcé sur Node 24 par GitHub. Les quatre
  changements de rupture de ces majeures ont été lus et confrontés au parc, aucun ne s'y applique,
  et les 11 runners de l'org sont en 2.336.0 ou mieux, au-dessus du minimum 2.327.1 qu'exigent
  `checkout` v5 et `setup-node` v5. Vérifié par un build iOS réel avant propagation.

### Corrigé

- **Le site vitrine servait des liens vers la v0.1.0 du 27 août, soit six versions de
  retard**, et pointait sur les assets GitHub au lieu de `dl.breizhzion.com`. Un visiteur
  repartait donc avec un binaire sans le raccourci corrigé de l'installateur et surtout
  sans `CloseApplications=force`, c'est-à-dire dont la mise à jour suivante aurait échoué
  en code 5.
  - ⚠️ **Rien ne pouvait le signaler** : les vieux liens répondaient toujours `200`. Ce
    n'était pas cassé, seulement faux — le mode de panne le plus silencieux qui soit.
  - Le correctif n'est pas d'écrire `0.1.6` à la place : les boutons pointent désormais
    sur le **nom fixe** `dl.breizhzion.com/hublot/Hublot-Setup-x64.exe`, que la CI écrase
    à chaque release, comme le prescrivait déjà `docs/distribution.md`. Le bouton Linux
    vise `releases/latest`, le `.deb` n'étant publié ni sous nom fixe ni sur R2.
  - Le **numéro de version est lu dans `latest.json`** au chargement au lieu d'être écrit
    en dur, et n'est affiché que s'il ressemble à un numéro de version. Les boutons ne
    dépendent pas de ce fetch. ⚠️ Vérifié avant livraison que CORS l'autorise réellement
    (`Access-Control-Allow-Origin: https://hublot.breizhzion.com`), sinon la fonction
    aurait échoué en silence.
  - `softwareVersion` retiré du JSON-LD plutôt que corrigé : mieux vaut ne rien affirmer
    que d'affirmer faux, personne ne repassant sur un schema.org à chaque release.
  - La mention « winget is planned but not published yet » devient « submitted and awaiting
    review », ce qui est l'état réel (PR `microsoft/winget-pkgs` #431232, validation
    automatique passée, revue humaine en attente).

### Décidé

- **Vider `tabs.json` quand le broker s'arrête est le comportement voulu**, et non un
  défaut : « stop, c'est pour tout fermer ». La question s'était posée parce que
  l'écouteur de fermeture de page réécrit le fichier à chaque page, donc à vide quand
  `hublot stop` ferme le contexte entier. Arbitré le 2026-09-20, consigné dans
  `src/broker/index.ts` à l'endroit exact où quelqu'un serait tenté de le « corriger »,
  puisque différer l'écriture ferait revenir des onglets qu'on avait explicitement
  demandé de fermer.
  - Conséquence à connaître : `restorePersistedTabs` ne couvre que les arrêts **non
    voulus** (plantage de Chrome, crash du broker, redémarrage machine). C'est un filet
    de récupération, pas une session qu'on reprend d'un jour sur l'autre.

## [0.1.8] - 2026-09-26

### Corrigé

- **`hublot --version` affichait toujours `0.1.0`** : la version était codée en dur dans
  `src/cli/index.ts`. Elle est désormais lue depuis `package.json` à la compilation, que la CI
  patche déjà avant de builder. La description de `hublot --help` a été réécrite pour un
  lecteur humain.

## [0.1.9] - 2026-09-26

### Corrigé

- **`--disable-web-security` retiré des arguments Chrome** : ce flag désactive l'isolation CORS
  du navigateur, ce qui modifie le comportement de bas niveau de Chrome d'une façon
  fingerprinta par les protections anti-bot comme Cloudflare Turnstile. Sur la même machine et
  la même IP, le Playwright MCP standard (sans ce flag) passait Indeed sans challenge ; Hublot
  se retrouvait en boucle de re-challenge même après un clic humain dans la fenêtre visible.
  - Le diagnostic a été fait par exclusion : `hublot evaluate` confirmait que les signaux
    JS-level étaient propres (`navigator.webdriver = undefined`, `navigator.plugins = 5`,
    `navigator.languages` correctes, `window.chrome.runtime` posé). Le seul vecteur restant
    détectable était donc dans la couche réseau/HTTP ou dans les capacités Chrome elle-mêmes.
    `--disable-web-security` est l'argument le plus anormal du parc, et c'est lui qui tranche.
  - `--no-sandbox` est conservé : risque accepté, usage personnel, environnement contrôlé.
  - `rebrowser-playwright-core` couvre la couche CDP ; `src/broker/stealth.ts` couvre les
    signaux JS-level. La surface restante après ce correctif est les empreintes réseau
    et comportementales, non adressées volontairement (usage personnel, pas besoin de bypass
    des systèmes anti-bot en production).

## [0.1.10] - 2026-09-26

### Corrigé

- **`ignoreDefaultArgs: ['--enable-automation']` ajouté aux options de lancement** :
  Playwright injecte `--enable-automation` par défaut, ce qui affiche la bannière
  "Chrome est contrôlé par un logiciel de test automatisé" et positionne des signaux
  d'automatisation détectables par Cloudflare Turnstile. Ce signal était plus fort que
  `--disable-blink-features=AutomationControlled` : retirer `--disable-web-security`
  (v0.1.9) avait réduit la surface, mais la bannière restait visible et le challenge
  Cloudflare persistait. En l'excluant explicitement, la bannière disparaît et le profil
  Chrome se comporte comme un Chrome ordinaire du point de vue des protections anti-bot.

## [0.1.11] - 2026-09-27

### Ajouté

- **Clic simulé avec trajectoire de souris (`humanClick`)** : `locator.click()` de Playwright
  téléporte le curseur en un seul geste au centre exact de l'élément avant de cliquer, un
  mouvement qu'aucun humain ne produit et que les protections comportementales (Cloudflare
  Turnstile en particulier) lisent directement, indépendamment des signaux JS-level déjà
  masqués. `src/broker/index.ts` simule désormais une trajectoire en plusieurs étapes vers un
  point légèrement excentré du centre de l'élément, avec des pauses avant et pendant l'appui.
  - ⚠️ **Investigation menée en parallèle sur un blocage Cloudflare persistant sur Indeed
    (v0.1.9/v0.1.10), et ce correctif n'en est PAS la cause identifiée** : un Chrome flambant
    neuf, profil jamais touché par un agent, se fait rebloquer dès qu'on s'y connecte via
    Google — signe d'une protection anti-fraude côté Indeed sur les sessions authentifiées,
    qui viserait n'importe quel navigateur piloté par automatisation. Le clic simulé reste une
    amélioration légitime et générale pour d'autres sites à protection comportementale, gardée
    pour cette raison et non comme correctif du cas Indeed.

## [0.1.12] - 2026-09-30

### Retiré

- **`--no-sandbox` retiré des arguments de lancement Chrome.** Ajouté en 0.1.7 dans le même lot
  que `--disable-blink-features=AutomationControlled` et `--disable-web-security`, sans besoin
  fonctionnel réel : un réflexe copié de configurations CI/Docker où Chrome tourne en root, pas
  une nécessité sur Windows en utilisateur normal. Il déclenchait la bannière Chrome native
  "Vous utilisez un flag de ligne de commande non pris en charge : --no-sandbox. La stabilité
  et la sécurité en seront affectées."
  - ⚠️ **Cette bannière n'est pas un signal lisible en JS par une page** (c'est une infobar
    Chrome, pas du DOM), donc son retrait n'a aucun effet sur la détection Cloudflare déjà
    traitée en 0.1.9/0.1.10 — c'est un nettoyage indépendant, pour la stabilité et l'absence
    d'avertissement visuel, pas un correctif anti-bot de plus.
  - Testé en local (broker lancé directement, hors installateur) : démarrage normal, navigation
    fonctionnelle, bannière absente.

## [0.1.6] - 2026-09-18

### Ajouté

- **Le titre de chaque page est préfixé par `◉ Hublot — `**, pour qu'on ne confonde plus
  la fenêtre de Hublot avec un Chrome personnel. Le motif est un incident d'usage répété :
  painteau fermait la fenêtre à la main, en plein travail d'un agent, faute de pouvoir la
  reconnaître.
  - Le titre a été choisi parce qu'il remonte **tout seul** aux quatre endroits où on
    regarde avant de fermer une fenêtre : barre de titre, étiquette d'onglet, aperçu de
    barre des tâches, Alt-Tab. Mesuré : la fenêtre s'intitulait `about:blank - Google
    Chrome`, elle s'intitule `◉ Hublot - Google Chrome`.
  - Le script est injecté sur le **contexte** et non page par page, donc les onglets créés
    plus tard par les agents en héritent sans qu'aucun appelant ait à y penser.
  - ⚠️ **Le contenu rendu n'est pas touché** : c'était une exigence, un bandeau dans la
    page aurait pollué les captures d'écran des agents et leurs clics.
  - Un `MutationObserver` sur `<head>` entier (et pas sur le seul `<title>`) réapplique le
    préfixe, parce que beaucoup de SPA **remplacent** l'élément `<title>` au lieu d'en
    modifier le texte.

### Corrigé

- **Deux onglets vides au démarrage au lieu d'un**, ce qui décalait le premier onglet d'un
  agent en troisième position. `launchPersistentContext` ouvre déjà une page, et le broker
  en créait une **seconde** pour son onglet technique. Il réutilise désormais la première.
  L'onglet technique reste nécessaire : sans lui, fermer le dernier onglet d'un agent ferme
  la fenêtre, donc le contexte, donc le broker entier.

- La **synchronisation du fork `winget-pkgs`** manquait completement a ce depot, alors
  qu'il est calque sur `beammeup` qui l'a. Ajoutee, et **bloquante** comme partout
  ailleurs : le fork prend du retard sur ce depot a tres fort trafic, et `wingetcreate`
  echoue alors sur un message qui ne nomme pas la cause.

- **Mettre à jour Hublot pendant que le broker tourne échouait, en silence.** L'installateur
  sortait en **code 5** et ne changeait rien, ce qui se lit comme un installateur cassé.
  Important au-delà de l'installation manuelle : c'est exactement ce que fera
  `winget upgrade` une fois le paquet publié.
  - Mesuré et non déduit, journal `/LOG` de l'installateur à l'appui : Restart Manager
    trouvait bien le broker et lui demandait de s'arrêter, puis
    `Defaulting to Abort for suppressed message box (Abort/Retry/Ignore)`.
  - **Rien ne manquait dans le script** : `CloseApplications` vaut `yes` par défaut dans
    Inno 6, et en mode silencieux il ferme et relance les applications concernées. Mais
    `yes` demande une fermeture **propre**, et un processus Node qui tient un serveur
    ouvert ne s'arrête pas sur cette demande. Le fichier restait verrouillé.
  - Corrigé par `CloseApplications=force`. Prouvé dans les deux sens : code 5 avec le
    broker en marche avant, code 0 après, le journal disant `Shutting down applications
    using our files. (forced)` et le broker effectivement fermé.
  - ⚠️ **Trois hypothèses fausses avant la bonne, et le discriminant n'est aucune des
    trois.** Ce n'est pas le type d'application (Restart Manager classe le broker Hublot et
    le `noisecrypt gui` **à l'identique**, type console, `bRestartable=False`), ce n'est pas
    Chromium (il ne tient aucun fichier du répertoire d'installation, vérifié par une
    requête Restart Manager en lecture seule), et ce n'est pas une directive absente. Le
    seul facteur est que **le processus coopère ou non** quand on lui demande de s'arrêter :
    le binaire Go de NoiseCrypt se termine, ce Node non.
  - Corollaire à ne pas généraliser : `force` est le bon choix pour un broker de
    navigateur, dont les sessions sont perdues de toute façon par une mise à jour. Il
    serait **mauvais** pour une application portant du travail non enregistré, ce que la
    documentation d'Inno signale explicitement. La décision se prend par application.

## [0.1.5] - 2026-09-08

### Corrigé

- **L'installateur ne créait aucun raccourci vers Hublot, seulement vers son
  désinstalleur.** Sa section `[Icons]` ne contenait que l'entrée de désinstallation, et il
  n'y avait aucune section `[Run]`, donc après installation le seul « programme » que le
  système connaissait de Hublot était `unins000.exe`.
  - **C'est l'explication la plus plausible du `Validation-No-Executables`** posé par le
    pipeline de validation de winget sur la PR
    [#430896](https://github.com/microsoft/winget-pkgs/pull/430896) : il énumère les points
    d'entrée après installation et n'en trouvait aucun. Trouvé en comparant avec les deux
    paquets du parc qui passent la validation, dont les installateurs en créent un.
  - Le raccourci lance `hublot start` et pas l'exécutable nu : sans commande, `hublot`
    imprime son aide et rend un code non nul, donc un clic aurait ouvert une console pour
    la refermer aussitôt. `start` est le premier geste documenté, il est idempotent, et il
    ouvre le Chromium visible qui est la raison d'être de l'outil.
  - ⚠️ **Le correctif ne débloque pas la PR à lui seul** : elle référence l'installateur de
    la 0.1.1, qui porte le défaut. Il faut une release qui embarque ce correctif, puis
    mettre le manifest à jour vers cette version.

## [0.1.4] - 2026-09-07

### Corrigé

- **La publication apt est appelée par le workflow de release**, et non plus déclenchée par
  un événement. Le fichier reste séparé, avec ses droits et sa clé SSH dédiée : seul le
  mécanisme d'enchaînement change.
  - ⚠️ **`workflow_run` a été essayé d'abord et ne tire pas sur ce dépôt.** Trois
    tentatives, **zéro run déclenché** : depuis un tag, depuis une branche, et avec le
    déclencheur en place depuis longtemps sur la branche par défaut. Les noms de workflow
    correspondaient au caractère près, le fichier était bien sur `main` (vérifié via
    l'API, pas seulement sur le disque), et le run amont finissait en succès. **La cause
    n'a pas pu être établie de l'extérieur.**
  - Deux hypothèses écartées par l'expérience plutôt que par le raisonnement : un délai
    d'enregistrement du déclencheur, le premier tag ayant été posé 21 secondes après le
    commit qui l'ajoutait ; et l'idée que `workflow_run` ignore les runs issus d'un tag,
    réfutée par un lancement manuel depuis une branche qui n'a pas tiré davantage.
  - `workflow_call` ne repose sur aucun événement à observer : l'appelant nomme l'appelé,
    donc **soit le job existe dans le run, soit il n'existe pas**. C'est vérifiable d'un
    coup d'œil, contrairement à un déclenchement qui échoue en ne produisant rien.
  - `needs: build` remplace l'ancien `if` : un build en échec n'atteint jamais ce job.
  - ⚠️ `secrets: inherit` est obligatoire, un workflow appelé ne reçoit **aucun** secret
    sans cela. L'échec aurait été une clé SSH vide, que le contrôle préalable de l'appelé
    nomme correctement au lieu de laisser `ssh` buter sur une clé illisible.

## [0.1.3] - 2026-09-07

## [0.1.2] - 2026-09-07

### Modifié

- **`publish-apt.yml` est désormais déclenché à la suite du build** (`workflow_run`), tout en
  restant un workflow **séparé** : fichier distinct, droits distincts, et surtout une clé SSH
  dédiée qui n'a rien à voir avec les autres secrets du build.
  - ⚠️ Il était « manuel uniquement », et la conséquence était que **le dépôt apt dérivait en
    silence** : ce paquet y est resté en **0.1.0** pendant que ses releases passaient à 1.0.1
    puis 1.0.2, sans que rien ne le signale. C'est le même motif que winget — **l'unique
    étape manuelle d'une chaîne automatisée est celle qui ne se fait pas.**
  - Le déclenchement manuel ne protégeait d'ailleurs pas de grand-chose : pousser un tag et
    lancer un workflow demandent le **même** droit d'écriture, donc il évitait les
    lancements accidentels et pas les malveillants. La vraie protection reste la clé
    restreinte côté serveur par sa commande forcée, inchangée.
  - Deux garde-fous nécessaires ensemble : `conclusion == 'success'` pour qu'un build en
    échec ne publie rien, et `startsWith(head_branch, 'v')` pour qu'un push de branche ne
    déclenche rien. L'un sans l'autre laisse passer un cas.
  - ⚠️ Piège de `workflow_run` : il ne se déclenche que si le fichier est sur la branche par
    défaut, et son contexte est celui de cette branche **et non du tag**. La version se lit
    donc dans `head_branch` de l'événement, pas dans `github.ref`.

### Modifié

- Le manifeste `latest.json` déclare désormais **`linux_apt`**, qui renvoie vers
  `apt.breizhzion.com`. Le dépôt apt fait autorité et versionne lui-même dans son pool, son
  index `Packages` épinglant déjà les SHA256 : une copie versionnée sur R2 serait une
  seconde source de vérité pour le même fait.

### Corrigé

- ⚠️ **L'étape de publication R2 échouait alors que ses envois réussissaient.** À la
  première release le manifeste n'existe pas encore, donc `aws s3 cp` pour le lire échoue,
  ce qui est normal et traité. Mais **le wrapper pwsh de GitHub Actions termine par
  `exit $LASTEXITCODE`**, et `Set-Content` ne remet pas cette variable à zéro : le 1 d'`aws`
  survivait jusqu'à la fin du script.
  - Le symptôme trompait complètement : les deux envois d'installateur apparaissaient en
    succès dans le journal, juste avant un `exit code 1`, donc l'échec se lisait comme un
    problème d'envoi alors qu'il venait d'une variable rémanente.
  - La version bash du même motif, sur `noisecrypt`, n'a pas ce défaut : son `||` remet le
    code de retour à zéro de lui-même. **Le même code traduit d'un shell à l'autre n'a pas
    le même comportement d'erreur**, et c'est le genre d'écart qu'on ne voit qu'à
    l'exécution.

## [0.1.1] - 2026-09-07

### Ajouté
- **Publication sur `dl.breizhzion.com`** : l'installateur Windows part désormais aussi sur
  le bucket R2 partagé `breizhzion-releases`, sous le préfixe de l'appli, en **nom fixe et
  en copie versionnée immuable**, accompagné d'un `latest.json`.
  - Les trois formes d'URL ne servent pas à la même chose : le nom fixe pour les boutons de
    site et les `curl`, la copie versionnée pour les gestionnaires de paquets qui épinglent
    un SHA256 par version, le `latest.json` pour qu'un site affiche la version courante sans
    redéploiement. Confondre les deux premières est ce qui casse un manifest winget déjà
    accepté, et c'est arrivé pour de vrai (`microsoft/winget-pkgs#399072`).
  - ⚠️ Via l'**API S3** et non `wrangler r2 object`, et ce n'est pas une préférence : les
    permissions R2 **par bucket** ne valent que pour l'API S3, l'API Cloudflare exigeant une
    permission à l'échelle du compte. Ce dépôt étant **public**, un jeton capable d'écrire
    dans les photos de production ou les sauvegardes Portainer n'y a pas sa place. Le jeton
    employé est restreint au seul bucket des releases, et ce refus a été **prouvé** avant
    qu'il soit distribué.
  - Le lire-modifier-écrire de `latest.json` est protégé par le `concurrency` posé juste
    avant, sans lequel une version plus ancienne finissant en dernier écraserait la nouvelle.


### Ajouté
- **`concurrency` posé sur les workflows de release**, `cancel-in-progress: false`.
  - **Préventif, et le commentaire le dit** : aujourd'hui chaque exécution publie sur le tag
    de sa propre version, donc une ancienne qui finirait en dernier n'écrase rien. Le
    garde-fou est posé **avant** la chose qu'il protège, à savoir l'alignement en cours qui
    va ajouter un manifeste et un fichier au nom générique partagés entre versions.
  - Un premier jet de ce commentaire décrivait la panne comme déjà possible ici. C'était
    faux, et corrigé avant commit : un commentaire qui décrit une défaillance inexistante
    finit par se lire comme un état de fait.
  - Le défaut a bien frappé ailleurs : sur `justmakeq` le 2026-09-06, une version partie
    34 minutes avant la suivante a fini 14 minutes après elle et l'a écrasée.


### Corrigé

- **`release-windows.yml` créait un tag git nommé `main`** quand il était lancé à la main.
  Il passait `tag_name: ${{ github.ref_name }}` à `action-gh-release`, ce qui vaut le tag
  sur un push de tag mais vaut **`main`** sur un `workflow_dispatch` depuis la branche par
  défaut. L'action crée alors le tag et y attache la release.
  - Ce n'est pas théorique : ce dépôt porte un tag `main` à côté de `v0.1.0`, et sa release
    courante y est posée. Son installateur est donc servi sous
    `/releases/download/main/...`, une URL **qui n'est pas immuable par version**, ce qui
    interdit la publication sur winget.
  - Le piège est double, et c'est ce qui l'a rendu invisible : le bug ne tire **que** sur le
    chemin manuel, qui existe précisément pour rejouer une release. Il frappe donc au
    moment où on est déjà en train de réparer autre chose, et il passe pour une
    conséquence de la panne qu'on répare.
  - **La bonne réponse était déjà dans ce dépôt** : `release-linux.yml` reconstruit le tag
    depuis la version. Aligné dessus plutôt que d'introduire une troisième façon de nommer
    un tag. Deux workflows du même dépôt qui ne s'accordent pas sur la façon de nommer un
    tag, c'est le signe qu'un des deux a été écrit sans regarder l'autre.
  - Reste à faire à la main, hors du code : supprimer le tag `main` et sa release, puis
    republier proprement sur un tag de version.

### Corrigé

- **Convention de fins de ligne du parc posée dans `.gitattributes`.** Le bloc `run:` d'un
  workflow GitHub Actions est un script shell exécuté sur un runner Linux : un antislash de
  continuation suivi d'un retour chariot **ne continue pas** la ligne, la commande est coupée en
  deux, et le message d'erreur ne parle jamais de fins de ligne.
- Cas réel du 2026-09-07 sur `bzhzion/cabanon` : un `.yml` recommité en CRLF depuis une machine
  Windows (où `core.autocrlf` est actif) a fait échouer le déploiement de l'API sur un
  `usage: ssh`, la destination de la commande ayant disparu avec la continuation.
- LF forcé sur ce qu'exécute Linux (`*.sh`, `*.yml`, `*.yaml`, `Dockerfile`), CRLF sur ce
  qu'exécute Windows (`*.ps1`, `*.bat`, `*.cmd`), et `* text=auto` comme filet général.
  Référence : `admin/.claude/gitattributes-parc`.


### Ajouté

- **Convention changelog du parc posée sur ce dépôt** : ce fichier, les hooks `pre-commit` et
  `pre-push` dans `.githooks/`, et le workflow `changelog-guard.yml` qui rejoue les mêmes
  contrôles en CI au moment du tag. Ce dépôt en était dépourvu alors qu'il est déployé, ce qui
  le laissait hors de la garantie que les autres ont.
