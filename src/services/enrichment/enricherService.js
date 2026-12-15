import {
  getResourceLimits,
  mapWithConcurrency,
  applyTargetingMetadata,
  extractSafeContactName,
  isJobEmail,
} from '../../utils/index.js';
import { buildOsmIndex, fetchOsmContacts, matchEntrepriseInOsm } from './osmService.js';
import { scrapeWebsiteContacts } from './websiteScraperService.js';
import {
  lookupBraveWebsite,
  lookupGooglePlaces,
  lookupHunterEmail,
  lookupSerperWebsite,
  probeVerifiedDomain,
} from './domainFinderService.js';
import { computeEmailTrustScore, verifyEmailSmtp } from './emailReliabilityService.js';
import {
  applyInpiInsightsToCompany,
  fetchInpiCompanyBySiren,
  getInpiStatus,
} from './inpiRneService.js';
import { extractContactsWithLlm, resolveActiveLlmProvider } from './llmExtractorService.js';
import {
  closeSharedBrowser,
  getHeadlessBrowserStatus,
  scrapeWebsiteWithBrowser,
} from './browserScraperService.js';

function shouldReplaceEmail(currentEmail, candidateEmail, jobMode) {
  if (!candidateEmail) return false;
  if (!currentEmail) return true;
  return jobMode && isJobEmail(candidateEmail) && !isJobEmail(currentEmail);
}

function mergeKeywords(existing, incoming) {
  if (!Array.isArray(incoming) || incoming.length === 0) return existing || [];
  return [...new Set([...(existing || []), ...incoming])];
}

export function applyOsmStep(entreprise, osmIndex, emailBag, sources) {
  if (!osmIndex) return;
  const osmMatch = matchEntrepriseInOsm(entreprise, osmIndex);
  if (!osmMatch) return;

  if (osmMatch.email) {
    emailBag.add(osmMatch.email);
    if (!entreprise.email) {
      entreprise.email = osmMatch.email;
      sources.add('osm');
    }
  }
  if (!entreprise.telephone && osmMatch.phone) {
    entreprise.telephone = osmMatch.phone;
    sources.add('osm');
  }
  if (!entreprise.site_web && osmMatch.website) {
    entreprise.site_web = osmMatch.website;
    sources.add('osm');
  }
}

function applyLookupResult(entreprise, sources, result) {
  if (!result) return;
  if (result.website && !entreprise.site_web) {
    entreprise.site_web = result.website;
    sources.add(result.source);
  }
  if (result.phone && !entreprise.telephone) {
    entreprise.telephone = result.phone;
    sources.add(result.source);
  }
}

async function discoverWebsiteStep(
  entreprise,
  sources,
  { googlePlacesKey, serperKey, braveKey, useDomainGuess, signal }
) {
  if (signal?.aborted) return;
  if (googlePlacesKey && (!entreprise.telephone || !entreprise.site_web)) {
    applyLookupResult(entreprise, sources, await lookupGooglePlaces(entreprise, googlePlacesKey, signal));
  }

  if (signal?.aborted) return;
  if (!entreprise.site_web && serperKey) {
    applyLookupResult(entreprise, sources, await lookupSerperWebsite(entreprise, serperKey, signal));
  } else if (!entreprise.site_web && braveKey) {
    applyLookupResult(entreprise, sources, await lookupBraveWebsite(entreprise, braveKey, signal));
  }

  if (!signal?.aborted && !entreprise.site_web && useDomainGuess) {
    applyLookupResult(entreprise, sources, await probeVerifiedDomain(entreprise, signal));
  }
}

function applyScrapedContacts(entreprise, scraped, emailBag, sources, sourceLabel, jobMode) {
  for (const em of scraped.allEmails || []) emailBag.add(em);

  if (shouldReplaceEmail(entreprise.email, scraped.email, jobMode)) {
    entreprise.email = scraped.email;
    sources.add(sourceLabel);
  }
  if (!entreprise.telephone && scraped.phone) {
    entreprise.telephone = scraped.phone;
    sources.add(sourceLabel);
  }
  if (!entreprise.page_recrutement && scraped.jobPageUrl) {
    entreprise.page_recrutement = scraped.jobPageUrl;
  }
  if (!entreprise.ats_provider && scraped.atsProvider) {
    entreprise.ats_provider = scraped.atsProvider;
    sources.add(`ats:${scraped.atsProvider.toLowerCase().replace(/\s+/g, '-')}`);
  }
  if (!entreprise.linkedin_url && scraped.linkedinUrl) {
    entreprise.linkedin_url = scraped.linkedinUrl;
  }
  if (scraped.matchedKeywords?.length > 0) {
    entreprise.detected_keywords = mergeKeywords(entreprise.detected_keywords, scraped.matchedKeywords);
  }
  if (scraped.isHiringTech) {
    entreprise.is_hiring_tech = true;
  }
}

