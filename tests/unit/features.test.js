import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { isCompanyBlacklisted, normalizeBlacklistValue } from '../../src/models/index.js';
import {
  boampService,
  bodaccService,
  candidateProfileService,
  coverLetterService,
  csvImportService,
  deliverabilityService,
  emailReliabilityService,
  franceTravailService,
  icsService,
  imapService,
  inpiRneService,
  laBonneBoiteService,
  lbaService,
  mailerService,
  websiteScraperService,
} from '../../src/services/index.js';

test('imapService.classifyIncomingImapMessage distingue réponse humaine et bounce Mailer-Daemon', () => {
  const indexes = {
    knownEmails: new Set(['rh@acme.example', 'dead@invalid.example']),
    byMessageId: new Map([
      ['msg-123@example.com', { company_siren: '111111111', company_name: 'Acme', recipient_email: 'rh@acme.example' }],
    ]),
    byEmail: new Map([
      ['rh@acme.example', { company_siren: '111111111', company_name: 'Acme', recipient_email: 'rh@acme.example' }],
      ['dead@invalid.example', { company_siren: '222222222', company_name: 'DeadCorp', recipient_email: 'dead@invalid.example' }],
    ]),
  };

  const reply = imapService.classifyIncomingImapMessage(
    {
      fromEmail: 'recruteur@acme.example',
      subject: 'Re: Candidature',
      inReplyTo: '<msg-123@example.com>',
      bodySnippet: 'Bonjour, merci pour votre CV !',
    },
    indexes
  );
  assert.equal(reply?.kind, 'reply');
  assert.equal(reply?.siren, '111111111');

  const bounce = imapService.classifyIncomingImapMessage(
    {
      fromEmail: 'MAILER-DAEMON@smtp.example.com',
      subject: 'Delivery Status Notification (Failure)',
      inReplyTo: '',
      bodySnippet: '550 5.1.1 User unknown: dead@invalid.example',
    },
    indexes
  );
  assert.equal(bounce?.kind, 'bounce');
  assert.equal(bounce?.siren, '222222222');
});

test('blacklistModel normalise domaines/SIREN et filtre correctement les entreprises', () => {
  assert.equal(normalizeBlacklistValue('domain', 'https://www.ESN-Spam.FR/contact'), 'esn-spam.fr');
  assert.equal(normalizeBlacklistValue('siren', '123 456 789'), '123456789');

  const sets = {
    sirens: new Set(['999000111']),
    domains: new Set(['esn-spam.fr']),
    emails: new Set(['stop@acme.example']),
  };

  assert.equal(isCompanyBlacklisted({ siren: '999000111', email: '' }, sets), true);
  assert.equal(isCompanyBlacklisted({ siren: '111', email: 'rh@esn-spam.fr' }, sets), true);
  assert.equal(isCompanyBlacklisted({ siren: '222', email: 'stop@acme.example' }, sets), true);
  assert.equal(isCompanyBlacklisted({ siren: '333', email: 'rh@good.example' }, sets), false);
});

test('csvImportService parse CSV (; ou , avec guillemets) et infère le mapping colonnes', () => {
  const csv = '\uFEFFEntreprise;Email;Ville;Contact\n"Acme;Tech";rh@acme.example;Lyon;Camille Durand\n';
  const parsed = csvImportService.parseCsvText(csv);
  assert.equal(parsed.delimiter, ';');
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].Entreprise, 'Acme;Tech');

  const mapping = csvImportService.inferColumnMapping(parsed.headers);
  assert.equal(mapping.nom_marque, 'Entreprise');
  assert.equal(mapping.email, 'Email');
  assert.equal(mapping.commune, 'Ville');
  assert.equal(mapping.contact_name, 'Contact');
});

