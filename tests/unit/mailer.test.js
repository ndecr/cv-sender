import test from 'node:test';
import assert from 'node:assert/strict';
import { mailerService } from '../../src/services/index.js';

const MOCK_PROFILE = {
  firstName: 'Alex',
  lastName: 'Martin',
  email: 'alex.martin@example.com',
  defaultPoste: 'Développeur Full-Stack',
  subject: 'Candidature {{poste}} - {{senderName}}',
  greetingWithContact: 'Bonjour {{contactName}},',
  defaultGreeting: 'Madame, Monsieur,',
  message: 'Bonjour {{companyName}} à {{ville}} ({{secteur}}).',
  signature: 'Cordialement,\n{{senderName}}',
};

const MOCK_TEMPLATES = [
  {
    id: 1,
    name: 'Général',
    sectorIds: [],
    subject: 'Candidature {{poste}} - {{senderName}}',
    greetingWithContact: 'Bonjour {{contactName}},',
    defaultGreeting: 'Madame, Monsieur,',
    message: 'Message général pour {{companyName}}.',
    signature: 'Cordialement,\n{{senderName}}',
    attachments: [],
    isDefault: true,
    isFollowup: false,
  },
  {
    id: 2,
    name: 'Tech & ESN',
    sectorIds: ['tech'],
    subject: 'Dev {{poste}} — {{companyName}}',
    greetingWithContact: 'Bonjour {{contactName}},',
    defaultGreeting: 'Bonjour l’équipe,',
    message: 'Message tech pour {{companyName}}.',
    signature: 'Cordialement,\n{{sendName}}',
    attachments: ['CV-Tech.pdf'],
    isDefault: false,
    isFollowup: false,
  },
  {
    id: 3,
    name: 'Relance J+7',
    sectorIds: [],
    subject: 'Re: Candidature {{poste}}',
    greetingWithContact: 'Bonjour {{contactName}},',
    defaultGreeting: 'Madame, Monsieur,',
    message: 'Relance pour {{companyName}}.',
    signature: 'Cordialement,\n{{senderName}}',
    attachments: [],
    isDefault: false,
    isFollowup: true,
  },
];

test('isValidEmail valide correctement les formats', () => {
  assert.equal(mailerService.isValidEmail('rh@acme.fr'), true);
  assert.equal(mailerService.isValidEmail('not-an-email'), false);
  assert.equal(mailerService.isValidEmail(''), false);
});

test('selectTemplateForCompany choisit le bon template (auto-secteur, relance, ID explicite, fallback)', () => {
  const techCompany = { secteur_id: 'tech', nom_marque: 'Acme Tech' };
  const otherCompany = { secteur_id: 'sante', nom_marque: 'Clinique' };

  assert.equal(
    mailerService.selectTemplateForCompany(techCompany, MOCK_TEMPLATES, { autoMatchSector: true }).id,
    2
  );
  assert.equal(
    mailerService.selectTemplateForCompany(otherCompany, MOCK_TEMPLATES, { autoMatchSector: true }).id,
    1
  );
  assert.equal(
    mailerService.selectTemplateForCompany(techCompany, MOCK_TEMPLATES, { isFollowup: true }).id,
    3
  );
  assert.equal(
    mailerService.selectTemplateForCompany(otherCompany, MOCK_TEMPLATES, {
      autoMatchSector: false,
      templateId: 2,
    }).id,
    2
  );
});

test('buildEmailContent remplace toutes les variables, gère les alias ({{sendName}}) et le fallback contact vide', () => {
  const companyWithContact = {
    nom_marque: 'Acme Tech',
    raison_sociale: 'ACME TECH SAS',
    contact_name: 'Camille Durand',
    email: 'rh@acme-tech.example',
    poste: 'Lead Frontend',
    secteur: 'Tech & Logiciel',
    commune: 'LYON',
    effectif: '20 à 49 salariés',
  };

  const rendered = mailerService.buildEmailContent(companyWithContact, MOCK_PROFILE, MOCK_TEMPLATES[1]);
  assert.equal(rendered.subject, 'Dev Lead Frontend — Acme Tech');
  assert.ok(rendered.body.startsWith('Bonjour Camille Durand,'));
  assert.ok(rendered.body.includes('Alex Martin'), 'Alias {{sendName}} doit être résolu');
  assert.deepEqual(rendered.missingKeys, []);

  // Sans contact_name : doit basculer sur defaultGreeting et utiliser defaultPoste
  const companyNoContact = {
    nom_marque: 'Beta Info',
    raison_sociale: 'BETA INFO',
    contact_name: '',
    email: 'contact@beta-info.example',
    poste: '',
    secteur: 'Commerce',
    commune: 'VILLEURBANNE',
    effectif: '3 à 5 salariés',
  };
  const renderedFallback = mailerService.buildEmailContent(companyNoContact, MOCK_PROFILE, MOCK_TEMPLATES[0]);
  assert.equal(renderedFallback.subject, 'Candidature Développeur Full-Stack - Alex Martin');
  assert.ok(renderedFallback.body.startsWith('Madame, Monsieur,'));
});

test('buildEmailContent signale les variables inconnues dans missingKeys', () => {
  const brokenTpl = {
    ...MOCK_TEMPLATES[0],
    message: 'Bonjour {{variableInconnue}} chez {{companyName}}.',
  };
  const rendered = mailerService.buildEmailContent(
    { nom_marque: 'Acme', email: 'a@acme.fr' },
    MOCK_PROFILE,
    brokenTpl
  );
  assert.deepEqual(rendered.missingKeys, ['variableInconnue']);
});