async function runWebsiteCrawlStep(
  entreprise,
  emailBag,
  sources,
  { useWebsiteCrawl, llmAvailable, jobMode, stackKeywords, signal }
) {
  if (!entreprise.site_web || (!useWebsiteCrawl && !llmAvailable) || signal?.aborted) return '';

  const scraped = await scrapeWebsiteContacts(entreprise.site_web, {
    needEmail: !entreprise.email || (jobMode && !isJobEmail(entreprise.email)),
    needPhone: !entreprise.telephone,
    jobMode,
    companyName: entreprise.nom_marque || entreprise.raison_sociale || '',
    stackKeywords,
    signal,
  });

  if (useWebsiteCrawl) {
    applyScrapedContacts(entreprise, scraped, emailBag, sources, 'site-web', jobMode);
  }
  return scraped.textDigest || '';
}

async function runBrowserFallbackStep(
  entreprise,
  siteTextDigest,
  emailBag,
  sources,
  { browserAvailable, jobMode, stackKeywords, signal, onBrowserUsed }
) {
  if (!browserAvailable || !entreprise.site_web || entreprise.email || signal?.aborted) {
    return siteTextDigest;
  }
  onBrowserUsed();
  const jsScraped = await scrapeWebsiteWithBrowser(entreprise.site_web, {
    jobMode,
    stackKeywords,
    signal,
  });
  if (!jsScraped) return siteTextDigest;

  applyScrapedContacts(entreprise, jsScraped, emailBag, sources, 'browser-js', jobMode);
  if ((jsScraped.matchedKeywords?.length || 0) >= 2) {
    entreprise.is_hiring_tech = true;
  }
  if (jsScraped.textDigest && jsScraped.textDigest.length > siteTextDigest.length) {
    return jsScraped.textDigest;
  }
  return siteTextDigest;
}

async function runLlmFallbackStep(
  entreprise,
  siteTextDigest,
  emailBag,
  sources,
  { llmAvailable, jobMode, signal }
) {
  const needsLlm =
    !signal?.aborted &&
    llmAvailable &&
    Boolean(siteTextDigest) &&
    (!entreprise.email || (jobMode && !isJobEmail(entreprise.email)));
  if (!needsLlm) return;

  const llmRes = await extractContactsWithLlm({
    entreprise,
    textDigest: siteTextDigest,
    jobMode,
    signal,
  });
  if (!llmRes) return;

  for (const em of llmRes.allEmails || []) emailBag.add(em);
  if (shouldReplaceEmail(entreprise.email, llmRes.email, jobMode)) {
    entreprise.email = llmRes.email;
    sources.add(`llm:${llmRes.provider}`);
  }
  if (!entreprise.contact_name && llmRes.contactName && !isJobEmail(entreprise.email)) {
    entreprise.contact_name = llmRes.contactName;
  }
  if (!entreprise.telephone && llmRes.phone) {
    entreprise.telephone = llmRes.phone;
    sources.add(`llm:${llmRes.provider}`);
  }
  if (!entreprise.linkedin_url && llmRes.linkedinUrl) {
    entreprise.linkedin_url = llmRes.linkedinUrl;
  }
  if (llmRes.isHiring) {
    entreprise.is_hiring_tech = true;
  }
}

async function runInpiRneStep(entreprise, sources, { inpiEnabled, signal, stats }) {
  if (!inpiEnabled || signal?.aborted) return;
  if (!/^\d{9}$/.test(String(entreprise.siren || ''))) return;
  const alreadyHasInpi = String(entreprise.notes || '').includes('[INPI RNE]');
  if (alreadyHasInpi && entreprise.dirigeant) return;

  try {
    const insights = await fetchInpiCompanyBySiren(entreprise.siren, signal);
    if (applyInpiInsightsToCompany(entreprise, insights, sources)) {
      stats.inpiEnriched++;
    }
  } catch {
    // Erreur INPI non bloquante pour le reste de l'enrichissement
  }
}

