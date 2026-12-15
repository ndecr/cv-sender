import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDatabase, seedTestFixtures } from '../helpers/testDb.js';

let server;
let baseUrl;
let pool;

before(async () => {
  pool = await resetTestDatabase();
  await seedTestFixtures(pool);
  const { createApp } = await import('../../src/app.js');
  const app = createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (pool) {
    await pool.end();
  }
});

async function apiJson(path, init) {
  const res = await fetch(`${baseUrl}${path}`, init);
  const data = await res.json();
  return { status: res.status, data };
}

test('GET /api/config retourne la santé DB isolée et les compteurs globaux', async () => {
  const { status, data } = await apiJson('/api/config');
  assert.equal(status, 200);
  assert.equal(data.db.connected, true);
  assert.equal(data.db.database, 'cv_sender_test');
  assert.equal(data.counts.totalCompanies, 35);
  assert.equal(data.counts.companiesWithEmail, 20);
  assert.equal(data.counts.emailLogs, 2);
  assert.ok(Array.isArray(data.presets) && data.presets.length > 0);
});

test('GET /api/settings/env masque les secrets (aucune clé en clair exposée)', async () => {
  const { status, data } = await apiJson('/api/settings/env');
  assert.equal(status, 200);
  assert.equal(typeof data.env.SMTP_PASSWORD_SET, 'boolean');
  assert.equal('SMTP_PASSWORD' in data.env, false);
  assert.equal('SERPER_API_KEY' in data.env, false);
  assert.equal('GEMINI_API_KEY' in data.env, false);
});

test('GET /api/companies : pagination SQL, tri, recherche, filtres, KPI et facettes', async () => {
  // Page 1 & Page 2
  const p1 = await apiJson('/api/companies?page=1&pageSize=10&sortKey=nom_marque&sortDir=asc');
  const p2 = await apiJson('/api/companies?page=2&pageSize=10&sortKey=nom_marque&sortDir=asc');
  assert.equal(p1.status, 200);
  assert.equal(p1.data.items.length, 10);
  assert.equal(p1.data.pagination.total, 35);
  assert.equal(p1.data.pagination.totalPages, 4);
  assert.equal(p1.data.items[0].nom_marque, 'Alpha 01');
  assert.equal(p2.data.items[0].nom_marque, 'Alpha 11');

  // KPI SQL exacts
  assert.equal(p1.data.stats.total, 35);
  assert.equal(p1.data.stats.emails, 20);
  assert.equal(p1.data.stats.hiringTech, 6);
  assert.equal(p1.data.stats.unenriched, 10);
  assert.equal(p1.data.facets.sectors.length, 2);

  // Filtre recherche + onlyJobEmail + onlyHiringTech
  const filtered = await apiJson('/api/companies?onlyJobEmail=true&onlyHiringTech=true');
  assert.equal(filtered.data.pagination.total, 6);

  // Filtre onlyNotSent (Alpha 01 a un log 'sent' donc exclu des 20 entreprises avec email -> 19)
  const queue = await apiJson('/api/companies?onlyWithEmail=true&onlyNotSent=true');
  assert.equal(queue.data.pagination.total, 19);

  // Filtre onlyValidMx (Alpha 19 a mx_valid=false -> 18)
  const validMxQueue = await apiJson('/api/companies?onlyWithEmail=true&onlyNotSent=true&onlyValidMx=true');
  assert.equal(validMxQueue.data.pagination.total, 18);
});

test('GET /api/companies/sirens retourne la sélection filtrée multi-pages', async () => {
  const { status, data } = await apiJson('/api/companies/sirens?priority=A');
  assert.equal(status, 200);
  assert.equal(data.total, 10);
  assert.equal(data.sirens.length, 10);
  assert.equal(data.withEmailCount, 10);
});

