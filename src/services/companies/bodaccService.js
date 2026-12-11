import {
  createSearchRun,
  getCompanyBySiren,
  insertCompanyActivity,
  upsertCompanies,
} from '../../models/index.js';
import { categorizeNaf } from '../../data/index.js';
import { fetchWithRetry, formatBrandName, isNoiseCompany, normalizeText } from '../../utils/index.js';

const BODACC_RECORDS_URL =
  'https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records';

const NOISE_LEGAL_FORMS = /\b(sci|holding|groupement\s+foncier|earl|gaec|scea)\b/i;
const NOISE_ACTIVITY_PHRASES = [
  'acquisition par voie d apport',
  'societe civile immobiliere',
  'biens immobiliers',
  'bien immobilier',
  'prise de participations',
  'prise de participation',
  'activite de holding',
  'gestion de patrimoine immobilier',
];

function isNoiseBodaccActivity(activite, formeJuridique) {
  const norm = normalizeText(`${formeJuridique || ''} ${activite || ''}`);
  return NOISE_ACTIVITY_PHRASES.some((phrase) => norm.includes(phrase));
}

async function resolvePostalOrigin(codePostal, signal = null) {
  const cp = String(codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new Error(`Code postal invalide : "${cp}" (5 chiffres attendus).`);
  }
  const res = await fetchWithRetry(
    `https://geo.api.gouv.fr/communes?codePostal=${cp}&fields=nom,code,codeDepartement,centre,population`,
    { timeoutMs: 12000, signal }
  );
  if (!res.ok) {
    throw new Error(`Impossible de résoudre ${cp} via geo.api.gouv.fr (HTTP ${res.status}).`);
  }
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`Aucune commune trouvée pour le code postal ${cp}.`);
  }
  list.sort((a, b) => (b.population || 0) - (a.population || 0));
  const best = list[0];
  const [lon, lat] = best.centre?.coordinates || [null, null];
  return {
    codePostal: cp,
    commune: best.nom,
    departement: best.codeDepartement || cp.slice(0, 2),
    lat,
    lon,
  };
}