test('mailerService : isWithinBusinessHours et substitution {{icebreaker}}', () => {
  assert.equal(mailerService.isWithinBusinessHours(new Date('2026-12-09T10:30:00')), true); // Mercredi 10h30
  assert.equal(mailerService.isWithinBusinessHours(new Date('2026-12-09T21:00:00')), false); // Mercredi 21h
  assert.equal(mailerService.isWithinBusinessHours(new Date('2026-12-13T11:00:00')), false); // Dimanche 11h

  const rendered = mailerService.buildEmailContent(
    {
      nom_marque: 'Acme Tech',
      email: 'rh@acme.example',
      icebreaker: 'Votre plateforme SaaS industrielle m’intéresse particulièrement.',
    },
    {
      firstName: 'Alex',
      lastName: 'Martin',
      email: 'alex@example.com',
      defaultPoste: 'Développeur Full-Stack',
      subject: 'Candidature {{poste}}',
      greetingWithContact: 'Bonjour {{contactName}},',
      defaultGreeting: 'Madame, Monsieur,',
      message: '{{icebreaker}}\nVoici mon CV.',
      signature: '{{senderName}}',
    }
  );
  assert.match(rendered.body, /plateforme SaaS industrielle/);
  assert.deepEqual(rendered.missingKeys, []);
});

