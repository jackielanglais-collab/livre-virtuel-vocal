# Livre Virtuel Vocal

**Album photo/vidéo interactif feuilletable à commande vocale — conçu local-first et hors-ligne.**

Ce projet transforme un prototype initial de visionneuse média à commande vocale en un véritable **livre virtuel** : un album photo et vidéo feuilletable (simple page et double page), fluide sur ordinateur, tablette et mobile, pilotable au clavier, au tactile et à la voix (`fr-FR`), avec sauvegarde locale dans le navigateur (`IndexedDB`).

---

## État actuel du dépôt

**Phase 0 (`v0.1`) — Socle technique & correctifs critiques : terminée.**

Le dépôt contient :

- **Le socle applicatif modulaire** dans [`src/`](src/) (`types/`, `state/`, `media/`, `voice/`, `ui/`, `styles/`) construit avec **Vite**, **TypeScript strict**, **Tailwind CSS v4 compilé localement** (zéro CDN, zéro Google Fonts externe), **ESLint**, **Prettier** et **Vitest**.
- **Les 8 familles de bugs/défauts** de l'[audit v0](docs/audit-v0.md) corrigées et couvertes par des tests unitaires dans [`tests/unit/`](tests/unit/).
- **Le socle documentaire complet** dans [`docs/`](docs/) (architecture, spécifications fonctionnelles, feuille de route et audit du prototype).
- **Le prototype initial (v0)** archivé à l'identique dans [`prototype/visionneuse_m_dia_vocale.html`](prototype/visionneuse_m_dia_vocale.html).

---

## Démarrage rapide & commandes qualité

Prérequis : **Node.js 22+** et **npm**.

```bash
npm install           # Installer les dépendances de développement
npm run dev           # Lancer le serveur de développement local (Vite)
npm run typecheck     # Vérifier les types TypeScript (mode strict)
npm run lint          # Exécuter ESLint (incluant les règles anti-XSS)
npm run format:check  # Vérifier le formatage Prettier
npm test              # Lancer les tests unitaires Vitest
npm run build         # Compiler et générer le bundle hors-ligne dans dist/
```

---

## Documentation du projet

| Document                                           | Contenu                                                                                                                                                                                          |
| :------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md)       | Principes directeurs, stack cible, arborescence, diagramme d'architecture, modèles TypeScript, gestion mémoire/médias, moteur vocal, sécurité et compatibilité navigateurs.                      |
| [docs/fonctionnalites.md](docs/fonctionnalites.md) | Bilan v0, import et gestion de l'album, feuilletage simple/double page, lecture mixte photo/vidéo, commandes vocales (`fr-FR`), thèmes, raccourcis clavier, accessibilité et persistance locale. |
| [docs/evolutions.md](docs/evolutions.md)           | Feuille de route détaillée (Phases 0 à 3 : socle, MVP feuilletable, multi-albums/édition, narration/voix locale WASM/PWA), jalons et critères de validation.                                     |
| [docs/audit-v0.md](docs/audit-v0.md)               | Audit technique complet du prototype v0 (`prototype/visionneuse_m_dia_vocale.html`) avec références de lignes exactes et checklist de correction cochée pour la Phase 0.                         |

---

## Prochaine étape

**Phase 1 (`v1.0`) — MVP Album Photo/Vidéo Feuilletable** : moteur de feuilletage simple/double page avec swipe tactile, bande de vignettes (filmstrip), commandes vocales de pagination (`page N`, `début`, `fin`, plein écran, muet/son), Drag & Drop / import de dossier, contrôles vidéo avancés et persistance locale `IndexedDB` (voir [docs/evolutions.md](docs/evolutions.md)).

---

## Confidentialité & exécution locale

- Tous les médias sélectionnés restent **exclusivement sur l'appareil de l'utilisateur** (aucun envoi vers un serveur applicatif).
- La reconnaissance vocale basée sur la Web Speech API (`Chrome`/`Edge`) requiert un contexte sécurisé (`https://` ou `http://localhost`) et transite par le service vocal du navigateur ; les navigateurs non compatibles (ex. Firefox) disposent d'un fonctionnement complet au clavier, à la souris et au tactile.
- Une évolution vers une reconnaissance vocale **100 % locale en WebAssembly** est prévue en Phase 3 (voir [docs/evolutions.md](docs/evolutions.md)).
