import dns from 'node:dns/promises';
import net from 'node:net';
import { isJobEmail, normalizeText } from '../../utils/index.js';

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'orange.fr',
  'wanadoo.fr',
  'free.fr',
  'sfr.fr',
  'laposte.net',
  'hotmail.com',
  'hotmail.fr',
  'outlook.com',
  'outlook.fr',
  'live.fr',
  'yahoo.fr',
  'yahoo.com',
  'icloud.com',
  'bbox.fr',
  'neuf.fr',
  'cegetel.net',
  'aliceadsl.fr',
  'club-internet.fr',
]);

const WEB_AGENCY_DOMAIN_MARKERS = [
  'agence',
  'agency',
  'studio',
  'digital',
  'webdesign',
  'webdev',
  'creation',
  'creatif',
  'pixel',
  'graphi',
  'com-',
  '-com',
  'communication',
  'devweb',
  'siteweb',
  'clic',
  'heberg',
  'hosting',
  'imprim',
  'pub',
  'marketing',
  'seo',
];

const GENERIC_PREFIX_REGEX = /^(contact|info|infos|accueil|bonjour|hello|secretariat|admin|bureau|courrier|mail)$/;
const EXECUTIVE_PREFIX_REGEX = /^(direction|dg|pdg|gerant|president|ceo|cto|fondateur|founder)$/;

const smtpDomainCache = new Map();
const catchAllDomainCache = new Map();

export function resetEmailReliabilityCaches() {
  smtpDomainCache.clear();
  catchAllDomainCache.clear();
}

function extractRootDomain(hostnameOrUrl) {
  if (!hostnameOrUrl) return '';
  let host = String(hostnameOrUrl).trim().toLowerCase();
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      return '';
    }
  }
  host = host.replace(/^www\./, '').split('/')[0];
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  return parts.slice(-2).join('.');
}

function extractSignificantTokens(text) {
  return normalizeText(text || '')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['sas', 'sarl', 'sasu', 'eurl', 'les', 'des', 'aux', 'sur', 'pour'].includes(w));
}

/**
 * Détecte les faux positifs classiques de scraping où le footer du site contient
 * l'adresse email de l'agence web qui a conçu le site au lieu de celle de l'entreprise.
 */
export function isLikelyWebAgencyEmail(email, siteWeb = '', companyName = '') {
  const lower = String(email || '').trim().toLowerCase();
  if (!lower.includes('@')) return false;
  const domain = lower.split('@')[1] || '';
  const rootEmailDomain = extractRootDomain(domain);
  if (!rootEmailDomain || FREE_WEBMAIL_DOMAINS.has(rootEmailDomain)) return false;

  const rootSite = extractRootDomain(siteWeb);
  if (rootSite && rootEmailDomain === rootSite) {
    return false;
  }

  const companyTokens = extractSignificantTokens(companyName);
  const domainFlat = rootEmailDomain.replace(/[^a-z0-9]/g, '');
  if (companyTokens.some((tok) => domainFlat.includes(tok))) {
    return false;
  }

  // Si le site officiel existe et que le domaine de l'email est différent ET ressemble à une agence web
  if (rootSite && rootSite !== rootEmailDomain) {
    const looksAgency = WEB_AGENCY_DOMAIN_MARKERS.some((m) => domainFlat.includes(m));
    if (looksAgency) return true;
  }

  return false;
}

function parseSmtpResponseCode(chunk) {
  const lines = String(chunk || '').split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    const match = line.match(/^(\d{3})([ -])/);
    if (match && match[2] === ' ') {
      return { code: Number(match[1]), line };
    }
  }
  return null;
}

/**
 * Exécute un handshake SMTP léger (EHLO -> MAIL FROM -> RCPT TO -> QUIT) sans envoyer aucun email.
 */