test('coverLetterService.renderCoverLetterPdf génère un PDF A4 valide avec en-têtes et signature PNG', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-pdf-'));
  const sigPath = path.join(tmpDir, 'sig.png');
  const outPdf = path.join(tmpDir, 'letter.pdf');

  // PNG 1x1 valide
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
  fs.writeFileSync(sigPath, tinyPng);

  const prevSigDir = process.env.SIGNATURES_DIR;
  process.env.SIGNATURES_DIR = tmpDir;
  try {
    await coverLetterService.renderCoverLetterPdf({
      company: {
        nom_marque: 'Acme Services',
        adresse_postale: '12 avenue des Tests',
        code_postal: '69001',
        commune: 'Lyon',
      },
      profile: {
        firstName: 'Alex',
        lastName: 'Martin',
        addressLine: '10 rue de la République',
        postalCode: '69002',
        city: 'Lyon',
        phone: '06 00 00 00 00',
        email: 'alex.martin@example.com',
        signatureFilename: 'sig.png',
      },
      subject: 'Candidature spontanée – Développeur Full-Stack',
      salutation: 'Madame, Monsieur,',
      paragraphs: [
        'Implanté à Lyon, je vous adresse ma candidature spontanée.',
        'Mon expérience couvre le développement web et l’infrastructure.',
        'Je vous prie d’agréer, Madame, Monsieur, mes salutations distinguées.',
      ],
      outputPath: outPdf,
    });

    const buf = fs.readFileSync(outPdf);
    assert.ok(buf.length > 1000, 'PDF généré trop petit');
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
  } finally {
    process.env.SIGNATURES_DIR = prevSigDir ?? '';
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('candidateProfileService.buildCandidateContextText fusionne CV et LinkedIn en contexte propre', () => {
  const ctx = candidateProfileService.buildCandidateContextText({
    firstName: 'Alex',
    lastName: 'Martin',
    city: 'Lyon',
    postalCode: '69001',
    defaultPoste: 'Développeur Full-Stack',
    cvParsed: {
      headline: 'Lead Dev Full-Stack',
      summary: '8 ans d’expérience Node/React.',
      skills: ['TypeScript', 'PostgreSQL'],
      experiences: [{ role: 'CTO', company: 'DemoCo', period: '2022-2026', highlights: ['Infra Linux'] }],
    },
    linkedinData: {
      headline: 'Architecte Web',
      summary: 'Relation client & gestion équipe.',
      skills: ['Docker'],
      experiences: [],
    },
  });
  assert.match(ctx, /Alex Martin/);
  assert.match(ctx, /Lead Dev Full-Stack/);
  assert.match(ctx, /Architecte Web/);
  assert.match(ctx, /Infra Linux/);
});

test('candidateProfileService.fetchScrapingdogProfile gère 202 (file d’attente), 403 (quota) et timeout', async () => {
  let calls = 0;
  const queuedThenOk = await candidateProfileService.fetchScrapingdogProfile('john-doe', 'tok', {
    queueWaitMs: 5,
    maxQueueRetries: 2,
    fetcher: async () => {
      calls += 1;
      if (calls === 1) return { status: 202, ok: false };
      return {
        status: 200,
        ok: true,
        json: async () => [{ headline: 'Tech Lead', about: 'Bio complète', experience: [] }],
      };
    },
  });
  assert.equal(queuedThenOk.ok, true);
  assert.equal(calls, 2);
  assert.equal(queuedThenOk.data.headline, 'Tech Lead');

  const quotaRes = await candidateProfileService.fetchScrapingdogProfile('john-doe', 'tok', {
    fetcher: async () => ({
      status: 403,
      ok: false,
      text: async () => '{"message":"Limit reached"}',
    }),
  });
  assert.equal(quotaRes.ok, false);
  assert.equal(quotaRes.reason, 'quota');

  const timeoutRes = await candidateProfileService.fetchScrapingdogProfile('john-doe', 'tok', {
    timeoutMs: 90000,
    fetcher: async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    },
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.reason, 'timeout');
  assert.match(timeoutRes.message, /90 s/);
});

test('franceTravailService.mapFranceTravailOfferToCompany mappe SIRET, email, offre et filtre confidentiel', () => {
  const confidential = franceTravailService.mapFranceTravailOfferToCompany({
    entreprise: { nom: 'Confidentiel' },
    intitule: 'Dev',
  });
  assert.equal(confidential, null);

  const mapped = franceTravailService.mapFranceTravailOfferToCompany(
    {
      id: 'FT12345',
      intitule: 'Développeur Full-Stack React/Node',
      typeContratLibelle: 'CDI',
      entreprise: { nom: 'Atelier Web SAS', siret: '12345678900014' },
      lieuTravail: { codePostal: '17000', libelle: '17 - LA ROCHELLE', latitude: 46.16, longitude: -1.15 },
      secteurActivite: '62.01Z',
      contact: { nom: 'Claire Martin', courriel: 'recrutement@atelierweb.example' },
      origineOffre: { urlOrigine: 'https://candidat.francetravail.fr/offres/FT12345' },
    },
    { lat: 46.16, lon: -1.15, codePostal: '17000', commune: 'La Rochelle' }
  );
  assert.ok(mapped);
  assert.equal(mapped.company.siren, '123456789');
  assert.equal(mapped.company.email, 'recrutement@atelierweb.example');
  assert.equal(mapped.company.poste, 'Développeur Full-Stack React/Node');
  assert.equal(mapped.company.priorite, 'A');
  assert.equal(mapped.offer.contractType, 'CDI');
});

test('deliverabilityService : audit DNS SPF/DMARC/DKIM, score anti-spam et warm-up progressif', async () => {
  const auditOk = await deliverabilityService.auditDomainDeliverability('contact@mon-domaine.fr', {
    dnsResolver: {
      resolveTxt: async (host) => {
        if (host === 'mon-domaine.fr') return [['v=spf1 include:_spf.example.com ~all']];
        if (host === '_dmarc.mon-domaine.fr') return [['v=DMARC1; p=quarantine;']];
        if (host === 'default._domainkey.mon-domaine.fr') return [['v=DKIM1; p=ABC123']];
        return [];
      },
      resolveMx: async () => [{ exchange: 'mx.mon-domaine.fr', priority: 10 }],
    },
  });
  assert.equal(auditOk.grade, 'A');
  assert.equal(auditOk.score, 100);

  const cleanSpam = deliverabilityService.analyzeTemplateSpamScore({
    subject: 'Candidature {{poste}} - Alex Martin',
    message:
      'Bonjour,\n\nJe souhaite vous proposer ma candidature pour le poste de {{poste}} au sein de {{companyName}}. Fort de 6 ans d’expérience en développement web, je serais ravi d’échanger avec vous.',
    signature: 'Cordialement,\nAlex Martin',
    attachmentSizesBytes: [350_000],
  });
  assert.equal(cleanSpam.grade, 'A');

  const badSpam = deliverabilityService.analyzeTemplateSpamScore({
    subject: 'URGENT!!! OFFRE EXCEPTIONNELLE GRATUIT 100%!!!',
    message: 'Cliquez ici https://a.test https://b.test https://c.test https://d.test',
    signature: '',
    attachmentSizesBytes: [9 * 1024 * 1024],
  });
  assert.ok(badSpam.score < 50);

  const day1 = deliverabilityService.computeEffectiveDailyLimit(
    { dailyLimit: 35, warmupEnabled: true, warmupStartDate: '2026-12-11' },
    new Date('2026-12-11T12:00:00Z')
  );
  assert.equal(day1.effectiveLimit, 5);
  assert.equal(day1.warmupActive, true);

  const day16 = deliverabilityService.computeEffectiveDailyLimit(
    { dailyLimit: 35, warmupEnabled: true, warmupStartDate: '2026-11-20' },
    new Date('2026-12-11T12:00:00Z')
  );
  assert.equal(day16.effectiveLimit, 35);
});

test('icsService.buildInterviewIcs génère un événement calendrier RFC 5545 valide', () => {
  const ics = icsService.buildInterviewIcs({
    company: {
      siren: '555000111',
      nom_marque: 'Tech Demo',
      poste: 'Développeur Full-Stack',
      contact_name: 'Claire',
      email: 'claire@techdemo.example',
      status: 'interview',
    },
    dateIso: '2026-12-20T10:00:00.000Z',
    durationMinutes: 60,
  });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, /SUMMARY:Entretien — Tech Demo/);
  assert.match(ics, /DTSTART:20261220T100000Z/);
  assert.match(ics, /DTEND:20261220T110000Z/);
  assert.match(ics, /END:VCALENDAR/);
});

test('mailerService archive localement les pièces jointes envoyées dans SENT_ARCHIVE_DIR', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-archive-'));
  const prevDir = process.env.SENT_ARCHIVE_DIR;
  process.env.SENT_ARCHIVE_DIR = path.join(tmpDir, 'archive');

  try {
    const srcPdf = path.join(tmpDir, 'CV_Demo.pdf');
    fs.writeFileSync(srcPdf, '%PDF-1.4 demo content', 'ascii');
    const archived = mailerService.archiveSentEmailSnapshot(
      {
        id: 42,
        company_siren: '123456789',
        company_name: 'DemoCo',
        recipient_email: 'rh@democo.example',
        subject: 'Candidature Test',
        body: 'Bonjour',
      },
      [{ filename: 'CV_Demo.pdf', path: srcPdf }]
    );
    assert.equal(archived.length, 1);
    const listed = mailerService.listArchivedAttachmentsForLog(42);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].filename, 'CV_Demo.pdf');
    const resolved = mailerService.getArchivedAttachmentPath(42, 'CV_Demo.pdf');
    assert.ok(resolved && fs.existsSync(resolved));
  } finally {
    process.env.SENT_ARCHIVE_DIR = prevDir ?? '';
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('emailReliabilityService : SMTP RCPT TO (verified / catch_all / 550 / fallback mx_only) + filtre agence web + score A+/D', async () => {
  emailReliabilityService.resetEmailReliabilityCaches();

  const mockDns = {
    resolveMx: async () => [{ exchange: 'mx.acme.example', priority: 10 }],
  };

  // 1. Boîte confirmée (250 sur vraie adresse, 550 sur fausse adresse catch-all)
  const verified = await emailReliabilityService.verifyEmailSmtp('recrutement@acme-verified.example', {
    dnsResolver: mockDns,
    probeFn: async (_host, addr) =>
      addr.includes('nonexistent') ? { outcome: 'rejected', code: 550 } : { outcome: 'accepted', code: 250 },
  });
  assert.equal(verified.status, 'verified');
  assert.equal(verified.mxValid, true);

  // 2. Domaine Catch-All (250 sur vraie ET fausse adresse)
  const catchAll = await emailReliabilityService.verifyEmailSmtp('contact@acme-catchall.example', {
    dnsResolver: mockDns,
    probeFn: async () => ({ outcome: 'accepted', code: 250 }),
  });
  assert.equal(catchAll.status, 'catch_all');

  // 3. Boîte rejetée 550
  const rejected = await emailReliabilityService.verifyEmailSmtp('ghost@acme-rejected.example', {
    dnsResolver: mockDns,
    probeFn: async () => ({ outcome: 'rejected', code: 550 }),
  });
  assert.equal(rejected.status, 'invalid');
  assert.equal(rejected.mxValid, false);

  // 4. Port 25 filtré -> dégrade proprement en mx_only
  const portBlocked = await emailReliabilityService.verifyEmailSmtp('rh@acme-blocked.example', {
    dnsResolver: mockDns,
    probeFn: async () => ({ outcome: 'inconclusive', code: 0, reason: 'timeout' }),
  });
  assert.equal(portBlocked.status, 'mx_only');
  assert.equal(portBlocked.mxValid, true);

  // 5. Filtre anti-faux-positifs agence web + score A+ vs D
  assert.equal(
    emailReliabilityService.isLikelyWebAgencyEmail(
      'contact@agence-pixel-studio.fr',
      'https://www.boulangerie-dupont.fr',
      'Boulangerie Dupont'
    ),
    true
  );
  assert.equal(
    emailReliabilityService.isLikelyWebAgencyEmail(
      'recrutement@boulangerie-dupont.fr',
      'https://www.boulangerie-dupont.fr',
      'Boulangerie Dupont'
    ),
    false
  );

  const trustAPlus = emailReliabilityService.computeEmailTrustScore({
    email: 'recrutement@boulangerie-dupont.fr',
    siteWeb: 'https://www.boulangerie-dupont.fr',
    companyName: 'Boulangerie Dupont',
    verificationStatus: 'verified',
    mxValid: true,
  });
  assert.equal(trustAPlus.grade, 'A+');

  const trustAgency = emailReliabilityService.computeEmailTrustScore({
    email: 'contact@agence-pixel-studio.fr',
    siteWeb: 'https://www.boulangerie-dupont.fr',
    companyName: 'Boulangerie Dupont',
    verificationStatus: 'mx_only',
    mxValid: true,
  });
  assert.equal(trustAgency.grade, 'D');
});

test('websiteScraperService : extraction JSON-LD schema.org + détection des portails ATS publics', () => {
  const html = `
    <html>
      <head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Organization",
            "name": "Atelier Maritime",
            "email": "mailto:jobs@atelier-maritime.fr",
            "telephone": "+33 5 46 11 22 33",
            "sameAs": ["https://www.linkedin.com/company/atelier-maritime/"]
          }
        </script>
      </head>
      <body>
        <a href="https://www.welcometothejungle.com/fr/companies/atelier-maritime/jobs">Nous recrutons</a>
      </body>
    </html>
  `;
  const ld = websiteScraperService.extractStructuredDataFromHtml(html);
  assert.deepEqual(ld.emails, ['jobs@atelier-maritime.fr']);
  assert.equal(ld.phones[0], '05 46 11 22 33');
  assert.equal(ld.linkedinUrl, 'https://www.linkedin.com/company/atelier-maritime');

  const ats = websiteScraperService.detectAtsPortal(html);
  assert.equal(ats.atsProvider, 'Welcome to the Jungle');
  assert.match(ats.atsUrl, /welcometothejungle\.com/);
});

test('bodaccService.mapBodaccRecordToCompany parse une création SAS et filtre SCI / personnes physiques', () => {
  const sci = bodaccService.mapBodaccRecordToCompany({
    registre: ['900111222'],
    commercant: 'SCI LES PALMIERS',
    familleavis: 'creation',
    listepersonnes: JSON.stringify({ personne: { typePersonne: 'pm', formeJuridique: 'Société civile immobilière', denomination: 'SCI LES PALMIERS' } }),
  });
  assert.equal(sci, null);

  const sas = bodaccService.mapBodaccRecordToCompany({
    registre: ['912 345 678', '912345678'],
    commercant: 'NOVA TECH SAS',
    cp: '17000',
    ville: 'La Rochelle',
    familleavis: 'creation',
    familleavis_lib: 'Créations',
    dateparution: '2026-12-10',
    listepersonnes: JSON.stringify({
      personne: {
        typePersonne: 'pm',
        formeJuridique: 'Société par actions simplifiée',
        denomination: 'NOVA TECH SAS',
        administration: 'Président : Dupont Claire',
        capital: { montantCapital: '50000', devise: 'EUR' },
      },
    }),
    listeetablissements: JSON.stringify({ etablissement: { activite: 'Édition de logiciels SaaS' } }),
  });
  assert.ok(sas);
  assert.equal(sas.company.siren, '912345678');
  assert.equal(sas.company.dirigeant, 'Dupont Claire');
  assert.equal(sas.company.source_contact, 'bodacc');
});

test('lbaService.mapLbaResponseToCompanies extrait offres + entreprises fort potentiel et note email A+', () => {
  const entries = lbaService.mapLbaResponseToCompanies(
    {
      lbaJobs: {
        results: [
          {
            id: 'lba-1',
            title: 'Développeur Full-Stack Node/React',
            company: { name: 'Oceanic Digital', siret: '88877766600012' },
            place: { city: 'La Rochelle', zipCode: '17000', latitude: 46.16, longitude: -1.15 },
            contact: { email: 'recrutement@oceanic-digital.fr', phone: '0546001122' },
            nafs: [{ code: '62.01Z', label: 'Programmation informatique' }],
          },
        ],
      },
    },
    { lat: 46.16, lon: -1.15, codePostal: '17000', commune: 'La Rochelle' }
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].company.siren, '888777666');
  assert.equal(entries[0].company.email, 'recrutement@oceanic-digital.fr');
  assert.equal(entries[0].company.email_trust_grade, 'A+');
  assert.equal(entries[0].offers.length, 1);
});

