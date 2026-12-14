import crypto from 'node:crypto';
import {
  createSearchRun,
  insertCompanyActivity,
  upsertCompanies,
} from '../../models/index.js';
import {
  fetchWithRetry,
  formatBrandName,
  normalizeFrenchPhone,
  normalizeText,
} from '../../utils/index.js';
import { isValidEmail } from '../mailer/mailerService.js';

const BOAMP_RECORDS_URL =
  'https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records';

const NOISE_WINNER_RE =
  /\b(sans suite|infructueux|non attribue|aucun titulaire|groupement|commune de|ville de|departement|region|ministere|universite|hopital|chu|ccas)\b/i;

function extractDepartmentFromPostalCode(codePostal) {
  const cp = String(codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new Error(`Code postal invalide : ${cp} (5 chiffres attendus).`);
  }
  if (cp.startsWith('97') || cp.startsWith('98')) return cp.slice(0, 3);
  if (cp.startsWith('20')) return Number(cp) >= 20200 ? '2B' : '2A';
  return cp.slice(0, 2);
}

async function resolveOrigin(codePostal, signal = null) {
  const dept = extractDepartmentFromPostalCode(codePostal);
  const res = await fetchWithRetry(
    `https://geo.api.gouv.fr/communes?codePostal=${codePostal}&fields=nom,centre,population`,
    { timeoutMs: 10000, signal }
  );
  if (res.ok) {
    const list = await res.json();
    if (Array.isArray(list) && list.length > 0) {
      list.sort((a, b) => (b.population || 0) - (a.population || 0));
      const [lon, lat] = list[0].centre?.coordinates || [null, null];
      return { codePostal, department: dept, commune: list[0].nom, lat, lon };
    }
  }
  return { codePostal, department: dept, commune: `Département ${dept}`, lat: null, lon: null };
}

