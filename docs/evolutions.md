# Feuille de route & évolutions — Livre Virtuel Vocal

Ce document planifie l'évolution du projet depuis le prototype initial [visionneuse_m_dia_vocale.html](../prototype/visionneuse_m_dia_vocale.html) jusqu'à une application complète de livre/album photo-vidéo interactif à commande vocale 100 % locale.

---

## Phase 0 (v0.1) — Stabilisation & Socle technique _(Terminée)_

**Objectif** : poser une base industrielle propre, hors-ligne et sans les bugs critiques identifiés dans l'[audit v0](audit-v0.md).

- **Initialisation du projet** : Vite + TypeScript (`strict: true`) + Tailwind CSS compilé (suppression du Play CDN et de Google Fonts externe) + ESLint + Prettier + Vitest.
- **Découpage modulaire initial** : création de `src/types/`, `src/state/`, `src/media/`, `src/voice/`, `src/ui/` et migration de la logique v0.
- **Correction des 8 familles de bugs/défauts de l'audit v0** :
  1. Orchestration unifiée des sélections mixtes vidéo + photo (fin des timers concurrents).
  2. Validation des nouveaux fichiers **avant** `clearObjectUrls()` et réinitialisation de `fileInput.value`.
  3. Filtrage double MIME + extensions courantes.
  4. Parseur vocal strict (normalisation NFD, limites de mots, fin des faux positifs sur `pose`/`lire`).
  5. Machine à états micro robuste (fin des boucles sur `audio-capture`/`network`, préservation du message `not-allowed`, synchronisation d'état si `start()` échoue).
  6. Cohérence de `STOP` entre photo et vidéo + handlers `error` sur `<img>` et `<video>` + nettoyage `beforeunload`.
  7. Mise en page `h-dvh` sans débordement vertical + retrait du fond multicolore par défaut (respect `prefers-reduced-motion`).
  8. Accessibilité clavier (bouton Chargement focusable) et ARIA (`aria-live`, `aria-pressed`, `aria-label`, retrait de `select-none` global).
- **Tests unitaires de base** : couverture du parseur vocal, du validateur de fichiers et des transitions d'état.

---

## Phase 1 (v1.0) — MVP Album Photo/Vidéo Feuilletable _(Terminée)_

**Objectif** : livrer le premier véritable livre virtuel interactif, fluide et persistant.

- **Moteur de feuilletage** : modes simple page (`single`) et double page livre ouvert (`spread`), animations de tournage de page respectant `prefers-reduced-motion`, clic bords, swipe tactile, bande de vignettes (filmstrip), saut direct `Page X / N`, marque-pages, plein écran.
- **Import enrichi & organisation** : glisser-déposer global, import de dossier (`webkitdirectory`), ajout incrémental, tri naturel français (`photo_2` avant `photo_10`), titre d'album, couverture, légendes simples.
- **Lecture multimédia mixte** : diaporama photo réglable + lecture complète des vidéos avant tournage de page, barre de progression vidéo (_scrubbing_), durée, volume/muet, zoom/pan photo.
- **Commandes vocales de livre (`fr-FR`)** : navigation (_page suivante_, _précédente_, _début_, _fin_, _page N_ en chiffres et lettres), lecture (_lecture_, _pause_, _stop_), affichage/audio (_plein écran_, _double page_, _page simple_, _muet_, _son_). Stratégie anti-auto-déclenchement (auto-pause micro pendant vidéo sonore + option Push-to-Talk).
- **Fenêtre glissante d'`ObjectURL` & miniatures** : performances stables sur les grands albums.
- **Thèmes & raccourcis clavier** : Sombre cinéma (défaut), Papier/Sépia, Clair, Ambiance adaptative optionnelle ; raccourcis clavier complets.
- **Persistance `IndexedDB`** : sauvegarde locale de l'album actif et reprise automatique à la dernière page lue (avec gestion `QuotaExceededError`).
- **Tests E2E Playwright** : import/démo, feuilletage clavier/clic, édition, persistance après rechargement, bibliothèque, export `.zip` et kiosque.

---

## Phase 2 (v1.5) — Bibliothèque Multi-Albums & Édition _(Terminée)_

**Objectif** : permettre de créer, organiser, partager et archiver plusieurs albums riches.

- **Bibliothèque multi-albums** : écran d'étagère virtuelle présentant plusieurs albums avec couvertures, compteurs de pages, date de dernière lecture et recherche par titre.
- **Chapitres & sommaire** : regroupement des pages en sections/chapitres, table des matières interactive et commandes vocales associées (_« chapitre suivant »_, _« sommaire »_).
- **Édition avancée** : réorganisation des pages par glisser-déposer direct dans la grille/filmstrip, rotation rapide des photos, légendes riches (titre, date, lieu, description).
- **Export / Import d'album autonome (`.zip`)** : empaquetage de `manifest.json` + médias (et notes vocales) dans une archive portable sécurisée (anti-path-traversal) pour sauvegarder ou partager un album complet hors-ligne.
- **Ambiance sonore optionnelle** : bruitage discret de page tournée synthétisé localement (Web Audio, désactivable) et piste musicale de fond avec _ducking_ automatique (atténuation du volume) pendant la lecture des vidéos ou de la narration.

---

## Phase 3 (v2.0) — Narration, Voix 100 % Locale & PWA _(Terminée)_

**Objectif** : atteindre l'autonomie totale hors-ligne multi-navigateurs et enrichir la dimension livre vivant.

- **Narration & souvenirs audio** :
  - Synthèse vocale (Web Speech `speechSynthesis` / TTS) pour lire automatiquement les légendes de chaque page.
  - Enregistrement de commentaires vocaux personnels par page (`MediaRecorder`), avec lecture synchronisée et pause auto du micro de commande.
- **Reconnaissance vocale embarquée 100 % locale** :
  - Implémentation dans `src/voice/localSpeechAdapter.ts` d'un pipeline acoustique pur TypeScript **100 % hors-ligne** (détection d'activité vocale VAD + énergies logarithmiques multi-bandes 16 bandes + distance _Dynamic Time Warping_ avec bande de Sakoe-Chiba), permettant d'enrôler ses propres commandes vocales localement sur **Firefox, Safari, Chrome et Edge** sans serveur ni téléchargement d'un modèle binaire de 100 Mo.
  - _Évolution future optionnelle_ : l'architecture modulaire reste prête à accueillir un adaptateur WASM externe (Whisper tiny/base, Vosk ou Sherpa-ONNX) si un vocabulaire ouvert hors-ligne sans enrôlement devient nécessaire.