function safeParseJsonField(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

function extractSirenFromBodacc(record) {
  const regs = Array.isArray(record?.registre) ? record.registre : [record?.registre];
  for (const r of regs) {
    const digits = String(r || '').replace(/\D/g, '');
    if (digits.length >= 9) return digits.slice(0, 9);
  }
  return '';
}

function extractPersonDetails(record) {
  const parsed = safeParseJsonField(record?.listepersonnes);
  const rawPerson = parsed?.personne;
  const person = Array.isArray(rawPerson) ? rawPerson[0] : rawPerson || parsed || {};
  const estParsed = safeParseJsonField(record?.listeetablissements);
  const rawEst = estParsed?.etablissement;
  const est = Array.isArray(rawEst) ? rawEst[0] : rawEst || {};

  const typePersonne = String(person?.typePersonne || '').toLowerCase();
  const formeJuridique = String(person?.formeJuridique || '').trim();
  const denomination = String(person?.denomination || record?.commercant || '').trim();
  const administration = String(person?.administration || '').trim();
  const activite = String(est?.activite || person?.activite || '').trim();
  const capitalObj = person?.capital || {};
  const capital = capitalObj?.montantCapital
    ? `${capitalObj.montantCapital} ${capitalObj.devise || 'EUR'}`
    : '';

  return {
    typePersonne,
    formeJuridique,
    denomination,
    administration,
    activite,
    capital,
  };
}

function extractDirigeantFromAdmin(administration) {
  const clean = String(administration || '').trim();
  if (!clean) return '';
  const idx = clean.indexOf(':');
  const candidate = idx >= 0 ? clean.slice(idx + 1) : clean;
  return candidate.split(/[;,]/)[0].trim().slice(0, 80);
}

/**
 * Transforme une annonce commerciale BODACC (création ou modification/croissance) en entreprise structurée.
 */
export function mapBodaccRecordToCompany(record, origin = null, { companiesOnly = true } = {}) {
  const siren = extractSirenFromBodacc(record);
  if (!siren) return null;

  const details = extractPersonDetails(record);
  const isMoral = details.typePersonne === 'pm' || Boolean(details.formeJuridique);
  if (companiesOnly && !isMoral) {
    return null;
  }

  const rawName = details.denomination || String(record?.commercant || '').trim();
  if (!rawName) return null;

  if (
    NOISE_LEGAL_FORMS.test(details.formeJuridique) ||
    NOISE_LEGAL_FORMS.test(rawName) ||
    isNoiseBodaccActivity(details.activite, details.formeJuridique)
  ) {
    return null;
  }
  if (isNoiseCompany('', rawName)) {
    return null;
  }

  const cp = String(record?.cp || origin?.codePostal || '').trim();
  const commune = String(record?.ville || origin?.commune || '').trim();
  const famille = String(record?.familleavis_lib || record?.familleavis || 'Annonce BODACC').trim();
  const dateParution = String(record?.dateparution || '').trim();
  const cat = categorizeNaf('');
  const dirigeant = extractDirigeantFromAdmin(details.administration);
  const isCreation = String(record?.familleavis || '').toLowerCase() === 'creation';

  const noteParts = [
    `BODACC (${famille} du ${dateParution || 'récent'})`,
    details.formeJuridique,
    details.capital ? `Capital : ${details.capital}` : '',
    record?.url_complete ? `Annonce : ${record.url_complete}` : '',
  ].filter(Boolean);

  return {
    company: {
      siren,
      siret: '',
      raison_sociale: rawName,
      nom_commercial: rawName,
      nom_marque: formatBrandName(rawName),
      dirigeant,
      contact_name: dirigeant,
      poste: '',
      code_naf: '',
      activite: details.activite.slice(0, 220) || `${famille} (${details.formeJuridique || 'Société'})`,
      secteur_id: cat.id,
      secteur: cat.label,
      score: isCreation ? 52 : 58,
      priorite: 'B',
      email: '',
      all_emails: [],
      telephone: '',
      site_web: '',
      page_recrutement: '',
      linkedin_url: '',
      detected_keywords: [famille],
      is_hiring_tech: false,
      adresse_postale: `${cp} ${commune}`.trim(),
      code_postal: cp,
      commune,
      effectif: '',
      tranche_effectif_code: 'NN',
      categorie_entreprise: 'PME',
      date_creation: dateParution,
      est_siege_dans_rayon: 'oui',
      distance_km: 0,
      latitude: null,
      longitude: null,
      opposition_prospection: 'non',
      source_contact: 'bodacc',
      status: 'new',
      notes: noteParts.join(' · '),
    },
    announcement: {
      title: `Annonce BODACC : ${famille} (${dateParution || 'récent'})`,
      content: [details.activite, details.capital ? `Capital : ${details.capital}` : '', record?.url_complete || '']
        .filter(Boolean)
        .join('\n'),
    },
  };
}

/**
 * Collecte 100 % gratuite (sans clé API) des créations et modifications récentes au BODACC sur le département.
 */
export async function collectBodaccCompanies({
  codePostal,
  days = 90,
  limit = 60,
  companiesOnly = true,
  signal = null,
  onLog = () => {},
  onProgress = () => {},
}) {
  onLog(`Résolution du département pour ${codePostal}…`);
  const origin = await resolvePostalOrigin(codePostal, signal);
  onProgress({ step: 'geo', percent: 15, message: `${origin.commune} (dept. ${origin.departement})` });

  const safeDays = Math.max(7, Math.min(365, Number(days) || 90));
  const safeLimit = Math.max(10, Math.min(100, Number(limit) || 60));
  const sinceIso = new Date(Date.now() - safeDays * 86_400_000).toISOString().slice(0, 10);

  const where = `numerodepartement="${origin.departement}" AND dateparution>="${sinceIso}" AND (familleavis="creation" OR familleavis="modification")`;
  const params = new URLSearchParams({
    limit: String(safeLimit),
    where,
    order_by: 'dateparution DESC',
  });

  onLog(`Interrogation OpenData BODACC (dept. ${origin.departement}, ${safeDays} derniers jours)…`);
  const res = await fetchWithRetry(`${BODACC_RECORDS_URL}?${params.toString()}`, {
    timeoutMs: 20000,
    retries: 1,
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`API BODACC HTTP ${res.status} : ${txt.slice(0, 140)}`);
  }

  const json = await res.json();
  const records = Array.isArray(json.results) ? json.results : [];
  onProgress({ step: 'parse', percent: 60, message: `${records.length} annonces BODACC reçues` });

  const bySiren = new Map();
  for (const rec of records) {
    const mapped = mapBodaccRecordToCompany(rec, origin, { companiesOnly });
    if (!mapped) continue;
    if (!bySiren.has(mapped.company.siren)) {
      bySiren.set(mapped.company.siren, mapped);
    }
  }

  const companies = [...bySiren.values()].map((e) => e.company);
  if (companies.length === 0) {
    return {
      run: null,
      origin,
      announcementsFound: records.length,
      companiesSaved: 0,
      message: `${records.length} annonce(s) BODACC analysée(s), aucune société morale éligible (hors SCI/holdings).`,
    };
  }

  const run = await createSearchRun({
    codePostal: origin.codePostal,
    communeOrigine: origin.commune,
    rayonKm: 50,
    preset: 'bodacc',
    filters: { source: 'bodacc', departement: origin.departement, days: safeDays },
    origin,
    totalFound: companies.length,
  });

  let existingCount = 0;
  for (const c of companies) {
    if (await getCompanyBySiren(c.siren)) existingCount += 1;
  }

  await upsertCompanies(companies, run.id, { overwriteEnriched: false });

  for (const [siren, entry] of bySiren.entries()) {
    await insertCompanyActivity({
      companySiren: siren,
      type: 'note',
      title: entry.announcement.title,
      content: entry.announcement.content,
      metadata: { source: 'bodacc' },
    }).catch(() => {});
  }

  onProgress({ step: 'done', percent: 100, message: `${companies.length} sociétés BODACC importées` });
  onLog(
    `Terminé : ${records.length} annonces BODACC → ${companies.length} sociétés récentes (dont ${existingCount} déjà en base).`
  );

  return {
    run,
    origin,
    announcementsFound: records.length,
    companiesSaved: companies.length,
    message: `${companies.length} société(s) en création/croissance importées gratuitement depuis le BODACC.`,
  };
}
