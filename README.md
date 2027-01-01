# Livre Virtuel Vocal

**Album photo/vidéo interactif feuilletable à commande vocale — conçu local-first et hors-ligne.**

Ce projet transforme un prototype initial de visionneuse média à commande vocale en un véritable **livre virtuel** : un album photo et vidéo feuilletable (simple page et double page), fluide sur ordinateur, tablette et mobile, pilotable au clavier, au tactile et à la voix (`fr-FR`), avec sauvegarde locale dans le navigateur (`IndexedDB`).

---

## État actuel du dépôt

Le dépôt contient actuellement :

- **Le socle documentaire complet** dans [`docs/`](docs/) (architecture, spécifications fonctionnelles, feuille de route et audit du prototype).
- **Le prototype initial (v0)** archivé à l'identique dans [`prototype/visionneuse_m_dia_vocale.html`](prototype/visionneuse_m_dia_vocale.html), servant de référence avant la refonte modulaire.

> L'application cible (Vite + TypeScript + Tailwind CSS compilé) n'est pas encore initialisée : cette étape correspond à la Phase 0 décrite dans la feuille de route.

---

## Documentation du projet

| Document | Contenu |
| :--- | :--- |
| [docs/architecture.md](docs/architecture.md) | Principes directeurs, stack cible, arborescence, diagramme d'architecture, modèles TypeScript, gestion mémoire/médias, moteur vocal, sécurité et compatibilité navigateurs. |
| [docs/fonctionnalites.md](docs/fonctionnalites.md) | Bilan v0, import et gestion de l'album, feuilletage simple/double page, lecture mixte photo/vidéo, commandes vocales (`fr-FR`), thèmes, raccourcis clavier, accessibilité et persistance locale. |
| [docs/evolutions.md](docs/evolutions.md) | Feuille de route détaillée (Phases 0 à 3 : socle, MVP feuilletable, multi-albums/édition, narration/voix locale WASM/PWA), jalons et critères de validation. |
| [docs/audit-v0.md](docs/audit-v0.md) | Audit technique complet du prototype v0 (`prototype/visionneuse_m_dia_vocale.html`) avec références de lignes exactes et checklist de correction. |

---

## Prochaines étapes rapides

1. **Initialiser le socle technique (Phase 0 / v0.1)** : mettre en place Vite, TypeScript en mode strict, Tailwind CSS compilé localement (sans CDN), Vitest, ESLint et Prettier.
2. **Corriger les défauts critiques identifiés dans l'[audit v0](docs/audit-v0.md)** : gestion unifiée vidéo/photo, cycle de vie des `ObjectURL`, parseur vocal strict avec normalisation NFD, machine à états micro sans boucle infinie, layout `h-dvh` et accessibilité clavier/ARIA.
3. **Construire le MVP (Phase 1 / v1.0)** : moteur de feuilletage simple/double page, commandes vocales de pagination, lecture mixte fluide et persistance `IndexedDB` avec reprise automatique.

---

## Confidentialité & exécution locale

- Tous les médias sélectionnés restent **exclusivement sur l'appareil de l'utilisateur** (aucun envoi vers un serveur applicatif).
- La reconnaissance vocale basée sur la Web Speech API (`Chrome`/`Edge`) requiert un contexte sécurisé (`https://` ou `http://localhost`) et transite par le service vocal du navigateur ; les navigateurs non compatibles (ex. Firefox) disposent d'un fonctionnement complet au clavier, à la souris et au tactile.
- Une évolution vers une reconnaissance vocale **100 % locale en WebAssembly** est prévue en Phase 3 (voir [docs/evolutions.md](docs/evolutions.md)).
