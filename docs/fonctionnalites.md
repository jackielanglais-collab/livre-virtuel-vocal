# Spécifications fonctionnelles — Livre Virtuel Vocal

Ce document définit les fonctionnalités du projet **Livre Virtuel Vocal** (album photo/vidéo interactif feuilletable à commande vocale), depuis le bilan du prototype initial (v0) jusqu'au périmètre cible v1.0.

---

## 1. Bilan du prototype v0

Le prototype initial est archivé dans [visionneuse_m_dia_vocale.html](../prototype/visionneuse_m_dia_vocale.html). Le tableau ci-dessous résume l'écart entre l'existant et le produit cible.

| Domaine            | Existant dans la v0                                                     | Limites / écarts par rapport au livre virtuel                                                                                                     |
| :----------------- | :---------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Import**         | `<input type="file" multiple accept="video/*,image/*">`                 | Pas de Drag & Drop, pas d'import de dossier, pas de tri naturel, perte des médias actifs si nouvelle sélection invalide, inaccessible au clavier. |
| **Navigation**     | Aucune (défilement automatique uniquement en diaporama ou fin de vidéo) | Pas de page suivante/précédente, pas de swipe, pas de double page, pas de vignettes, pas de saut à une page, pas de marque-page.                  |
| **Lecture média**  | `Lecture`, `Pause`, `Stop` sur photo ou vidéo                           | Sélection mixte vidéo+photo cassée, pas de barre de progression/volume vidéo, pas de zoom photo, pas de gestion `onerror`.                        |
| **Voix (`fr-FR`)** | 3 intentions (`Lecture`, `Pause`, `Stop`)                               | Faux positifs (`.includes()`), aucune commande de pagination, boucle infinie sur certaines erreurs, auto-déclenchement par le son vidéo.          |
| **Habillage & UX** | Fond coloré aléatoire toutes les 4 s, fenêtre `80vw × 80vh`             | Débordement vertical sur petits écrans, fond clignotant par défaut peu adapté à la lecture, contrastes non garantis, manque d'attributs ARIA.     |
| **Persistance**    | Aucune (état en mémoire uniquement)                                     | Tout est perdu au rafraîchissement de la page.                                                                                                    |

---

## 2. Gestion de l'album photo/vidéo

### 2.1 Import des médias (strictement manuel)

