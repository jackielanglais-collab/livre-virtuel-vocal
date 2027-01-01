# Livre Virtuel Vocal

**Album photo/vidéo interactif feuilletable à commande vocale — conçu local-first et hors-ligne.**

Ce projet transforme un prototype initial de visionneuse média à commande vocale en un véritable **livre virtuel** : un album photo et vidéo feuilletable (simple page et double page), fluide sur ordinateur, tablette et mobile, pilotable au clavier, au tactile et à la voix (`fr-FR`), avec sauvegarde locale dans le navigateur (`IndexedDB`).

---

## État actuel du dépôt

**Version `2.0.0` — Phases 0, 1, 2 et 3 terminées.**

Fonctionnalités disponibles :

- **Livre virtuel feuilletable (Phase 1 / `v1.0`)** : vues simple page et double page (`spread`) avec reliure centrale et animations 3D (`prefers-reduced-motion`), clic bords, swipe tactile, bande de vignettes (filmstrip) filtrable par marque-pages et réorganisable (drag-and-drop + clavier), saut direct `Page X / N`, zoom/pan photo, contrôles vidéo complets (barre de progression, temps, volume/muet), drag-and-drop global, import de dossier (`webkitdirectory`), album démo 5 pages intégré, 4 thèmes (`Sombre cinéma`, `Papier / Sépia`, `Clair`, `Adaptatif`), raccourcis clavier complets, commandes vocales `fr-FR` enrichies (chiffres & nombres en toutes lettres, mot-clé d'éveil, Push-to-Talk) et persistance `IndexedDB` avec reprise automatique.
- **Bibliothèque multi-albums & édition (Phase 2 / `v1.5`)** : gestion CRUD de plusieurs albums avec recherche, chapitres & sommaire, éditeur de page (titre, légende, chapitre, date, lieu, durée, rotation `±90°`, couverture), export/import d'archive autonome `.zip` (sécurisé anti-path-traversal), bruitage de page tournée (Web Audio) et musique de fond avec _ducking_ automatique.
- **Narration, voix locale hors-ligne, PDF/EXIF, vidéo & PWA (Phase 3 / `v2.0`)** : synthèse vocale française (TTS), notes vocales personnelles par page (`MediaRecorder`), reconnaissance vocale **100 % locale hors-ligne** (pipeline VAD + énergies multi-bandes + DTW Sakoe-Chiba avec enrôlement), import PDF (`pdfjs-dist` dynamique + worker local precaché), extraction EXIF (`exifr`) avec regroupement chronologique, export vidéo `.webm` local, mode kiosque/tablette et PWA installable (`vite-plugin-pwa`).
- **Archive v0** : prototype initial conservé à l'identique dans [`prototype/visionneuse_m_dia_vocale.html`](prototype/visionneuse_m_dia_vocale.html).

---

## Démarrage rapide & commandes qualité

Prérequis : **Node.js 22+** et **npm**.

### Lancement en un double-clic sous Windows (sans rien installer à l'avance)

1. Téléchargez **uniquement** le fichier **`Lancer-Livre-Virtuel.bat`** depuis GitHub (par exemple sur votre Bureau ou dans un dossier dédié).
2. Double-cliquez dessus :
   - installe automatiquement **Git** et **Node.js LTS** via `winget` s'ils sont absents ;
   - clone automatiquement la branche `main` au premier lancement (une fenêtre GitHub s'ouvre une seule fois pour vous connecter, le dépôt étant privé), puis la met à jour à chaque lancement via `git pull --ff-only origin main` (avec repli hors-ligne si vous n'avez pas d'Internet) ;
   - n'exécute `npm install` et `npm run build` qu'en cas de première installation ou de mise à jour, puis ouvre automatiquement l'application dans votre navigateur (Chrome ou Edge recommandés pour la commande vocale).

### Commandes manuelles

```bash
npm install           # Installer les dépendances
npm run dev           # Lancer le serveur de développement local (Vite)
npm run typecheck     # Vérifier les types TypeScript (mode strict)
npm run lint          # Exécuter ESLint (incluant les règles anti-XSS)
npm run format:check  # Vérifier le formatage Prettier
npm test              # Lancer les tests unitaires Vitest (15 suites, 54 tests)
npm run build         # Compiler et générer la PWA hors-ligne dans dist/
npm run test:e2e      # Lancer les tests E2E Playwright sur Chrome
```

---

## Documentation du projet

| Document                                           | Contenu                                                                                                                                                                                          |
| :------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md)       | Principes directeurs, stack cible, arborescence, diagramme d'architecture, modèles TypeScript, gestion mémoire/médias, moteur vocal, sécurité et compatibilité navigateurs.                      |
| [docs/fonctionnalites.md](docs/fonctionnalites.md) | Bilan v0, import et gestion de l'album, feuilletage simple/double page, lecture mixte photo/vidéo, commandes vocales (`fr-FR`), thèmes, raccourcis clavier, accessibilité et persistance locale. |
| [docs/evolutions.md](docs/evolutions.md)           | Feuille de route détaillée (Phases 0 à 3 : toutes terminées) et note d'architecture sur le moteur vocal local hors-ligne.                                                                        |
| [docs/audit-v0.md](docs/audit-v0.md)               | Audit technique complet du prototype v0 (`prototype/visionneuse_m_dia_vocale.html`) avec références de lignes exactes et checklist de correction cochée.                                         |

---

## Confidentialité & exécution locale

- Tous les albums, photos, vidéos, notes vocales, gabarits vocaux et réglages restent **exclusivement sur l'appareil de l'utilisateur** (zéro serveur applicatif, zéro CDN, zéro Google Fonts externe).
- La Web Speech API (`Chrome`/`Edge`) requiert un contexte sécurisé (`https://` ou `http://localhost`) et transite par le service vocal du navigateur.
- Le **moteur vocal local hors-ligne** (sélectionnable dans _Réglages → Commande vocale_) fonctionne sans aucun serveur sur Firefox, Safari, Chrome et Edge via enrôlement de gabarits vocaux locaux (`VAD` + `DTW`).