export function probeSmtpMailbox(mxHost, targetEmail, { timeoutMs = 4500 } = {}) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: mxHost, port: 25 });
    let buffer = '';
    let step = 'greeting';
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      try {
        socket.end('QUIT\r\n');
      } catch {
        // Ignore
      }
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs, () => finish({ outcome: 'inconclusive', code: 0, reason: 'timeout' }));
    socket.on('error', (err) =>
      finish({ outcome: 'inconclusive', code: 0, reason: err.code || err.message || 'network' })
    );

    socket.on('data', (data) => {
      buffer += data.toString('utf8');
      const parsed = parseSmtpResponseCode(buffer);
      if (!parsed) return;
      buffer = '';

      if (step === 'greeting') {
        if (parsed.code >= 200 && parsed.code < 300) {
          step = 'ehlo';
          socket.write('EHLO cv-sender.local\r\n');
        } else {
          finish({ outcome: 'inconclusive', code: parsed.code, reason: parsed.line });
        }
        return;
      }

      if (step === 'ehlo') {
        if (parsed.code >= 200 && parsed.code < 300) {
          step = 'mail_from';
          socket.write('MAIL FROM:<verify@cv-sender.local>\r\n');
        } else {
          finish({ outcome: 'inconclusive', code: parsed.code, reason: parsed.line });
        }
        return;
      }

      if (step === 'mail_from') {
        if (parsed.code >= 200 && parsed.code < 300) {
          step = 'rcpt_to';
          socket.write(`RCPT TO:<${targetEmail}>\r\n`);
        } else {
          finish({ outcome: 'inconclusive', code: parsed.code, reason: parsed.line });
        }
        return;
      }

      if (step === 'rcpt_to') {
        if (parsed.code === 250 || parsed.code === 251) {
          finish({ outcome: 'accepted', code: parsed.code, reason: parsed.line });
        } else if (parsed.code === 550 || parsed.code === 551 || parsed.code === 553 || parsed.code === 554) {
          finish({ outcome: 'rejected', code: parsed.code, reason: parsed.line });
        } else {
          finish({ outcome: 'inconclusive', code: parsed.code, reason: parsed.line });
        }
      }
    });
  });
}

async function resolveTopMxHost(domain, resolver) {
  if (smtpDomainCache.has(domain)) {
    return smtpDomainCache.get(domain);
  }
  try {
    const records = await Promise.race([
      resolver.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(new Error('dns-timeout')), 3500)),
    ]);
    if (Array.isArray(records) && records.length > 0) {
      records.sort((a, b) => (a.priority || 0) - (b.priority || 0));
      const host = records[0]?.exchange || '';
      smtpDomainCache.set(domain, { valid: Boolean(host), mxHost: host });
      return { valid: Boolean(host), mxHost: host };
    }
  } catch {
    // Fallback A record RFC 5321
    try {
      const a = await Promise.race([
        resolver.resolve4(domain),
        new Promise((_, reject) => setTimeout(() => reject(new Error('dns-timeout')), 2500)),
      ]);
      if (Array.isArray(a) && a.length > 0) {
        smtpDomainCache.set(domain, { valid: true, mxHost: domain });
        return { valid: true, mxHost: domain };
      }
    } catch {
      // No MX / A
    }
  }
  smtpDomainCache.set(domain, { valid: false, mxHost: '' });
  return { valid: false, mxHost: '' };
}

/**
 * Vérification complète gratuite d'un email :
 * 1. DNS MX
 * 2. Handshake SMTP RCPT TO (sans envoi)
 * 3. Détection Catch-All (en cache par domaine)
 * Dégrade proprement vers 'mx_only' si le port 25 est filtré par le FAI.
 */
export async function verifyEmailSmtp(email, options = {}) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(clean)) {
    return { status: 'invalid', mxValid: false, reason: 'Format email invalide' };
  }

  const domain = clean.split('@')[1];
  const resolver = options.dnsResolver || dns;
  const probeFn = options.probeFn || probeSmtpMailbox;
  const skipSmtpProbe = Boolean(options.skipSmtpProbe);

  const mx = await resolveTopMxHost(domain, resolver);
  if (!mx.valid || !mx.mxHost) {
    return { status: 'invalid', mxValid: false, reason: `Aucun enregistrement MX (${domain})` };
  }

  if (skipSmtpProbe || FREE_WEBMAIL_DOMAINS.has(domain)) {
    return { status: 'mx_only', mxValid: true, mxHost: mx.mxHost, reason: 'MX valide' };
  }

  const probe = await probeFn(mx.mxHost, clean, { timeoutMs: options.timeoutMs ?? 4500 });
  if (probe.outcome === 'rejected') {
    return {
      status: 'invalid',
      mxValid: false,
      mxHost: mx.mxHost,
      reason: `Boîte rejetée par le serveur SMTP (${probe.code})`,
    };
  }

  if (probe.outcome !== 'accepted') {
    return {
      status: 'mx_only',
      mxValid: true,
      mxHost: mx.mxHost,
      reason: 'MX valide (port 25 filtré ou réponse neutre)',
    };
  }

  // Test Catch-All (en cache par domaine)
  let isCatchAll = catchAllDomainCache.get(domain);
  if (isCatchAll === undefined) {
    const fakeAddress = `cv-sender-nonexistent-9f8e7d6c@${domain}`;
    const fakeProbe = await probeFn(mx.mxHost, fakeAddress, { timeoutMs: options.timeoutMs ?? 4000 });
    isCatchAll = fakeProbe.outcome === 'accepted';
    catchAllDomainCache.set(domain, isCatchAll);
  }

  if (isCatchAll) {
    return {
      status: 'catch_all',
      mxValid: true,
      mxHost: mx.mxHost,
      reason: 'Domaine catch-all (accepte toutes les adresses)',
    };
  }

  return {
    status: 'verified',
    mxValid: true,
    mxHost: mx.mxHost,
    reason: 'Boîte email confirmée par SMTP (250 OK)',
  };
}