- **Sélection multi-fichiers** : bouton **Charger des médias** accessible au clavier (focus visible, déclenchable via `Entrée`/`Espace`).
- **Import de dossier** : bouton dédié s'appuyant sur `webkitdirectory` pour importer d'un coup un album entier structuré en local.
- **Glisser-déposer (Drag & Drop)** : zone de dépôt couvrant toute la fenêtre de lecture avec retour visuel clair.
- **Ajout incrémental** : possibilité d'ajouter de nouvelles photos/vidéos à l'album en cours (sans écraser les pages existantes) ou de créer/remplacer l'album.
- **Filtrage robuste** : acceptation par type MIME (`image/*`, `video/*`) **et** par extension usuelle (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`, `.gif`, `.bmp`, `.mp4`, `.webm`, `.mov`, `.ogv`, `.m4v`), afin de conserver les fichiers valides même lorsque l'OS ne fournit pas de MIME.
- **Protection de l'album actif** : si la nouvelle sélection ne contient aucun média valide, un message explicite est affiché et l'album en cours reste intact.

### 2.2 Organisation & métadonnées de l'album

- **Tri naturel automatique à l'import** : utilisation de `Intl.Collator('fr', { numeric: true, sensitivity: 'base' })` afin que `page_2.jpg` précède `page_10.jpg` (avec option de tri par date de modification).
- **Réorganisation manuelle** : possibilité de déplacer une page avant/après (glisser-déposer dans le filmstrip ou boutons monter/descendre accessibles au clavier) et de retirer une page de l'album.
- **Couverture & titre** : définition d'un titre d'album éditable et d'une page de couverture (par défaut la première image).
- **Légendes optionnelles** : ajout/édition d'une courte légende texte par page (affichée sous le média en mode lecture ou masquable en mode immersion).

---

## 3. Expérience de livre interactif feuilletable

- **Vue simple page (`single`)** : mode par défaut sur mobile et adapté à la lecture d'une vidéo en grand format.
- **Vue double page / livre ouvert (`spread`)** : mode desktop/tablette affichant côte à côte une page paire (gauche) et une page impaire (droite) avec une reliure visuelle discrète, la couverture pouvant s'afficher seule en ouverture.
- **Animations fluides de tournage de page** : transition de feuilletage naturelle (rotation/glissement CSS GPU-accéléré). Lorsque le système active `prefers-reduced-motion: reduce`, l'animation est remplacée par un fondu discret ou un basculement instantané.
- **Moyens de feuilletage** :
  - Clic ou appui sur les bords gauche/droit de la page (ou boutons latéraux discrets).
  - Swipe tactile gauche/droite (avec gestion de seuil pour ne pas entrer en conflit avec le zoom photo).
  - Raccourcis clavier et commandes vocales.
- **Bande de vignettes (filmstrip)** : tiroir rétractable affichant les miniatures de toutes les pages, avec mise en évidence de la page/spread active et accès direct au clic.
- **Marque-pages** : bouton permettant de marquer/démarquer une page favorite et filtre rapide vers les pages marquées.
- **Saut direct à une page** : champ/indicateur `Page X / N` cliquable permettant de saisir un numéro de page précis.
- **Mode plein écran** : masquage des marges et auto-masquage temporisé des barres de contrôle pendant l'inactivité pour une immersion maximale.

---

## 4. Lecture multimédia mixte (photos + vidéos)

- **Diaporama intelligent unifié** :
  - Sur une **photo**, le minuteur reste actif pendant une durée paramétrable (défaut : `4 s`, réglable de `2 s` à `15 s` ou par page).
  - Sur une **vidéo**, le lecteur joue la vidéo **en intégralité** (sans interruption par un minuteur de photo) puis tourne automatiquement la page à la fin si le diaporama est en cours.
  - En vue double page contenant deux vidéos, elles s'enchaînent de gauche à droite pour éviter toute superposition sonore.
- **Contrôles vidéo dédiés** : barre de progression interactive (_scrubbing_), affichage temps écoulé / durée totale, bouton muet/volume avec curseur.
- **Zoom & déplacement (pan) sur les photos** : double-clic, molette ou pincement tactile pour inspecter un détail d'une photo, avec bouton de réinitialisation (`100 %`).
- **Résilience** : message clair sur la page concernée si une image ou vidéo est illisible/codec non supporté, sans bloquer la navigation vers le reste du livre.

---

## 5. Commandes vocales (`fr-FR`)

Les transcriptions sont normalisées (minuscules, sans accents ni ponctuation) et analysées avec des limites de mots strictes pour éviter les faux positifs.

> **Règle de sécurité et de contrôle** : le **chargement, l'ajout et la suppression de fichiers ne sont volontairement jamais déclenchables à la voix**. Ils requièrent une action manuelle explicite.

| Catégorie      | Commande vocale / variantes reconnues                                                                                | Action exécutée                                               |
| :------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| **Navigation** | « page suivante », « suivante », « tourner la page », « avance », « suivant »                                        | Passe à la page (ou double page) suivante.                    |
| **Navigation** | « page précédente », « précédente », « recule », « retour », « précédent »                                           | Revient à la page (ou double page) précédente.                |
| **Navigation** | « début », « première page », « couverture », « retour au début »                                                    | Revient à la couverture / page 1.                             |
| **Navigation** | « fin », « dernière page »                                                                                           | Va à la dernière page de l'album.                             |
| **Navigation** | « page `<N>` », « va à la page `<N>` », « aller à la page `<N>` » _(chiffres ou toutes lettres, ex. « page douze »)_ | Ouvre directement la page `N` (bornée entre `1` et le total). |
| **Lecture**    | « lecture », « lire », « démarre », « démarrer », « play »                                                           | Lance la vidéo active ou démarre le diaporama.                |
| **Lecture**    | « pause », « mettre en pause », « mets en pause »                                                                    | Met en pause la vidéo ou le diaporama en cours.               |
| **Lecture**    | « stop », « arrêter », « arrête », « arrêt »                                                                         | Arrête la lecture et remet le média/album au début.           |
| **Affichage**  | « plein écran », « agrandir »                                                                                        | Active le mode plein écran.                                   |
| **Affichage**  | « quitter plein écran », « sortir du plein écran », « réduire »                                                      | Quitte le mode plein écran.                                   |
| **Affichage**  | « double page », « mode livre », « deux pages »                                                                      | Passe en affichage livre ouvert (2 pages).                    |
| **Affichage**  | « page simple », « une page », « mode simple »                                                                       | Passe en affichage 1 page.                                    |
| **Audio**      | « couper le son », « coupe le son », « muet », « silence »                                                           | Coupe le son de la vidéo (`muted = true`).                    |
| **Audio**      | « remettre le son », « remets le son », « activer le son », « son »                                                  | Rétablit le son de la vidéo (`muted = false`).                |

### Modes d'écoute vocale proposés

- **Écoute continue** (avec auto-pause automatique lorsqu'une vidéo sonore est en cours de lecture pour éviter l'auto-déclenchement).
- **Push-to-Talk** (maintenir le bouton micro ou la touche `V`).
- **Mot-clé d'éveil optionnel** (ex. _« livre … »_) pour les environnements bruyants.
- **Retour visuel discret** : badge d'état du micro (`Micro OFF`, `Écoute…`, `En pause — vidéo`, `Indisponible`) et dernière commande comprise affichée dans une zone `aria-live`.

---

## 6. Ambiance, raccourcis clavier et accessibilité

### 6.1 Thèmes de lecture

Le fond multicolore aléatoire toutes les 4 s du prototype v0 est **désactivé par défaut** car fatigant pour la lecture et problématique pour le contraste. Quatre thèmes sont proposés :

| Thème                   | Description                                                                                                      | Statut par défaut |
| :---------------------- | :--------------------------------------------------------------------------------------------------------------- | :---------------: |
| **Sombre cinéma**       | Ardoise profonde, contraste maximal pour mettre en valeur photos et vidéos.                                      |      Défaut       |
| **Papier / Sépia**      | Tons chauds doux évoquant un album photo imprimé.                                                                |     Optionnel     |
| **Clair**               | Fond lumineux neutre pour usage en plein jour.                                                                   |     Optionnel     |
| **Ambiance adaptative** | Couleur de fond douce dérivée de la teinte dominante de la page active (désactivée si `prefers-reduced-motion`). |     Optionnel     |

### 6.2 Raccourcis clavier

| Touche            | Action                                                            |
| :---------------- | :---------------------------------------------------------------- |
| `→` / `PageDown`  | Page suivante                                                     |
| `←` / `PageUp`    | Page précédente                                                   |
| `Home`            | Première page (couverture)                                        |
| `End`             | Dernière page                                                     |
| `Espace`          | Lecture / Pause (vidéo ou diaporama)                              |
| `S`               | Stop                                                              |
| `F`               | Activer / Quitter le plein écran                                  |
| `M`               | Couper / Rétablir le son                                          |
| `B`               | Ajouter / Retirer le marque-page sur la page active               |
| `V` _(maintenue)_ | Push-to-Talk (si mode vocal actif/disponible)                     |
| `Échap`           | Fermer le tiroir de vignettes / quitter le zoom ou le plein écran |

### 6.3 Exigences d'accessibilité (WCAG AA)

- **Mise en page responsive sans débordement vertical** : conteneur principal basé sur `h-dvh` et Flexbox/Grid afin que la zone média + barre de contrôle + retour vocal tiennent dans l'écran sans scroll sur desktop, tablette et mobile.
- **Navigation 100 % clavier** : aucun `<input type="file" class="hidden">` sans déclencheur focusable ; utilisation de `<button>` natifs ou `sr-only` + `:focus-visible`.
- **Annonces ARIA** : `role="status"` / `aria-live="polite"` sur les toasts et le retour vocal ; `aria-pressed` sur les boutons bascule (Micro, Diaporama, Muet, Double page, Marque-page) ; `aria-label` explicite sur chaque bouton à icône seule.
- **Sélection de texte** : retrait du `select-none` global afin que les légendes et messages restent sélectionnables (limitation de `user-select: none` aux seules poignées de swipe).

---

## 7. Persistance locale (`IndexedDB`)

- **Sauvegarde automatique** : l'album actif (titre, ordre des pages, légendes, marque-pages, durée de diaporama, blobs et miniatures) et le thème choisi sont persistés localement dans `IndexedDB` (sans serveur externe).
- **Reprise de lecture** : à la réouverture de l'application, l'album est restauré directement à la dernière page consultée (`lastReadPageIndex`).
- **Maîtrise du stockage** : affichage indicatif de l'espace disque utilisé (`navigator.storage.estimate()` si disponible) et bouton **Vider l'album / libérer l'espace** avec confirmation manuelle.
- **Quotas dépassés** : gestion propre de `QuotaExceededError` permettant de continuer en mode session (en mémoire) si l'album dépasse l'espace autorisé par le navigateur.
