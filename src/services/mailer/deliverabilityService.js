import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';

const CONSUMER_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'outlook.com',
  'outlook.fr',
  'hotmail.com',
  'hotmail.fr',
  'live.fr',
  'yahoo.com',
  'yahoo.fr',
  'orange.fr',
  'wanadoo.fr',
  'free.fr',
  'sfr.fr',
  'laposte.net',
  'proton.me',
  'protonmail.com',
]);

const DKIM_COMMON_SELECTORS = ['default', 'google', 'selector1', 'selector2', 'mail', 'dkim', 'k1', 's1'];

const SPAM_TRIGGER_WORDS = [
  'gratuit',
  'urgent',
  'offre exceptionnelle',
  'cliquez ici',
  '100%',
  'sans engagement',
  'promo',
  'gagnez',
  'garanti',
  'act now',
];

const WARMUP_SCHEDULE = [
  { maxDay: 2, limit: 5, label: 'Jour 1-3 : amorçage (5/jour)' },
  { maxDay: 5, limit: 10, label: 'Jour 4-6 : montée douce (10/jour)' },
  { maxDay: 9, limit: 20, label: 'Jour 7-10 : rythme intermédiaire (20/jour)' },
  { maxDay: 13, limit: 30, label: 'Jour 11-14 : pré-croisière (30/jour)' },
];

/**
 * Calcule le plafond quotidien effectif en tenant compte du mode warm-up progressif.
 */
export function computeEffectiveDailyLimit(profile, now = new Date()) {
  const configuredLimit = Math.max(1, Math.min(500, Number(profile?.dailyLimit) || 35));
  if (!profile?.warmupEnabled) {
    return {
      effectiveLimit: configuredLimit,
      configuredLimit,
      warmupActive: false,
      warmupDay: 0,
      stageLabel: '',
    };
  }

  const startDate = profile.warmupStartDate ? new Date(`${profile.warmupStartDate}T00:00:00Z`) : now;
  const elapsedDays = Math.max(0, Math.floor((now.getTime() - startDate.getTime()) / 86_400_000));
  const stage = WARMUP_SCHEDULE.find((s) => elapsedDays <= s.maxDay);

  if (!stage) {
    return {
      effectiveLimit: configuredLimit,
      configuredLimit,
      warmupActive: true,
      warmupDay: elapsedDays + 1,
      stageLabel: `Jour ${elapsedDays + 1} : régime de croisière (${configuredLimit}/jour)`,
    };
  }

  return {
    effectiveLimit: Math.min(configuredLimit, stage.limit),
    configuredLimit,
    warmupActive: true,
    warmupDay: elapsedDays + 1,
    stageLabel: stage.label,
  };
}

function flattenTxtRecords(records) {
  if (!Array.isArray(records)) return [];
  return records.map((entry) => (Array.isArray(entry) ? entry.join('') : String(entry || '')));
}

async function safeResolveTxt(domain, resolver) {
  try {
    const raw = await resolver.resolveTxt(domain);
    return flattenTxtRecords(raw);
  } catch {
    return [];
  }
}

async function detectDkimSelector(domain, resolver) {
  for (const selector of DKIM_COMMON_SELECTORS) {
    const records = await safeResolveTxt(`${selector}._domainkey.${domain}`, resolver);
    const match = records.find((r) => /v=DKIM1|p=/i.test(r));
    if (match) return { found: true, selector, record: match.slice(0, 140) };
  }
  return { found: false, selector: '', record: '' };
}

/**
 * Audit DNS gratuit (SPF, DMARC, MX, DKIM) du domaine de l'adresse expéditeur.
 */
