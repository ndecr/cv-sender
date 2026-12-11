import dns from 'node:dns/promises';
import { fetchWithRetry, normalizeFrenchPhone, normalizeText } from '../../utils/index.js';
import { recordApiUsage } from '../../models/index.js';

const DIRECTORY_DOMAINS = [
  'societe.com',
  'pappers.fr',
  'pagesjaunes.fr',
  'annuaire-entreprises.data.gouv.fr',
  'verif.com',
  'infogreffe.fr',
  'manageo.fr',
  'kompass.com',
  'bilansgratuits.fr',
  'score3.fr',
  'societeinfo.com',
  'linkedin.com',
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'tiktok.com',
  'wikipedia.org',
  'google.com',
  'google.fr',
  'tripadvisor.fr',
  'tripadvisor.com',
  'yelp.fr',
  'mappy.com',
  '118000.fr',
  '118712.fr',
  'horaire.com',
  'hoodspot.fr',
  'lannuaire.service-public.fr',
  'insee.fr',
  'bodacc.fr',
  'lefigaro.fr',
  'entreprises.lefigaro.fr',
  'usinenouvelle.com',
  'ouest-france.fr',
  'sudouest.fr',
  'actu.fr',
  'lesechos.fr',
  'challenges.fr',
  'lepoint.fr',
  'linternaute.com',
  'hellowork.com',
  'indeed.com',
  'indeed.fr',
  'welcometothejungle.com',
  'glassdoor.fr',
  'glassdoor.com',
  'francetravail.fr',
  'pole-emploi.fr',
  'apec.fr',
  'cadremploi.fr',
  'meteojob.com',
  'jooble.org',
  'doctolib.fr',
  'justacote.com',
  'cylex-locale.fr',
  'europages.fr',
  'dnb.com',
  'zoominfo.com',
  'crunchbase.com',
  'trustpilot.com',
  'mapcarta.com',
  'viamichelin.fr',
  'ubereats.com',
  'deliveroo.fr',
  'thefork.fr',
  'booking.com',
  'seloger.com',
  'leboncoin.fr',
  'bienici.com',
  'pagesblanches.fr',
  'annuaire-mairie.fr',
  'jesuisentrepreneur.fr',
  'entreprises.gouv.fr',
  'data.gouv.fr',
];

const LEGAL_STOPWORDS = new Set([
  'sarl', 'sas', 'sasu', 'eurl', 'sa', 'sci', 'snc', 'scop', 'selarl', 'scp',
  'earl', 'gaec', 'scea', 'ei', 'eirl', 'gie', 'societe', 'entreprise', 'etablissements',
  'ets', 'monsieur', 'madame', 'm', 'mme', 'mr', 'et', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd',
]);

function isDirectoryUrl(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./, '').toLowerCase();
    return DIRECTORY_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return true;
  }
}

/**
 * 1. Google Places API (New) — optionnel via GOOGLE_PLACES_API_KEY.
 * Retourne téléphone + site web avec vérification du code postal / commune.
 */
export async function lookupGooglePlaces(entreprise, apiKey, signal = null) {
  if (!apiKey || signal?.aborted) return null;

  const queryName = entreprise.nom_commercial || entreprise.raison_sociale;
  const textQuery = `${queryName} ${entreprise.code_postal} ${entreprise.commune}`.trim();

  try {
    const res = await fetchWithRetry('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      timeoutMs: 10000,
      retries: 1,
      signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri',
      },
      body: JSON.stringify({
        textQuery,
        languageCode: 'fr',
        regionCode: 'FR',
        maxResultCount: 3,
      }),
    });

    if (!res.ok) return null;
    await recordApiUsage('google_places', 1);
    const data = await res.json();
    const places = Array.isArray(data.places) ? data.places : [];

    const normCommune = normalizeText(entreprise.commune);
    for (const place of places) {
      const addr = normalizeText(place.formattedAddress || '');
      const cpMatch = entreprise.code_postal && addr.includes(entreprise.code_postal);
      const cityMatch = normCommune && normCommune.length >= 4 && addr.includes(normCommune);
      if (!cpMatch && !cityMatch) continue;

      const phone = normalizeFrenchPhone(place.nationalPhoneNumber || place.internationalPhoneNumber || '');
      const website = place.websiteUri && !isDirectoryUrl(place.websiteUri) ? place.websiteUri : '';
      if (phone || website) {
        return { phone, website, source: 'google-places' };
      }
    }
  } catch {
    // Ignore
  }

  return null;
}