async function runHunterAndMxStep(entreprise, emailBag, sources, { hunterKey, jobMode, signal }) {
  if (signal?.aborted) return;
  if (!entreprise.email && entreprise.site_web && hunterKey) {
    const hunterRes = await lookupHunterEmail(entreprise.site_web, hunterKey, jobMode, signal);
    for (const em of hunterRes.allEmails || []) emailBag.add(em);
    if (hunterRes.email) {
      entreprise.email = hunterRes.email;
      sources.add('hunter');
    }
  }
  if (!signal?.aborted && entreprise.email) {
    const check = await verifyEmailSmtp(entreprise.email);
    entreprise.mx_valid = check.mxValid;
    entreprise.email_verification_status = check.status;
    const trust = computeEmailTrustScore({
      email: entreprise.email,
      siteWeb: entreprise.site_web,
      companyName: entreprise.nom_marque || entreprise.raison_sociale,
      verificationStatus: check.status,
      mxValid: check.mxValid,
      sourceContact: [...sources].join('+'),
    });
    entreprise.email_trust_score = trust.score;
    entreprise.email_trust_grade = trust.grade;
  }
}

function finalizeEnrichedCompany(
  entreprise,
  emailBag,
  sources,
  preferredCategoryIds,
  stats,
  markAsEnriched = true
) {
  entreprise.all_emails = [...emailBag].slice(0, 8);
  entreprise.source_contact = [...sources].join('+');
  if (markAsEnriched) {
    entreprise.enriched_at = new Date().toISOString();
  }

  if (!entreprise.contact_name) {
    entreprise.contact_name = extractSafeContactName([], entreprise.dirigeant || '', entreprise.email || '');
  }
  const enrichedMeta = applyTargetingMetadata(entreprise, { preferredCategoryIds });
  entreprise.score = enrichedMeta.score;
  entreprise.priorite = enrichedMeta.priorite;

  stats.totalProcessed++;
  if (entreprise.email) stats.emailsFound++;
  if (entreprise.telephone) stats.phonesFound++;
  if (entreprise.site_web) stats.websitesFound++;
  if (entreprise.is_hiring_tech) stats.hiringTechFound++;
}

async function enrichSingleEntreprise(entreprise, ctx) {
  if (ctx.signal?.aborted) return entreprise;

  const sources = new Set(
    entreprise.source_contact ? entreprise.source_contact.split('+').filter(Boolean) : []
  );
  const emailBag = new Set(Array.isArray(entreprise.all_emails) ? entreprise.all_emails : []);
  if (entreprise.email) emailBag.add(entreprise.email);

  applyOsmStep(entreprise, ctx.osmIndex, emailBag, sources);
  await runInpiRneStep(entreprise, sources, ctx);
  await discoverWebsiteStep(entreprise, sources, ctx);

  let siteTextDigest = await runWebsiteCrawlStep(entreprise, emailBag, sources, ctx);
  siteTextDigest = await runBrowserFallbackStep(entreprise, siteTextDigest, emailBag, sources, ctx);
  await runLlmFallbackStep(entreprise, siteTextDigest, emailBag, sources, ctx);
  await runHunterAndMxStep(entreprise, emailBag, sources, ctx);

  // Si interrompue en cours de route, garder les contacts partiels mais ne pas marquer enriched_at
  finalizeEnrichedCompany(
    entreprise,
    emailBag,
    sources,
    ctx.preferredCategoryIds,
    ctx.stats,
    !ctx.signal?.aborted
  );
  return entreprise;
}

/**
 * Enrichit une liste d'entreprises avec emails (multi-emails), LinkedIn,
 * détection de stack tech sur /recrutement, vérification MX, téléphone et site web.
 */