test('laBonneBoiteService.mapLaBonneBoiteResponseToCompanies mappe potentiel embauche, SIRET et contact', () => {
  const companies = laBonneBoiteService.mapLaBonneBoiteResponseToCompanies(
    {
      items: [
        {
          siret: '55544433300019',
          company_name: 'ATLANTIC CLOUD SAS',
          office_name: 'Atlantic Cloud',
          naf: '6201Z',
          naf_label: 'Programmation informatique',
          city: 'La Rochelle',
          postcode: '17000',
          location: { lat: 46.16, lon: -1.15 },
          hiring_potential: 88,
          headcount_min: 20,
          headcount_max: 49,
          email: 'jobs@atlantic-cloud.fr',
          phone: '0546112233',
          website: 'atlantic-cloud.fr',
        },
      ],
    },
    { lat: 46.16, lon: -1.15, codePostal: '17000', commune: 'La Rochelle' }
  );
  assert.equal(companies.length, 1);
  assert.equal(companies[0].siren, '555444333');
  assert.equal(companies[0].email, 'jobs@atlantic-cloud.fr');
  assert.equal(companies[0].site_web, 'https://atlantic-cloud.fr');
  assert.equal(companies[0].source_contact, 'la-bonne-boite');
  assert.equal(companies[0].priorite, 'A');
  assert.ok(companies[0].notes.includes('88/100'));
});