function scoreToTrustGrade(score) {
  if (score >= 90) return 'A+';
  if (score >= 75) return 'A';
  if (score >= 55) return 'B';
  if (score >= 35) return 'C';
  return 'D';
}

/**
 * Calcule une note de fiabilité Email (0–100 + grade A+/A/B/C/D) combinant :
 * - statut de vérification (SMTP verified / catch_all / mx_only / invalid)
 * - cohérence du domaine avec le site officiel (et filtre agence web)
 * - qualité de l'adresse (RH / nominative / direction / générique / webmail gratuit)
 * - fiabilité de la source (France Travail, La Bonne Alternance, site officiel)
 */
export function computeEmailTrustScore({
  email = '',
  siteWeb = '',
  companyName = '',
  verificationStatus = 'unknown',
  mxValid = null,
  sourceContact = '',
} = {}) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) {
    return { score: 0, grade: '', reasons: [] };
  }

  if (verificationStatus === 'invalid' || mxValid === false) {
    return { score: 10, grade: 'D', reasons: ['Adresse ou domaine invalide'] };
  }

  if (isLikelyWebAgencyEmail(clean, siteWeb, companyName)) {
    return { score: 15, grade: 'D', reasons: ['Email suspect (domaine d’agence web tiers)'] };
  }

  const [local, domain] = clean.split('@');
  const rootDomain = extractRootDomain(domain);
  const rootSite = extractRootDomain(siteWeb);
  const isFreeWebmail = FREE_WEBMAIL_DOMAINS.has(rootDomain);
  const matchesSite = Boolean(rootSite && rootSite === rootDomain);
  const isOfficialOfferSource = /france-travail|lba/i.test(String(sourceContact || ''));

  let score = 50;
  const reasons = [];

  if (verificationStatus === 'verified') {
    score += 25;
    reasons.push('Boîte confirmée SMTP');
  } else if (verificationStatus === 'catch_all') {
    score += 5;
    reasons.push('Domaine catch-all');
  } else if (verificationStatus === 'mx_only' || mxValid === true) {
    score += 12;
    reasons.push('MX valide');
  }

  if (matchesSite) {
    score += 18;
    reasons.push('Domaine officiel');
  } else if (isFreeWebmail) {
    score -= 18;
    reasons.push('Webmail grand public');
  }

  if (isJobEmail(clean)) {
    score += 15;
    reasons.push('Email RH / recrutement');
  } else if (EXECUTIVE_PREFIX_REGEX.test(local)) {
    score += 12;
    reasons.push('Email direction');
  } else if (
    !GENERIC_PREFIX_REGEX.test(local) &&
    local.includes('.') &&
    local.split('.').every((part) => part.length >= 2)
  ) {
    score += 12;
    reasons.push('Email nominatif');
  } else if (GENERIC_PREFIX_REGEX.test(local)) {
    score += 2;
    reasons.push('Email générique');
  }

  if (isOfficialOfferSource) {
    score += 15;
    reasons.push('Source offre officielle');
  }

  const bounded = Math.max(0, Math.min(100, score));
  return {
    score: bounded,
    grade: scoreToTrustGrade(bounded),
    reasons,
  };
}
