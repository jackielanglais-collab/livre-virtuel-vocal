# Audit technique du prototype v0

Cet audit documente l'état initial du fichier [visionneuse_m_dia_vocale.html](../prototype/visionneuse_m_dia_vocale.html) (542 lignes, fichier HTML/CSS/JS autonome) avant sa refonte en **Livre Virtuel Vocal**.

---

## Synthèse globale

| Dimension                        |    Note     | Constat principal                                                                                                 |
| :------------------------------- | :---------: | :---------------------------------------------------------------------------------------------------------------- |
| **Adéquation « Livre virtuel »** |  **1 / 5**  | Visionneuse vidéo/diaporama générique, sans aucune mécanique de livre.                                            |
| **Fiabilité fonctionnelle**      | **2.5 / 5** | Plusieurs bugs concrets (sélection mixte vidéo+image, révocation prématurée d'URLs, boucle vocale).               |
| **Commande vocale**              |  **2 / 5**  | Faux positifs fréquents (`.includes()`), incompatible `file://` et Firefox, boucles sur erreur réseau/micro.      |
| **UX / Responsive / A11y**       | **2.5 / 5** | Débordement vertical sur petits écrans, chargement inaccessible au clavier, fond clignotant par défaut.           |
| **Sécurité & Architecture**      |  **3 / 5**  | Bonne hygiène XSS (`textContent` partout), mais CDN Tailwind Play non adapté en prod et monolithe sans outillage. |

---

## 1. Écart majeur de périmètre (Visionneuse média ≠ Livre virtuel)

Le prototype est intitulé _« Visionneuse Média à Commande Vocale »_ (L6) et fonctionne uniquement comme un lecteur local de vidéos/images avec trois commandes (`Lecture`, `Pause`, `Stop`). Pour devenir un **livre virtuel (album photo/vidéo interactif feuilletable)**, il manque :

- **Structure de livre** : pas de notion de pages, chapitres, couverture, sommaire ni vue double-page / effet de tournage de page.
- **Navigation paginée** : aucun contrôle _Page suivante / précédente_, _Aller à la page N_, gestes tactiles (swipe) ou raccourcis clavier.
- **Enrichissement éditorial** : aucun support de légendes par page ni d'organisation de l'album.
- **Persistance & ordre des pages** : tout disparaît au rafraîchissement (pas d'`IndexedDB` / `localStorage`, pas de marque-page), et l'ordre des fichiers issus de `<input type="file" multiple>` n'est ni trié naturellement (`page2` avant `page10`) ni réorganisable.

---

## 2. Bugs critiques et défauts fonctionnels identifiés

### 2.1 Sélection mixte vidéo + image cassée

- **Références** : L122 (`<input accept="video/*,image/*" multiple>`), L285-L291 (`stopSlideshow`), L293-L321 (`displayMediaAtIndex`), L363-L397 (`handlePlay`), L399-L414 (`handlePause`), L416-L433 (`handleStop`).
- **Symptômes** :
  - Si un diaporama d'images passe sur une vidéo via `slideshowTimer`, `stopSlideshow()` n'est jamais appelé et la vidéo n'est pas lancée : elle reste figée `3,5 s` avant que le timer ne saute au média suivant.
  - Tant que `mediaType === 'video'`, cliquer sur **Pause** ou **Stop** n'entre jamais dans `stopSlideshow()`, laissant le minuteur d'images tourner en arrière-plan.

### 2.2 Destruction des médias actifs en cas de nouvelle sélection invalide

- **Références** : L280-L283 (`clearObjectUrls`), L323-L335 (listener `change` sur `#fileInput`).
- **Symptômes** :
  - `clearObjectUrls()` (L328) est appelé **avant** `if (!validFiles.length)` (L332). Sélectionner un fichier non supporté (ex. `.pdf`) révoque toutes les URLs `blob:` en cours alors que `loadedFiles` référence encore les anciens médias (lecture cassée).
  - `fileInput.value` n'est jamais réinitialisé : re-sélectionner le même fichier ne déclenche pas l'événement `change`.
  - Le filtrage uniquement via `f.type.startsWith(...)` rejette certains formats valides dont le type MIME est vide selon l'OS.

### 2.3 Reconnaissance vocale fragile

- **Références** : L445-L514 (`initSpeechRecognition`).
- **Symptômes** :
  - **Faux positifs sur sous-chaînes (L504-L510)** : `includes('pose')` déclenche Pause sur _« propose »_, _« repose »_, _« suppose »_ ; `includes('lire')` déclenche Lecture sur _« délire »_, _« élire »_. Aucune normalisation des accents ni vérification de limites de mots.
  - **Auto-déclenchement par le son de la vidéo** : en écoute continue sans coupure/atténuation, les dialogues de la vidéo captés par le micro peuvent déclencher `Pause` ou `Stop`.
  - **Boucle infinie de redémarrage sur erreur (L466-L496)** : seules `not-allowed` et `service-not-allowed` (L487) passent `isListening = false`. Sur `audio-capture` (pas de micro) ou `network` (hors-ligne), `onend` relance `rec.start()` en boucle et spamme les toasts d'erreur.
  - **Message d'erreur écrasé immédiatement** : sur `not-allowed`, `onerror` écrit _« Autorisez le microphone… »_ (L491), puis `onend` s'exécute juste après et l'écrase par _« Microphone désactivé. »_ (L478).
  - **Désynchronisation d'état si `rec.start()` échoue dans `onend` (L471-L473)** : l'UI reste affichée en `Micro ON` pulsant alors que l'écoute est arrêtée.
  - **Contexte `file://` & compatibilité** : la Web Speech API requiert `https://` ou `http://localhost` pour conserver l'autorisation micro, ne fonctionne pas sur Firefox, est instable sur Safari avec `continuous = true`, et envoie l'audio aux serveurs tiers sur Chrome/Edge (hors-ligne impossible).

### 2.4 Incohérences et gestion d'erreurs manquante

- **Références** : L422-L432 (`handleStop`).
- **Symptômes** :
  - `handleStop()` revient au fichier `0` pour un diaporama d'images, mais reste sur la vidéo courante en multi-vidéos.
  - Aucun handler `error` sur `#videoPlayer` ni `#imageViewer` : un codec non supporté ou un fichier corrompu reste sur un écran noir silencieux.
  - Aucun nettoyage sur `beforeunload` (`URL.revokeObjectURL`, timers, arrêt du micro).

---

## 3. UX, Responsive et Accessibilité

- **Débordement de la fenêtre (L22-L27, L111)** : la zone média fixée à `80vh` + barre de contrôle + feedback vocal dépassent `100vh` sur écrans portables et mobiles, imposant un défilement vertical.
- **Bouton « Chargement » inaccessible au clavier (L116-L122)** : `<input class="hidden">` (`display: none`) retire le contrôle de l'ordre de tabulation et `<label>` n'est pas focusable.
- **Fond multicolore automatique toutes les 4 s par défaut (L213, L245-L251, L257-L265)** : distrayant pour de la lecture, ne respecte pas `prefers-reduced-motion`, continue de tourner même quand l'onglet est caché ou `Couleurs : OFF`, et certaines couleurs (`lightness` jusqu'à `45 %`, L249) dégradent le contraste WCAG du texte `#voiceFeedback`.
- **Manques ARIA & contrôles** : pas d'`aria-live` sur `#toast`/`#voiceFeedback`, pas d'`aria-pressed` sur `#micBtn`/`#colorToggleBtn`, pas d'`aria-label` sur `#changeColorBtn` (L162), `select-none` global (L66), pas de drag-and-drop, pas de timeline/volume/plein écran vidéo, pas de raccourcis clavier.

---

## 4. Sécurité, Performance & Maintenabilité

- **Points positifs** : `'use strict'` dans une IIFE, code clair et bien commenté, utilisation stricte de `.textContent` (aucune vulnérabilité XSS via noms de fichiers ou transcriptions vocales), toast intégré propre.
- **Points à corriger avant production** :
  - **Tailwind Play CDN (L8)** : script tiers non versionné sans SRI, compilation CSS à la volée dans le navigateur, inutilisable hors-ligne et déconseillé en production par Tailwind.
  - **Google Fonts externe (L10)** : dépendance réseau et transmission d'IP côté RGPD (préférer une police embarquée ou la pile système).
  - **Absence de structure de projet** : monolithique sans modules ES, sans tests ni linter.

---

## 5. Checklist de correction pour la Phase 0 (`v0.1`)

- [x] Remplacer Tailwind Play CDN et Google Fonts par un build Vite + TypeScript + Tailwind CSS compilé localement.
- [x] Unifier la gestion photo/vidéo dans `MediaController` (suppression du timer concurrent).
- [x] Valider les fichiers importés (MIME + extension) **avant** de révoquer les `ObjectURL` et réinitialiser `fileInput.value`.
- [x] Remplacer la détection `.includes()` par une normalisation NFD + expressions régulières avec limites de mots.
- [x] Corriger la machine à états micro (arrêt sur erreurs fatales, backoff réseau, préservation du message d'erreur, resynchronisation si `start()` échoue).
- [x] Uniformiser `handleStop()`, ajouter les handlers `error` sur `<img>`/`<video>` et nettoyer les ressources sur `beforeunload`.
- [x] Corriger le layout vertical (`h-dvh`), désactiver le cycle de couleurs aléatoire par défaut et respecter `prefers-reduced-motion`.
- [x] Corriger l'accessibilité clavier/ARIA (bouton Chargement focusable, `aria-live`, `aria-pressed`, `aria-label`, retrait du `select-none` global).