/**
 * 2. Serper.dev (Google Search API) — optionnel via SERPER_API_KEY.
 */
export async function lookupSerperWebsite(entreprise, apiKey, signal = null) {
  if (!apiKey || signal?.aborted) return null;
  const name = entreprise.nom_commercial || entreprise.raison_sociale;
  const q = `${name} ${entreprise.commune || entreprise.code_postal}`.trim();

  try {
    const res = await fetchWithRetry('https://google.serper.dev/search', {
      method: 'POST',
      timeoutMs: 10000,
      retries: 1,
      signal,
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ q, gl: 'fr', hl: 'fr', num: 8 }),
    });
    if (!res.ok) return null;
    await recordApiUsage('serper', 1);
    const data = await res.json();

    const kgWebsite =
      data.knowledgeGraph?.website && !isDirectoryUrl(data.knowledgeGraph.website)
        ? data.knowledgeGraph.website
        : '';
    const kgPhone = normalizeFrenchPhone(data.knowledgeGraph?.phoneNumber || '');

    if (kgWebsite) {
      return { website: kgWebsite, phone: kgPhone, source: 'serper' };
    }

    const organic = Array.isArray(data.organic) ? data.organic : [];
    for (const item of organic) {
      if (item.link && !isDirectoryUrl(item.link)) {
        return { website: item.link, phone: kgPhone, source: 'serper' };
      }
    }

    if (kgPhone) {
      return { website: '', phone: kgPhone, source: 'serper' };
    }
  } catch {
    // Ignore
  }
  return null;
}

/**
 * 3. Brave Search API — optionnel via BRAVE_SEARCH_API_KEY.
 */
export async function lookupBraveWebsite(entreprise, apiKey, signal = null) {
  if (!apiKey || signal?.aborted) return null;
  const name = entreprise.nom_commercial || entreprise.raison_sociale;
  const q = `${name} ${entreprise.commune || entreprise.code_postal}`.trim();

  try {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&country=fr&search_lang=fr&count=5`;
    const res = await fetchWithRetry(url, {
      timeoutMs: 10000,
      retries: 1,
      signal,
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
    });
    if (!res.ok) return null;
    await recordApiUsage('brave', 1);
    const data = await res.json();
    const results = data.web?.results || [];

    for (const item of results) {
      if (item.url && !isDirectoryUrl(item.url)) {
        return { website: item.url, source: 'brave-search' };
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

/**
 * 4. Découverte gratuite par résolution DNS + vérification stricte du contenu HTML
 *    (vérifie que la page mentionne le SIREN, le code postal ou la commune de l'entreprise).
 */
function buildCandidateDomains(entreprise) {
  const candidates = new Set();
  const rawNames = [entreprise.nom_commercial, entreprise.raison_sociale].filter(Boolean);

  for (const raw of rawNames) {
    const words = normalizeText(raw)
      .split(' ')
      .filter((w) => w.length >= 2 && !LEGAL_STOPWORDS.has(w));

    if (words.length === 0 || words.length > 4) continue;
    const joined = words.join('');
    const hyphenated = words.join('-');
    if (joined.length < 4 || joined.length > 32) continue;

    candidates.add(`${hyphenated}.fr`);
    if (joined !== hyphenated) candidates.add(`${joined}.fr`);
    candidates.add(`${hyphenated}.com`);
    if (joined !== hyphenated) candidates.add(`${joined}.com`);
  }

  return [...candidates].slice(0, 4);
}

async function domainResolves(hostname) {
  try {
    const addrs = await Promise.race([
      dns.resolve4(hostname),
      new Promise((_, reject) => setTimeout(() => reject(new Error('dns-timeout')), 2000)),
    ]);
    return Array.isArray(addrs) && addrs.length > 0;
  } catch {
    return false;
  }
}

export async function probeVerifiedDomain(entreprise, signal = null) {
  if (signal?.aborted) return null;
  const domains = buildCandidateDomains(entreprise);
  if (domains.length === 0) return null;

  const normCommune = normalizeText(entreprise.commune);
  const siren = entreprise.siren || '';
  const sirenSpaced = siren ? `${siren.slice(0, 3)} ${siren.slice(3, 6)} ${siren.slice(6)}` : '';
  const cp = entreprise.code_postal || '';

  for (const domain of domains) {
    if (signal?.aborted) return null;
    if (!(await domainResolves(domain))) continue;

    try {
      const res = await fetchWithRetry(`https://${domain}`, {
        timeoutMs: 6000,
        retries: 0,
        signal,
        headers: { Accept: 'text/html' },
      });
      if (!res.ok) continue;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('text/html')) continue;

      const html = (await res.text()).slice(0, 250_000);
      const normHtml = normalizeText(html);

      // Vérification stricte pour éviter les faux positifs :
      // la page doit contenir le SIREN, OU le code postal exact, OU la commune (>= 5 lettres)
      const verified =
        (siren && (html.includes(siren) || html.includes(sirenSpaced))) ||
        (cp && html.includes(cp)) ||
        (normCommune.length >= 5 && normHtml.includes(normCommune));

      if (verified) {
        return {
          website: new URL(res.url || `https://${domain}`).origin,
          source: 'dns-probe',
        };
      }
    } catch {
      // Ignorer les timeouts / erreurs TLS
    }
  }

  return null;
}