function safeParseJson(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

function buildSyntheticSiren(name, dept) {
  const digest = crypto
    .createHash('sha1')
    .update(`${normalizeText(name)}|${String(dept || '')}`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
  return `BOAMP-${digest}`;
}

function readNodeText(node) {
  if (!node) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node).trim();
  if (Array.isArray(node)) return readNodeText(node[0]);
  if (typeof node === 'object') {
    return String(node['#text'] || node.value || '').trim();
  }
  return '';
}

function collectEformsOrganizations(donneesObj) {
  const map = new Map();
  const orgsNode =
    donneesObj?.EFORMS?.ContractAwardNotice?.['ext:UBLExtensions']?.['ext:UBLExtension']?.[
      'ext:ExtensionContent'
    ]?.['efext:EformsExtension']?.['efac:Organizations']?.['efac:Organization'];

  let orgs = [];
  if (Array.isArray(orgsNode)) {
    orgs = orgsNode;
  } else if (orgsNode) {
    orgs = [orgsNode];
  }
  for (const org of orgs) {
    const company = org?.['efac:Company'];
    if (!company) continue;
    const name = readNodeText(company?.['cac:PartyName']?.['cbc:Name']);
    if (!name) continue;
    const rawId = readNodeText(company?.['cac:PartyLegalEntity']?.['cbc:CompanyID']).replace(/\D/g, '');
    const emailRaw = readNodeText(company?.['cac:Contact']?.['cbc:ElectronicMail']).toLowerCase();
    const phoneRaw = readNodeText(company?.['cac:Contact']?.['cbc:Telephone']);
    const websiteRaw = readNodeText(company?.['cbc:WebsiteURI']);
    const city = readNodeText(company?.['cac:PostalAddress']?.['cbc:CityName']);
    const postalCode = readNodeText(company?.['cac:PostalAddress']?.['cbc:PostalZone']);
    map.set(normalizeText(name), {
      siret: rawId.length === 14 ? rawId : '',
      siren: rawId.length >= 9 ? rawId.slice(0, 9) : '',
      email: isValidEmail(emailRaw) ? emailRaw : '',
      phone: normalizeFrenchPhone(phoneRaw),
      website: /^https?:\/\//i.test(websiteRaw) ? websiteRaw : '',
      city,
      postalCode,
    });
  }
  return map;
}

function extractWinnerNames(record) {
  if (Array.isArray(record?.titulaire)) {
    return [...new Set(record.titulaire.map((n) => String(n || '').trim()).filter(Boolean))];
  }
  if (typeof record?.titulaire === 'string' && record.titulaire.trim()) {
    return record.titulaire
      .split(/[;|]/)
      .map((n) => n.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Convertit un avis d'attribution BOAMP en fiches entreprises titulaires (signal croissance/marché gagné).
 */
export function mapBoampRecordToCompanies(record, origin = null) {
  const winners = extractWinnerNames(record);
  if (winners.length === 0) return [];

  const donneesObj = safeParseJson(record?.donnees);
  const orgDetails = collectEformsOrganizations(donneesObj);

  const objet = String(record?.objet || '').trim().slice(0, 220);
  const buyer = String(record?.nomacheteur || '').trim();
  const publishedAt = String(record?.dateparution || '').trim();
  const urlAvis = String(record?.url_avis || '').trim();
  const deptList = Array.isArray(record?.code_departement) ? record.code_departement : [];
  const dept = String(deptList[0] || origin?.department || '').trim();

  const out = [];
  for (const winnerName of winners) {
    if (winnerName.length < 3 || NOISE_WINNER_RE.test(normalizeText(winnerName))) {
      continue;
    }

    const details = orgDetails.get(normalizeText(winnerName)) || {};
    const siren = details.siren || buildSyntheticSiren(winnerName, dept);
    const postalCode = details.postalCode || origin?.codePostal || '';
    const commune = details.city || origin?.commune || '';
    const email = details.email || '';
    const brand = formatBrandName(winnerName) || winnerName;

    const noteParts = [
      `BOAMP attribution (${publishedAt || 'récent'})`,
      buyer ? `Acheteur : ${buyer}` : '',
      objet ? `Marché : ${objet}` : '',
      urlAvis ? `Avis : ${urlAvis}` : '',
    ].filter(Boolean);

    out.push({
      siren,
      siret: details.siret || '',
      raison_sociale: winnerName,
      nom_commercial: winnerName,
      nom_marque: brand,
      activite: objet ? `Titulaire marché public — ${objet.slice(0, 100)}` : 'Titulaire marché public',
      secteur_id: 'services-b2b',
      secteur: 'Services B2B & Marchés publics',
      score: email ? 82 : 70,
      priorite: email ? 'A' : 'B',
      email,
      all_emails: email ? [email] : [],
      telephone: details.phone || '',
      site_web: details.website || '',
      code_postal: postalCode,
      commune,
      distance_km: 0,
      source_contact: 'boamp',
      notes: noteParts.join(' · '),
      boampTitle: objet || 'Attribution de marché public',
      boampBuyer: buyer,
      boampDate: publishedAt,
      boampUrl: urlAvis,
    });
  }

  return out;
}

function escapeOdsString(value) {
  return String(value || '').replaceAll('"', '').replaceAll("'", " ").trim();
}

/**
 * Collecte les entreprises ayant récemment remporté un marché public (BOAMP Open Data — 0 clé API).
 */
export async function collectBoampCompanies({
  codePostal,
  days = 90,
  keywords = '',
  limit = 60,
  signal = null,
  onLog = () => {},
  onProgress = () => {},
}) {
  onLog(`Résolution du département pour ${codePostal}…`);
  const origin = await resolveOrigin(codePostal, signal);
  onProgress({ step: 'geo', percent: 15, message: `Département ${origin.department} (${origin.commune})` });

  const safeDays = Math.max(7, Math.min(365, Number(days) || 90));
  const maxItems = Math.max(10, Math.min(150, Number(limit) || 60));
  const sinceDate = new Date(Date.now() - safeDays * 86_400_000).toISOString().slice(0, 10);

  const whereClauses = [
    'nature="ATTRIBUTION"',
    `code_departement="${origin.department}"`,
    `dateparution>="${sinceDate}"`,
  ];
  const cleanKeywords = escapeOdsString(keywords);
  if (cleanKeywords) {
    whereClauses.push(`search(objet, "${cleanKeywords}")`);
  }

  const params = new URLSearchParams({
    where: whereClauses.join(' AND '),
    order_by: 'dateparution DESC',
    limit: String(Math.min(100, maxItems)),
    select: 'idweb,objet,nomacheteur,titulaire,code_departement,dateparution,url_avis,donnees',
  });

  onLog(`Interrogation BOAMP Open Data (dept ${origin.department}, ${safeDays} derniers jours)…`);
  const res = await fetchWithRetry(`${BOAMP_RECORDS_URL}?${params.toString()}`, {
    timeoutMs: 25000,
    retries: 1,
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`API BOAMP HTTP ${res.status} : ${txt.slice(0, 140)}`);
  }

  const payload = await res.json();
  const records = Array.isArray(payload?.results) ? payload.results : [];
  onProgress({ step: 'parse', percent: 60, message: `${records.length} avis d’attribution analysés` });

  const bySiren = new Map();
  for (const record of records) {
    const mappedList = mapBoampRecordToCompanies(record, origin);
    for (const company of mappedList) {
      if (!bySiren.has(company.siren)) {
        bySiren.set(company.siren, company);
      }
      if (bySiren.size >= maxItems) break;
    }
    if (bySiren.size >= maxItems) break;
  }

  const companies = [...bySiren.values()];
  if (companies.length === 0) {
    return {
      run: null,
      origin,
      companiesSaved: 0,
      message: `Aucun titulaire de marché public trouvé sur le BOAMP (dept ${origin.department}, ${safeDays} j).`,
    };
  }

  const run = await createSearchRun({
    codePostal: origin.codePostal,
    communeOrigine: origin.commune,
    rayonKm: 50,
    preset: 'boamp',
    filters: { source: 'boamp', department: origin.department, days: safeDays, keywords: cleanKeywords },
    origin,
    totalFound: companies.length,
  });

  await upsertCompanies(companies, run.id, false);

  for (const company of companies) {
    await insertCompanyActivity({
      companySiren: company.siren,
      type: 'note',
      title: `Marché public gagné (BOAMP) : ${company.boampTitle.slice(0, 90)}`,
      content: company.notes,
      metadata: {
        source: 'boamp',
        buyer: company.boampBuyer,
        date: company.boampDate,
        url: company.boampUrl,
      },
    }).catch(() => {});
  }

  onProgress({ step: 'done', percent: 100, message: `${companies.length} entreprises titulaires importées` });
  onLog(`Terminé : ${companies.length} entreprises titulaires BOAMP importées.`);

  return {
    run,
    origin,
    companiesSaved: companies.length,
    message: `${companies.length} entreprise(s) ayant remporté un marché public (BOAMP) importées.`,
  };
}