test('CRUD manuel entreprise : POST -> PATCH (reset mx_valid sur email) -> bulk-status -> DELETE', async () => {
  const created = await apiJson('/api/companies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nom_marque: 'Test Rocket SAS',
      contact_name: 'Lucie Dev',
      poste: 'Full-Stack',
      secteur_id: 'tech',
      secteur: 'Tech & Logiciel',
      commune: 'LYON',
      notes: 'Créée par test auto',
    }),
  });
  assert.equal(created.status, 201);
  const siren = created.data.company.siren;
  assert.ok(siren.startsWith('MAN-'));

  const patched = await apiJson(`/api/companies/${encodeURIComponent(siren)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'jobs@rocket.invalid', notes: 'Note MAJ' }),
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.company.email, 'jobs@rocket.invalid');
  assert.equal(patched.data.company.mx_valid, null, 'Modifier un email doit réinitialiser mx_valid');

  const bulk = await apiJson('/api/companies/bulk-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sirens: [siren], status: 'interview' }),
  });
  assert.equal(bulk.status, 200);
  assert.equal(bulk.data.updated, 1);

  const deleted = await apiJson('/api/companies/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sirens: [siren] }),
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.data.deleted, 1);
});

test('POST /api/companies/export génère CSV complet, CSV Mailer et JSON', async () => {
  const csvRes = await fetch(`${baseUrl}/api/companies/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sirens: ['900000001'], format: 'full-csv' }),
  });
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.ok(csvText.includes('900000001'));
  assert.ok(csvText.includes('Alpha 01'));

  const jsonRes = await fetch(`${baseUrl}/api/companies/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sirens: ['900000001'], format: 'json' }),
  });
  const jsonBody = await jsonRes.json();
  assert.equal(jsonBody.total, 1);
  assert.equal(jsonBody.companies[0].siren, '900000001');
});

test('Mailer : CRUD templates, protection du template par défaut et preview live', async () => {
  const listBefore = await apiJson('/api/mailer/templates');
  assert.equal(listBefore.status, 200);
  const defaultTpl = listBefore.data.templates.find((t) => t.isDefault);
  assert.ok(defaultTpl);

  // Création
  const created = await apiJson('/api/mailer/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Template Test Auto',
      sectorIds: ['tech'],
      subject: 'Hello {{companyName}} - {{poste}}',
      greetingWithContact: 'Bonjour {{contactName}},',
      defaultGreeting: 'Bonjour l’équipe,',
      message: 'Je postule chez {{companyName}} ({{ville}}).',
      signature: 'Merci,\n{{senderName}}',
      attachments: [],
      isDefault: false,
      isFollowup: false,
    }),
  });
  assert.equal(created.status, 201);
  const tplId = created.data.template.id;

  // Preview avec override
  const preview = await apiJson('/api/mailer/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      siren: '900000001',
      autoMatchSector: false,
      templateId: tplId,
    }),
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.preview.subject, 'Hello Alpha 01 - Lead TypeScript');
  assert.ok(preview.data.preview.body.includes('Alice Martin'));

  // Suppression du template custom
  const delCustom = await apiJson(`/api/mailer/templates/${tplId}`, { method: 'DELETE' });
  assert.equal(delCustom.status, 200);
  assert.equal(delCustom.data.templates.some((t) => t.id === tplId), false);

  // Protection : le template par défaut ne peut pas être supprimé
  const delDef = await apiJson(`/api/mailer/templates/${defaultTpl.id}`, { method: 'DELETE' });
  assert.equal(delDef.status, 200);
  assert.equal(delDef.data.templates.some((t) => t.id === defaultTpl.id), true);
});

test('GET /api/mailer/logs : pagination SQL, filtre statut et détection relance J+7', async () => {
  const all = await apiJson('/api/mailer/logs?page=1&pageSize=25');
  assert.equal(all.status, 200);
  assert.equal(all.data.pagination.total, 2);
  assert.equal(all.data.stats.sent, 1);
  assert.equal(all.data.stats.failed, 1);
  assert.equal(all.data.stats.followupReadyCount, 1);
  assert.deepEqual(all.data.followupReadySirens, ['900000001']);

  const followupOnly = await apiJson('/api/mailer/logs?status=followup_ready');
  assert.equal(followupOnly.data.items.length, 1);
  assert.equal(followupOnly.data.items[0].company_siren, '900000001');
});

test('Validation des jobs : rejette code postal invalide et liste SIREN vide', async () => {
  const badCp = await apiJson('/api/jobs/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codePostal: 'ABC' }),
  });
  assert.equal(badCp.status, 400);

  const emptyEnrich = await apiJson('/api/companies/enrich', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sirens: [] }),
  });
  assert.equal(emptyEnrich.status, 400);
});

test('Compression HTTP gzip active sur les réponses JSON volumineuses', async () => {
  const res = await fetch(`${baseUrl}/api/companies?page=1&pageSize=50`, {
    headers: { 'Accept-Encoding': 'gzip' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-encoding'), 'gzip');
  const payload = await res.json();
  assert.ok(payload.items.length >= 25);
});

test('companyModel.upsertCompanies déduplique les SIREN en lot sans erreur SQL', async () => {
  const { upsertCompanies, listCompanies, deleteCompanies } = await import(
    '../../src/models/index.js'
  );
  await upsertCompanies([
    {
      siren: '999888777',
      raison_sociale: 'BATCH TEST ONE SAS',
      nom_marque: 'Batch Test v1',
      email: 'v1@batchtest.example',
      code_postal: '69001',
      commune: 'LYON',
    },
    {
      siren: '999888777',
      raison_sociale: 'BATCH TEST ONE SAS',
      nom_marque: 'Batch Test v2',
      email: 'v2@batchtest.example',
      code_postal: '69001',
      commune: 'LYON',
    },
  ]);

  const rows = await listCompanies({ sirens: ['999888777'] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].nom_marque, 'Batch Test v2');
  assert.equal(rows[0].email, 'v2@batchtest.example');
  await deleteCompanies(['999888777']);
});

test('DELETE /api/runs/:id supprime un lot (avec ou sans entreprises) et repart à #1 quand plus aucun lot', async () => {
  const { createSearchRun, upsertCompanies, listCompanies } = await import(
    '../../src/models/index.js'
  );

  // Vérifier les runs existants puis créer un 2e lot avec une entreprise dédiée
  const run2 = await createSearchRun({
    codePostal: '17000',
    communeOrigine: 'LA ROCHELLE',
    rayonKm: 20,
    preset: 'custom',
    filters: {},
  });
  assert.ok(run2.id >= 2);

  await upsertCompanies(
    [
      {
        siren: '988777666',
        raison_sociale: 'RUN DELETE TEST SAS',
        nom_marque: 'Run Delete Test',
        email: 'contact@rundelete.example',
        code_postal: '17000',
        commune: 'LA ROCHELLE',
      },
    ],
    run2.id,
    false
  );

  // Supprimer run2 AVEC ses entreprises -> run1 existe encore, donc sequenceReset = false
  const delRun2 = await apiJson(`/api/runs/${run2.id}?deleteCompanies=true`, {
    method: 'DELETE',
  });
  assert.equal(delRun2.status, 200);
  assert.equal(delRun2.data.deleted, true);
  assert.equal(delRun2.data.deletedCompanies, 1);
  assert.equal(delRun2.data.sequenceReset, false);

  const checkDeletedComp = await listCompanies({ sirens: ['988777666'] });
  assert.equal(checkDeletedComp.length, 0);

  // Supprimer le dernier run (#1) SANS supprimer les entreprises -> sequenceReset = true !
  const cfgBefore = await apiJson('/api/config');
  assert.equal(cfgBefore.data.runs.length, 1);
  const lastRunId = cfgBefore.data.runs[0].id;

  const delLast = await apiJson(`/api/runs/${lastRunId}`, { method: 'DELETE' });
  assert.equal(delLast.status, 200);
  assert.equal(delLast.data.remainingRuns, 0);
  assert.equal(delLast.data.sequenceReset, true);

  // La toute prochaine collecte doit impérativement repartir à #1 !
  const freshRun = await createSearchRun({
    codePostal: '75001',
    communeOrigine: 'PARIS',
    rayonKm: 15,
    preset: 'custom',
    filters: {},
  });
  assert.equal(freshRun.id, 1, 'La séquence search_runs doit repartir à #1 quand tous les lots sont supprimés');

  // Bulk delete all runs remet aussi à #1
  const delAll = await apiJson('/api/runs', { method: 'DELETE' });
  assert.equal(delAll.status, 200);
  assert.equal(delAll.data.deletedRuns, 1);
  assert.equal(delAll.data.sequenceReset, true);
});

test('QoS nettoyage : purge entreprises sans email + suppression log individuel et purge échecs', async () => {
  const purgeNoEmail = await apiJson('/api/companies/purge-without-email', { method: 'POST' });
  assert.equal(purgeNoEmail.status, 200);
  assert.equal(purgeNoEmail.data.deleted, 15); // 35 seedées - 20 avec email

  const afterCompanies = await apiJson('/api/companies?page=1&pageSize=25');
  assert.equal(afterCompanies.data.stats.total, 20);

  // Purger uniquement les logs en échec (1 dans les fixtures)
  const purgeFailed = await apiJson('/api/mailer/logs?status=failed', { method: 'DELETE' });
  assert.equal(purgeFailed.status, 200);
  assert.equal(purgeFailed.data.deleted, 1);

  const logsAfter = await apiJson('/api/mailer/logs?page=1&pageSize=25');
  assert.equal(logsAfter.data.stats.failed, 0);
  assert.equal(logsAfter.data.stats.sent, 1);

  // Annulation sur job inconnu -> 404 propre
  const cancel404 = await apiJson('/api/jobs/non-existent-id/cancel', { method: 'POST' });
  assert.equal(cancel404.status, 404);
});

test('GET /api/companies et /sirens avec excludeIgnored=true excluent les entreprises ignorées en SQL', async () => {
  // Passer une entreprise avec email en statut 'ignored'
  const before = await apiJson('/api/companies?onlyWithEmail=true&excludeIgnored=true&pageSize=25');
  const firstSiren = before.data.items[0].siren;
  const totalBefore = before.data.pagination.total;

  await apiJson(`/api/companies/${firstSiren}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'ignored' }),
  });

  const afterPage = await apiJson('/api/companies?onlyWithEmail=true&excludeIgnored=true&pageSize=25');
  const afterSirens = await apiJson('/api/companies/sirens?onlyWithEmail=true&excludeIgnored=true');
  assert.equal(afterPage.data.pagination.total, totalBefore - 1);
  assert.equal(afterSirens.data.total, totalBefore - 1);
  assert.equal(afterSirens.data.sirens.includes(firstSiren), false);

  // Remettre le statut d'origine
  await apiJson(`/api/companies/${firstSiren}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'new' }),
  });
});

test('Blacklist CRUD + exclusion SQL + Import CSV + Analytics & Kanban', async () => {
  // 1. Ajouter un domaine à la blacklist
  const addBl = await apiJson('/api/blacklist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'domain', value: 'https://www.blocked-csv.example/', reason: 'Test' }),
  });
  assert.equal(addBl.status, 201);
  assert.equal(addBl.data.entry.value, 'blocked-csv.example');

  // 2. Import CSV avec une entreprise valide et une entreprise sur le domaine blacklisté
  const csvText = [
    'Entreprise;Email;Ville;Contact',
    'CsvGood SAS;rh@csvgood.example;Lyon;Léa Test',
    'CsvBlocked SAS;rh@blocked-csv.example;Paris;Bob',
  ].join('\n');

  const imp = await apiJson('/api/companies/import-csv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ csvText, defaultPoste: 'Développeur Full-Stack' }),
  });
  assert.equal(imp.status, 201);
  assert.equal(imp.data.imported, 1);
  assert.equal(imp.data.skippedBlacklisted, 1);

  // 3. Analytics & Kanban
  const analytics = await apiJson('/api/analytics');
  assert.equal(analytics.status, 200);
  assert.ok(analytics.data.funnel.total > 0);
  assert.equal(analytics.data.funnel.blacklistCount, 1);
  assert.ok(Array.isArray(analytics.data.bySector));
  assert.ok(Array.isArray(analytics.data.kanban.sent));

  // 4. Nettoyage blacklist
  const delBl = await apiJson(`/api/blacklist/${addBl.data.entry.id}`, { method: 'DELETE' });
  assert.equal(delBl.status, 200);
  assert.equal(delBl.data.entries.length, 0);
});

test('Signature upload/serve/delete, LinkedIn manuel et Lettre de motivation PDF A4', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-api-'));
  const prevSig = process.env.SIGNATURES_DIR;
  const prevCl = process.env.COVER_LETTERS_DIR;
  process.env.SIGNATURES_DIR = path.join(tmpDir, 'sig');
  process.env.COVER_LETTERS_DIR = path.join(tmpDir, 'cl');

  try {
    // 1. Upload signature PNG 1x1
    const tinyPngB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const upSig = await apiJson('/api/mailer/signature', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'ma-signature.png', base64: tinyPngB64 }),
    });
    assert.equal(upSig.status, 201);
    assert.equal(upSig.data.profile.signatureFilename, 'signature.png');

    const imgRes = await fetch(`${baseUrl}/api/mailer/signature/image`);
    assert.equal(imgRes.status, 200);

    // 2. Sauvegarde LinkedIn manuel
    const liRes = await apiJson('/api/mailer/profile/linkedin-manual', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        linkedinUrl: 'https://www.linkedin.com/in/alex-martin-demo',
        headline: 'Lead Dev Full-Stack',
        summary: '8 ans d’expérience web & infrastructure Linux.',
        skills: 'TypeScript, Node.js, PostgreSQL',
      }),
    });
    assert.equal(liRes.status, 200);
    assert.equal(liRes.data.profile.linkedinData.headline, 'Lead Dev Full-Stack');

    // 3. Création / rendu PDF d'une lettre de motivation sur une entreprise existante
    const listRes = await apiJson('/api/companies?page=1&pageSize=5');
    const targetSiren = listRes.data.items[0].siren;

    const putCl = await apiJson(`/api/mailer/cover-letters/${targetSiren}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: 'Candidature spontanée – Support & Développement',
        salutation: 'Madame, Monsieur,',
        paragraphs: [
          'Premier paragraphe ciblé sur l’entreprise.',
          'Second paragraphe appuyé sur le CV en mémoire.',
          'Je vous prie d’agréer, Madame, Monsieur, mes salutations les plus sincères.',
        ],
      }),
    });
    assert.equal(putCl.status, 200);
    assert.equal(putCl.data.hasPdf, true);

    const pdfRes = await fetch(`${baseUrl}/api/mailer/cover-letters/${targetSiren}/pdf`);
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') || '', /application\/pdf/);
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

    // 4. Nettoyage lettre + signature
    const delCl = await apiJson(`/api/mailer/cover-letters/${targetSiren}`, { method: 'DELETE' });
    assert.equal(delCl.status, 200);

    const delSig = await apiJson('/api/mailer/signature', { method: 'DELETE' });
    assert.equal(delSig.status, 200);
    assert.equal(delSig.data.profile.signatureFilename, '');
  } finally {
    process.env.SIGNATURES_DIR = prevSig ?? '';
    process.env.COVER_LETTERS_DIR = prevCl ?? '';
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Personas CRUD + Délivrabilité/Anti-Spam + CRM Timeline + .ics + Brief Entretien + Archive Historique + Nettoyage CV supprimé', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');

  // 1. Personas CRUD & activation
  const pList1 = await apiJson('/api/mailer/personas');
  assert.equal(pList1.status, 200);
  assert.ok(pList1.data.personas.length >= 1);

  const pCreate = await apiJson('/api/mailer/personas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Tech Lead Node',
      defaultPoste: 'Tech Lead Full-Stack',
      stackKeywords: 'node, typescript, postgresql',
    }),
  });
  assert.equal(pCreate.status, 201);
  const newPersonaId = pCreate.data.persona.id;

  const pAct = await apiJson(`/api/mailer/personas/${newPersonaId}/activate`, { method: 'POST' });
  assert.equal(pAct.status, 200);
  assert.equal(pAct.data.profile.defaultPoste, 'Tech Lead Full-Stack');

  const pDel = await apiJson(`/api/mailer/personas/${newPersonaId}`, { method: 'DELETE' });
  assert.equal(pDel.status, 200);

  // 2. Audit délivrabilité & Anti-spam template
  const spamRes = await apiJson('/api/mailer/spam-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject: 'Candidature {{poste}} - Alex Martin',
      message: 'Bonjour, je postule pour le poste de {{poste}} chez {{companyName}}. Voici mon parcours détaillé et mes réalisations récentes en développement web.',
      signature: 'Cordialement,\nAlex Martin',
      attachments: [],
    }),
  });
  assert.equal(spamRes.status, 200);
  assert.equal(spamRes.data.grade, 'A');

  // 3. CRM Timeline + .ics + Brief d'entretien IA (fallback sans clé LLM) + AI Review Queue
  const listRes = await apiJson('/api/companies?page=1&pageSize=3');
  const siren = listRes.data.items[0].siren;

  const addAct = await apiJson(`/api/companies/${siren}/activities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'call', title: 'Appel RH', content: 'Très bon échange téléphonique.' }),
  });
  assert.equal(addAct.status, 201);

  const listAct = await apiJson(`/api/companies/${siren}/activities`);
  assert.equal(listAct.status, 200);
  assert.ok(listAct.data.activities.some((a) => a.id === addAct.data.activity.id));

  const icsRes = await fetch(`${baseUrl}/api/companies/${siren}/calendar.ics`);
  assert.equal(icsRes.status, 200);
  const icsText = await icsRes.text();
  assert.match(icsText, /BEGIN:VCALENDAR/);

  const genBrief = await apiJson(`/api/companies/${siren}/interview-brief/generate`, { method: 'POST' });
  assert.equal(genBrief.status, 200);
  assert.ok(genBrief.data.brief.companySummary);
  assert.ok(Array.isArray(genBrief.data.brief.likelyQuestions));

  const reviewRes = await apiJson('/api/companies/ai-review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sirens: [siren] }),
  });
  assert.equal(reviewRes.status, 200);
  assert.equal(reviewRes.data.items.length, 1);

  await apiJson(`/api/companies/${siren}/activities/${addAct.data.activity.id}`, { method: 'DELETE' });

  // 4. Suppression CV nettoie sender_profile.cvFilename (anti-régression "CV introuvable")
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-att-'));
  const prevAtt = process.env.ATTACHMENTS_DIR;
  process.env.ATTACHMENTS_DIR = tmpDir;
  try {
    const up = await apiJson('/api/mailer/attachments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'Old_CV.pdf',
        base64: Buffer.from('%PDF-1.4 old').toString('base64'),
      }),
    });
    assert.equal(up.status, 201);
    await apiJson('/api/mailer/attachments/Old_CV.pdf', { method: 'DELETE' });
    const profRes = await apiJson('/api/mailer/profile');
    assert.notEqual(profRes.data.profile.cvFilename, 'Old_CV.pdf');
  } finally {
    process.env.ATTACHMENTS_DIR = prevAtt ?? '';
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 5. Détail archive Historique
  const logsRes = await apiJson('/api/mailer/logs?page=1&pageSize=5');
  assert.equal(logsRes.status, 200);
  assert.ok(Array.isArray(logsRes.data.followupStep1Sirens));
  assert.ok(Array.isArray(logsRes.data.followupStep2Sirens));
  if (logsRes.data.items.length > 0) {
    const detail = await apiJson(`/api/mailer/logs/${logsRes.data.items[0].id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.log.id, logsRes.data.items[0].id);
  }

  // 6. Nouveaux endpoints BODACC / LBA (validation code postal) + persistance fiabilité email & ATS
  const badBodacc = await apiJson('/api/jobs/bodacc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codePostal: 'abc' }),
  });
  assert.equal(badBodacc.status, 400);

  const badLba = await apiJson('/api/jobs/lba', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codePostal: '123' }),
  });
  assert.equal(badLba.status, 400);

  const badLbb = await apiJson('/api/jobs/la-bonne-boite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codePostal: '123' }),
  });
  assert.equal(badLbb.status, 400);

  const badBoamp = await apiJson('/api/jobs/boamp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codePostal: 'xyz' }),
  });
  assert.equal(badBoamp.status, 400);

  const badInpi = await apiJson('/api/enrichment/inpi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(badInpi.status, 400);

  const cfgRes = await apiJson('/api/config');
  assert.equal(cfgRes.status, 200);
  assert.equal(typeof cfgRes.data.inpi?.configured, 'boolean');
  assert.equal(typeof cfgRes.data.laBonneBoite?.configured, 'boolean');

  const patchTrust = await apiJson(`/api/companies/${siren}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email_verification_status: 'verified',
      email_trust_score: 95,
      email_trust_grade: 'A+',
      ats_provider: 'Welcome to the Jungle',
    }),
  });
  assert.equal(patchTrust.status, 200);
  assert.equal(patchTrust.data.company.email_trust_grade, 'A+');
  assert.equal(patchTrust.data.company.ats_provider, 'Welcome to the Jungle');
});


test('Nettoyage disque en cascade : suppression/purge logs efface sent_archive et suppression entreprise/lot efface les PDF cover-letters', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');

  const tmpArchiveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-api-arch-'));
  const tmpCoverDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-api-cl-'));
  const prevArchive = process.env.SENT_ARCHIVE_DIR;
  const prevCover = process.env.COVER_LETTERS_DIR;
  process.env.SENT_ARCHIVE_DIR = tmpArchiveDir;
  process.env.COVER_LETTERS_DIR = tmpCoverDir;

  try {
    // 1. Suppression d'un log individuel et purge globale suppriment data/sent_archive/<id>/
    const ins1 = await pool.query(
      `INSERT INTO email_logs (company_siren, company_name, recipient_email, subject, body, status)
       VALUES (NULL, 'ArchiveOne', 'one@archive.test', 'Test 1', 'Body 1', 'sent') RETURNING id`
    );
    const ins2 = await pool.query(
      `INSERT INTO email_logs (company_siren, company_name, recipient_email, subject, body, status)
       VALUES (NULL, 'ArchiveTwo', 'two@archive.test', 'Test 2', 'Body 2', 'failed') RETURNING id`
    );
    const id1 = ins1.rows[0].id;
    const id2 = ins2.rows[0].id;

    const dir1 = path.join(tmpArchiveDir, String(id1));
    const dir2 = path.join(tmpArchiveDir, String(id2));
    fs.mkdirSync(dir1, { recursive: true });
    fs.mkdirSync(dir2, { recursive: true });
    fs.writeFileSync(path.join(dir1, 'CV.pdf'), '%PDF-1.4');
    fs.writeFileSync(path.join(dir2, 'Lettre.pdf'), '%PDF-1.4');

    const del1 = await apiJson(`/api/mailer/logs/${id1}`, { method: 'DELETE' });
    assert.equal(del1.status, 200);
    assert.equal(del1.data.deletedArchives, 1);
    assert.equal(fs.existsSync(dir1), false);
    assert.equal(fs.existsSync(dir2), true);

    const purgeFailed = await apiJson('/api/mailer/logs?status=failed', { method: 'DELETE' });
    assert.equal(purgeFailed.status, 200);
    assert.equal(fs.existsSync(dir2), false);

    // 2. Suppression d'une entreprise supprime son PDF de lettre de motivation
    const c1 = await apiJson('/api/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nom_marque: 'CoverDeleteCo', email: 'rh@cover-del.test' }),
    });
    const siren1 = c1.data.company.siren;
    const pdf1 = path.join(tmpCoverDir, `${siren1}.pdf`);
    fs.writeFileSync(pdf1, '%PDF-1.4');
    await pool.query(
      `INSERT INTO cover_letters (siren, subject, pdf_filename) VALUES ($1, 'LM', $2)`,
      [siren1, `${siren1}.pdf`]
    );

    const delCo = await apiJson('/api/companies/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sirens: [siren1] }),
    });
    assert.equal(delCo.status, 200);
    assert.equal(fs.existsSync(pdf1), false);

    // 3. Purge sans email supprime le PDF associé
    const c2 = await apiJson('/api/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nom_marque: 'NoEmailCoverCo', email: '' }),
    });
    const siren2 = c2.data.company.siren;
    const pdf2 = path.join(tmpCoverDir, `${siren2}.pdf`);
    fs.writeFileSync(pdf2, '%PDF-1.4');
    await pool.query(
      `INSERT INTO cover_letters (siren, subject, pdf_filename) VALUES ($1, 'LM2', $2)`,
      [siren2, `${siren2}.pdf`]
    );

    const purgeNoEmail = await apiJson('/api/companies/purge-without-email', { method: 'POST' });
    assert.equal(purgeNoEmail.status, 200);
    assert.equal(fs.existsSync(pdf2), false);

    // 4. Suppression d'un lot avec deleteCompanies=true supprime le PDF associé
    const runRes = await pool.query(
      `INSERT INTO search_runs (code_postal, commune_origine, rayon_km, preset, total_found)
       VALUES ('17000', 'La Rochelle', 20, 'custom', 1) RETURNING id`
    );
    const runId = runRes.rows[0].id;
    const siren3 = 'RUNCL0001';
    await pool.query(
      `INSERT INTO companies (siren, nom_marque, email, last_run_id) VALUES ($1, 'RunCoverCo', 'a@r.test', $2)`,
      [siren3, runId]
    );
    const pdf3 = path.join(tmpCoverDir, `${siren3}.pdf`);
    fs.writeFileSync(pdf3, '%PDF-1.4');
    await pool.query(
      `INSERT INTO cover_letters (siren, subject, pdf_filename) VALUES ($1, 'LM3', $2)`,
      [siren3, `${siren3}.pdf`]
    );

    const delRun = await apiJson(`/api/runs/${runId}?deleteCompanies=true`, { method: 'DELETE' });
    assert.equal(delRun.status, 200);
    assert.equal(delRun.data.deletedCoverLetters, 1);
    assert.equal(fs.existsSync(pdf3), false);
  } finally {
    process.env.SENT_ARCHIVE_DIR = prevArchive ?? '';
    process.env.COVER_LETTERS_DIR = prevCover ?? '';
    fs.rmSync(tmpArchiveDir, { recursive: true, force: true });
    fs.rmSync(tmpCoverDir, { recursive: true, force: true });
  }
});


test('GET /api/jobs/active retourne la liste des jobs en cours pour reconnexion automatique', async () => {
  const res = await apiJson('/api/jobs/active');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data.jobs));
});
