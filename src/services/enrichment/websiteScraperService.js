import {
  fetchWithRetry,
  normalizeFrenchPhone,
  isJobEmail,
  JOB_EMAIL_EXACT_REGEX,
  JOB_EMAIL_PARTIAL_REGEX,
} from '../../utils/index.js';

export { isJobEmail };

const MAX_HTML_BYTES = 500_000;

const EMAIL_BLACKLIST_DOMAINS = [
  'example.com',
  'example.org',
  'exemple.fr',
  'exemple.com',
  'domain.com',
  'domaine.fr',
  'domaine.com',
  'votre-domaine.fr',
  'votre-domaine.com',
  'votredomaine.fr',
  'yourdomain.com',
  'email.fr',
  'email.com',
  'monemail.fr',
  'sentry.io',
  'sentry.wixpress.com',
  'wixpress.com',
  'wix.com',
  'wordpress.org',
  'w3.org',
  'schema.org',
  'googleapis.com',
  'googletagmanager.com',
  'cloudflare.com',
  'jsdelivr.net',
  'unpkg.com',
  'gravatar.com',
  'facebook.com',
  'twitter.com',
  'instagram.com',
  'linkedin.com',
  'youtube.com',
  'apple.com',
  'microsoft.com',
];

const EMAIL_BLACKLIST_PREFIXES = [
  'noreply',
  'no-reply',
  'donotreply',
  'do-not-reply',
  'mailer-daemon',
  'postmaster',
  'abuse',
  'webmaster@wix',
  'u003e',
];

const EMAIL_FILE_EXT_REGEX = /\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf|eot|pdf|mp4|zip)$/i;

const CONTACT_LINK_REGEX =
  /contact|nous-contacter|contacter|mentions-legales|mentions_legales|mentions|legal|a-propos|qui-sommes|coordonnees/i;

const JOB_LINK_TERMS = [
  'recrutement',
  'recrute',
  'carriere',
  'rejoindre',
  'rejoignez',
  'emploi',
  'jobs',
  'job',
  'career',
  'candidature',
  'postuler',
];

function matchesJobLink(text) {
  const norm = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return JOB_LINK_TERMS.some((term) => norm.includes(term));
}