- **PWA installable & mode kiosque/tablette** :
  - Service Worker Workbox (`vite-plugin-pwa`, precache incluant le worker PDF `.mjs`), manifeste FR, icônes locales et mode kiosque immersif adapté à une tablette de salon ou cadre numérique interactif.
- **Import étendu & métadonnées** :
  - Import de fichiers **PDF** (`pdfjs-dist` chargé dynamiquement, rendu en pages feuilletables).
  - Lecture optionnelle des métadonnées **EXIF** (`exifr`) pour dater et regrouper automatiquement les pages en chapitres chronologiques.
- **Export vidéo** : génération locale (`canvas.captureStream` + `MediaRecorder`) d'une vidéo WebM récapitulative de l'album feuilleté avec transitions.

---

## Récapitulatif des jalons et critères de validation

| Jalon                               | Version |  Statut  | Critères de validation (« Definition of Done »)                                                                                                                                                                                                           |
| :---------------------------------- | :-----: | :------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 0 — Socle & Correctifs**    | `v0.1`  | Terminée | Build Vite hors-ligne sans CDN ; `tsc --noEmit` et ESLint verts ; 100 % des bugs critiques de `docs/audit-v0.md` corrigés ; tests unitaires Vitest du parseur vocal et du validateur au vert.                                                             |
| **Phase 1 — MVP Feuilletable**      | `v1.0`  | Terminée | Feuilletage simple/double page fluide (clic, swipe, clavier, voix) ; lecture mixte photo+vidéo sans désynchronisation ; album persisté et restauré dans `IndexedDB` après rechargement ; suite E2E Playwright verte ; accessibilité clavier/ARIA validée. |
| **Phase 2 — Multi-Albums & Export** | `v1.5`  | Terminée | Gestion CRUD de plusieurs albums ; chapitres + sommaire fonctionnels ; export/import `.zip` vérifié (round-trip et sécurité path traversal) ; _ducking_ audio testé.                                                                                      |
| **Phase 3 — Voix locale & PWA**     | `v2.0`  | Terminée | Moteur vocal local hors-ligne (VAD/DTW) avec enrôlement ; PWA installable (manifest + Service Worker Workbox) ; commentaires vocaux/TTS intégrés sans auto-déclenchement ; import PDF/EXIF et export vidéo WebM intégrés.                                 |
