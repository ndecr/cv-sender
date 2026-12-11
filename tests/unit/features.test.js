import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { isCompanyBlacklisted, normalizeBlacklistValue } from '../../src/models/index.js';
import {
  candidateProfileService,
  coverLetterService,
  csvImportService,
  imapService,
  mailerService,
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
