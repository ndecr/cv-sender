import {
  insertCompanyActivity,
  listCompanies,
  updateCompanyFields,
} from '../../models/index.js';
import { HttpError } from '../../middleware/index.js';
import {
  extractSafeContactName,
  fetchWithRetry,
  normalizeText,
} from '../../utils/index.js';

const INPI_LOGIN_URL = 'https://registre-national-entreprises.inpi.fr/api/sso/login';
const INPI_COMPANY_URL = 'https://registre-national-entreprises.inpi.fr/api/companies';
const TOKEN_TTL_MS = 50 * 60 * 1000;

let cachedInpiToken = { token: '', expiresAt: 0 };

const ROLE_LABELS = {
  '30': 'Président',
  '31': 'Directeur Général',
  '32': 'Directeur Général Délégué',
  '11': 'Gérant',
  '51': 'Président du CA',
  '52': 'Président du Directoire',
  '71': 'Administrateur',
};

export function getInpiStatus() {
  const username = (process.env.INPI_USERNAME || '').trim();
  const password = (process.env.INPI_PASSWORD || '').trim();
  return {
    configured: Boolean(username && password),
    username,
  };
}

export function resetInpiTokenCache() {
  cachedInpiToken = { token: '', expiresAt: 0 };
}

function formatPersonName(firstNames, lastName) {
  const first = Array.isArray(firstNames)
    ? firstNames.filter(Boolean).join(' ')
    : String(firstNames || '').trim();
  const last = String(lastName || '').trim();
  const parts = [first, last]
    .filter(Boolean)
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  return parts
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function resolveRoleLabel(rawRole) {
  const val = String(rawRole || '').trim();
  if (!val) return 'Dirigeant';
  return ROLE_LABELS[val] || val;
}

function scoreRolePriority(roleLabel) {
  const norm = normalizeText(roleLabel);
  if (norm.includes('president')) return 100;
  if (norm.includes('directeur general')) return 95;
  if (norm.includes('gerant')) return 90;
  if (norm.includes('directeur')) return 80;
  if (norm.includes('administrateur')) return 50;
  return 60;
}

function parseDirigeantEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;

  // Format INPI RNE v1/v2 : pouvoirs[].individu.descriptionPersonne
  const desc = entry?.individu?.descriptionPersonne;
  if (desc && (desc.nom || desc.prenoms)) {
    const fullName = formatPersonName(desc.prenoms, desc.nom);
    if (!fullName) return null;
    const role = resolveRoleLabel(entry.roleEntreprise || entry.qualite || entry.role);
    return { name: fullName, role, priority: scoreRolePriority(role) };
  }

  // Format alternatif : dirigeants[] avec typePersonne / nom / prenoms
  const typePersonne = normalizeText(entry.typePersonne || '');
  if (typePersonne.includes('morale')) return null;
  if (entry.nom || entry.prenoms) {
    const fullName = formatPersonName(entry.prenoms, entry.nom);
    if (!fullName) return null;
    const role = resolveRoleLabel(entry.qualite || entry.roleEntreprise || entry.role);
    return { name: fullName, role, priority: scoreRolePriority(role) };
  }

  return null;
}

function extractDirigeantsFromContent(content) {
  const pm = content?.personneMorale;
  const pp = content?.personnePhysique;
  const rawList = [];

  if (Array.isArray(pm?.composition?.pouvoirs)) {
    rawList.push(...pm.composition.pouvoirs);
  }
  if (Array.isArray(pm?.composition?.dirigeants)) {
    rawList.push(...pm.composition.dirigeants);
  }
  if (pp?.identite?.entrepreneur?.descriptionPersonne) {
    rawList.push({
      individu: { descriptionPersonne: pp.identite.entrepreneur.descriptionPersonne },
      qualite: 'Entrepreneur individuel',
    });
  }

  const seen = new Set();
  const parsed = [];
  for (const item of rawList) {
    const d = parseDirigeantEntry(item);
    if (!d) continue;
    const key = normalizeText(d.name);
    if (seen.has(key)) continue;
    seen.add(key);
    parsed.push(d);
  }

  parsed.sort((a, b) => b.priority - a.priority);
  return parsed;
}

function formatCapitalLabel(pm) {
  const desc = pm?.identite?.description || {};
  const amount = Number(desc.montantCapital ?? desc.capitalSocial);
  if (!Number.isFinite(amount) || amount <= 0) return '';
  const currency = String(desc.deviseCapital || 'EUR').trim().toUpperCase();
  const formatted = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(amount);
  return `${formatted} ${currency === 'EUR' ? '€' : currency}`;
}

function extractRecentEvents(formality) {
  const history = Array.isArray(formality?.historique) ? formality.historique : [];
  return history
    .map((item) => {
      const date = String(item?.dateIntegration || item?.dateEffet || '').slice(0, 10);
      const label = String(item?.libelleEvenement || item?.codeEvenement || '').trim();
      if (!label) return '';
      return date ? `${date} : ${label}` : label;
    })
    .filter(Boolean)
    .slice(0, 3);
}

/**
 * Extrait les informations exploitables (dirigeants, capital social, objet, historique) d'un payload INPI RNE.
 */
