import crypto from 'node:crypto';
import { getBlacklistSets, isCompanyBlacklisted, upsertCompanies } from '../../models/index.js';
import { applyTargetingMetadata, normalizeFrenchPhone } from '../../utils/index.js';

function detectCsvDelimiter(firstLine) {
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  return semiCount >= commaCount ? ';' : ',';
}

function parseSingleCsvLine(line, delimiter) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parse un contenu CSV (séparateur , ou ; auto-détecté, guillemets RFC-4180, BOM UTF-8).
 */
export function parseCsvText(rawText) {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { headers: [], rows: [], delimiter: ';' };
  }
  const delimiter = detectCsvDelimiter(lines[0]);
  const headers = parseSingleCsvLine(lines[0], delimiter);
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseSingleCsvLine(lines[i], delimiter);
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[c] ?? '';
    }
    rows.push(obj);
  }
  return { headers, rows, delimiter };
}

const AUTO_MAP_ALIASES = {
  siren: ['siren'],
  nom_marque: ['nom_marque', 'entreprise', 'societe', 'société', 'company', 'companyname', 'nom', 'raison_sociale', 'marque'],
  email: ['email', 'mail', 'e-mail', 'adresse_email', 'email_contact'],
  contact_name: ['contact_name', 'contact', 'contactname', 'dirigeant', 'recruteur'],
  commune: ['commune', 'ville', 'city'],
  code_postal: ['code_postal', 'cp', 'postal_code', 'zip'],
  adresse_postale: ['adresse_postale', 'adresse', 'address'],
  site_web: ['site_web', 'site', 'website', 'url'],
  telephone: ['telephone', 'téléphone', 'tel', 'phone'],
  secteur: ['secteur', 'sector', 'activite', 'activité'],
  poste: ['poste', 'role', 'job'],
  notes: ['notes', 'note', 'commentaire'],
};

export function inferColumnMapping(headers) {
  const normalizedHeaders = headers.map((h) => ({
    original: h,
    norm: h
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, ''),
  }));

  const mapping = {};
  for (const [targetField, aliases] of Object.entries(AUTO_MAP_ALIASES)) {
    const found = normalizedHeaders.find(
      (h) => aliases.includes(h.norm) || aliases.some((a) => h.norm.includes(a))
    );
    if (found) mapping[targetField] = found.original;
  }
  return mapping;
}

function buildCompanyFromCsvRow(row, mapping, defaultPoste) {
  const get = (field) => {
    const col = mapping[field];
    return col ? String(row[col] || '').trim() : '';
  };

  const nom = get('nom_marque');
  const email = get('email').toLowerCase();
  if (!nom && !email) return null;

  const rawSiren = get('siren').replace(/\s+/g, '');
  const hashKey = `${nom}|${email}|${get('commune')}`;
  const fallbackSiren = `CSV-${crypto.createHash('sha1').update(hashKey).digest('hex').slice(0, 10)}`;
  const siren = /^\d{9}$/.test(rawSiren) ? rawSiren : fallbackSiren;

  const base = {
    siren,
    raison_sociale: nom || email,
    nom_commercial: nom || email,
    nom_marque: nom || email,
    contact_name: get('contact_name'),
    poste: get('poste') || defaultPoste || '',
    email,
    all_emails: email ? [email] : [],
    telephone: normalizeFrenchPhone(get('telephone')) || get('telephone'),
    site_web: get('site_web'),
    adresse_postale: get('adresse_postale'),
    code_postal: get('code_postal'),
    commune: get('commune'),
    secteur_id: 'autre',
    secteur: get('secteur') || 'Import CSV',
    source_contact: 'import-csv',
    notes: get('notes'),
  };
  const meta = applyTargetingMetadata(base, {});
  return { ...base, score: meta.score, priorite: meta.priorite };
}

export async function importCompaniesFromCsv({ csvText, mapping = null, defaultPoste = '' }) {
  const { headers, rows } = parseCsvText(csvText);
  if (headers.length === 0 || rows.length === 0) {
    throw new Error('Fichier CSV vide ou invalide (au moins une ligne d’en-tête et une ligne de données).');
  }

  const effectiveMapping = mapping && Object.keys(mapping).length > 0 ? mapping : inferColumnMapping(headers);
  const blacklistSets = await getBlacklistSets();

  const toImport = [];
  let skippedBlacklisted = 0;
  let skippedEmpty = 0;

  for (const row of rows) {
    const company = buildCompanyFromCsvRow(row, effectiveMapping, defaultPoste);
    if (!company) {
      skippedEmpty++;
      continue;
    }
    if (isCompanyBlacklisted(company, blacklistSets)) {
      skippedBlacklisted++;
      continue;
    }
    toImport.push(company);
  }

  if (toImport.length > 0) {
    await upsertCompanies(toImport, null, false);
  }

  return {
    ok: true,
    imported: toImport.length,
    skippedEmpty,
    skippedBlacklisted,
    headers,
    mappingUsed: effectiveMapping,
  };
}