export async function auditDomainDeliverability(senderEmail, options = {}) {
  const resolver = options.dnsResolver || dns;
  const cleanEmail = String(senderEmail || '').trim().toLowerCase();
  const domain = cleanEmail.includes('@') ? cleanEmail.split('@')[1] : '';

  if (!domain) {
    return {
      domain: '',
      isConsumerProvider: false,
      score: 0,
      grade: 'D',
      checks: [
        {
          id: 'email',
          status: 'error',
          label: 'Adresse expéditeur non renseignée',
          tip: 'Configurez votre email expéditeur (ou SMTP_USER) dans l’onglet Configuration.',
        },
      ],
    };
  }

  const isConsumerProvider = CONSUMER_DOMAINS.has(domain);
  const [rootTxt, dmarcTxt, mxRecords, dkim] = await Promise.all([
    safeResolveTxt(domain, resolver),
    safeResolveTxt(`_dmarc.${domain}`, resolver),
    resolver.resolveMx(domain).catch(() => []),
    isConsumerProvider ? Promise.resolve({ found: true, selector: 'provider', record: '' }) : detectDkimSelector(domain, resolver),
  ]);

  const spfRecord = rootTxt.find((r) => /^v=spf1\b/i.test(r)) || '';
  const dmarcRecord = dmarcTxt.find((r) => /^v=DMARC1\b/i.test(r)) || '';
  const hasMx = Array.isArray(mxRecords) && mxRecords.length > 0;

  let score = 0;
  const checks = [];

  if (hasMx) {
    score += 20;
    checks.push({ id: 'mx', status: 'ok', label: `MX valide (${mxRecords.length} serveur(s))`, tip: '' });
  } else {
    checks.push({
      id: 'mx',
      status: 'error',
      label: 'Aucun enregistrement MX détecté',
      tip: 'Votre domaine ne semble pas pouvoir recevoir de réponses.',
    });
  }

  if (spfRecord) {
    score += 30;
    checks.push({ id: 'spf', status: 'ok', label: 'SPF présent', tip: spfRecord.slice(0, 120) });
  } else {
    checks.push({
      id: 'spf',
      status: 'error',
      label: 'SPF manquant',
      tip: 'Ajoutez un enregistrement TXT v=spf1 sur votre domaine pour éviter le dossier spam.',
    });
  }

  if (dmarcRecord) {
    const strict = /p=(quarantine|reject)/i.test(dmarcRecord);
    score += strict ? 30 : 22;
    checks.push({
      id: 'dmarc',
      status: strict ? 'ok' : 'warn',
      label: strict ? 'DMARC actif et protecteur' : 'DMARC présent en mode observation (p=none)',
      tip: dmarcRecord.slice(0, 120),
    });
  } else {
    checks.push({
      id: 'dmarc',
      status: 'warn',
      label: 'DMARC absent',
      tip: 'Ajoutez un enregistrement TXT sur _dmarc.' + domain + ' (ex: v=DMARC1; p=quarantine;).',
    });
  }

  if (dkim.found) {
    score += 20;
    checks.push({
      id: 'dkim',
      status: 'ok',
      label: isConsumerProvider
        ? `DKIM géré nativement par ${domain}`
        : `DKIM détecté (sélecteur "${dkim.selector}")`,
      tip: '',
    });
  } else {
    checks.push({
      id: 'dkim',
      status: 'warn',
      label: 'DKIM non détecté sur les sélecteurs usuels',
      tip: 'Vérifiez que la signature DKIM est bien activée chez votre fournisseur SMTP.',
    });
  }

  if (isConsumerProvider) {
    checks.push({
      id: 'provider',
      status: 'ok',
      label: `Domaine grand public (${domain})`,
      tip: 'Restez sous 25-35 emails/jour et activez le warm-up progressif pour préserver votre réputation.',
    });
  }

  const grade = scoreToGrade(score);
  return { domain, isConsumerProvider, score, grade, checks };
}

function scoreToGrade(score) {
  if (score >= 85) return 'A';
  if (score >= 65) return 'B';
  if (score >= 45) return 'C';
  return 'D';
}

function countLinks(text) {
  const matches = String(text || '').match(/https?:\/\/\S+/gi);
  return matches ? matches.length : 0;
}

function measureUppercaseRatio(text) {
  const letters = String(text || '').replace(/[^a-zA-ZÀ-ÿ]/g, '');
  if (letters.length < 6) return 0;
  const upper = letters.replace(/[^A-ZÀ-Ý]/g, '').length;
  return upper / letters.length;
}

/**
 * Analyse pure anti-spam d'un template d'email et de ses pièces jointes.
 */