function decodeBasicEntities(str) {
  return str
    .replace(/&#64;|&#x40;|&commat;/gi, '@')
    .replace(/&#46;|&#x2e;|&period;/gi, '.')
    .replace(/&amp;/gi, '&')
    .replace(/%40/gi, '@');
}

function isValidBusinessEmail(email) {
  if (!email || email.length < 6 || email.length > 100) return false;
  const lower = email.toLowerCase().trim();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/.test(lower)) return false;
  if (EMAIL_FILE_EXT_REGEX.test(lower)) return false;

  const [local, domain] = lower.split('@');
  if (!local || !domain) return false;
  if (EMAIL_BLACKLIST_PREFIXES.some((p) => local.startsWith(p))) return false;
  if (EMAIL_BLACKLIST_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return false;
  // Rejeter les hashes hexadécimaux type Sentry/webpack
  if (/^[a-f0-9]{20,}$/.test(local)) return false;
  return true;
}

function scoreEmail(email, siteHostname, jobMode = false) {
  const lower = email.toLowerCase();
  const [local, domain] = lower.split('@');
  let score = 0;

  if (jobMode) {
    // Mode recherche d'emploi : priorité maximale aux emails RH / recrutement / direction
    if (JOB_EMAIL_EXACT_REGEX.test(local)) {
      score += 90;
    } else if (JOB_EMAIL_PARTIAL_REGEX.test(local)) {
      score += 65;
    } else if (/^(direction|dg|pdg|gerant|president)$/.test(local)) {
      score += 45;
    } else if (/^(contact|bonjour|accueil|info|hello|secretariat)$/.test(local)) {
      score += 35;
    } else if (/contact|info|accueil|direction/.test(local)) {
      score += 20;
    }
  } else {
    // Mode standard : priorité aux adresses génériques de contact pro
    if (/^(contact|bonjour|info|accueil|hello|secretariat|commercial|devis|direction)$/.test(local)) {
      score += 50;
    } else if (/contact|info|accueil|commercial|devis|client|service/.test(local)) {
      score += 30;
    }
  }

  // Bonus fort si le domaine correspond au site web de l'entreprise
  if (siteHostname) {
    const rootSite = siteHostname.replace(/^www\./, '').toLowerCase();
    if (domain === rootSite || rootSite.endsWith(`.${domain}`) || domain.endsWith(`.${rootSite}`)) {
      score += 40;
    }
  }

  // Malus léger pour dpo/rgpd/presse (et rh/recrutement uniquement hors mode --job)
  const isLowPriority =
    /^(dpo|rgpd|privacy|gdpr|presse|media|compta|comptabilite|facturation)$/.test(local) ||
    (!jobMode && /^(rh|recrutement|jobs)$/.test(local));
  if (isLowPriority) {
    score -= 20;
  }

  return score;
}

function stripTagsLinear(html) {
  let out = '';
  let inTag = false;
  for (let i = 0; i < html.length; i++) {
    const ch = html[i];
    if (ch === '<') {
      inTag = true;
      out += ' ';
    } else if (ch === '>') {
      inTag = false;
    } else if (!inTag) {
      out += ch;
    }
  }
  return out;
}

export function extractEmailsFromHtml(html, siteHostname = '', jobMode = false) {
  const decoded = decodeBasicEntities(html);
  const found = new Set();

  // 1. Liens mailto:
  const mailtoRegex = /href\s*=\s*["']mailto:([^"'?#\s]+)/gi;
  let match;
  while ((match = mailtoRegex.exec(decoded)) !== null) {
    const candidate = decodeURIComponent(match[1]).trim().toLowerCase();
    if (isValidBusinessEmail(candidate)) found.add(candidate);
  }

  // 2. Emails en clair dans le texte / HTML (regex strictement linéaire O(n))
  const plainRegex = /\b[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,12}\b/g;
  while ((match = plainRegex.exec(decoded)) !== null) {
    const candidate = match[0].toLowerCase();
    if (isValidBusinessEmail(candidate)) found.add(candidate);
  }

  // 3. Obfuscation simple "contact [at] domaine.fr"
  const obfRegex =
    /\b([a-z0-9._%+-]{1,64})\s{0,3}(?:\[at\]|\(at\)|\[arobase\]|\(arobase\))\s{0,3}([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,12})\b/gi;
  while ((match = obfRegex.exec(decoded)) !== null) {
    const candidate = `${match[1]}@${match[2]}`.toLowerCase();
    if (isValidBusinessEmail(candidate)) found.add(candidate);
  }

  return [...found].sort(
    (a, b) => scoreEmail(b, siteHostname, jobMode) - scoreEmail(a, siteHostname, jobMode)
  );
}

export function extractPhonesFromHtml(html) {
  const found = new Set();

  // 1. Liens tel: (haute fiabilité)
  const telRegex = /href\s*=\s*["']tel:([^"']+)/gi;
  let match;
  while ((match = telRegex.exec(html)) !== null) {
    const phone = normalizeFrenchPhone(match[1]);
    if (phone) found.add(phone);
  }

  // 2. Retirer les balises <script>/<style> pour éviter de capturer des IDs numériques
  const textOnly = stripTagsLinear(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  );

  // Formats français : 05 46 12 34 56, +33 5 46 12 34 56, 05.46.12.34.56, 05-46-12-34-56
  const frPhoneRegex = /(?<!\d)(?:(?:\+33|0033)\s?(?:\(0\)\s?)?|0)[1-9](?:[\s.-]?\d{2}){4}(?!\d)/g;
  while ((match = frPhoneRegex.exec(textOnly)) !== null) {
    const phone = normalizeFrenchPhone(match[0]);
    if (phone) found.add(phone);
  }

  return [...found];
}

function extractInternalTargetUrls(html, baseUrl, jobMode = false) {
  const urls = [];
  const seen = new Set([baseUrl.href]);
  const hrefRegex = /<a\s[^>]{0,400}href\s*=\s*["']([^"'#]+)["'][^>]{0,200}>([\s\S]{0,300}?)<\/a>/gi;
  let match;

  while ((match = hrefRegex.exec(html)) !== null) {
    const rawHref = match[1].trim();
    const anchorText = stripTagsLinear(match[2]).trim();
    if (!rawHref || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) {
      continue;
    }

    const isJobLink = matchesJobLink(rawHref) || matchesJobLink(anchorText);
    const isContactLink = CONTACT_LINK_REGEX.test(rawHref) || CONTACT_LINK_REGEX.test(anchorText);

    if (!isContactLink && !(jobMode && isJobLink)) {
      continue;
    }

    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.hostname !== baseUrl.hostname) continue;
      if (/\.(pdf|jpg|jpeg|png|zip|doc|docx)$/i.test(resolved.pathname)) continue;
      const href = resolved.href;
      if (seen.has(href)) continue;
      seen.add(href);

      let priority = 2;
      if (jobMode && isJobLink) {
        priority = 0;
      } else if (/contact/i.test(href) || /contact/i.test(anchorText)) {
        priority = 1;
      }

      urls.push({ href, priority, isJobLink });
    } catch {
      // URL invalide ignorée
    }
  }

  urls.sort((a, b) => a.priority - b.priority);
  return urls.slice(0, jobMode ? 4 : 3);
}

async function fetchHtmlPage(url, timeoutMs = 8000, signal = null) {
  if (signal?.aborted) return null;
  try {
    const res = await fetchWithRetry(url, {
      timeoutMs,
      retries: 0,
      signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9',
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return null;
    }
    const text = await res.text();
    return {
      html: text.slice(0, MAX_HTML_BYTES),
      finalUrl: res.url || url,
    };
  } catch {
    return null;
  }
}

const DEFAULT_STACK_KEYWORDS = [
  'react',
  'typescript',
  'node',
  'nodejs',
  'javascript',
  'full-stack',
  'fullstack',
  'developpeur',
  'front-end',
  'frontend',
  'back-end',
  'backend',
  'next.js',
  'vue',
  'angular',
  'php',
  'symfony',
  'docker',
  'devops',
  'logiciel',
];

function stripHtmlToLowerText(html) {
  return stripTagsLinear(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  )
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function extractLinkedinCompanyUrl(html) {
  const regex = /https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/[a-z0-9._%-]+/gi;
  const match = regex.exec(html);
  if (!match) return '';
  let url = match[0];
  while (url.endsWith('/')) url = url.slice(0, -1);
  return url;
}

export function detectStackKeywords(html, rawKeywords = DEFAULT_STACK_KEYWORDS) {
  const keywords = Array.isArray(rawKeywords)
    ? rawKeywords
    : String(rawKeywords || '')
        .split(/[,;\n]+/)
        .map((k) => k.trim())
        .filter(Boolean);

  const list = keywords.length > 0 ? keywords : DEFAULT_STACK_KEYWORDS;
  const text = stripHtmlToLowerText(html);
  const matched = [];

  for (const rawKw of list) {
    const normKw = rawKw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (normKw.length < 2) continue;
    const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i');
    if (re.test(text)) {
      matched.push(rawKw.trim());
    }
  }
  return [...new Set(matched)];
}

function htmlToCompactText(html, maxChars = 3500) {
  const withoutHidden = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|footer|header)>/gi, '\n');

  return stripTagsLinear(withoutHidden)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, maxChars);
}

function isEmailGoalMet(emails, needEmail, jobMode) {
  if (!needEmail) return true;
  return jobMode ? [...emails].some(isJobEmail) : emails.size > 0;
}

function mergeHtmlContactsIntoCrawl(state, html, hostname, jobMode, stackKeywords) {
  for (const e of extractEmailsFromHtml(html, hostname, jobMode)) state.emails.add(e);
  for (const p of extractPhonesFromHtml(html)) state.phones.add(p);
  if (!state.linkedinUrl) state.linkedinUrl = extractLinkedinCompanyUrl(html);
  const subKws = detectStackKeywords(html, stackKeywords);
  for (const kw of subKws) state.keywordSet.add(kw);
  return subKws;
}

async function crawlTargetSubPages(
  subPages,
  state,
  { hostname, needEmail, needPhone, jobMode, stackKeywords, signal = null }
) {
  let jobPageMatchedTech = false;

  for (const subItem of subPages) {
    if (signal?.aborted) break;
    const onlyNeedJobScan =
      isEmailGoalMet(state.emails, needEmail, jobMode) &&
      (!needPhone || state.phones.size > 0) &&
      Boolean(state.linkedinUrl);

    if (onlyNeedJobScan && !subItem.isJobLink) continue;

    const sub = await fetchHtmlPage(subItem.href, 7000, signal);
    if (!sub) continue;

    state.textParts.push(`[PAGE ${subItem.href}]\n${htmlToCompactText(sub.html, 2500)}`);
    const subKws = mergeHtmlContactsIntoCrawl(state, sub.html, hostname, jobMode, stackKeywords);
    if (subItem.isJobLink && subKws.length > 0) {
      jobPageMatchedTech = true;
    }
  }

  return jobPageMatchedTech;
}

/**
 * Visite un site web public (accueil + pages recrutement/contact/mentions légales)
 * pour extraire emails, téléphone, lien LinkedIn, page recrutement, mots-clés et digest texte pour LLM.
 */
export async function scrapeWebsiteContacts(websiteUrl, options = {}) {
  const {
    needEmail = true,
    needPhone = true,
    jobMode = false,
    stackKeywords = DEFAULT_STACK_KEYWORDS,
    signal = null,
  } = options;

  const empty = {
    email: '',
    allEmails: [],
    phone: '',
    jobPageUrl: '',
    linkedinUrl: '',
    matchedKeywords: [],
    isHiringTech: false,
    textDigest: '',
    htmlSample: '',
  };

  if (!websiteUrl) return empty;

  let parsedUrl;
  try {
    parsedUrl = new URL(websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`);
  } catch {
    return empty;
  }

  const home = await fetchHtmlPage(parsedUrl.href, 8000, signal);
  if (!home || signal?.aborted) return empty;

  const finalBase = new URL(home.finalUrl);
  const state = {
    emails: new Set(),
    phones: new Set(),
    linkedinUrl: '',
    keywordSet: new Set(),
    textParts: [`[ACCUEIL ${finalBase.href}]\n${htmlToCompactText(home.html, 3000)}`],
  };
  mergeHtmlContactsIntoCrawl(state, home.html, finalBase.hostname, jobMode, stackKeywords);

  const subPages = extractInternalTargetUrls(home.html, finalBase, jobMode);
  const firstJobPage = subPages.find((u) => u.isJobLink)?.href || '';

  const shouldCrawlSubs =
    !isEmailGoalMet(state.emails, needEmail, jobMode) ||
    (needPhone && state.phones.size === 0) ||
    Boolean(firstJobPage) ||
    !state.linkedinUrl;

  const jobPageMatchedTech = shouldCrawlSubs
    ? await crawlTargetSubPages(subPages, state, {
        hostname: finalBase.hostname,
        needEmail,
        needPhone,
        jobMode,
        stackKeywords,
        signal,
      })
    : false;

  const sortedEmails = [...state.emails].sort(
    (a, b) => scoreEmail(b, finalBase.hostname, jobMode) - scoreEmail(a, finalBase.hostname, jobMode)
  );
  const matchedKeywords = [...state.keywordSet].slice(0, 12);
  const isHiringTech =
    jobPageMatchedTech || (Boolean(firstJobPage) && matchedKeywords.length >= 2) || matchedKeywords.length >= 3;

  return {
    email: sortedEmails[0] || '',
    allEmails: sortedEmails.slice(0, 6),
    phone: [...state.phones][0] || '',
    jobPageUrl: firstJobPage,
    linkedinUrl: state.linkedinUrl,
    matchedKeywords,
    isHiringTech,
    textDigest: state.textParts.join('\n\n').slice(0, 9000),
    finalUrl: finalBase.origin,
    htmlSample: home.html,
  };
}
