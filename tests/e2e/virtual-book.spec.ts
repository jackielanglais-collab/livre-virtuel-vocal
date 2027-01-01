import { expect, test } from '@playwright/test';

test.describe('Livre Virtuel Vocal v2.0 (E2E)', () => {
  test('parcours complet : démo, feuilletage, double page, édition, persistance IndexedDB, bibliothèque, export ZIP et kiosque', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(String(err));
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    // 1. Pas de débordement vertical sur écran 1280x800
    const overflow = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // 2. Chargement de l'album démo (5 pages, 2 chapitres)
    await page.getByRole('button', { name: /Ouvrir l’album démo/i }).click();
    await expect(page.locator('#pageTotalLabel')).toHaveText('/ 5');
    await expect(page.locator('#pageJumpInput')).toHaveValue('1');

    // Navigation clavier + clic (avec vérification de la transition 3D page tournée)
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#pageJumpInput')).toHaveValue('2');
    await expect(page.locator('#bookStage article')).toHaveCount(1);
    await expect(page.locator('#bookStage .page-turn-overlay')).toHaveCount(0);
    await page.keyboard.press('End');
    await expect(page.locator('#pageJumpInput')).toHaveValue('5');
    await page.keyboard.press('Home');
    await expect(page.locator('#pageJumpInput')).toHaveValue('1');

    // Bascule Page simple <-> Double page
    await page.locator('#layoutToggleBtn').click();
    await expect(page.locator('#layoutToggleBtn')).toHaveText('Double page');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#bookStage article')).toHaveCount(2);
    await expect(page.locator('#bookStage .page-turn-overlay')).toHaveCount(0);

    // Feuilletage Double page avant (2-3 -> 4-5) puis arrière (4-5 -> 2-3)
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#pageJumpInput')).toHaveValue('4');
    await expect(page.locator('#bookStage article')).toHaveCount(2);
    await expect(page.locator('#bookStage .page-turn-overlay')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#pageJumpInput')).toHaveValue('2');
    await expect(page.locator('#bookStage article')).toHaveCount(2);
    await expect(page.locator('#bookStage .page-turn-overlay')).toHaveCount(0);

    // Retour en page simple pour édition & marque-page
    await page.locator('#layoutToggleBtn').click();
    await expect(page.locator('#layoutToggleBtn')).toHaveText('Page simple');
    await page.keyboard.press('KeyB');

    // Ouverture du filmstrip et du sommaire
    await page.locator('#filmstripBtn').click();
    await expect(page.locator('#filmstripDrawer')).toBeVisible();
    await expect(page.locator('[data-filmstrip-index]')).toHaveCount(5);

    const dialog = page.getByRole('dialog');
    await page.locator('#tocBtn').click();
    await expect(dialog.getByText('Montagnes & Lacs')).toBeVisible();
    await expect(dialog.getByText('Côte Atlantique')).toBeVisible();
    await page.keyboard.press('Escape');

    // 3. Édition de la page active (page 2) + rotation 90°
    await page.getByRole('button', { name: /Éditer la page 2/i }).click();
    await dialog.getByLabel('Légende').fill('Souvenir édité en E2E');
    await dialog.getByRole('button', { name: 'Rotation +90°' }).click();
    await dialog.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Souvenir édité en E2E')).toBeVisible();

    // Changement de thème (Papier / Sépia -> Clair -> Sombre cinéma)
    await page.locator('#themeQuickBtn').click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'paper-sepia');

    // 4. Rechargement complet : vérification de la persistance IndexedDB
    await page.reload();
    await expect(page.locator('#pageTotalLabel')).toHaveText('/ 5');
    await expect(page.locator('#pageJumpInput')).toHaveValue('2');
    await expect(page.getByText('Souvenir édité en E2E')).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'paper-sepia');

    // 5. Bibliothèque multi-albums + Export .zip
    await page.locator('#libraryBtn').click();
    await expect(dialog.getByText('Carnet de voyage (Démo)')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: /Exporter \.zip/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.zip$/);

    // Création et suppression avec confirmation d'un second album
    await dialog.getByLabel('Nom du nouvel album').fill('Album Test');
    await dialog.getByRole('button', { name: 'Créer' }).click();
    await expect(dialog.getByLabel('Ouvrir l’album Album Test')).toBeVisible();
    await dialog.getByLabel('Supprimer l’album Album Test').click();
    await dialog.getByLabel('Confirmer la suppression de Album Test').click();
    await expect(dialog.getByLabel('Ouvrir l’album Album Test')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 6. Réglages vocaux hors-ligne et durée de transition
    await page.locator('#settingsBtn').click();
    await expect(dialog.getByText('Voix locale hors-ligne (enrôlement)')).toBeVisible();
    const turnSlider = dialog.getByLabel('Durée de la transition page tournée en millisecondes');
    await expect(turnSlider).toBeVisible();
    await turnSlider.fill('1500');
    await expect(dialog.getByText('1,5 s')).toBeVisible();
    await page.keyboard.press('Escape');

    // 7. Mode Kiosque
    await page.locator('#kioskBtn').click();
    await expect(page.locator('body')).toHaveClass(/kiosk-mode/);
    await expect(page.locator('#kioskExitBtn')).toBeVisible();
    await page.locator('#kioskExitBtn').click();
    await expect(page.locator('body')).not.toHaveClass(/kiosk-mode/);

    expect(consoleErrors).toEqual([]);
  });

  test('export vidéo WebM : téléchargement et modale d’aperçu persistante', async ({ page }) => {
    test.setTimeout(45_000);

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(String(err));
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    await page.getByRole('button', { name: /Ouvrir l’album démo/i }).click();
    await expect(page.locator('#pageTotalLabel')).toHaveText('/ 5');

    await page.locator('#libraryBtn').click();
    const drawerDialog = page.getByRole('dialog');
    const downloadPromise = page.waitForEvent('download', { timeout: 25_000 });
    await drawerDialog.getByRole('button', { name: /Exporter vidéo/i }).click();

    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.webm$/);

    const modal = page.getByRole('dialog', { name: /Export vidéo WebM prêt/i });
    await expect(modal).toBeVisible({ timeout: 25_000 });

    const video = modal.locator('video');
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('controls', '');
    const videoSrc = await video.getAttribute('src');
    expect(videoSrc).toMatch(/^blob:/);

    const downloadLink = modal.locator('a[download$=".webm"]');
    await expect(downloadLink).toBeVisible();
    const downloadHref = await downloadLink.getAttribute('href');
    expect(downloadHref).toMatch(/^blob:/);

    await expect(modal.getByText(/\d+([.,]\d+)?\s*(o|Ko|Mo|Go)/)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#videoExportBackdrop')).toBeHidden();

    expect(consoleErrors).toEqual([]);
  });
});