export function analyzeTemplateSpamScore({
  subject = '',
  message = '',
  signature = '',
  attachmentSizesBytes = [],
} = {}) {
  let score = 100;
  const checks = [];
  const fullText = `${subject}\n${message}\n${signature}`;
  const lower = fullText.toLowerCase();

  const subjLen = String(subject || '').trim().length;
  if (subjLen < 12 || subjLen > 85) {
    score -= 12;
    checks.push({
      id: 'subject_len',
      status: 'warn',
      label: `Longueur d’objet perfectible (${subjLen} car.)`,
      tip: 'Visez entre 25 et 70 caractères pour un meilleur taux d’ouverture.',
    });
  } else {
    checks.push({ id: 'subject_len', status: 'ok', label: `Objet équilibré (${subjLen} car.)`, tip: '' });
  }

  if (measureUppercaseRatio(subject) > 0.45 || /!{2,}/.test(fullText)) {
    score -= 18;
    checks.push({
      id: 'shouting',
      status: 'error',
      label: 'Majuscules excessives ou "!!" détectés',
      tip: 'Évitez les MAJUSCULES dans l’objet et les points d’exclamation répétés.',
    });
  }

  const triggers = SPAM_TRIGGER_WORDS.filter((w) => lower.includes(w));
  if (triggers.length > 0) {
    score -= Math.min(25, triggers.length * 10);
    checks.push({
      id: 'spam_words',
      status: 'warn',
      label: `Mots-clés promotionnels détectés (${triggers.join(', ')})`,
      tip: 'Remplacez ces termes par un ton sobre de candidature.',
    });
  } else {
    checks.push({ id: 'spam_words', status: 'ok', label: 'Aucun mot-clé spam détecté', tip: '' });
  }

  const linksCount = countLinks(fullText);
  if (linksCount > 3) {
    score -= 15;
    checks.push({
      id: 'links',
      status: 'warn',
      label: `Trop de liens (${linksCount})`,
      tip: 'Limitez à 1 ou 2 liens max (LinkedIn / portfolio) pour éviter les filtres anti-spam.',
    });
  } else {
    checks.push({ id: 'links', status: 'ok', label: `Nombre de liens sain (${linksCount})`, tip: '' });
  }

  const bodyLen = String(message || '').trim().length;
  if (bodyLen < 120) {
    score -= 15;
    checks.push({
      id: 'body_len',
      status: 'warn',
      label: `Message trop court (${bodyLen} car.)`,
      tip: 'Un message de 300 à 1200 caractères paraît plus authentique et personnalisé.',
    });
  } else if (bodyLen > 2400) {
    score -= 10;
    checks.push({
      id: 'body_len',
      status: 'warn',
      label: `Message long (${bodyLen} car.)`,
      tip: 'Privilégiez un email concis (≤ 1500 caractères) qui donne envie d’ouvrir votre CV.',
    });
  } else {
    checks.push({ id: 'body_len', status: 'ok', label: `Longueur idéale (${bodyLen} car.)`, tip: '' });
  }

  const hasPersonalization = /\{\{(companyName|entreprise|poste|icebreaker|accroche|contactName)\}\}/.test(fullText);
  if (hasPersonalization) {
    checks.push({ id: 'personalization', status: 'ok', label: 'Variables de personnalisation actives', tip: '' });
  } else {
    score -= 12;
    checks.push({
      id: 'personalization',
      status: 'warn',
      label: 'Aucune variable de personnalisation',
      tip: 'Ajoutez au moins {{companyName}} et {{poste}} (ou {{icebreaker}}) pour éviter un rendu générique.',
    });
  }

  const totalBytes = (Array.isArray(attachmentSizesBytes) ? attachmentSizesBytes : []).reduce(
    (sum, n) => sum + (Number(n) || 0),
    0
  );
  const totalMb = Number((totalBytes / (1024 * 1024)).toFixed(2));
  if (totalMb > 8) {
    score -= 20;
    checks.push({
      id: 'attachments_size',
      status: 'error',
      label: `Pièces jointes trop lourdes (${totalMb} Mo)`,
      tip: 'Compressez votre CV PDF sous 2 Mo pour garantir la délivrabilité.',
    });
  } else if (totalMb > 3) {
    score -= 8;
    checks.push({
      id: 'attachments_size',
      status: 'warn',
      label: `Pièces jointes un peu lourdes (${totalMb} Mo)`,
      tip: 'Idéalement restez sous 3 Mo au total.',
    });
  } else {
    checks.push({
      id: 'attachments_size',
      status: 'ok',
      label: `Poids des pièces jointes maîtrisé (${totalMb} Mo)`,
      tip: '',
    });
  }

  const bounded = Math.max(0, Math.min(100, score));
  return {
    score: bounded,
    grade: scoreToGrade(bounded),
    checks,
  };
}

export function getAttachmentSizesBytes(attachmentsDir, filenames = []) {
  return (Array.isArray(filenames) ? filenames : []).map((name) => {
    const safe = path.basename(String(name || ''));
    if (!safe) return 0;
    const full = path.join(attachmentsDir, safe);
    try {
      return fs.existsSync(full) ? fs.statSync(full).size : 0;
    } catch {
      return 0;
    }
  });
}
