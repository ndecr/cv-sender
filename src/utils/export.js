import fs from 'node:fs';
import path from 'node:path';

export const CSV_COLUMNS = [
  { key: 'nom_marque', header: 'Nom marque' },
  { key: 'raison_sociale', header: 'Raison sociale' },
  { key: 'nom_commercial', header: 'Nom commercial' },
  { key: 'secteur', header: 'Secteur' },
  { key: 'priorite', header: 'Priorité' },
  { key: 'score', header: 'Score' },
  { key: 'dirigeant', header: 'Dirigeant' },
  { key: 'contact_name', header: 'Contact (mailer)' },
  { key: 'activite', header: 'Activité' },
  { key: 'email', header: 'Adresse mail' },
  { key: 'telephone', header: 'Numéro de téléphone' },
  { key: 'site_web', header: 'Site web' },
  { key: 'page_recrutement', header: 'Page recrutement' },
  { key: 'adresse_postale', header: 'Adresse postale' },
  { key: 'code_postal', header: 'Code postal' },
  { key: 'commune', header: 'Commune' },
  { key: 'effectif', header: 'Effectif' },
  { key: 'categorie_entreprise', header: 'Catégorie' },
  { key: 'code_naf', header: 'Code NAF' },
  { key: 'siren', header: 'SIREN' },
  { key: 'siret', header: 'SIRET' },
  { key: 'date_creation', header: 'Date création' },
  { key: 'distance_km', header: 'Distance (km)' },
  { key: 'est_siege_dans_rayon', header: 'Siège dans rayon' },
  { key: 'opposition_prospection', header: 'Opposition prospection' },
  { key: 'source_contact', header: 'Source contact' },
];

export const MAILER_COLUMNS = [
  { key: 'name', header: 'name' },
  { key: 'email', header: 'email' },
  { key: 'contactName', header: 'contactName' },
  { key: 'poste', header: 'poste' },
  { key: 'secteur', header: 'secteur' },
  { key: 'priorite', header: 'priorite' },
  { key: 'ville', header: 'ville' },
  { key: 'effectif', header: 'effectif' },
  { key: 'telephone', header: 'telephone' },
  { key: 'site_web', header: 'site_web' },
  { key: 'page_recrutement', header: 'page_recrutement' },
  { key: 'siren', header: 'siren' },
];

function escapeCsvCell(value, delimiter) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvString(rowsData, columns = CSV_COLUMNS, delimiter = ';') {
  const headerLine = columns.map((col) => escapeCsvCell(col.header, delimiter)).join(delimiter);
  const rows = rowsData.map((item) =>
    columns.map((col) => escapeCsvCell(item[col.key], delimiter)).join(delimiter)
  );
  // BOM UTF-8 (\uFEFF) pour une ouverture sans souci des accents dans Excel
  return '\uFEFF' + [headerLine, ...rows].join('\n') + '\n';
}

/**
 * Construit les lignes prêtes pour le repo ../mailer (dédupliquées par email, uniquement emails valides).
 */
export function buildMailerRows(entreprises, defaultPoste = '') {
  const seenEmails = new Set();
  const rows = [];

  for (const e of entreprises) {
    const email = (e.email || '').trim();
    if (!email || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) continue;
    const key = email.toLowerCase();
    if (seenEmails.has(key)) continue;
    seenEmails.add(key);

    rows.push({
      name: (e.nom_marque || e.nom_commercial || e.raison_sociale || '').trim(),
      email,
      contactName: (e.contact_name || '').trim(),
      poste: (e.poste || defaultPoste || '').trim(),
      secteur: e.secteur || '',
      priorite: e.priorite || 'C',
      ville: e.commune || '',
      effectif: e.effectif || '',
      telephone: e.telephone || '',
      site_web: e.site_web || '',
      page_recrutement: e.page_recrutement || '',
      siren: e.siren || '',
    });
  }

  return rows;
}

export function buildMailerCsvString(entreprises, defaultPoste = '', delimiter = ',') {
  const rows = buildMailerRows(entreprises, defaultPoste);
  return buildCsvString(rows, MAILER_COLUMNS, delimiter);
}

/**
 * Exporte la liste d'entreprises au format CSV (UTF-8 avec BOM pour Excel français).
 */
export function writeCsv(filePath, entreprises, delimiter = ';') {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buildCsvString(entreprises, CSV_COLUMNS, delimiter), 'utf8');
}

/**
 * Exporte la liste d'entreprises et les métadonnées au format JSON.
 */
export function writeJson(filePath, entreprises, meta = {}) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const payload = {
    meta: {
      ...meta,
      total: entreprises.length,
      emails_trouves: entreprises.filter((e) => e.email).length,
      telephones_trouves: entreprises.filter((e) => e.telephone).length,
      sites_trouves: entreprises.filter((e) => e.site_web).length,
      updated_at: new Date().toISOString(),
    },
    entreprises,
  };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
}

/**
 * Sauvegarde selon le format choisi ("csv", "json" ou "both").
 */
export function saveResults({ basePath, format = 'both', delimiter = ';', entreprises, meta = {} }) {
  const written = [];
  if (format === 'csv' || format === 'both') {
    const csvPath = `${basePath}.csv`;
    writeCsv(csvPath, entreprises, delimiter);
    written.push(csvPath);
  }
  if (format === 'json' || format === 'both') {
    const jsonPath = `${basePath}.json`;
    writeJson(jsonPath, entreprises, meta);
    written.push(jsonPath);
  }
  return written;
}
