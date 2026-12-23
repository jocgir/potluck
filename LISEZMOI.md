# Potluck : le repas où chacun apporte sa part

*[English version: README.md](README.md)*

https://potluck.descaps.ca, et sa version des Fêtes, https://menu-noel.descaps.ca. L'app parle français, anglais, espagnol, portugais, allemand, italien, chinois, japonais, russe, coréen, hindi et créole haïtien (voir [Langues](#langues)).

N'importe qui peut créer un **groupe** (une famille, des amis, une équipe, des voisins) et y inviter des membres. Un groupe organise des **repas** (un réveillon, une cabane à sucre, un dîner d'équipe), chacun avec son titre, sa date, son lieu et son thème. Rien d'un groupe n'est visible pour un autre groupe : ni ses membres, ni ses repas, ni son historique.

- **Le menu** : le menu du repas, groupé par catégorie, avec les noms pompeux en vedette. On peut révéler les vrais noms, réagir (❤️ J'adore, 🤤 J'ai hâte, 😍 Coup de cœur, 🤔 Pas certain, 🙅 Pas pour moi), imprimer ou passer en **mode télé**. Chaque plat peut avoir un **lien vers sa recette** (📖 Recette, ouvert dans un nouvel onglet) ; le cuisinier l'ajoute ou le corrige aussi sur ses plats des repas passés (✏️ dans « Repas passés »). Les deux n'affichent que le menu stylisé, ajusté au nombre de pages (ou d'écrans) choisi : la taille du texte s'adapte pour que tout entre. À l'impression, on choisit aussi portrait ou paysage (format lettre) ; en mode télé, plusieurs écrans défilent toutes les 20 secondes. L'impression offre aussi des **étiquettes** : une carte par plat (nom pompeux, vrai nom, cuisinier, particularités), 4, 6, 10, 18 ou 24 par page, avec pointillés pour découper, simples ou à plier en chevalet (sauf les 24, trop petites).
- **J'apporte** : proposer un plat (catégorie, vrai nom, nom pompeux, note, particularités comme végé ou sans noix). L'app avertit si ça ressemble à un plat déjà proposé, montre ce qui est déjà dans la catégorie et signale les catégories vides. Le bouton 🎲 *Inspire-moi* propose trois noms pompeux à choisir, qui évoquent le plat sans le nommer (sa forme, ses ingrédients, sa catégorie) selon le thème, sans jamais répéter une idée déjà vue (`shared/fancy.ts`). *Mes classiques* refait en un clic un plat apporté à un autre repas du groupe.
- **Qui apporte quoi** : les plats par personne et la liste de ceux qui n'ont encore rien proposé.
- **Repas passés** : les autres repas du groupe, avec une recherche.
- **Organiser** (organisateurs seulement) : le repas (titre, date, lieu, thème, mot aux invités, verrouillage), un nouveau repas, et **« Gérer le groupe »** (voir plus bas).

Les thèmes : Élégant, Noël, Automne et érable, Été et BBQ, Printemps et Pâques, Halloween, Fête.

La page se met à jour toute seule toutes les 20 secondes.

## Deux adresses, une seule app

`menu-noel.descaps.ca` sert exactement la même app et la même base que `potluck.descaps.ca`, mais avec le thème Noël figé partout : l'écran de connexion, l'accueil, les repas et les courriels portent le nom « Menu de Noël », et le choix du thème est caché. Le thème enregistré d'un repas n'est pas modifié. Ses noms sont traduits comme le reste (« Menu de Noël », « Christmas Menu », « Weihnachtsmenü »…). Pour essayer cet habillage en local, ajoutez `?skin=noel` à l'adresse (`?skin=` pour l'enlever ; l'ancien `?habillage=` fonctionne toujours).

Avec `COOKIE_DOMAIN`, la connexion vaut pour les deux adresses (et pour Pigeon). Une session ouverte sur une seule adresse avant ce partage est reposée pour tout le domaine à la visite suivante (le témoin `pl_dom` note que c'est fait). Et quand Pigeon demande qui est connecté, Potluck cherche la session sur chacune des adresses de `SITES` avant de demander de se connecter.


## Connexion

N'importe qui peut créer un compte, ici ou dans une autre app de descaps.ca (Pigeon, Popote) : le compte est partagé, son code est dans [descaps-common](https://github.com/jocgir/descaps-common) (`descaps-common/accounts`) et ses tables dans la base de cette app. On entre son courriel, puis soit un mot de passe, soit un code à 6 chiffres reçu par courriel (valide 10 minutes). Un nouveau compte peut choisir un mot de passe tout de suite, ou plus tard dans **bouton du compte → Mon compte**. Dès qu'un compte a un mot de passe, il se connecte avec lui sur tous les appareils et aucun code n'est plus offert. Un mot de passe oublié se récupère avec un code reçu par courriel, qui sert seulement à en choisir un nouveau : il ne connecte jamais, et il ferme toutes les sessions ouvertes.

Le formulaire de connexion est celui de descaps-common, le même dans Pigeon et Popote, à la manière de Potluck (`mountSignIn` de `descaps-common/ui/signin`, monté par `src/ui/login.ts`) : l'adresse (la dernière utilisée dans ce navigateur est déjà remplie), puis son mot de passe ou un code, avec l'indice de solidité sous un nouveau mot de passe, « Mot de passe oublié », « Utiliser une autre adresse » et « Renvoyer le code ». Potluck ajoute la note au-dessus (une invitation, la création d'un groupe, une autre app qui attend) et la suite de la connexion (accepter un lien personnel, la page qui l'a demandée, le retour à l'autre app). Son serveur est le `signInApi` de descaps-common, sur les routes de Potluck `/api/auth/start`, `code`, `password`, `reset` et `reset-finish` (`server/login.ts`), avec le témoin de session et les courriels de Potluck. Un changement de langue recharge la page : le formulaire repart de l'adresse, l'adresse gardée.

**Se connecter ne rend jamais membre d'un groupe.** Une personne est membre d'un groupe quand une des adresses **confirmées** de son compte est le courriel d'un membre actif de ce groupe. **Mon compte** liste les adresses : on en ajoute une, elle compte une fois confirmée par le code qu'elle reçoit, et on peut en faire la principale ou la retirer.

**Mon compte** (le bouton rond du compte, dans l'entête → Mon compte) est la page de descaps-common, la même dans Pigeon et Popote, dessinée à la manière de Potluck dans sa fenêtre (`mountAccountPage` de `descaps-common/ui/account`, `src/ui/account.ts`) : les adresses, le mot de passe (avec un indice de solidité), la langue, les images du compte (jusqu'à 6 ; une par défaut, et « l'image utilisée ici » pour Potluck) et « Me déconnecter de tous mes appareils ». Son serveur est l'`accountApi` de descaps-common, monté sur `/api/account` (`server/login.ts`) ; ses textes sont ceux de descaps-common, dans les 12 langues. Choisir une langue dans cette page recharge la page dans cette langue et rouvre la fenêtre.

- **Lien personnel** : dans **Organiser → Membres**, le bouton 🔗 crée le lien d'un membre. Il ne sert qu'au premier accès : la personne qui l'ouvre se connecte ou crée son compte, et l'adresse confirmée qu'elle utilise devient le courriel du membre. Le lien ne fonctionne plus ensuite ; on peut en recréer un au besoin, ce qui annule l'ancien. Les liens faits avant ce changement, sans courriel, gardent leur accès, et l'app demande à ces personnes d'ajouter une adresse.
- **Créer un groupe** demande un compte connecté avec une adresse confirmée (voir [Courriels](#courriels-facultatif--chaque-groupe-a-sa-propre-config-resend)).

L'appareil reste ensuite connecté 6 mois. Pour un autre appareil : **bouton du compte → Mon profil → Connecter un autre appareil** donne un lien valide 15 minutes, **bouton du compte → Mon profil → Déconnecter mes autres appareils** ferme toutes les autres sessions, et **Mon compte → Me déconnecter de tous mes appareils** les ferme toutes, celle-ci comprise. **bouton du compte → Me déconnecter** ferme la session dans toutes les apps de descaps.ca (le `signOut` de descaps-common : la session est effacée, et le témoin retiré pour tout le domaine et pour cet hôte), pour qu'un autre compte puisse se connecter. Le logo (dans l'en-tête, et sur la page de connexion) ouvre les autres apps qui partagent la connexion, pour tout le monde, connecté ou non (le sélecteur d'apps de descaps-common, `descaps-common/ui/apps`, dessiné par `src/ui/nav.ts`) : l'accueil de Potluck (`#/`) d'abord, puis Pigeon, Popote, Pep et Ensemble ; elles s'ouvrent déjà connectées, dans le même onglet.

- Un nouveau mot de passe a au moins 12 caractères, n'est pas bâti sur l'adresse de la personne, le nom d'une app ou un mot courant, et n'est pas un mot de passe connu pour avoir fuité (les règles de descaps-common). Les mots de passe sont hachés avec PBKDF2-SHA-256 (WebCrypto, 100 000 itérations, un sel par compte, le nombre gardé avec l'empreinte), sur un HMAC du mot de passe avec une clé tirée d'`ACCOUNTS_SECRET` (depuis descaps-common 1.5.0 ; les anciennes empreintes sont refaites à la connexion suivante). Les codes sont gardés sous forme de HMAC avec le secret `ACCOUNTS_SECRET`, les jetons de session sous forme d'empreinte SHA-256 : rien n'est gardé en clair.
- Un code accepte 5 essais au plus. Les envois sont limités : 30 secondes entre deux codes, 6 codes par heure par courriel et 15 par heure par adresse IP, et 90 courriels de compte par jour. Un mot de passe accepte 10 essais ratés par 15 minutes par courriel (30 par adresse IP).
- Le jeton de session est dans un témoin `HttpOnly`, `Secure` et `SameSite=Lax`. L'API n'accepte que du JSON, ce qui bloque les formulaires d'autres sites.
- Chaque requête vérifie que la personne est un membre actif du groupe demandé, et que le plat, le repas, la catégorie ou le membre visé appartient bien à ce groupe.
- Retirer quelqu'un d'un groupe lui en retire l'accès. Ses plats passés restent dans l'historique.
- Un membre sans courriel (un enfant, par exemple) ne peut pas se connecter, mais un organisateur peut apporter des plats pour lui.

## Sous-groupes, invités et présences

- **Sous-groupes** (Organiser → Sous-groupes, dans « Gérer le groupe ») : des parties du groupe, chacune avec son nom (« Les Gagnon », « L'équipe de hockey »), par exemple une maisonnée dans une famille recomposée, ou les amis parmi la parenté. Une personne peut faire partie de plusieurs sous-groupes. La base garde ses noms d'origine (`families`, `member_families`), pour que Pigeon et Popote les lisent sans changement.
- **Invités d'un repas** (Organiser → Ce repas → Invités) : tout le groupe (futurs membres compris), certains sous-groupes, ou certaines personnes (on part de la liste en cours et on coche ou décoche). Pour un repas passé, cette liste est celle des présents (Ce repas → Présents, ✏️ pour la modifier, y compris les anciens membres et ceux en mémoire 🕊️) ; « Qui apporte quoi » montre les mêmes personnes. Dès qu'on modifie les sous-groupes ou les membres, la liste des repas passés est figée : un nouveau venu n'apparaît jamais dans les repas d'avant son arrivée. Un membre ne voit que les repas où lui, ou un de ses enfants, est invité ou était présent. Les organisateurs voient tout.
- **Thème** : une liste déroulante ; on ne voit que le thème choisi.
- **Avatars** : dans « Mon profil », chacun choisit une photo (réduite à 128 px dans le navigateur, gardée dans la base) ou un emoji ; les parents le font pour leurs enfants, les organisateurs pour les membres qui ne se connectent pas (Organiser → Membres → Modifier). Un membre dont le compte a une image (**Mon compte → Images** : celle choisie pour Potluck, sinon celle par défaut) l'affiche à la place de la photo ou de l'emoji du membre ; les autres gardent les leurs. Sinon, une initiale en couleur. Affichés à côté des noms (plats, invités, membres, bouton du profil), pas à l'impression.
- **Avis sur les plats** : une légende au-dessus du menu explique les réactions ; dans « Mes plats », le cuisinier voit les avis reçus et un conseil sur la quantité. « 📬 Rappel : venez voir le menu » (Organiser → Ce repas) envoie un courriel invitant à donner son avis, et à répondre ou proposer un plat si ce n'est pas fait.
- **Repas passés** : même verrouillés, chacun peut modifier ses plats (✏️ dans « J'apporte ») pour préciser ce que c'était ; on ne peut ni en ajouter ni en retirer.
- **Repas confidentiel** (case dans Ce repas) : seuls ses invités (et leurs parents), ses organisateurs et ceux du groupe le voient. Sinon, tout le groupe voit le repas, mais seuls les invités peuvent y apporter un plat.
- **Présences** : chaque invité répond Présent / Peut-être / Absent sur le menu ; un parent répond pour ses enfants. L'encadré des allergies ne compte que ceux qui ne sont pas absents.
- **Créer un repas** : tout membre adulte qui se connecte (pas les enfants, qui ont un parent responsable). Son auteur en devient l'organisateur et peut nommer des co-organisateurs (Ce repas → Organisateurs de ce repas). Les organisateurs d'un repas le modifient, choisissent ses invités, gèrent les plats et présences de chacun, l'annoncent ou le suppriment. Les organisateurs du groupe gardent tous les droits.
- **Accueil** : « Mes repas » (à venir, avec ma réponse) au-dessus de « Mes groupes ».
- **Annoncer** : un courriel aux invités qui ont un courriel et n'ont pas répondu « Absent ».
- **Parents responsables** : un membre qui ne se connecte pas (un enfant) peut avoir des parents, qui gèrent ses plats, sa présence et ses allergies.
- **Mêmes groupes dans Pigeon** : les groupes, leurs membres, couples et sous-groupes sont les mêmes dans Pigeon (la pige de cadeaux de descaps.ca), avec les mêmes règles ([descaps-common](https://github.com/jocgir/descaps-common)). On les gère dans l'une ou l'autre app. Un groupe a un **propriétaire** (celui qui l'a créé) : seul lui peut se retirer le rôle d'organisateur, et il ne peut pas être retiré du groupe ni le quitter. Un groupe créé dans Pigeon n'a pas de repas : ses organisateurs créent le premier en l'ouvrant ici.
- **Conjoints** : un organisateur peut lier deux membres (✏️ → Conjoint·e). Chacun gère alors les plats, la présence et les allergies de l'autre, qu'il se connecte ou non, et garde ses propres droits.

## « Gérer le groupe » : l'écran partagé par les apps de descaps.ca

Depuis descaps-common 1.7.0, le nom du groupe, ses membres (ajouter, renommer, courriel, organisateur, actif, en mémoire, retirer), les conjoints, les parents responsables et les sous-groupes se gèrent sur **le même écran dans Potluck, Pigeon et Popote** : le `mountGroupManager` de descaps-common, dessiné à la manière de Potluck dans **Organiser** (colonne de gauche, pour les organisateurs du groupe ; le repas reste à droite). Son serveur est le `manageApi` de descaps-common, monté sur `/api/groups/:gid/manage` (`server/manage.ts`) ; seuls les organisateurs y changent quelque chose. Potluck y ajoute ce qui lui est propre :

- ses sections : inviter par courriel ceux qui ne sont pas encore venus, les **catégories de plats** (glisser ⠿ pour trier) et les **courriels** du groupe (clé Resend) ;
- dans la ligne de chaque membre : son état de connexion, le lien personnel 🔗 et l'invitation ✉️ ;
- dans l'éditeur d'un membre qui ne se connecte pas (un enfant, par exemple) : ses **besoins alimentaires** et son **avatar** ; à l'ajout, « lui envoyer l'invitation par courriel ».

L'ancienne fenêtre de membre et ses routes (renommer le groupe, ajouter, modifier ou retirer un membre en tant qu'organisateur, enregistrer les sous-groupes) ont disparu. `PUT /api/groups/:gid/members/:id` reste pour « Mon profil » : son propre nom, ses besoins alimentaires et son avatar, et ceux d'un conjoint ou d'un enfant dont on est responsable.

## Courriels (facultatif) : chaque groupe a sa propre config Resend

Les courriels d'un groupe (invitations, annonces, rappels) partent par [Resend](https://resend.com), **avec la configuration du groupe** : ainsi, chaque groupe a son propre quota et personne n'est limité par les autres. Les courriels de compte (codes de connexion, confirmations d'adresse, mots de passe oubliés) utilisent plutôt une seule clé pour tout descaps, gardée chiffrée dans la base (voir [Courriels de compte](#courriels-de-compte)).

- **Créer un groupe** (connecté, avec une adresse confirmée) propose deux modes : « Liens personnels » (créé tout de suite, rien à configurer) ou « Courriels avec ma clé Resend » (clé et adresse d'envoi dont le domaine est vérifié chez Resend ; un code de confirmation part avec cette config à l'adresse du créateur, ce qui prouve qu'elle fonctionne). L'adresse confirmée du créateur devient son courriel de membre.
- **Organiser → Courriels** : un organisateur change l'adresse ou la clé. La nouvelle config n'est enregistrée qu'après l'envoi réussi d'un courriel test.
- Les clés sont chiffrées dans la base (AES-GCM, avec le secret `CONFIG_KEY`) et ne sont jamais renvoyées au navigateur.
- **La clé de l'app** (`RESEND_API_KEY`, adresse `MAIL_FROM`) ne sert qu'aux groupes marqués `platform_mail`, c'est-à-dire les nôtres. Pour marquer un de nos groupes :
  ```bash
  scripts/platform-mail.sh <identifiant-du-groupe> on
  ```
  Un tel groupe peut quand même utiliser sa propre clé, qui a priorité.

## L'installer sur un téléphone ou une tablette

Potluck s'installe comme une app, avec son icône, en plein écran, sans magasin d'applications :

- **iPhone, iPad** : ouvrez potluck.descaps.ca dans Safari, touchez Partager (le carré avec une flèche), puis **Sur l'écran d'accueil**. Depuis iOS 16.4, Chrome, Edge et Firefox l'offrent aussi dans leur menu Partager.
- **Android** : ouvrez-la dans Chrome, ouvrez le menu ⋮, puis **Installer l'application** (ou **Ajouter à l'écran d'accueil**). Chrome peut aussi le proposer dans un bandeau.
- **Ordinateur** : Chrome et Edge montrent un bouton d'installation dans la barre d'adresse.

Connectez-vous une fois dans l'app installée. Sur iPhone et iPad, une app installée garde ses propres témoins, à part de Safari : être connecté dans Safari ne suit pas, et chaque app installée de descaps.ca (Potluck, Pigeon, Popote) le demande une fois. Sur Android, elle partage ceux de Chrome. Le code arrive par courriel : iOS l'offre au-dessus du clavier, ou passez à Mail et revenez, l'app reste à l'étape du code. Les liens personnels reçus par courriel s'ouvrent dans le navigateur, pas dans l'app installée (une règle d'iOS) ; ils y fonctionnent comme avant.

Quand une nouvelle version est en ligne, l'app affiche « Une nouvelle version est prête » avec un bouton Recharger : rien ne change sous vos doigts. Hors ligne, elle s'ouvre quand même (la dernière version gardée) et le dit ; les données (repas, plats, invités) ont besoin d'Internet.

Comment ça marche : `scripts/pwa.mjs` contient le nom, les couleurs et le logo ; `public/icons/` les icônes tirées de ce logo (`node node_modules/descaps-common/scripts/pwa-icons.mjs scripts/pwa.mjs public/icons`, avec Chrome ; versionnées, donc le build n'en a pas besoin). `npm run build` écrit dans `dist/` un manifeste par langue (`manifest.<lang>.webmanifest`, la page choisit le sien), la page hors ligne et le service worker (`sw.js`), versionné par le contenu de ce qu'il garde. Ce worker est celui de descaps-common (`descaps-common/pwa/build`, `descaps-common/ui/pwa`) : il ne garde que la coquille de l'app (la page, `app.js`, `style.css`, les morceaux, les icônes, les polices), jamais rien sous `/api`, jamais une requête autre que GET, jamais une réponse qui pourrait porter la session. `npm run dev` sert `public/`, sans worker : pour l'essayer, `npm run build && npx wrangler pages dev dist`.

## Structure

| Fichier | Rôle |
|---|---|
| `public/index.html` | La page (HTML seulement : structure et dialogues) |
| `public/style.css` | Les styles |
| `src/ui/*.ts` | Le code de l'interface (TypeScript), un module par vue (`menu`, `bring`, `who`, `history`, `organize`…) et par outil (`state`, `api`, `dom`, `people`, `audience`…). `main.ts` les charge et démarre l'app. `npm run build:ui` les assemble avec esbuild dans `public/app.js` (un module ES) et `public/chunks/` (un morceau par catalogue, chargé au besoin), des fichiers générés qui ne sont pas dans git |
| `functions/api/[[path]].ts` | Le routeur de l'API (Cloudflare Pages Functions) |
| `server/*.ts` | Le code de l'API, un module par domaine : connexion, groupes, membres, repas, invités, plats, courriels… (TypeScript ; les types des tables sont dans `server/types.ts`) |
| `descaps-common` (dépendance) | Les règles des groupes, partagées avec les autres apps de descaps.ca (Pigeon) : membres, gestionnaires et propriétaire, couples, parents, sous-groupes (`families` dans la base), gel des repas passés, invités d'un repas, leurs messages dans toutes les langues, l'unique moteur de traduction des apps (`descaps-common/i18n`), avec le schéma de la base (`node_modules/descaps-common/schema.sql`). C'est le paquet npm du dépôt [descaps-common](https://github.com/jocgir/descaps-common), fixé à une étiquette de version dans `package.json` ; pour le changer, on modifie ce dépôt, on étiquette une version, puis on change l'étiquette ici |
| `locales/ui/<langue>.json` | Tous les textes de l'interface, un catalogue par langue (ICU MessageFormat) |
| `locales/server/<langue>.json` | Les textes propres au serveur : erreurs de l'API et courriels (les refus des règles partagées, les catégories par défaut et les listes d'invités viennent de descaps-common) |
| `locales/fancy/<langue>.json` | Les mots du générateur de noms pompeux (`shared/fancy.ts`), par langue |
| `server/messages.ts`, `src/ui/i18n.ts` | Chargent les catalogues dans le moteur partagé (`createI18n`) et construisent les courriels |
| `shared/html.ts` | L'échappement HTML, et les messages dont certaines valeurs sont entourées de HTML (`htmlMessage`) |
| `shared/api.ts` | Les types de l'API, partagés par le serveur et l'interface : les réponses (le serveur les produit, l'interface les lit) et les corps des requêtes (l'interface doit en nommer un pour chaque appel qui envoie un corps). tsc vérifie que les deux côtés s'accordent |
| `scripts/organizer-link.sh` | Crée le lien personnel d'un membre et le nomme organisateur (pour prendre en main un groupe importé) |
| `scripts/platform-mail.sh` | Permet ou retire à un groupe l'usage de la clé Resend de l'app |
| `wrangler.toml` | La configuration Cloudflare |

## Essayer en local

```bash
npm install
npm run db:local   # les tables, et le groupe de test (personnes fictives) de test/fixture.sql
npm run dev
```

Une base locale créée avant descaps-common 1.5.0 a aussi besoin de sa migration 0003 (ou effacez `.wrangler/` et relancez `npm run db:local`) :

```bash
npx wrangler d1 execute potluck --local --file node_modules/descaps-common/migrations/0003-account-center.sql
```

Ouvrez ensuite http://localhost:8790. En local (`DEV=1`, `CONFIG_KEY` et `ACCOUNTS_SECRET` dans `.dev.vars` ; ajoutez `BREACH_CHECK=0` pour sauter la vérification des mots de passe ayant fuité, comme les tests), les courriels ne partent pas : le code s'affiche sous le champ (entrez avec `alice@example.test`, organisatrice du groupe de test). Pour créer un groupe en local sans vraie clé, entrez `simulated` comme clé Resend.

`npm run dev` assemble l'interface une fois au démarrage. Pour qu'elle se réassemble à chaque modification de `src/ui/`, lancez aussi `npm run build:ui -- --watch` dans un autre terminal, puis rechargez la page.

## Tests

```bash
npm test
npm run typecheck
npm run lint
```

`npm run lint` vérifie le style du code et les erreurs courantes avec [Biome](https://biomejs.dev) (`biome.json`) ; `npm run format` corrige ce qui peut l'être.

Les tests (`test/api.test.mjs`) lancent l'app sur une base locale jetable, remplie avec le `schema.sql` de descaps-common et des données fictives (`test/fixture.sql`), puis l'utilisent comme un navigateur : invités, présents d'un repas passé, sous-groupes qui ne changent pas le passé, repas confidentiels, organisateurs, comptes partagés (inscription par code ou mot de passe par les routes du formulaire partagé, mot de passe oublié, adresses ajoutées, liens personnels, anciens liens sans courriel, création de groupe), « Mon compte » sur `/api/account` (401 sans session, sa vue, une image servie sans session) et les images de compte des membres (affichées à la place de l'avatar, les autres gardant le leur). Ils roulent aussi sur GitHub à chaque PR.

`test/pwa.test.mjs` vérifie l'app installable : la taille des icônes, un manifeste par langue au build, et le service worker lancé contre un faux réseau : aucune réponse de `/api` (avec un témoin de session, même avec des en-têtes qui permettent le cache, GET ou non, navigation ou non) n'est jamais gardée ni servie par le worker.

`npm run typecheck` vérifie les types TypeScript : l'API (`tsconfig.json`), les tests (`test/tsconfig.json`) et l'interface (`src/ui/tsconfig.json`). La migration vers TypeScript se fait par étapes : voir l'issue #4.

## Mettre en ligne

### Déployer descaps-common 1.7.0 (« Gérer le groupe »)

Aucune migration de la base. La **v1.7.0 de descaps-common doit d'abord être étiquetée** ; ensuite, rafraîchir le verrou (`npm install`, qui inscrit la v1.7.0 dans `package-lock.json`) et déployer (`npm run deploy`). Potluck, Pigeon et Popote peuvent se déployer dans n'importe quel ordre.

### La première fois


C'est déjà fait. Pour référence, voici les étapes de la première fois :

1. `npx wrangler d1 create potluck`, puis copier le `database_id` dans `wrangler.toml`.
2. `npm run db:remote` : crée les tables.
3. `npx wrangler pages project create potluck --production-branch main`
4. Secrets :
   ```bash
   npx wrangler pages secret put CONFIG_KEY --project-name potluck   # chiffre les clés des groupes : ne jamais la changer
   npx wrangler pages secret put PEPPER --project-name potluck
   npx wrangler pages secret put RESEND_API_KEY --project-name potluck   # notre clé, pour nos groupes
   npx wrangler pages secret put ACCOUNTS_SECRET --project-name potluck   # même valeur dans Pigeon et Popote : ne jamais la changer
   ```
5. `npm run deploy` : assemble l'interface (`src/ui/` → `public/app.js`), construit `dist/` (copie de `public/` où `index.html` charge `app.js` et `style.css` avec une empreinte, `?v=…`, pour que chaque déploiement soit vu tout de suite) puis le met en ligne.
6. Domaines personnalisés : **Workers & Pages → potluck → Custom domains** : `potluck.descaps.ca` et `menu-noel.descaps.ca`.
7. `scripts/organizer-link.sh "Alex" <identifiant du groupe>` nomme organisateur le membre « Alex » de ce groupe et affiche son lien personnel (pour reprendre un groupe importé où personne n'a encore de compte). Ensuite, tout se fait dans l'app.

**Pour une mise à jour**, refaites seulement l'étape 5 : `npm run deploy`.

**Changements de la base.** Le `schema.sql` (descaps-common) crée une nouvelle base ; une base existante reçoit ce qu'une nouvelle version de descaps-common ajoute avec ses `migrations/`, à rouler une fois sur la D1 de production **avant** de déployer la version qui en a besoin. descaps-common 1.2.0 ajoute `accounts.lang` :

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/migrations/0001-account-lang.sql
```

descaps-common 1.3.0 ajoute les comptes partagés (mots de passe, adresses confirmées, codes, réglages). La migration ne fait qu'ajouter ; elle compte chaque courriel de compte existant comme confirmé, et aucune session ne se ferme :

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/migrations/0002-shared-accounts.sql
```

descaps-common 1.5.0 (« Mon compte », images de compte, mots de passe poivrés) ajoute `accounts.pw_ver`, `accounts.image_id`, `account_images` et `account_app_images`. La migration ne fait qu'ajouter. Ordre : fusionner descaps-common#8 et poser l'étiquette v1.5.0, lancer la migration, puis déployer Potluck, Pigeon et Popote l'une juste après l'autre (tant que les trois n'ont pas la 1.5.0, un mot de passe choisi ou refait dans l'une est refusé par les autres) :

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/migrations/0003-account-center.sql
```

**Facultatif, une seule fois, et seulement avec l'accord du propriétaire (pas encore lancé) :** après la migration et le déploiement de Potluck, les photos des membres peuvent être copiées dans les images de leurs comptes (chaque photo distincte des membres d'un compte, le plus récemment vu d'abord, 6 au plus ; la plus récente devient celle par défaut ; le relancer n'ajoute rien ; `members.avatar` reste tel quel) :

```bash
npx wrangler d1 execute potluck --remote --file node_modules/descaps-common/scripts/avatars-to-accounts.sql
```

### Courriels de compte

Les codes de connexion, confirmations d'adresse et mots de passe oubliés partent avec une seule clé Resend pour tout descaps, gardée chiffrée (avec `ACCOUNTS_SECRET`) dans la table `descaps_settings`, pour que Pigeon et Popote s'en servent aussi. Pour l'enregistrer ou la changer (une fois, après la migration) :

```bash
ACCOUNTS_SECRET=… RESEND_KEY=re_… MAIL_FROM="descaps <comptes@descaps.ca>" node node_modules/descaps-common/scripts/account-mail.mjs > /tmp/account-mail.sql
npx wrangler d1 execute potluck --remote --file /tmp/account-mail.sql
```

### Notre clé Resend (pour nos groupes)

1. Créez un compte gratuit sur https://resend.com.
2. **Domains → Add domain → `descaps.ca`**, puis ajoutez les enregistrements DNS affichés dans Cloudflare. Resend peut aussi les ajouter lui-même avec son bouton Cloudflare.
3. **API Keys → Create API key** (permission *Sending access*), puis enregistrez-la avec la commande de l'étape 4. Ne la collez nulle part ailleurs.

L'adresse d'envoi de nos groupes est réglée par `MAIL_FROM` dans `wrangler.toml` (`potluck@descaps.ca`). Le nom affiché devient « Menu de Noël » pour les courriels partis de menu-noel.descaps.ca.

Si `CONFIG_KEY` est perdue ou changée, les clés déjà enregistrées par les groupes deviennent illisibles : leurs organisateurs devront les entrer de nouveau dans **Organiser → Courriels**.

## Une seule connexion pour les apps de descaps.ca

Avec `COOKIE_DOMAIN = "descaps.ca"` (dans `wrangler.toml`), le témoin de session vaut pour tout le domaine : [Pigeon](https://github.com/jocgir/pigeon) reconnaît qui est connecté, sans nouvelle connexion. Sur pages.dev et en local, chaque site garde son propre témoin. Les navigateurs qui ont encore l'ancien témoin, propre à potluck.descaps.ca, reçoivent le nouveau à leur prochaine visite. Ils le reçoivent aussi tout de suite en passant par `/api/auth/share?return=…`, l'adresse où Pigeon envoie les gens se connecter.

### Les adresses qui doivent continuer de fonctionner

Pigeon et les liens que les gens ont déjà utilisent les noms français des versions précédentes. Ils restent acceptés à côté des noms anglais :

| Anglais | Toujours accepté |
|---|---|
| `/api/auth/share?return=…&silent=1&tried=…` | `/api/auth/partage?retour=…&silencieux=1&essaye=…` |
| `/api/groups/…/members/invite-all` | `…/members/inviter-tous` |
| `/api/groups/…/events/…/announce` (kind `reminder`) | `…/annoncer` (kind `rappel`) |
| `#/new`, `#/link/…`, `#/device/…`, `#/<groupe>/bring`, `who`, `past`, `organize` | `#/nouveau`, `#/lien/…`, `#/appareil/…`, `apporter`, `qui`, `passes`, `organiser` |
| `?skin=noel` | `?habillage=noel` |

L'adresse de retour reçoit toujours `?pl=0` quand personne n'est connecté. Les tables, les colonnes et les valeurs enregistrées (présences `oui`/`non`/`peut-etre`, clés des thèmes, des régimes et des particularités, le témoin `pl_session`) gardent leurs noms français.

## Langues

L'app parle français (la source : les catalogues s'écrivent d'abord en français), anglais, espagnol, portugais (Brésil), allemand, italien, chinois (simplifié), japonais, russe, coréen, hindi et créole haïtien, grâce à l'unique moteur de traduction de descaps-common (`descaps-common/i18n`) : cette app n'a aucun code de langue à elle. La langue vient du témoin `lang` (le choix de ce navigateur), sinon du compte de la personne connectée (`accounts.lang`), sinon des langues du navigateur, sinon c'est l'anglais (`DEFAULT_LANG`). Le menu des langues (sur la page de connexion et dans l'en-tête, celui de descaps-common : `descaps-common/ui`) présente chaque langue dans sa propre langue avec un petit drapeau, et sous un › les régions où certaines sont offertes (français du Canada ou de France, anglais du Canada, des États-Unis ou du Royaume-Uni, espagnol d'Espagne ou du Mexique, portugais du Brésil ou du Portugal : mêmes textes, dates, nombres et argent de la région) ; il pose le témoin avec `POST /api/lang {"lang":"de"}` (ou `"fr-FR"` : le témoin garde la région, le compte seulement la langue) ; quand quelqu'un est connecté, le choix est aussi gardé sur son compte (`setAccountLang`), pour le suivre sur un autre appareil et dans Pigeon. Sur descaps.ca, le témoin vaut pour tout le domaine, donc Pigeon le partage. La recherche de la session lit la langue du compte avec le compte, sans requête de plus ; `GET /api/me` la renvoie (`lang`), et un navigateur sans témoin passe à cette langue. `<html lang>` suit la locale de la langue. Les erreurs de l'API arrivent sous la forme `{ "error": "<texte dans la langue de la requête>", "code": "<clé>" }` : les programmes lisent `code`. Un courriel à une personne part dans la langue de son compte quand elle en a une (invitations, annonces, rappels, codes de connexion), sinon dans la langue de la requête qui l'envoie, et un nouveau groupe reçoit ses catégories par défaut dans la langue de qui le crée.

### Les catalogues

Aucune phrase ne vit dans le code, seulement une clé et ses valeurs. Les phrases sont des catalogues JSON, un fichier par langue, aux clés plates séparées par des points, en [ICU MessageFormat](https://formatjs.github.io/docs/core-concepts/icu-syntax/) :

- `locales/server/<langue>.json` : les erreurs de l'API (`error.<code>`) et les courriels (`mail.*`) ;
- `locales/ui/<langue>.json` : les pages, y compris les formes des noms pompeux (`fancy.*`) ;
- `locales/fancy/<langue>.json` : les listes de mots du générateur de noms pompeux.

Les valeurs vont entre accolades (`{name}`), les pluriels passent par ICU (`{n, plural, one {# plat} other {# plats}}`), jamais par `n > 1 ?` dans le code. Les dates, les nombres et les listes passent par Intl (`formatDate`, `formatList`). Les catalogues ne contiennent aucun HTML : quand une valeur a besoin de balises (`<b>`), le code la donne à `htmlMessage`, qui échappe le texte autour. Le français est complet et donne leur type aux clés (une clé erronée ne passe pas tsc) ; une clé absente d'une langue retombe sur l'anglais, puis le français.

Le paquet de l'interface ne contient aucun catalogue : chacun est un morceau à part, et la page ne charge que le français, l'anglais et sa propre langue (les mots pompeux, au premier clic sur 🎲).

`npm test` vérifie les catalogues avec `checkCatalogs` de descaps-common : chaque langue a toutes les clés du français, pas plus, de l'ICU valide et les mêmes arguments qu'en français.

### Ajouter une langue

1. L'ajouter à descaps-common (`LANGS`, `LANG_NAMES`, sa locale et ses catalogues), publier une version et changer l'étiquette dans `package.json`.
2. Copier `locales/server/fr.json`, `locales/ui/fr.json` et `locales/fancy/fr.json` en `<langue>.json` et les traduire, en tutoyant.
3. Importer le catalogue serveur dans `server/messages.ts`.
4. `npm test` dit ce qui manque.

## Déploiement automatique

Chaque fusion dans `main` est déployée par GitHub Actions (la tâche `deploy` de `.github/workflows/tests.yml`) une fois les tests réussis. `npm run deploy` fonctionne toujours à la main. Le dépôt a besoin de ces secrets Actions : `CLOUDFLARE_API_TOKEN` (permissions : Cloudflare Pages Edit) et `CLOUDFLARE_ACCOUNT_ID`.