test('boampService.mapBoampRecordToCompanies extrait titulaires EFORMS et filtre le bruit public', () => {
  const companies = boampService.mapBoampRecordToCompanies(
    {
      objet: 'Refonte du portail numérique et développement React/Node',
      nomacheteur: 'Agglomération de La Rochelle',
      dateparution: '2026-12-01',
      url_avis: 'https://www.boamp.fr/pages/avis/?q=idweb:26-9999',
      code_departement: ['17'],
      titulaire: ['AGENCE NUMERO UN SAS', 'Commune de Test'],
      donnees: JSON.stringify({
        EFORMS: {
          ContractAwardNotice: {
            'ext:UBLExtensions': {
              'ext:UBLExtension': {
                'ext:ExtensionContent': {
                  'efext:EformsExtension': {
                    'efac:Organizations': {
                      'efac:Organization': [
                        {
                          'efac:Company': {
                            'cac:PartyName': { 'cbc:Name': 'AGENCE NUMERO UN SAS' },
                            'cac:PartyLegalEntity': { 'cbc:CompanyID': '77788899900014' },
                            'cac:Contact': {
                              'cbc:ElectronicMail': 'contact@agence-numero-un.fr',
                              'cbc:Telephone': '0546998877',
                            },
                            'cbc:WebsiteURI': 'https://agence-numero-un.fr',
                            'cac:PostalAddress': {
                              'cbc:CityName': 'La Rochelle',
                              'cbc:PostalZone': '17000',
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
      }),
    },
    { codePostal: '17000', department: '17', commune: 'La Rochelle' }
  );
  assert.equal(companies.length, 1);
  assert.equal(companies[0].siren, '777888999');
  assert.equal(companies[0].email, 'contact@agence-numero-un.fr');
  assert.equal(companies[0].source_contact, 'boamp');
  assert.match(companies[0].notes, /Agglomération de La Rochelle/);
});

test('inpiRneService extrait dirigeants physiques, capital social et applique idempotemment sur une entreprise', () => {
  const insights = inpiRneService.extractInpiCompanyInsights({
    siren: '912345678',
    formality: {
      historique: [{ dateIntegration: '2026-11-15', libelleEvenement: 'Augmentation de capital' }],
      content: {
        personneMorale: {
          identite: {
            entreprise: { formeJuridique: 'SAS' },
            description: { montantCapital: 250000, deviseCapital: 'EUR', objet: 'Édition logicielle' },
          },
          composition: {
            pouvoirs: [
              {
                roleEntreprise: '71',
                individu: { descriptionPersonne: { nom: 'MARTIN', prenoms: ['Luc'] } },
              },
              {
                roleEntreprise: '30',
                individu: { descriptionPersonne: { nom: 'DUPONT', prenoms: ['Claire'] } },
              },
            ],
            dirigeants: [
              { typePersonne: 'PERSONNE_MORALE', denomination: 'HOLDING ALPHA' },
            ],
          },
        },
      },
    },
  });

  assert.ok(insights);
  assert.equal(insights.primaryDirigeant.name, 'Claire Dupont');
  assert.equal(insights.primaryDirigeant.role, 'Président');
  assert.match(insights.capitalLabel, /250.*€/);
  assert.ok(insights.summaryNote.includes('[INPI RNE]'));

  const company = { siren: '912345678', dirigeant: '', contact_name: '', email: 'bonjour@test.fr', notes: '' };
  const sources = new Set();
  const changed1 = inpiRneService.applyInpiInsightsToCompany(company, insights, sources);
  assert.equal(changed1, true);
  assert.equal(company.dirigeant, 'Claire Dupont (Président)');
  assert.equal(company.contact_name, 'Claire Dupont');
  assert.ok(sources.has('inpi-rne'));

  const noteAfter1 = company.notes;
  inpiRneService.applyInpiInsightsToCompany(company, insights, sources);
  assert.equal(company.notes, noteAfter1);
});


test('mailerService.deleteSentArchiveForLogIds nettoie les archives disque et archiveSentEmailSnapshot évite les résidus sur réutilisation d’ID', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-arch-del-'));
  const prevDir = process.env.SENT_ARCHIVE_DIR;
  process.env.SENT_ARCHIVE_DIR = tmpDir;
  try {
    const dir1 = path.join(tmpDir, '1');
    const dir2 = path.join(tmpDir, '2');
    const staleFile = path.join(dir1, 'Ancien_CV.pdf');
    fs.mkdirSync(dir1, { recursive: true });
    fs.mkdirSync(dir2, { recursive: true });
    fs.writeFileSync(staleFile, '%PDF-stale');
    fs.writeFileSync(path.join(dir2, 'email.json'), '{}');

    // Réécriture sur ID=1 doit nettoyer l'ancien fichier résiduel
    const cvPath = path.join(tmpDir, 'Nouveau_CV.pdf');
    fs.writeFileSync(cvPath, '%PDF-new');
    mailerService.archiveSentEmailSnapshot(
      { id: 1, company_siren: '111111111', recipient_email: 'a@b.fr', subject: 'Test', body: 'Hello' },
      [{ filename: 'Nouveau_CV.pdf', path: cvPath }]
    );
    assert.equal(fs.existsSync(staleFile), false);
    assert.equal(fs.existsSync(path.join(dir1, 'Nouveau_CV.pdf')), true);

    // Suppression ciblée + protection traversal
    const removed = mailerService.deleteSentArchiveForLogIds([1, '../etc', -5, 0]);
    assert.equal(removed, 1);
    assert.equal(fs.existsSync(dir1), false);
    assert.equal(fs.existsSync(dir2), true);

    // Purge complète des dossiers numériques orphelins
    const purged = mailerService.deleteSentArchiveForLogIds([], { purgeAllNumericDirs: true });
    assert.equal(purged, 1);
    assert.equal(fs.existsSync(dir2), false);
  } finally {
    process.env.SENT_ARCHIVE_DIR = prevDir ?? '';
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('coverLetterService.deleteCoverLetterFiles supprime les PDF ciblés sans sortir du dossier', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-sender-cl-del-'));
  const prevDir = process.env.COVER_LETTERS_DIR;
  process.env.COVER_LETTERS_DIR = tmpDir;
  try {
    const f1 = path.join(tmpDir, '111222333.pdf');
    const f2 = path.join(tmpDir, 'keep.pdf');
    fs.writeFileSync(f1, '%PDF-1.4');
    fs.writeFileSync(f2, '%PDF-1.4');

    const removed = coverLetterService.deleteCoverLetterFiles([
      { siren: '111222333', pdfFilename: '111222333.pdf' },
      { siren: '999999999', pdfFilename: 'missing.pdf' },
    ]);
    assert.equal(removed, 1);
    assert.equal(fs.existsSync(f1), false);
    assert.equal(fs.existsSync(f2), true);
  } finally {
    process.env.COVER_LETTERS_DIR = prevDir ?? '';
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
