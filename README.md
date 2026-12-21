# Breign Avatars

Avatar 3D réaliste dans le navigateur (Three.js), connecté à la plateforme
[Breign](https://breign.eu) via le SDK [`@breign/client`](https://www.npmjs.com/package/@breign/client).

La conversation se fait à la voix, sans bouton : l'avatar écoute en continu, détecte quand vous
avez fini de parler, réfléchit (et en a l'air), puis répond de vive voix. Vous pouvez lui couper
la parole à tout moment.

## Démarrage

```bash
npm install        # copie aussi le transcodeur Basis dans public/basis
npm run dev        # http://127.0.0.1:5173
```

Cliquez sur « Se connecter avec Breign » : Breign App vous demande d'autoriser l'avatar, puis
vous ramène sur la page, connecté. Choisissez ensuite l'agent dans les réglages (⚙). Aucune clé
à copier.

### Connexion Breign (OAuth2)

La connexion suit le même chemin que `breign login` (CLI) : OAuth2 code d'autorisation avec
PKCE (S256) et retour sur une adresse loopback (RFC 8252), voir `src/breign/oauth.ts`.

1. `GET /auth/authorize?response_type=code&client_id=…&redirect_uri=http://127.0.0.1:5173/callback&code_challenge=…&state=…&device_name=…`
   redirige vers l'écran de consentement de Breign App ;
2. Breign App renvoie sur `/callback?code=…&state=…` (le `state` est vérifié, le code est aussitôt
   effacé de l'adresse) ;
3. `POST /auth/token` échange le code et le vérificateur PKCE contre une clé API de l'utilisateur,
   nommée « Breign Avatars (navigateur, système) » dans son profil.

« Se déconnecter » révoque cette clé (`DELETE /users/{userId}/api-keys/{keyId}`) et l'oublie.
Le client OAuth est `breign-cli` par défaut (celui de la CLI, déjà connu de la plateforme) ;
pour un écran de consentement au nom de l'avatar, enregistrez un client public dans
l'organisation (`POST /organizations/{id}/oauth-clients`, `type: public`,
`applicationType: native`) et renseignez `VITE_BREIGN_OAUTH_CLIENT_ID`. Le serveur de dev
écoute sur `127.0.0.1` ; ouverte sur `localhost`, la page y bascule d'elle-même avant la
connexion. Une clé API collée à la main reste possible (« Utiliser une clé API à la place »).

### Réglages

| Réglage | Rôle |
| --- | --- |
| URL de l'API | `/breign-api` par défaut : proxy Vite vers `https://api.breign.eu` (évite le CORS en local). |
| Compte Breign | « Se connecter avec Breign » (OAuth2), ou une clé API collée à la main. La clé est envoyée en en-tête `X-API-Key` et stockée dans ce navigateur. |
| Agent | Id de l'agent qui répond. Le bouton « Lister » interroge `GET /agents`. |
| Application | Optionnel : application (avatar) Breign. La conversation passe alors par l'application et sa web socket (voix, images et actions de Breign), et sa transcription est utilisée. Sans elle, l'agent répond par l'API des prompts et la voix du navigateur est utilisée. |
| Instance de l'application | Optionnel : instance de l'app pour cet appareil (une seule socket par instance). Vide : l'instance par défaut. |
| Langue | Langue de la conversation, de la voix et de la transcription. |
| Réponses en réunion | « Dites à voix haute » (par défaut) ou « Texte seulement » : ce que fait l'avatar des réponses de l'agent en mode réunion. Les mots d'activation se règlent sur l'agent, dans Breign. |
| Apparence du bot | « Orbe IA (mascotte) », par défaut au chargement, ou « Humain réaliste » (le modèle 3D, chargé seulement s'il est choisi). L'aperçu change en direct. |
| Couleur de l'orbe | Bleu, orange, vert ou violet. |
| Modèle 3D | URL d'un GLB (voir plus bas), pour l'apparence humaine. |

Les mêmes valeurs peuvent venir de `.env.local` (voir `.env.example`) ou de l'URL :
`?agent=…&app=…&instance=…&lang=fr&model=…&look=human|orb&color=blue|orange|green|violet&meetingVoice=on|off&quality=high|medium|low`. La clé API n'est jamais lue depuis l'URL.

Le bouton « Tester la voix » des réglages fait parler l'avatar sans connexion à Breign.

### Orbe IA

Une sphère holographique de données : nuée de particules, réseau de circuits qui scintille,
anneaux de données en pointillés, éclats de verre en orbite, étincelles et bribes de binaire
autour d'un cœur lumineux. Elle flotte, respire et réagit à la conversation :

| État | Réaction |
| --- | --- |
| Repos | Respiration lente, rotation, et de temps en temps une reconfiguration (gyroscope, cube, nœud) avant de redevenir sphère. |
| Écoute | Se resserre, respire plus vite et vibre au rythme de la voix de l'utilisateur. |
| Réflexion | Anneaux et données s'allument, tourbillon, cœur qui scintille, changements de forme en boucle. |
| Parole | Cœur, surface et étincelles pulsent avec l'énergie de la voix ; les éclats s'écartent. |

Les expressions se traduisent aussi : joie (plus vive, rebond), surprise (sursaut), tristesse
(plus terne, plus lente). Tout est procédural (`src/orb/Orb.ts`), sans fichier à charger.

### Codes d'action : l'agent pilote l'orbe

L'agent peut glisser des codes dans ses réponses pour changer l'émotion, la couleur ou la
forme de l'orbe, ou déclencher un effet précis :

```
[ACTION.EMOTION.AGGRESSIVE] Recule. [ACTION.FX.PULSE] Tout de suite.
[ACTION.SHAPE.TRIANGLE] Trois options. [ACTION.SHAPE.SQUARE] Quatre côtés.
[ACTION.COLOR.HEX:FF3300] [ACTION.FX.BLINK:3] [ACTION.SIZE.LARGE] [ACTION.RESET]
```

Les codes sont retirés des sous-titres et de la voix, et se déclenchent au moment où la voix
arrive à leur place. Émotions (neutre, joie, tristesse, colère, peur, calme, curiosité,
surprise, perplexité, fierté, tendresse), couleurs, formes (sphère, triangle, carré, cœur,
anneaux, nœud), effets (pulsation, clignement, éclair, tremblement, tourbillon, grésillement,
hochement) et taille. La liste complète et les consignes à coller dans le prompt de l'agent
sont dans [docs/codes-action.md](docs/codes-action.md) ; les réglages permettent de tester un
code et de copier ces consignes.

### Avec une application Breign : la web socket

Quand une application (avatar) est choisie dans les réglages, l'avatar suit l'intégration
Breign à deux canaux : la question part par l'API (`POST /apps/{appId}/chats?instanceId=…`), et
la réponse arrive sur la web socket de l'instance
(`wss://api.breign.eu/apps/{appId}/instances/{instanceId}/sockets`) : phrases `SAY` avec leur
audio déjà synthétisé (remises dans l'ordre des `sequence`), `SHOW_IMAGE` (image affichée à
côté de l'avatar), `DO_ACTION` (balises d'action, dont les codes de l'orbe), `SHOW_SUGGESTIONS`,
`INTERRUPT`… Le secret de l'app est lu avec le compte connecté. Une instance par appareil :
réglage « Instance de l'application », `VITE_BREIGN_INSTANCE_ID` ou `?instance=…`. Détails dans
[docs/codes-action.md](docs/codes-action.md).

## Conversation vocale

Un premier geste (« Commencer la conversation ») autorise le micro et le son, puis plus aucun
bouton n'est nécessaire :

- **Voix native (voice-to-voice)** (`conversation/NativeVoice.ts`) : si l'application est en mode
  vocal **Natif** dans Breign (`voiceMode: native`), ou si, sans application, l'agent a une voix
  native, l'avatar ouvre une session `POST /apps/{appId}/voice-sessions` (ou `/agents/{agentId}/voice-sessions`).
  Rien à régler ici, le témoin affiche « voix native ». Le micro part en continu (PCM16) et la voix
  de l'agent revient sur le même WebSocket, sans transcription ni synthèse intermédiaires :
  - Breign détecte les tours ; à `speech.started`, l'avatar se tait et indique ce qui a été entendu ;
  - le lip-sync suit le son joué, les actions (`app.action`) tombent au bon moment de la phrase ;
  - pendant un outil, le témoin dit ce que fait l'agent ; une autorisation s'affiche en carte ;
  - après 2 min sans parole, la session se ferme et **plus aucun audio n'est envoyé** ; elle se
    rouvre, sur la même conversation, dès qu'on reparle. Une coupure réseau la rouvre aussi ;
  - si la voix native est refusée ou indisponible, la conversation retombe sur les modes ci-dessous.

  Le mode réunion et le chat du village ne l'utilisent pas.
- **Détection de la voix** (`conversation/VoiceActivity.ts`) : niveau mesuré par trames de 20 ms
  face à un bruit de fond estimé en continu. La parole démarre après 160 ms de voix, avec 400 ms
  de pré-écoute pour ne pas couper la première syllabe, et le tour se termine après 750 ms de
  silence. Une courte pause au milieu d'une phrase ne coupe donc pas le tour.
- **Interruption** : si vous parlez pendant que l'avatar parle, il se tait aussitôt et vous
  écoute. Pendant qu'il parle, le seuil est relevé (+9 dB, 320 ms) pour que l'écho résiduel ne
  le coupe pas lui-même (l'annulation d'écho du navigateur est activée).
- **Transcription en direct** (avec une application Breign) : dès que la conversation de l'app
  existe (premier message), le micro est streamé vers
  `POST /apps/{appId}/chats/{chatId}/transcription-sessions` (WebSocket, PCM16). Votre phrase
  s'affiche pendant que vous parlez (`transcript.partial`), Breign envoie lui-même le tour à
  l'agent (`avatar.turn`) et la réponse arrive sur la web socket de l'app. Le VAD local ne
  sert plus qu'à n'envoyer l'audio que pendant la parole (ni le silence de la pièce, ni la voix
  de l'avatar) et à détecter les interruptions ; `commit` clôt le tour 300 ms après la fin de
  la parole. Le témoin affiche « transcription en direct ».
- **Sinon** (tout premier message, mode agent sans app, déploiement ou modèle sans flux) :
  chaque phrase est découpée par le VAD, transcrite (`speech-to-text`) puis envoyée. Si vous
  reprenez la parole pendant qu'il réfléchit, la réponse en cours est abandonnée et votre
  nouvelle phrase est ajoutée à la précédente.
- **Attitudes** (`Avatar.setMode`) :
  - écoute : penché vers vous, regard sur vos yeux, sourcils qui réagissent à votre voix, hochement de tête à la fin de votre phrase ;
  - réflexion : regard détourné vers le haut sur le côté, tête inclinée, sourcil froncé, lèvres qui se pincent, clignements plus lents ;
  - parole : regard qui s'échappe brièvement de temps en temps.
- Sous-titres de la conversation et témoin d'état en bas de l'écran. `/` ouvre une saisie au
  clavier, `Échap` coupe l'avatar.

## Mode réunion : companion actif

Le mode réunion s'appuie sur l'**API meetings de Breign** (`POST /agents/{agentId}/meetings`) :
il faut activer le mode réunion sur l'agent et lui configurer un modèle de transcription. Deux
boutons en haut à droite font de l'avatar un participant de la réunion :

- **🎧 réunion en ligne** : le navigateur demande de **partager un onglet** (celui de la
  visioconférence, avec « partager l'audio de l'onglet ») ; la piste vidéo, exigée par Chrome,
  est aussitôt coupée ;
- **🎙️ réunion physique** : le **micro de l'appareil** (PC ou téléphone posé dans la pièce)
  écoute la pièce. Sur téléphone, servez la page en HTTPS (Vercel).

L'audio est streamé en continu vers la session de transcription de la réunion. **Breign fait
le reste** : transcription, réveil de l'agent quand on l'appelle (son nom, chaque mot de son
nom, ses surnoms réglés sur l'agent, « Breign », et sauf réglage contraire « bot » et « agent »,
mauvaises transcriptions courantes comprises), contexte des dernières minutes, notes mises à
jour toutes les quelques minutes, points clés (décisions, actions, risques, questions) et
compte rendu final. L'avatar :

- affiche la **transcription en direct** dans le panneau « Réunion » (texte provisoire, puis
  segments horodatés avec le locuteur quand le modèle le donne) ; les phrases qui ont réveillé
  l'agent sont surlignées, celles qu'il a jugées non adressées sont estompées ;
- **dit les réponses de l'agent** à voix haute (réglage « Réponses en réunion ») : quand l'agent
  a une **app qui lui prête sa voix** (`meetingConfiguration.voiceAppId`, dans les réglages du
  mode réunion de l'agent sur Breign), Breign synthétise lui-même les réponses et les envoie sur
  le WebSocket de la réunion (trames `agent.audio`) ; l'avatar joue cet audio tel quel, avec le
  lip-sync sur le son. Sans cette app (aucune `agent.audio` reçue 2,5 s après la réponse), il
  les synthétise avec la voix de l'application réglée ici. Quelqu'un qui prend vraiment la
  parole (près d'une seconde) le fait taire ;
- en 🎙️, envoie du silence pendant qu'il parle : sa propre voix ne rentre pas dans la
  transcription (sauf si on lui coupe la parole) ;
- montre les **notes et points clés** (section « Notes » du panneau) ;
- envoie ce que vous tapez (`/`) à l'agent de la réunion, comme une interpellation orale.

Un second clic sur 🎧/🎙️ (ou l'arrêt du partage) **met l'écoute en pause** : la réunion
continue côté Breign, et un nouveau clic la reprend (aussi après un rechargement de la page).
**Terminer** clôt la réunion ; le compte rendu final remplace les notes environ une minute
après. Sans audio pendant 15 minutes, Breign termine la réunion de lui-même.

Les segments sont lus par `GET /meetings/{id}/segments?fromSeq=…` toutes les 1,5 s (aucun
canal push n'est documenté pour eux), les notes par `GET /meetings/{id}` toutes les 20 s.

## Architecture

```
src/
  main.ts                  assemblage : scène, avatar, conversation, sous-titres, réglages
  conversation/
    Conversation.ts        tours de parole, interruptions, état de l'avatar
    NativeVoice.ts         voix native (voice-to-voice) : tours, interruptions, actions
    Meeting.ts             mode réunion : capture, API meetings, segments, notes
    VoiceActivity.ts       écoute continue du micro, détection de voix, WAV 16 kHz
  settings.ts              réglages (env → navigateur → URL)
  scene/Stage.ts           rendu : tone mapping AgX, IBL, éclairage 3 points, ombres douces,
                           MSAA, GTAO, bloom léger, finition photo (vignettage, grain)
  avatar/Character.ts      interface commune aux apparences (humain, orbe)
  orb/Orb.ts               orbe IA : particules et shaders, formes, réactions aux états
  orb/moods.ts             humeurs, couleurs, formes et tailles des codes d'action
  actions/vocabulary.ts    vocabulaire des codes d'action (source de docs/codes-action.md)
  actions/parse.ts         repérage et retrait des codes dans le texte, même en streaming
  breign/AppSocket.ts      web socket de l'application : authentification, ping, rejeu
  breign/TranscriptionStream.ts  transcription en flux : ticket, PCM16, partiels, reconnexion
  breign/VoiceSession.ts   session voix native : ticket, audio dans les deux sens, veille, reconnexion
  breign/pcm.ts            PCM16 et rééchantillonnage
  avatar/PcmPlayer.ts      lecture en flux de la voix native, position entendue
  breign/nativeActions.ts  actions natives des messages Breign (image, vidéo, page web)
  conversation/AppReplies.ts  réponses reçues sur la socket : tours, ordre des phrases, médias
  avatar/Avatar.ts         chargement GLB (KTX2, meshopt, Draco), mise en pose, blendshapes,
                           clignements, saccades, respiration, mouvements de tête, expressions
  avatar/materials.ts      matériaux physiques : peau (diffusion sous-cutanée approchée, sheen),
                           cornée (clearcoat), dents, tissus, cheveux (alpha-to-coverage)
  avatar/lipsync.ts        lipsync audio (analyse spectrale) et textuel (graphèmes → visèmes)
  avatar/visemes.ts        visèmes Oculus et leur équivalent ARKit
  avatar/Voice.ts          file de phrases, synthèse Breign ou navigateur
  breign/BreignService.ts  appels Breign via @breign/client
```

### Dialogue avec Breign

Le dialogue reprend le fonctionnement de la CLI `breign chat` :

1. premier message : `POST /agents/{agentId}/prompts?async=true` (`PromptsApi.createPrompt`),
   puis `POST /conversations/{id}/prompts?async=true` pour la suite ;
2. suivi : `GET /conversations/{id}/messages/{messageId}/status` (`getMessageStatus`), dont le
   `content` grandit pendant la génération (`generating`, `toolCalling`… → `completed`,
   `failed` ou `moderated`) ;
3. chaque phrase complète part aussitôt en synthèse vocale : l'avatar commence à parler avant la
   fin de la génération.

Avec une application, la transcription du micro passe en flux (voir « Conversation vocale ») ;
sinon par `convertAppSpeechToText` (ou `convertAgentSpeechToText` sans application), avec un
WAV PCM 16 kHz encodé dans le navigateur.

## Modèle 3D

Le modèle par défaut (`public/models/mpfb.glb`, CC0, voir `public/models/README.md`) est un
personnage MakeHuman avec les 52 blendshapes ARKit et les 15 visèmes Oculus.

N'importe quel GLB exposant ces blendshapes fonctionne : les noms `eyeBlink_L`,
`eyeBlinkLeft` et `Eye_Blink_L` sont reconnus, ainsi que `viseme_aa`, `viseme_PP`… Les os
`Head`, `LeftEye`, `RightEye`, `LeftArm`… sont utilisés s'ils existent. Pour aller plus loin
dans le réalisme, les meilleures sources sont Avaturn (avatar depuis une photo), Character
Creator 4 (profil ARKit) ou un MetaHuman exporté en glTF. Pensez à optimiser le fichier :

```bash
npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify false
```

## Déploiement sur Vercel

Le projet est une application Vite statique, configurée par `vercel.json` :

- `/breign-api/*` est réécrit vers `https://api.breign.eu/*` (même rôle que le proxy de dev, pas de souci de CORS) ;
- les autres chemins (dont `/callback`) servent `index.html` ;
- la web socket des applications ne passe pas par ces réécritures (Vercel ne relaie pas les web sockets) : hors de `localhost`, l'app se connecte directement à `VITE_BREIGN_SOCKET_URL` (par défaut `wss://api.breign.eu`).

Chaque push sur `main` part en production, chaque branche ou PR a son aperçu. Les variables `VITE_*` de `.env.example` se règlent dans les paramètres du projet Vercel (elles sont intégrées au bundle au build : n'y mettez pas de clé API).

« Se connecter avec Breign » se branche sur **n'importe quelle organisation** : dans ⚙ → Compte Breign → Organisation, l'utilisateur saisit le client OAuth de son organisation (client id, secret seulement pour un client confidentiel, `resource` facultatif), gardés dans ce navigateur (localStorage). Le client choisit l'organisation ; changer de client ferme la session ouverte avec l'ancien. Le secret, s'il y en a un, part du navigateur vers le point de jeton (`client_secret_post`, éventuellement via le relais `/breign-api` qui ne le stocke pas) : préférez un client public. Les variables `VITE_BREIGN_OAUTH_*` ne sont plus que des valeurs par défaut (aucun secret en variable : il finirait dans le bundle).

**Lien de partage** : `https://orb.nakasar.xyz/world?apiUrl=…&clientId=…&resource=…` (la page de l'avatar accepte les mêmes paramètres) préremplit l'API visée (`apiUrl`, facultatif : par défaut le relais `/breign-api`) et l'organisation. Ces valeurs sont enregistrées dans le navigateur puis retirées de l'adresse ; une session ouverte avec un autre client ou une autre API est fermée. Le secret et la clé API ne sont jamais lus depuis l'URL. Sur `/world`, l'encadré Organisation permet de changer l'URL de l'API et « Copier le lien de partage » fabrique ce lien. Une API autre que le relais doit accepter le CORS depuis le domaine de l'app.

Le flux utilise, avec un client OAuth d'organisation (saisi dans ⚙ ou `VITE_BREIGN_OAUTH_CLIENT_ID` par défaut, client **public** déclaré dans l'écran Applications de Breign, `redirectUris` = `https://<domaine>/callback`), le fournisseur OAuth 2.1 / OIDC de Breign : `GET {API}/rp/auth/oauth2/authorize` puis `POST {API}/rp/auth/oauth2/token`, avec PKCE, `scope=openid profile email offline_access breign` et `resource={API}` (obligatoire, réglable par `VITE_BREIGN_OAUTH_RESOURCE`, par défaut `https://api.breign.eu`). Le jeton d'accès (1 h) part en `Authorization: Bearer` et se renouvelle avec le `refresh_token` rotatif (30 jours). Sans client d'organisation, l'app retombe sur le flux de bureau de la CLI (`/auth/authorize`, client `breign-cli`), qui n'accepte que les retours loopback : en local seulement. Pour tester le client d'organisation en local, ajoutez `http://127.0.0.1:5173/callback` à ses `redirectUris`.

## Limites connues

- La clé obtenue à la connexion est une clé API complète de l'utilisateur, gardée dans le
  navigateur. Pour un avatar public, passer plutôt par un petit backend ou par les jetons
  d'instance éphémère des applications Breign.
- Le retour de connexion doit être une adresse loopback (`127.0.0.1:<port>`) : l'avatar servi
  depuis un vrai domaine demandera un client OAuth « web » côté Breign.
- Le lipsync audio est une heuristique spectrale ; un lipsync fourni par Breign (visèmes
  horodatés), s'il est exposé, serait plus précis.
- En production, l'API doit autoriser l'origine du site (CORS) ou être servie derrière un proxy.
- Une réponse interrompue reste dans l'historique de la conversation côté Breign (la génération
  n'est pas annulée sur le serveur, seulement ignorée).
- La détection de voix se base sur l'énergie : dans une pièce très bruyante, un modèle de VAD
  neuronal (Silero) serait plus fiable. Les seuils sont réglables dans `DEFAULT_VAD`.
- En mode réunion en ligne, partagez **l'onglet de la visioconférence**, pas l'écran entier :
  avec le son du système, la voix de l'avatar elle-même serait transcrite. Les participants
  distants n'entendent pas l'avatar (il ne rejoint pas l'appel). `getDisplayMedia` exige un
  geste utilisateur et un contexte sécurisé (HTTPS ou localhost).
- Le format de la trame `agent.audio` n'est pas documenté : l'avatar accepte une URL
  (`audio.src`, `src`, `url`) ou de l'audio en base64 (`audio.data`), encodé ou PCM16 brut.
- Les champs de la trame `avatar.turn` ne sont pas documentés : l'avatar lit `messageId` et
  `text` s'ils sont présents, et reste tolérant sinon.

## Le village (`/world`)

Une seconde interface pour discuter avec les agents de son organisation Breign de façon visuelle (ce n’est pas un jeu) : un village en vue isométrique, en pixel art dessiné par programme (aucun fichier image). On se connecte à une organisation (même session et même client OAuth que l’avatar) ; chaque agent devient un personnage qui vaque à ses occupations, dehors (puits, marché, potager, étang…) ou chez lui. Toute la simulation tourne dans le navigateur.

- **Discussion** : on s’approche d’un agent (`E` ou clic) ou on le choisit dans la liste **Agents** (il vient alors vous rejoindre). Le panneau s’ouvre sur votre **conversation principale** avec lui, avec tout son historique (`GET /organizations/{org}/chat/agents/{agent}/conversations`, `isMain`, puis `GET /conversations/{id}`). Les autres fils se choisissent dans la liste, `＋ Fil` en ouvre un nouveau, `★` en fait la conversation principale (`PUT …/chat/agents/{agent}/conversation`). Ouvrir un fil le marque comme lu.
- **Au-dessus des têtes** : ✉ messages non lus, … réponse en cours, ❓ question qui vous attend (`GET /organizations/{org}/chat/overview`, relu toutes les 30 s).
- **Maisons** : chacune a son intérieur, sur une carte à part (bureau, bibliothèque, cheminée, coin café, lit). On entre par la porte (`E`, clic sur la maison ou en poussant contre la porte) et on ressort par le paillasson. Les agents y passent une partie de leur temps.
- **Forge et bibliothèque** : les ressources de l’organisation, au nord de la place. La forge a un établi par outil (`GET /tools?organizationId=…`), la bibliothèque un pupitre par base de connaissance (`GET /organizations/{org}/knowledge-bases`). S’approcher d’un poste (`E` ou clic) ouvre sa fiche, en lecture seule : agents qui s’en servent, connexion et derniers appels MCP d’un outil (`/tools/{id}/connection-status`, `/tools/{id}/mcp/logs`), fichiers d’une base et recherche dedans (`/knowledge-files`, `POST /knowledge-bases/{id}/search`). Cliquer sur un agent de la fiche ouvre la discussion. Les agents vont eux-mêmes aux postes des outils et des bases qu’ils utilisent (liens lus sur la fiche de chaque agent, `GET /agents/{id}`).
- **Mairie, entrepôt, espace de travail** : la mairie a un panneau par automatisation (`GET /organizations/{org}/automations`, historique par `…/automation-runs`). L’entrepôt a une pile de caisses par projet, avec les fichiers produits (`GET /organizations/{org}/artifacts`, téléchargement par `…/download-url`). L’espace de travail a un tableau par projet : compteurs, ce qui vous attend, agents à l’œuvre et tableau des tickets (`/organizations/{org}/projects`, `/agents-at-work`, `/projects/{id}/board`). Les agents y vont aussi selon leurs automatisations, leurs fichiers et leurs projets.
- **Outils en direct** : quand un agent répond (depuis le village ou ailleurs, signalé par l’aperçu des conversations, alors relu toutes les 6 s), on relit le statut de son message (`GET /conversations/{id}/messages/{messageId}/status`) : `toolCall` et `toolsUsed` donnent les outils au fil de l’eau. Chaque nouvel outil est relié à son poste (par le nom de l’outil de la forge, ou par famille : recherche dans une base → bibliothèque, tickets → espace de travail, fichiers → entrepôt, automatisations → mairie) et l’agent va s’en servir. Pas de téléportation : une file par agent, les appels d’un même bâtiment regroupés, 5 s minimum par poste, et au-delà de 45 s de retard seul le plus récent compte. Un outil sans poste donne une simple bulle.
- **Votre maison** : on apparaît devant, au sud de la place. Sa boîte aux lettres est la boîte de réception (`GET /organizations/{org}/inbox`, compteur relu toutes les 30 s) : drapeau levé et ✉ quand quelque chose vous attend, et « Répondre à … » ouvre la discussion avec l’agent qui demande.
- **Dans le chat** : chaque réponse montre les outils appelés l’un après l’autre (en direct, puis le détail depuis `toolResults`, erreurs comprises). Quand le tour de l’agent s’arrête sur une question (`ask_user` : options avec description, « Autre » en texte libre, Envoyer ou Passer) ou une demande d’autorisation (outil MCP, accès réseau, commande : autoriser une fois, toujours pour cet agent, ou refuser), une carte s’affiche et la réponse part par `POST /conversations/{id}/messages/{messageId}/tool-calls/{callId}` ; la réponse de l’agent reprend ensuite. Un tour resté en attente se retrouve en rouvrant le fil. Les questions posées depuis une tâche (`Human_ask`, `GET /organizations/{org}/chat/human-requests`) s’affichent au bas du fil de l’agent, avec réponse ou refus (`POST /human-requests/{callId}/answer`). L’historique relit les réponses déjà données et les autorisations accordées. L’agent qui attend porte un ❓.
- **Aménager** (🔨 dans la barre du haut) : on prend un bâtiment d’un clic et on le pose ailleurs (vert : possible ; il faut de l’herbe libre, ni route, ni eau, ni potager, et une porte qu’un chemin peut rejoindre, le chemin se trace tout seul). `R` tourne la porte d’une maison d’agent (les salles et votre maison gardent la leur). Pour une maison, on coche ses habitants : un agent coché quitte son ancienne maison. La vue se déplace aux flèches ou en faisant glisser. L’aménagement est gardé dans le navigateur (`localStorage`, clé `breign-world:arrangement`, à côté du skin), le même pour les deux skins ; « Village d’origine » remet tout par défaut.
- `ZQSD` / `WASD` / flèches pour marcher, clic ou toucher pour aller quelque part, molette pour le zoom.
- `?demo=1` : visite sans compte, avec des agents fictifs ; `?time=day|dusk|night` force l’heure (sinon l’heure locale).
- Code : `src/world/` (cartes `map.ts`, aménagement `arrange.ts`, sprites `sprites.ts`, rendu et tri isométrique `render.ts`, agents `entities.ts`, discussion `chat.ts` et ses cartes `interactions.ts`, ressources `resources.ts` et `respanel.ts`).
