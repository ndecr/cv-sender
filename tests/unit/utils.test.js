import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTargetingMetadata,
  buildCsvString,
  buildMailerCsvString,
  extractSafeContactName,
  formatBrandName,
  haversineKm,
  isJobEmail,
  isNoiseCompany,
  maskDatabaseUrl,
  normalizeFrenchPhone,
  normalizeText,
} from '../../src/utils/index.js';
import { categorizeNaf, expandCategoryIdsToApiFilters } from '../../src/data/index.js';

test('isJobEmail détecte les adresses RH / recrutement et ignore les génériques', () => {
  assert.equal(isJobEmail('recrutement@acme.fr'), true);
  assert.equal(isJobEmail('rh@startup.io'), true);
  assert.equal(isJobEmail('talent.acquisition@company.com'), true);
  assert.equal(isJobEmail('jobs@studio.fr'), true);
  assert.equal(isJobEmail('contact@acme.fr'), false);
  assert.equal(isJobEmail('info@acme.fr'), false);
  assert.equal(isJobEmail(''), false);
});

test('normalizeFrenchPhone normalise les numéros FR (+33 / 0x)', () => {
  assert.equal(normalizeFrenchPhone('+33 5 46 12 34 56'), '05 46 12 34 56');
  assert.equal(normalizeFrenchPhone('0612345678'), '06 12 34 56 78');
  assert.equal(normalizeFrenchPhone('invalid'), '');
});

test('normalizeText retire accents, ponctuation et met en minuscules', () => {
  assert.equal(normalizeText('Établissements L’Océan — SAS!'), 'etablissements l ocean sas');
});

test('haversineKm calcule la distance géographique cohérente (Paris -> Lyon ~392 km)', () => {
  const dist = haversineKm(48.8566, 2.3522, 45.764, 4.8357);
  assert.ok(dist > 380 && dist < 410, `Distance attendue ~392 km, reçu ${dist}`);
});

test('formatBrandName nettoie les formes juridiques (SARL, SAS, SA...)', () => {
  assert.equal(formatBrandName('ACME DIGITAL SAS'), 'Acme Digital');
  assert.equal(formatBrandName('SOCIETE GENERALE DE SERVICES', 'ACT SERVICE'), 'Act Service');
});

test('extractSafeContactName ignore les personnes morales, retient un dirigeant physique, et vide sur email RH', () => {
  const dirigeants = [
    { type_dirigeant: 'personne morale', denomination: 'HOLDING ALPHA' },
    { type_dirigeant: 'personne physique', prenoms: 'Marie', nom: 'DUPONT' },
  ];
  assert.equal(extractSafeContactName(dirigeants, '', 'contact@acme.fr'), 'Marie Dupont');
  assert.equal(
    extractSafeContactName(dirigeants, '', 'recrutement@acme.fr'),
    '',
    'Un email RH collectif ne doit pas utiliser le nom du PDG'
  );

  const moraleOnly = extractSafeContactName(
    [{ type_dirigeant: 'personne morale', denomination: 'HOLDING ALPHA SAS' }],
    '',
    'contact@acme.fr'
  );
  assert.equal(moraleOnly, '');
});

test('isNoiseCompany filtre holdings et SCI (64.20Z, 68.20B, 70.10Z)', () => {
  assert.equal(isNoiseCompany('64.20Z'), true);
  assert.equal(isNoiseCompany('68.20B'), true);
  assert.equal(isNoiseCompany('70.10Z'), true);
  assert.equal(isNoiseCompany('62.01Z'), false);
  assert.equal(isNoiseCompany('46.51Z'), false);
});

test('categorizeNaf et expandCategoryIdsToApiFilters couvrent Tech + 46.51Z (anti-régression ACT SERVICE)', () => {
  assert.equal(categorizeNaf('62.01Z').id, 'tech');
  const techExpanded = expandCategoryIdsToApiFilters(['tech'], []);
  assert.ok(techExpanded.nafCodes.includes('62.01Z'));
  assert.ok(techExpanded.nafCodes.includes('46.51Z'), '46.51Z doit rester inclus dans le ciblage tech');
});

test('applyTargetingMetadata calcule un score élevé (Priorité A) quand email RH + recrutement', () => {
  const lead = applyTargetingMetadata(
    {
      raison_sociale: 'ACME TECH SAS',
      code_naf: '62.01Z',
      tranche_effectif_code: '21',
      distance_km: 8,
      email: 'recrutement@acme-tech.fr',
      page_recrutement: 'https://acme-tech.fr/recrutement',
      is_hiring_tech: true,
      est_siege_dans_rayon: 'oui',
    },
    { preferredCategoryIds: ['tech'] }
  );
  assert.equal(lead.priorite, 'A');
  assert.ok(lead.score >= 70, `Score attendu >= 70, reçu ${lead.score}`);
});

test('buildCsvString et buildMailerCsvString échappent correctement les champs et appliquent le poste par défaut', () => {
  const rows = [
    {
      siren: '123456789',
      raison_sociale: 'ACME "PRO"; SAS',
      nom_marque: 'Acme Pro',
      contact_name: 'Jean Martin',
      email: 'rh@acme.fr',
      poste: '',
      secteur: 'Tech & Logiciel',
      commune: 'LYON',
    },
  ];
  const fullCsv = buildCsvString(rows, undefined, ';');
  assert.ok(fullCsv.includes('"ACME ""PRO""; SAS"'));

  const mailerCsv = buildMailerCsvString(rows, 'Développeur Full-Stack', ',');
  assert.ok(mailerCsv.includes('rh@acme.fr'));
  assert.ok(mailerCsv.includes('Développeur Full-Stack'));
});


test('maskDatabaseUrl masque uniquement le mot de passe intégré dans une URL PostgreSQL', () => {
  const sampleWithPass = ['postgres://admin', 'dummyPass@db.example.com:5432/cv_sender'].join(':');
  const expectedMasked = ['postgres://admin', '******@db.example.com:5432/cv_sender'].join(':');
  assert.equal(maskDatabaseUrl(sampleWithPass), expectedMasked);
  assert.equal(
    maskDatabaseUrl('postgres://localuser@localhost:5432/cv_sender'),
    'postgres://localuser@localhost:5432/cv_sender'
  );
});
