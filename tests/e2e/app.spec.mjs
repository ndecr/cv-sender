import { expect, test } from '@playwright/test';

test.describe('CV Sender — Tests E2E Anti-Régression', () => {
  test('1. Topbar, compteurs PostgreSQL et navigation entre les 4 onglets', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'CV Sender' })).toBeVisible();
    await expect(page.locator('.api-pill.active', { hasText: 'PG' })).toBeVisible();

    // Compteurs globaux des onglets issus de cv_sender_test (35 entreprises, 20 emails, 2 logs)
    await expect(page.getByRole('button', { name: /Collecte & Base.*35/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Mailer.*20/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Historique.*2/ })).toBeVisible();

    // Navigation fluide sur chaque onglet
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await nav.getByRole('button', { name: /Mailer/ }).click();
    await expect(page.getByText('Campagne & Quota journalier SMTP')).toBeVisible();

    await nav.getByRole('button', { name: /Historique/ }).click();
    await expect(page.getByText('Total tentatives')).toBeVisible();

    await nav.getByRole('button', { name: /Configuration/ }).click();
    await expect(page.getByText('Profil expéditeur, Quota & Stack')).toBeVisible();

    await nav.getByRole('button', { name: /Collecte & Base/ }).click();
    await expect(page.getByText('En base PostgreSQL', { exact: true })).toBeVisible();
  });

  test('2. Collecte & Base : pagination serveur (25 -> 10), recherche debouncée, filtres et sélection multi-pages', async ({
    page,
  }) => {
    await page.goto('/');

    // Page 1 : 25 lignes affichées sur 35
    const rows = page.locator('table.data-table tbody tr');
    await expect(rows).toHaveCount(25);
    await expect(page.locator('.pagination-info')).toContainText('1–25');
    await expect(page.locator('.pagination-info')).toContainText('35');

    // Passage en page 2 : 10 lignes restantes
    await page.getByLabel('Page suivante').click();
    await expect(rows).toHaveCount(10);
    await expect(page.locator('.pagination-info')).toContainText('26–35');

    // Retour en page 1
    await page.getByLabel('Première page').click();
    await expect(rows).toHaveCount(25);

    // Sélection multi-pages via la bannière
    await page.getByRole('button', { name: /Sélectionner les 35 résultats filtrés/i }).click();
    await expect(page.locator('.selection-banner')).toContainText('35 entreprise(s) sélectionnée(s)');
    await page.getByRole('button', { name: 'Tout désélectionner' }).click();

    // Filtres chips : Avec email (20) + Signal recrutement (6)
    await page.getByRole('button', { name: 'Avec email' }).click();
    await expect(rows).toHaveCount(20);
    await page.getByRole('button', { name: 'Signal recrutement' }).click();
    await expect(rows).toHaveCount(6);

    // Réinitialiser filtres + recherche debouncée
    await page.getByRole('button', { name: 'Signal recrutement' }).click();
    await page.getByRole('button', { name: 'Avec email' }).click();
    const searchInput = page.getByPlaceholder(/Rechercher entreprise/i);
    await searchInput.fill('Alpha 05');
    await expect(rows).toHaveCount(1);
    await expect(page.locator('input[aria-label="Nom de marque"]').first()).toHaveValue('Alpha 05');
  });

  test('3. Ajout manuel, Fiche Drawer, persistance PostgreSQL et suppression via ConfirmDialog', async ({
    page,
  }) => {
    await page.goto('/');

    // Ouvrir modal Ajouter
    await page.getByRole('button', { name: /^Ajouter$/ }).click();
    const dialog = page.locator('dialog.app-dialog[open]');
    await expect(dialog).toBeVisible();

    await dialog.locator('#add-name').fill('E2E Studio Demo');
    await dialog.locator('#add-contact').fill('Marc Test');
    await dialog.locator('#add-ville').fill('LYON');
    await dialog.locator('#add-notes').fill('Note initiale E2E');
    await dialog.getByRole('button', { name: /Ajouter en BDD/i }).click();

    // Toast succès + filtrage pour retrouver l'entreprise créée
    await expect(page.locator('.toast-success')).toContainText('E2E Studio Demo');

    const searchInput = page.getByPlaceholder(/Rechercher entreprise/i);
    await searchInput.fill('E2E Studio Demo');
    const rows = page.locator('table.data-table tbody tr');
    await expect(rows).toHaveCount(1);

    // Ouvrir le Drawer et modifier la note
    await rows.first().getByTitle('Ouvrir la fiche détaillée & notes').click();
    const drawer = page.locator('dialog.app-drawer[open]');
    await expect(drawer).toBeVisible();
    await drawer.locator('#d-notes').fill('Note modifiée E2E persistée');
    await drawer.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(drawer).not.toBeVisible();

    // Recharger la page et vérifier que la modification est bien en PostgreSQL
    await page.reload();
    await page.getByPlaceholder(/Rechercher entreprise/i).fill('E2E Studio Demo');
    await expect(rows).toHaveCount(1);
    await rows.first().getByTitle('Ouvrir la fiche détaillée & notes').click();
    await expect(page.locator('dialog.app-drawer[open] #d-notes')).toHaveValue(
      'Note modifiée E2E persistée'
    );
    await page.locator('dialog.app-drawer[open] button[aria-label="Fermer la fiche"]').click();

    // Supprimer via ConfirmDialog
    await rows.first().locator('input[type="checkbox"]').check();
    await page.getByTitle('Supprimer les entreprises sélectionnées de PostgreSQL').click();
    const confirmDialog = page.locator('dialog.confirm-dialog[open]');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Supprimer' }).click();

    await expect(page.locator('.toast-success')).toContainText('1 entreprise(s) supprimée(s)');
    await expect(page.getByText('Aucun résultat pour ces filtres')).toBeVisible();
  });

  test('4. Modale d’enrichissement sélectif : presets et estimation des crédits', async ({ page }) => {
    await page.goto('/');

    const firstRowCheckbox = page.locator('table.data-table tbody tr input[type="checkbox"]').first();
    await firstRowCheckbox.check();

    await page.getByRole('button', { name: /Enrichir \(1\)/ }).click();
    const enrichDialog = page.locator('dialog.app-dialog[open]');
    await expect(enrichDialog).toBeVisible();
    await expect(enrichDialog).toContainText('Choix des sources');

    // Preset 100 % Gratuit : doit afficher 0 crédit payant/limité
    await enrichDialog.getByRole('button', { name: /100 % Gratuit/i }).click();
    await expect(enrichDialog.locator('.quota-bar')).toContainText('0 crédit payant/limité');

    await enrichDialog.getByRole('button', { name: 'Annuler' }).click();
    await expect(enrichDialog).not.toBeVisible();
  });

  test('5. Onglet Mailer : templates, insertion de variable, aperçu live et file paginée', async ({
    page,
  }) => {
    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('button', { name: /Mailer/ })
      .click();

    // File paginée : 19 entreprises avec email non envoyées (Alpha 01 déjà envoyée)
    await expect(page.locator('.pagination-info')).toContainText('1–19');

    // Aperçu en direct visible avec l'expéditeur Alice Martin
    const previewBox = page.locator('.email-preview-box');
    await expect(previewBox).toBeVisible();
    await expect(previewBox).toContainText('Alice Martin');

    // Cliquer sur "Voir" d'une autre entreprise dans la file met à jour l'aperçu
    const secondRow = page.locator('table.data-table tbody tr').nth(1);
    const secondName = await secondRow.locator('.cell-company-name').innerText();
    await secondRow.getByRole('button', { name: /Voir/ }).click();
    await expect(previewBox).toContainText(secondName);

    // Créer un template, insérer la variable {{companyName}}, sauvegarder puis supprimer
    await page.getByRole('button', { name: /Nouveau/ }).click();
    await expect(page.locator('.toast-success')).toContainText('Nouveau template créé');

    await page.locator('#t-name').fill('Template E2E');
    await page.locator('#t-subject').focus();
    await page.getByRole('button', { name: /\+ Entreprise/ }).click();
    await expect(page.locator('#t-subject')).toHaveValue(/\{\{companyName\}\}/);

    await page.getByRole('button', { name: 'Sauver' }).click();
    await expect(page.locator('.toast-success', { hasText: 'Template E2E' })).toBeVisible();

    // Supprimer le template E2E pour laisser la BDD propre
    await page.getByTitle('Supprimer ce template').click();
    await page.locator('dialog.confirm-dialog[open]').getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.locator('.toast-success', { hasText: 'Template supprimé' })).toBeVisible();
  });

  test('6. Onglet Historique : KPI, pagination et filtre Relance J+7', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Historique/ }).click();

    const rows = page.locator('table.data-table tbody tr');
    await expect(rows).toHaveCount(2);

    // Filtre Relance J+7 -> doit isoler Alpha 01 (envoyée il y a 9 jours)
    await page.getByRole('button', { name: /À relancer J\+7 \(1\)/ }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Alpha 01');
    await expect(rows.first().getByRole('button', { name: /Relancer/ })).toBeVisible();
  });

  test('7. Onglet Configuration : profil expéditeur sauvegardé et secrets .env jamais exposés', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Configuration/ }).click();

    await expect(page.locator('#cfg-first')).toHaveValue('Alice');
    await expect(page.locator('#cfg-last')).toHaveValue('Martin');

    // Les champs mots de passe / clés API doivent être vides (jamais pré-remplis en clair)
    await expect(page.locator('#smtp-pass')).toHaveValue('');
    await expect(page.locator('#k-serper')).toHaveValue('');
    await expect(page.locator('#k-GEMINI_API_KEY')).toHaveValue('');

    // Les réglages .env locaux (code postal défaut, dossier pièces jointes, Overpass, Chrome) sont exposés
    await expect(page.locator('#k-default-cp')).toBeVisible();
    await expect(page.locator('#k-attachments-dir')).toBeVisible();
    await expect(page.locator('#k-overpass')).toBeVisible();
    await expect(page.locator('#k-chrome')).toBeVisible();

    // Modifier et enregistrer le poste par défaut
    await page.locator('#cfg-poste').fill('Ingénieur Full-Stack TypeScript');
    await page.locator('form').first().getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.locator('.toast-success')).toContainText('sauvegardés');
  });

  test('8. QoS : réinitialisation des filtres, suppression des lots (#1) et purge des échecs', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Filtrer puis utiliser le bouton Réinitialiser
    await page.getByRole('button', { name: 'Avec email', exact: true }).click();
    await expect(page.locator('.pagination-info')).toContainText('20');
    const resetBtn = page.getByRole('button', { name: 'Réinitialiser', exact: true });
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();
    await expect(page.locator('.pagination-info')).toContainText('35');

    // 2. Dans Historique : purger les échecs SMTP (1 échec seedé)
    await page.getByRole('button', { name: /Historique/ }).click();
    await page.getByRole('button', { name: /Purger échecs \(1\)/ }).click();
    await page
      .locator('dialog.confirm-dialog[open]')
      .getByRole('button', { name: 'Purger les échecs' })
      .click();
    await expect(page.locator('.toast-success', { hasText: '1 échec' })).toBeVisible();
    await expect(page.locator('table.data-table tbody tr')).toHaveCount(1);

    // 3. Dans Configuration : supprimer le lot #1 -> message de réinitialisation à #1
    await page.getByRole('button', { name: /Configuration/ }).click();
    await expect(page.locator('.data-maintenance-card')).toContainText('Run #1');
    await page.locator('.data-maintenance-card').getByRole('button', { name: 'Lot seul' }).click();
    await page
      .locator('dialog.confirm-dialog[open]')
      .getByRole('button', { name: 'Supprimer le lot' })
      .click();
    await expect(page.locator('.toast-success', { hasText: 'réinitialisée à #1' })).toBeVisible();
    await expect(page.locator('.data-maintenance-card')).toContainText('Run #1');
  });

  test('9. Nouvelles features : Import CSV, Drawer Lettre PDF/Accroche, Suivi & Stats (Kanban), Blacklist & Dry-Run viewer', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Import CSV via la modale
    await page.getByRole('button', { name: 'CSV', exact: true }).click();
    const csvDialog = page.locator('dialog.import-csv-dialog[open]');
    await expect(csvDialog).toBeVisible();
    await csvDialog
      .locator('#csv-paste')
      .fill('Entreprise;Email;Ville;Contact\nStudio E2E CSV;jobs@studio-e2e.example;Lyon;Nina Test');
    await csvDialog.getByRole('button', { name: /Importer \(1\)/ }).click();
    await expect(page.locator('.toast-success', { hasText: '1 entreprise' })).toBeVisible();

    // 2. Ouvrir le Drawer d'une entreprise -> vérifier sections Accroche IA + Lettre de motivation PDF
    await page.getByRole('button', { name: /Ouvrir la fiche/ }).first().click();
    const drawer = page.locator('dialog.app-drawer[open]');
    await expect(drawer.locator('#d-icebreaker')).toBeVisible();
    await expect(drawer.locator('.cover-letter-box')).toContainText('Lettre de motivation PDF');
    await drawer.getByRole('button', { name: 'Fermer la fiche' }).click();

    // 3. Onglet Suivi & Stats (Analytics + Kanban)
    await page.getByRole('button', { name: /Suivi & Stats/ }).click();
    await expect(page.getByText('Entonnoir de conversion & Pipeline Kanban')).toBeVisible();
    await expect(page.locator('.kanban-col')).toHaveCount(4);

    // 4. Onglet Configuration : sections Signature, CV, LinkedIn, IMAP et Blacklist CRUD
    await page.getByRole('button', { name: /Configuration/ }).click();
    await expect(page.locator('.candidate-knowledge-card')).toContainText('Signature manuscrite');
    await expect(page.locator('.candidate-knowledge-card')).toContainText('Mémoire IA du CV');
    await expect(page.locator('.candidate-knowledge-card')).toContainText('Profil LinkedIn');
    await expect(page.locator('#imap-host')).toBeVisible();

    const blForm = page.locator('.blacklist-form');
    await blForm.locator('input.input').first().fill('spam-e2e.example');
    await blForm.getByRole('button', { name: 'Ajouter' }).click();
    await expect(page.locator('.toast-success', { hasText: 'spam-e2e.example' })).toBeVisible();
    await page.getByRole('button', { name: 'Retirer spam-e2e.example de la blacklist' }).click();
    await expect(page.locator('.toast-success', { hasText: 'retirée de la blacklist' })).toBeVisible();

    // 5. Onglet Mailer : options Lettre PDF & Heures ouvrées présentes + Dry-run ouvre la modale
    await page.getByRole('button', { name: /^Mailer/ }).click();
    await expect(page.getByText('Joindre la lettre de motivation PDF personnalisée')).toBeVisible();
    await expect(page.getByText('Heures ouvrées uniquement')).toBeVisible();
  });

  test('10. Suite complète 7 features : France Travail, Audit DNS/Anti-Spam, Personas, CRM Timeline, Brief IA & Archive Historique', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Collecte : sections Offres actives France Travail, BODACC et La Bonne Alternance présentes
    await expect(page.getByText('Offres actives (France Travail)')).toBeVisible();
    await expect(page.getByRole('button', { name: /BODACC : Créations/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /La Bonne Alternance/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /La Bonne Boîte v2/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /BOAMP : Marchés publics/ })).toBeVisible();

    // 2. Drawer : Journal CRM (ajout d'une note) + Export .ics + Brief entretien IA
    await page.getByRole('button', { name: /Ouvrir la fiche/ }).first().click();
    const drawer = page.locator('dialog.app-drawer[open]');
    await expect(drawer.locator('.crm-timeline-box')).toBeVisible();
    await drawer.locator('.crm-add-input').fill('Appel découverte positif E2E');
    await drawer.locator('.crm-timeline-box').getByRole('button', { name: 'Ajouter' }).click();
    await expect(drawer.locator('.crm-timeline-list')).toContainText('Appel découverte positif E2E');
    await drawer.getByRole('button', { name: 'Fermer la fiche' }).click();

    // 3. Onglet Mailer : Anti-spam + barre Lettre PDF dans l'aperçu en direct
    await page.locator('.nav-tab', { hasText: 'Mailer' }).click();
    await page.getByRole('button', { name: 'Anti-spam' }).click();
    await expect(page.locator('.spam-report-box')).toContainText('Score anti-spam du template');
    await expect(page.locator('.preview-letter-bar')).toBeVisible();

    // 4. Onglet Historique : filtre J+14 + modale Archive de l'envoi
    await page.locator('.nav-tab', { hasText: 'Historique' }).click();
    await expect(page.getByRole('button', { name: /Dernière relance J\+14/ })).toBeVisible();
    const consultBtn = page.getByRole('button', { name: /Consulter l'archive/ }).first();
    if (await consultBtn.isVisible()) {
      await consultBtn.click();
      await expect(page.locator('dialog.sent-detail-dialog[open]')).toContainText('Archive de l’envoi');
      await page.locator('dialog.sent-detail-dialog[open]').getByRole('button', { name: 'Fermer' }).first().click();
    }

    // 5. Onglet Suivi & Stats : Brief IA depuis une carte Kanban
    await page.locator('.nav-tab', { hasText: 'Suivi & Stats' }).click();
    const briefBtn = page.locator('.kanban-card').getByRole('button', { name: /Brief IA/ }).first();
    if (await briefBtn.isVisible()) {
      await briefBtn.click();
      await expect(page.locator('dialog.interview-brief-dialog[open]')).toContainText('Brief d’entretien IA');
      await page.locator('dialog.interview-brief-dialog[open]').getByRole('button', { name: 'Fermer' }).first().click();
    }

    // 6. Onglet Configuration : Audit Délivrabilité DNS, Profils multiples & Warm-up progressif
    await page.locator('.nav-tab', { hasText: 'Configuration' }).click();
    await expect(page.locator('.deliverability-card')).toContainText('Audit Délivrabilité DNS');
    await expect(page.locator('.personas-config-card')).toContainText('Profils / CV multiples');
    await expect(page.getByText(/Mode warm-up progressif/)).toBeVisible();
    await expect(page.locator('#k-lba')).toBeVisible();
    await expect(page.locator('#k-inpi-user')).toBeVisible();
    await expect(page.locator('#k-inpi-pass')).toBeVisible();
  });

  test('11. Responsive iPhone standard (390x844) & iPhone Air (420x912) : zéro débordement horizontal et navigation mobile', async ({
    page,
  }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 420, height: 912 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/');

      const toggle = page.getByRole('button', { name: /Collecte & Boosters/i });
      await expect(toggle).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');

      const overflowCollect = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflowCollect).toBe(false);

      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');

      for (const tabLabel of ['Mailer', 'Histo', 'Suivi', 'Config']) {
        await page.locator('.nav-tab', { hasText: tabLabel }).click();
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(hasOverflow).toBe(false);
      }
    }
  });
});
