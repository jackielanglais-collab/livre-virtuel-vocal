# Architecture technique — Livre Virtuel Vocal

Ce document décrit l'architecture cible du projet **Livre Virtuel Vocal** (album photo/vidéo interactif feuilletable à commande vocale), conçue pour remplacer le prototype monolithique [visionneuse_m_dia_vocale.html](../prototype/visionneuse_m_dia_vocale.html).

---

## 1. Principes directeurs

1. **Local-first & 100 % hors-ligne** : l'application fonctionne sans serveur applicatif et sans dépendance CDN à l'exécution (suppression du script Tailwind Play CDN et des polices Google Fonts distantes). Les polices sont soit embarquées localement, soit issues de la pile système.
2. **Séparation modulaire stricte** : découpage en domaines métier indépendants (`state/`, `book/`, `media/`, `voice/`, `storage/`, `ui/`) avec typage TypeScript strict afin de tester la logique sans dépendre du DOM.
3. **Hygiène XSS stricte (zéro `innerHTML`)** : toute donnée dynamique (noms de fichiers, légendes, transcriptions vocales, messages d'état) est injectée exclusivement via `textContent` ou des API DOM sécurisées (`createElement`, `setAttribute` contrôlé).
4. **Accessibilité native & sobriété visuelle** : navigation complète au clavier, attributs ARIA (`aria-live`, `aria-pressed`, `aria-label`, gestion du focus), contrastes WCAG AA et respect systématique de `prefers-reduced-motion`.
5. **Dégradation gracieuse** : le cœur de l'album feuilletable reste 100 % utilisable même si le navigateur ne supporte pas la reconnaissance vocale, si le micro est refusé ou si la connexion réseau est coupée.

---

## 2. Stack technique cible

| Couche                      | Technologie choisie                           | Justification                                                                                                                 |
| :-------------------------- | :-------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| **Build & serveur dev**     | Vite                                          | Démarrage rapide, bundling ESM optimisé, support natif TypeScript et assets locaux.                                           |
| **Langage**                 | TypeScript (`strict: true`)                   | Contrats explicites pour les états de lecture, commandes vocales et modèles d'album.                                          |
| **Styles**                  | Tailwind CSS (compilé au build)               | Remplace Tailwind Play CDN ; CSS purgé, versionné, fonctionnel hors-ligne.                                                    |
| **Tests unitaires**         | Vitest                                        | Tests rapides du parseur vocal, du tri naturel, du store et du gestionnaire d'`ObjectURL`.                                    |
| **Tests E2E**               | Playwright                                    | Validation du feuilletage, de l'import mixte photo/vidéo, du clavier et de la responsivité.                                   |
| **Qualité de code**         | ESLint + Prettier                             | Cohérence de style, détection statique des bugs et des usages DOM non sûrs.                                                   |
| **Persistance locale**      | IndexedDB (via `idb`)                         | Stockage asynchrone des métadonnées, miniatures, blobs médias et marque-pages.                                                |
| **Distribution hors-ligne** | PWA (Service Worker + `manifest.webmanifest`) | Mise en cache complète des assets statiques, installable sur tablette/desktop, compatible HTTPS requis par la Web Speech API. |

---

## 3. Arborescence cible du dépôt

```text
livre-virtuel-vocal/
├── docs/                          # Documentation projet (architecture, specs, roadmap, audit)
│   ├── architecture.md
│   ├── fonctionnalites.md
│   ├── evolutions.md
│   └── audit-v0.md
├── prototype/                     # Archive figée du prototype initial (référence)
│   └── visionneuse_m_dia_vocale.html
├── public/                        # Icônes PWA, manifest.webmanifest, polices locales si besoin
├── src/
│   ├── main.ts                    # Point d'entrée et assemblage des modules
│   ├── types/                     # Types partagés (Album, Page, MediaAsset, PlaybackState, VoiceCommand)
│   ├── state/                     # BookStore (machine à états), actions et abonnement réactif
│   ├── book/                      # Moteur de pagination, spreads double-page, tri naturel, BookRenderer
│   ├── media/                     # MediaController unifié, cache glissant d'ObjectURL, miniatures
│   ├── voice/                     # Adapters micro, normalisation NFD, IntentParser, machine à états micro
│   ├── storage/                   # Couche IndexedDB (albums, blobs, miniatures, progression)
│   └── ui/                        # Contrôles, barre de vignettes, thèmes, toasts ARIA, raccourcis clavier
├── tests/
│   ├── unit/                      # Tests Vitest (voice, state, book, media)
│   └── e2e/                       # Scénarios Playwright
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

---

## 4. Diagramme d'architecture

```mermaid
flowchart LR
    subgraph Inputs["Entrées utilisateur"]
        KB["Clavier"]
        TOUCH["Tactile (Swipe)"]
        MOUSE["Souris / Drag and Drop"]
        VOICE["Voix (fr-FR)"]
    end

    subgraph VoicePipeline["Module voice/"]
        ADAPTER["SpeechAdapter (Web Speech / WASM futur)"]
        NORM["Normalisation NFD"]
        PARSER["IntentParser (limites de mots)"]
    end

    DISPATCH["CommandDispatcher"]
    STORE["BookStore (Machine à états)"]

    subgraph Outputs["Rendu et persistance"]
        BOOK["BookRenderer (Simple / Double page)"]
        MEDIA["MediaController (Photo et Vidéo unifiés + ObjectURL)"]
        DB["IndexedDBStorage (Albums, miniatures, marque-pages)"]
        UI["UI Accessible (Contrôles, vignettes, toast ARIA)"]
    end

    KB --> DISPATCH
    TOUCH --> DISPATCH
    MOUSE --> DISPATCH
    VOICE --> ADAPTER --> NORM --> PARSER --> DISPATCH

    DISPATCH --> STORE
    STORE --> BOOK
    STORE --> MEDIA
    STORE --> DB
    STORE --> UI
    MEDIA -->|"Événements ended / error / timeupdate"| STORE
    BOOK -->|"Demande préchargement"| MEDIA
```

---

## 5. Modèles de données TypeScript

Les contrats centraux vivent dans `src/types/` et structurent l'ensemble des échanges entre `BookStore`, `MediaController`, `voice/` et `IndexedDBStorage`.

```ts
export type MediaKind = 'image' | 'video';

export type LayoutMode = 'single' | 'spread';

export type ThemeId = 'cinema-dark' | 'paper-sepia' | 'light' | 'adaptive';

export type PlaybackMode = 'manual' | 'slideshow';

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'stopped' | 'error';

export type MicStatus =
  'unsupported' | 'off' | 'starting' | 'listening' | 'paused-for-video' | 'error-fatal';

export interface MediaAsset {
  id: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  sizeBytes: number;
  lastModified: number;
  /** Dimensions connues après décodage */
  width?: number;
  height?: number;
  /** Durée en secondes pour les vidéos */
  durationSec?: number;
  /** Référence vers le blob persisté dans IndexedDB (ou File en session) */
  blobKey: string;
  /** Miniature redimensionnée stockée séparément pour le filmstrip */
  thumbnailKey?: string;
}

export interface Page {
  id: string;
  /** Ordre d'affichage (tri naturel à l'import, puis réorganisable) */
  order: number;
  asset: MediaAsset;
  caption?: string;
  isBookmarked: boolean;
  /** Durée d'affichage personnalisée en mode diaporama (photo uniquement) */
  slideDurationMs?: number;
}

export interface Album {
  id: string;
  title: string;
  coverPageId?: string;
  pages: Page[];
  lastReadPageIndex: number;
  defaultSlideDurationMs: number;
  createdAt: number;
  updatedAt: number;
}

export interface PlaybackState {
  status: PlaybackStatus;
  mode: PlaybackMode;
  currentPageIndex: number;
  isMuted: boolean;
  volume: number;
  currentTimeSec: number;
  durationSec: number;
  errorMessage?: string;
}

export type VoiceCommand =
  | { type: 'NEXT_PAGE' }
  | { type: 'PREV_PAGE' }
  | { type: 'FIRST_PAGE' }
  | { type: 'LAST_PAGE' }
  | { type: 'GO_TO_PAGE'; pageNumber: number }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STOP' }
  | { type: 'ENTER_FULLSCREEN' }
  | { type: 'EXIT_FULLSCREEN' }
  | { type: 'SET_LAYOUT'; mode: LayoutMode }
  | { type: 'MUTE' }
  | { type: 'UNMUTE' };
```

> **Note de sécurité fonctionnelle** : `VoiceCommand` n'inclut volontairement **aucune** commande d'import, de modification ou de suppression de fichiers. Ces actions restent strictement manuelles.

---

## 6. Architecture du moteur de feuilletage et média

### 6.1 Orchestration unifiée des sélections mixtes (photo + vidéo)

Dans le prototype v0, le diaporama d'images utilisait un `setInterval` indépendant du lecteur `<video>`, ce qui provoquait des sauts de vidéo en cours de lecture et des timers fantômes.

Dans l'architecture cible, **`MediaController`** est l'unique orchestrateur de la progression temporelle :

- **Si la page active est une photo** en mode `slideshow` : un `setTimeout` unique (non un `setInterval`) est armé pour la durée de la page (`slideDurationMs ?? defaultSlideDurationMs`). À l'expiration, il émet l'action `NEXT_PAGE`.
- **Si la page active est une vidéo** : aucun minuteur de diaporama n'est armé. La vidéo est lue jusqu'à son événement `ended`, qui déclenche `NEXT_PAGE` (si le mode `slideshow` est actif) ou passe en état terminé.
- **À tout changement de page, `PAUSE` ou `STOP`** : un appel systématique à `cancelPendingAdvance()` nettoie tout minuteur et suspend la vidéo précédente. En vue double page (`spread`), si deux pages sont affichées simultanément, la lecture vidéo suit une file ordonnée (page de gauche puis page de droite) afin d'éviter deux flux audio concurrents.
- **Transition de `STOP`** : comportement cohérent sur tous types d'albums (arrêt de la lecture, remise à zéro de la vidéo active et retour configurable à la page 0 ou maintien en début de page).

### 6.2 Fenêtre glissante d'`ObjectURL`

Pour éviter de saturer la mémoire vive sur des albums de plusieurs centaines de photos haute résolution ou de vidéos lourdes :

- `ObjectUrlPool` maintient uniquement les URLs `blob:` pour une fenêtre glissante **`[currentPageIndex - 1, currentPageIndex + 1]`** (élargie à `[-1, +2]` en vue double page pour couvrir la spread voisine).
- À chaque déplacement, toute URL sortie de la fenêtre est immédiatement libérée via `URL.revokeObjectURL`.
- Lors d'un nouvel import, les nouveaux fichiers sont validés **avant** de toucher aux médias actifs ou de révoquer les anciennes URLs : une sélection invalide laisse l'album courant intact.
- L'élément `<input type="file">` a sa valeur réinitialisée (`input.value = ''`) après traitement pour autoriser la ré-importation d'un même fichier.

### 6.3 Miniatures asynchrones et résilience

- Les miniatures pour la bande de vignettes (filmstrip) sont générées de façon asynchrone et basse priorité (canvas `OffscreenCanvas` ou `<canvas>` hors-DOM, capture d'une frame pour les vidéos) puis stockées dans `IndexedDB`, afin que la barre de navigation n'alloue jamais les blobs plein format.
- Les éléments `<img>` et `<video>` exposent des handlers `error` explicites : si un codec est non supporté ou un fichier corrompu, `MediaController` affiche un état visuel d'erreur clair dans la page (au lieu d'un écran noir silencieux) tout en permettant de feuilleter les pages voisines.
- Le cycle de vie écoute `beforeunload` (révocation complète des URLs, arrêt micro, annulation des timers) et `visibilitychange` (Page Visibility API : suspension optionnelle du diaporama et des effets d'ambiance lorsque l'onglet est masqué).

---

## 7. Architecture du moteur vocal (`voice/`)

### 7.1 Pipeline de traitement

1. **Capture (`SpeechAdapter`)** : interface abstraite (`start()`, `stop()`, `onResult`, `onError`, `onStateChange`) découplant la logique métier de l'implémentation concrète (`WebSpeechAdapter` en v1.0).
2. **Normalisation (`normalizeTranscript`)** :
   - Conversion en minuscules.
   - Décomposition Unicode `NFD` et suppression des diacritiques (`[\u0300-\u036f]`).
   - Remplacement de la ponctuation par des espaces et réduction des espaces multiples.
   - Exemple : `« Page  précédente ! »` → `"page precedente"`.
3. **Analyse d'intention (`IntentParser`)** :
   - Matching par expressions régulières avec **limites de mots** (adaptées aux chaînes ASCII normalisées : `(?:^|\s)...(?=\s|$)` ou `\b`) afin d'éliminer les faux positifs du prototype v0 (_« propose »_ ne déclenche plus `PAUSE`, _« délire »_ ne déclenche plus `PLAY`).
   - Priorisation des commandes spécifiques sur les commandes génériques (ex. `"quitter plein ecran"` évalué avant `"plein ecran"`, `"page suivante"` évalué avant `"page N"`).
   - Extraction des numéros de page en chiffres (`"page 12"`, `"va a la page 3"`) et en toutes lettres en français (`"page un"`, `"page deux"`, ..., `"page vingt"`, `"page trente-cinq"`, `"premiere page"`, `"derniere page"`).
   - Seuil de confiance minimal paramétrable (lorsque `SpeechRecognitionAlternative.confidence` est renseigné et non nul).

### 7.2 Machine à états du microphone (sans boucle infinie)

```text
unsupported  (API absente : bouton désactivé + info utilisateur)
off ──(clic activer)──► starting ──(onstart)──► listening
  ▲                                               │   │
  │                                (vidéo sonore) │   │ (clic couper)
  │                                               ▼   ▼
  │                                       paused-for-video   off
  │
  └──(erreur fatale : not-allowed, service-not-allowed,
      audio-capture, network persistant)──► error-fatal (aucun redémarrage auto)
```

Règles clés :

- **Distinguer erreurs temporaires et fatales** : `no-speech` est ignoré silencieusement ; les erreurs `not-allowed`, `service-not-allowed` et `audio-capture` passent immédiatement en `error-fatal` sans relancer `start()`. Les erreurs `network` appliquent un backoff limité (max 2 tentatives) avant passage en `error-fatal`.
- **Préserver le message d'erreur** : un drapeau d'état empêche le handler `onend` d'écraser le message diagnostic affiché par `onerror` par un générique _« Microphone désactivé »_.
- **Synchronisation stricte** : si `rec.start()` lève une exception dans la reprise automatique, l'état repasse immédiatement à `off` (ou `error-fatal`) pour ne jamais laisser le voyant `Micro ON` désynchronisé.

### 7.3 Protection contre l'auto-déclenchement par les vidéos

Trois stratégies complémentaires (configurables par l'utilisateur) empêchent la bande-son d'une vidéo de déclencher `Pause` ou `Stop` :

1. **Auto-pause du micro pendant la lecture vidéo sonore** (activée par défaut) : dès qu'une vidéo non muette joue, le micro bascule en `paused-for-video` et reprend automatiquement à la pause ou à la fin de la vidéo.
2. **Mode Push-to-Talk (maintien d'une touche ou bouton)** : alternatif au mode écoute continue, par exemple en maintenant la touche `V`.
3. **Mot-clé d'éveil optionnel** (ex. _« livre … »_) : filtre les commandes en mode mains libres bruyant (ex. _« livre page suivante »_).

### 7.4 Évolution prête pour la voix 100 % locale (WASM)

L'interface `SpeechAdapter` permet d'ajouter ultérieurement un adaptateur local hors-ligne (`WasmSpeechAdapter` basé sur Whisper tiny/base, Vosk ou Sherpa-ONNX via Web Worker + AudioWorklet) sans modifier `IntentParser`, `CommandDispatcher` ni `BookStore`.

---

## 8. Sécurité, confidentialité et compatibilité navigateurs

### 8.1 Sécurité applicative

- **Content Security Policy (CSP)** stricte en production :
  - `default-src 'self'`
  - `script-src 'self'` (plus de CDN externe)
  - `style-src 'self'` (Tailwind compilé)
  - `img-src 'self' blob: data:`
  - `media-src 'self' blob:`
  - `connect-src 'self'`
  - `object-src 'none'`, `base-uri 'self'`
- **Validation des fichiers importés** : double vérification par type MIME (`image/*`, `video/*`) **et** liste blanche d'extensions usuelles (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`, `.gif`, `.bmp`, `.mp4`, `.webm`, `.mov`, `.ogv`, `.m4v`), pour ne pas rejeter à tort des fichiers dont le type MIME OS est vide.
- **Zéro injection HTML** : aucune utilisation de `innerHTML`, `outerHTML` ou `insertAdjacentHTML` avec des données issues des fichiers ou du micro.

### 8.2 Confidentialité

- Les photos, vidéos, miniatures, légendes et marque-pages ne quittent **jamais** l'appareil de l'utilisateur.
- Aucun traceur analytique ni requête réseau tiers (fin du chargement Google Fonts).
- Une notice claire indique à l'utilisateur, lors de la première activation du micro avec `WebSpeechAdapter`, que la capture audio est traitée par le service de reconnaissance vocale du navigateur (Chrome/Edge) et nécessite une connexion réseau.

### 8.3 Matrice de compatibilité navigateurs (cible v1.0)

| Navigateur                                | Feuilletage & Médias | Persistence IndexedDB | Web Speech API (`fr-FR`)                                                                  |
| :---------------------------------------- | :------------------: | :-------------------: | :---------------------------------------------------------------------------------------- |
| **Chrome / Chromium (desktop & Android)** |       Complet        |        Complet        | Supporté (`https://` ou `localhost`, en ligne)                                            |
| **Edge (desktop)**                        |       Complet        |        Complet        | Supporté (`https://` ou `localhost`, en ligne)                                            |
| **Safari (macOS / iOS)**                  |       Complet        |        Complet        | Partiel / instable en `continuous = true` → mode coup par coup ou désactivation gracieuse |
| **Firefox (desktop & Android)**           |       Complet        |        Complet        | Non supporté nativement → dégradation gracieuse 100 % clavier/tactile/souris              |

> **Contrainte `file://`** : l'ouverture directe en `file://` ne permet pas de mémoriser l'autorisation microphone ni d'exécuter un Service Worker. L'application est prévue pour être servie via `http://localhost` (en local) ou `https://` (en hébergement statique/PWA).