export async function enrichEntreprises({
  entreprises,
  origin = null,
  radiusKm = 50,
  concurrency = 5,
  maxToEnrich = 0,
  useOsm = true,
  preloadedOsmIndex = null,
  skipOsmFetch = false,
  closeBrowserOnFinish = true,
  useDomainGuess = true,
  useSerper = true,
  useBrave = true,
  useGooglePlaces = true,
  useWebsiteCrawl = true,
  useHunter = true,
  useLlm = true,
  useInpi = true,
  useHeadlessBrowser = false,
  skipAlreadyEnriched = false,
  onlyMissingEmail = false,
  jobMode = false,
  stackKeywords = undefined,
  preferredCategoryIds = [],
  signal = null,
  onProgress = () => {},
  onCheckpoint = null,
  checkpointEvery = 50,
}) {
  const stats = {
    totalProcessed: 0,
    skippedAlreadyEnriched: 0,
    osmLoaded: 0,
    emailsFound: 0,
    phonesFound: 0,
    websitesFound: 0,
    hiringTechFound: 0,
    inpiEnriched: 0,
  };

  const eligible = entreprises.filter((e) => {
    if (skipAlreadyEnriched && e.enriched_at) {
      stats.skippedAlreadyEnriched++;
      return false;
    }
    const needsInpi = useInpi && getInpiStatus().configured && /^\d{9}$/.test(String(e.siren || '')) && !String(e.notes || '').includes('[INPI RNE]');
    if (onlyMissingEmail) return !e.email;
    return !e.email || !e.telephone || !e.linkedin_url || needsInpi || (jobMode && !isJobEmail(e.email) && !e.page_recrutement);
  });

  const targets = eligible.slice(0, maxToEnrich > 0 ? maxToEnrich : eligible.length);
  if (targets.length === 0) return stats;

  let osmIndex = preloadedOsmIndex;
  if (!osmIndex && !skipOsmFetch && useOsm && origin && !signal?.aborted) {
    const osmRecords = await fetchOsmContacts(origin, radiusKm, signal);
    stats.osmLoaded = osmRecords.length;
    if (osmRecords.length > 0) osmIndex = buildOsmIndex(osmRecords);
  }
  if (signal?.aborted) return stats;

  const effectiveConcurrency = Math.max(
    1,
    Math.min(Number(concurrency) || 2, getResourceLimits().maxConcurrency)
  );
  const pendingCheckpointBatch = [];

  let usedBrowser = false;
  const ctx = {
    googlePlacesKey: useGooglePlaces ? process.env.GOOGLE_PLACES_API_KEY?.trim() || '' : '',
    serperKey: useSerper ? process.env.SERPER_API_KEY?.trim() || '' : '',
    braveKey: useBrave ? process.env.BRAVE_SEARCH_API_KEY?.trim() || '' : '',
    hunterKey: useHunter ? process.env.HUNTER_API_KEY?.trim() || '' : '',
    llmAvailable: useLlm && Boolean(resolveActiveLlmProvider()),
    inpiEnabled: Boolean(useInpi) && getInpiStatus().configured,
    browserAvailable: useHeadlessBrowser && getHeadlessBrowserStatus().available,
    useDomainGuess,
    useWebsiteCrawl,
    jobMode,
    stackKeywords,
    preferredCategoryIds,
    osmIndex,
    signal,
    stats,
    onBrowserUsed: () => {
      usedBrowser = true;
    },
  };

  try {
    await mapWithConcurrency(
      targets,
      effectiveConcurrency,
      (entreprise) => enrichSingleEntreprise(entreprise, ctx),
      async (completed, total, item) => {
        if (onCheckpoint && item) {
          pendingCheckpointBatch.push(item);
        }
        onProgress({
          completed,
          total,
          emailsFound: stats.emailsFound,
          phonesFound: stats.phonesFound,
          websitesFound: stats.websitesFound,
          hiringTechFound: stats.hiringTechFound,
        });
        if (onCheckpoint && pendingCheckpointBatch.length >= checkpointEvery) {
          const delta = pendingCheckpointBatch.splice(0, pendingCheckpointBatch.length);
          await onCheckpoint(delta);
        }
      },
      signal
    );
    if (onCheckpoint && pendingCheckpointBatch.length > 0) {
      const remaining = pendingCheckpointBatch.splice(0, pendingCheckpointBatch.length);
      await onCheckpoint(remaining);
    }
  } finally {
    if (usedBrowser && closeBrowserOnFinish) {
      await closeSharedBrowser();
    }
  }

  return stats;
}