export function extractInpiCompanyInsights(payload) {
  if (!payload || typeof payload !== 'object') return null;

  const formality = payload?.formality || payload;
  const content = formality?.content || {};
  const pm = content?.personneMorale || {};

  const dirigeants = extractDirigeantsFromContent(content);
  const primaryDirigeant = dirigeants[0] || null;
  const capitalLabel = formatCapitalLabel(pm);
  const objet = String(pm?.identite?.description?.objet || '').trim().slice(0, 220);
  const formeJuridique = String(pm?.identite?.entreprise?.formeJuridique || '').trim();
  const recentEvents = extractRecentEvents(formality);

  const summaryParts = [];
  if (primaryDirigeant) {
    summaryParts.push(`${primaryDirigeant.role} : ${primaryDirigeant.name}`);
  }
  if (dirigeants.length > 1) {
    const others = dirigeants
      .slice(1, 3)
      .map((d) => `${d.name} (${d.role})`)
      .join(', ');
    summaryParts.push(`Autres : ${others}`);
  }
  if (capitalLabel) {
    summaryParts.push(`Capital : ${capitalLabel}`);
  }
  if (recentEvents.length > 0) {
    summaryParts.push(`Actes : ${recentEvents[0]}`);
  }

  const summaryNote = summaryParts.length > 0 ? `[INPI RNE] ${summaryParts.join(' · ')}` : '';

  return {
    siren: String(payload?.siren || formality?.siren || '').replace(/\D/g, '').slice(0, 9),
    dirigeants,
    primaryDirigeant,
    capitalLabel,
    formeJuridique,
    objet,
    recentEvents,
    summaryNote,
  };
}

async function getInpiAccessToken(signal = null, forceRefresh = false) {
  if (!forceRefresh && cachedInpiToken.token && Date.now() < cachedInpiToken.expiresAt) {
    return cachedInpiToken.token;
  }
  const username = (process.env.INPI_USERNAME || '').trim();
  const password = (process.env.INPI_PASSWORD || '').trim();
  if (!username || !password) {
    return '';
  }

  const res = await fetchWithRetry(INPI_LOGIN_URL, {
    method: 'POST',
    timeoutMs: 15000,
    retries: 0,
    signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ username, password }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Authentification INPI RNE échouée (HTTP ${res.status}) : ${txt.slice(0, 120)}`);
  }

  const json = await res.json();
  const token = String(json?.token || '').trim();
  if (!token) {
    throw new Error('Réponse INPI SSO sans jeton Bearer.');
  }

  cachedInpiToken = {
    token,
    expiresAt: Date.now() + TOKEN_TTL_MS,
  };
  return token;
}

/**
 * Interroge l'API officielle INPI RNE pour un SIREN à 9 chiffres.
 */
export async function fetchInpiCompanyBySiren(siren, signal = null) {
  const cleanSiren = String(siren || '').replace(/\D/g, '');
  if (!/^\d{9}$/.test(cleanSiren)) return null;
  if (!getInpiStatus().configured || signal?.aborted) return null;

  let token = await getInpiAccessToken(signal, false);
  if (!token) return null;

  let res = await fetchWithRetry(`${INPI_COMPANY_URL}/${cleanSiren}`, {
    timeoutMs: 25000,
    retries: 0,
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401 && !signal?.aborted) {
    token = await getInpiAccessToken(signal, true);
    res = await fetchWithRetry(`${INPI_COMPANY_URL}/${cleanSiren}`, {
      timeoutMs: 25000,
      retries: 0,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
  }

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`API INPI RNE HTTP ${res.status}`);
  }

  const payload = await res.json();
  return extractInpiCompanyInsights(payload);
}

/**
 * Fusionne proprement les informations INPI RNE dans une fiche entreprise.
 */
export function applyInpiInsightsToCompany(entreprise, insights, sources = null) {
  if (!entreprise || !insights) return false;
  let updated = false;

  if (insights.primaryDirigeant?.name) {
    const leaderStr = `${insights.primaryDirigeant.name} (${insights.primaryDirigeant.role})`;
    if (!entreprise.dirigeant) {
      entreprise.dirigeant = leaderStr;
      updated = true;
    }
    if (!entreprise.contact_name) {
      const safeName = extractSafeContactName([], insights.primaryDirigeant.name, entreprise.email || '');
      if (safeName) {
        entreprise.contact_name = safeName;
        updated = true;
      }
    }
  }

  if (insights.summaryNote && !String(entreprise.notes || '').includes('[INPI RNE]')) {
    entreprise.notes = entreprise.notes
      ? `${entreprise.notes}\n${insights.summaryNote}`
      : insights.summaryNote;
    updated = true;
  }

  if (updated && sources instanceof Set) {
    sources.add('inpi-rne');
  }
  return updated;
}

/**
 * Enrichit une entreprise unique en base via INPI RNE et journalise l'activité CRM.
 */
export async function enrichSingleCompanyWithInpi(siren) {
  if (!siren) {
    throw new HttpError(400, 'SIREN requis pour interroger INPI RNE.');
  }
  if (!getInpiStatus().configured) {
    throw new HttpError(
      400,
      'Compte INPI RNE non configuré (INPI_USERNAME / INPI_PASSWORD dans Configuration).'
    );
  }
  const companies = await listCompanies({ sirens: [siren] });
  const company = companies[0];
  if (!company) {
    throw new HttpError(404, 'Entreprise introuvable.');
  }
  const insights = await fetchInpiCompanyBySiren(company.siren);
  if (!insights) {
    return { ok: true, found: false, company, insights: null };
  }
  const sources = new Set(
    company.source_contact ? company.source_contact.split('+').filter(Boolean) : []
  );
  applyInpiInsightsToCompany(company, insights, sources);
  company.source_contact = [...sources].join('+');
  const updated = await updateCompanyFields(company.siren, {
    dirigeant: company.dirigeant,
    contact_name: company.contact_name,
    notes: company.notes,
    source_contact: company.source_contact,
  });
  if (insights.summaryNote) {
    await insertCompanyActivity({
      companySiren: company.siren,
      type: 'note',
      title: 'Enrichissement officiel INPI RNE',
      content: insights.summaryNote,
      metadata: { source: 'inpi-rne', capital: insights.capitalLabel },
    }).catch(() => {});
  }
  return { ok: true, found: true, company: updated || company, insights };
}