/**
 * 5. Hunter.io — optionnel via HUNTER_API_KEY si un domaine est trouvé mais aucun email n'est affiché.
 */
export async function lookupHunterEmail(websiteUrl, apiKey, jobMode = false, signal = null) {
  if (!apiKey || !websiteUrl || signal?.aborted) return { email: '', allEmails: [] };
  try {
    const domain = new URL(websiteUrl).hostname.replace(/^www\./, '');
    const limit = jobMode ? 5 : 3;
    const url = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&limit=${limit}&api_key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithRetry(url, { timeoutMs: 10000, retries: 1, signal });
    if (!res.ok) return { email: '', allEmails: [] };
    await recordApiUsage('hunter', 1);
    const data = await res.json();
    const emails = Array.isArray(data.data?.emails) ? data.data.emails : [];
    if (emails.length === 0) return { email: '', allEmails: [] };

    if (jobMode) {
      const rank = (entry) => {
        const val = (entry.value || '').toLowerCase();
        const dept = (entry.department || '').toLowerCase();
        const pos = (entry.position || '').toLowerCase();
        if (dept === 'hr' || /rh|drh|hr|recrut|talent|ressources humaines/i.test(`${val} ${pos}`)) {
          return 3;
        }
        if (dept === 'executive' || /ceo|directeur|dirigeant|g[eé]rant|pr[eé]sident|fondateur/i.test(pos)) {
          return 2;
        }
        return 1;
      };
      emails.sort((a, b) => rank(b) - rank(a) || (b.confidence || 0) - (a.confidence || 0));
    }

    const cleaned = emails.map((e) => (e.value || '').toLowerCase()).filter(Boolean);
    return { email: cleaned[0] || '', allEmails: cleaned };
  } catch {
    // Ignore
  }
  return { email: '', allEmails: [] };
}

let hunterCreditsCache = { fetchedAt: 0, data: null };

export function resetHunterCreditsCache() {
  hunterCreditsCache = { fetchedAt: 0, data: null };
}

/**
 * Récupère le solde réel Hunter.io via /v2/account (0 crédit consommé, mis en cache 5 min).
 */
export async function getHunterAccountCredits(apiKey = process.env.HUNTER_API_KEY?.trim()) {
  if (!apiKey) return null;
  if (Date.now() - hunterCreditsCache.fetchedAt < 5 * 60 * 1000 && hunterCreditsCache.data) {
    return hunterCreditsCache.data;
  }
  try {
    const res = await fetchWithRetry(
      `https://api.hunter.io/v2/account?api_key=${encodeURIComponent(apiKey)}`,
      { timeoutMs: 7000, retries: 0 }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const credits = json.data?.requests?.credits || json.data?.requests?.searches || {};
    const used = Number(credits.used ?? 0);
    const available = Number(credits.available ?? 50);
    const result = {
      plan: json.data?.plan_name || 'Free',
      used,
      available,
      remaining: Math.max(0, available - used),
    };
    hunterCreditsCache = { fetchedAt: Date.now(), data: result };
    return result;
  } catch {
    return null;
  }
}
