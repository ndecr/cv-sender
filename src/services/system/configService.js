import {
  ACTIVITY_CATEGORIES,
  EFFECTIF_GROUPS,
  NOISE_NAF_CODES,
  TARGETING_PRESETS,
} from '../../data/index.js';
import { initDb } from '../../db/pool.js';
import {
  checkDbHealth,
  getApiUsageSummary,
  getCompanyStatsSummary,
  getDailySentCount,
  getEmailLogsTotalCount,
  getSenderProfile,
  listPersonas,
  listSearchRuns,
} from '../../models/index.js';
import { getSafeEnvSettings, updateEnvSettings } from '../../utils/index.js';
import { getFranceTravailStatus } from '../companies/franceTravailService.js';
import { getLaBonneBoiteStatus, resetLaBonneBoiteTokenCache } from '../companies/laBonneBoiteService.js';
import { getLbaStatus } from '../companies/lbaService.js';
import { getInpiStatus, resetInpiTokenCache } from '../enrichment/inpiRneService.js';
import { getHeadlessBrowserStatus } from '../enrichment/browserScraperService.js';
import { getHunterAccountCredits, resetHunterCreditsCache } from '../enrichment/domainFinderService.js';
import { clearLlmCooldowns, getLlmStatus, testLlmConnection } from '../enrichment/llmExtractorService.js';
import { computeEffectiveDailyLimit } from '../mailer/deliverabilityService.js';
import { getSmtpConfigStatus, resetSmtpTransporter } from '../mailer/mailerService.js';
import { getImapConfigStatus } from '../mailer/imapService.js';

export function getApiKeyStatus() {
  return {
    serper: Boolean(process.env.SERPER_API_KEY?.trim()),
    hunter: Boolean(process.env.HUNTER_API_KEY?.trim()),
    brave: Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim()),
    googlePlaces: Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim()),
  };
}

export async function buildCreditsPayload() {
  const [usage, hunterAccount] = await Promise.all([
    getApiUsageSummary(),
    getHunterAccountCredits(),
  ]);
  return {
    serper: {
      configured: Boolean(process.env.SERPER_API_KEY?.trim()),
      usedLocal: usage.serper?.total || 0,
      freeQuota: 2500,
    },
    hunter: {
      configured: Boolean(process.env.HUNTER_API_KEY?.trim()),
      usedLocal: usage.hunter?.total || 0,
      account: hunterAccount,
    },
    llm: {
      ...getLlmStatus(),
      usedLocal: usage.llm?.total || 0,
    },
  };
}

export async function getAppConfigPayload() {
  const [db, runs, credits, sentToday, profile, companyStats, emailLogsCount, personas] = await Promise.all([
    checkDbHealth(),
    listSearchRuns(25),
    buildCreditsPayload(),
    getDailySentCount(),
    getSenderProfile(),
    getCompanyStatsSummary(),
    getEmailLogsTotalCount(),
    listPersonas(),
  ]);
  const quota = computeEffectiveDailyLimit(profile);

  return {
    presets: TARGETING_PRESETS,
    categories: ACTIVITY_CATEGORIES,
    effectifs: EFFECTIF_GROUPS,
    noiseNafCodes: NOISE_NAF_CODES,
    apiKeys: getApiKeyStatus(),
    credits,
    headlessBrowser: getHeadlessBrowserStatus(),
    franceTravail: getFranceTravailStatus(),
    laBonneBoite: getLaBonneBoiteStatus(),
    lba: getLbaStatus(),
    inpi: getInpiStatus(),
    smtp: getSmtpConfigStatus(),
    imap: getImapConfigStatus(),
    dailyQuota: {
      sentToday,
      dailyLimit: quota.effectiveLimit,
      configuredLimit: quota.configuredLimit,
      warmupActive: quota.warmupActive,
      warmupDay: quota.warmupDay,
      stageLabel: quota.stageLabel,
    },
    personas,
    defaults: {
      postalCode: (process.env.DEFAULT_POSTAL_CODE || '').trim(),
      radiusKm: Math.max(5, Math.min(150, Number(process.env.DEFAULT_RADIUS_KM) || 30)),
    },
    counts: {
      totalCompanies: companyStats.total,
      companiesWithEmail: companyStats.emails,
      emailLogs: emailLogsCount,
    },
    db,
    runs,
  };
}

export function readEnvSettings() {
  return { env: getSafeEnvSettings() };
}

export async function saveEnvSettings(body = {}) {
  const env = updateEnvSettings(body.updates || body, body.clearKeys || []);
  resetSmtpTransporter();
  resetHunterCreditsCache();
  clearLlmCooldowns();
  resetInpiTokenCache();
  resetLaBonneBoiteTokenCache();
  const credits = await buildCreditsPayload();
  return { env, smtp: getSmtpConfigStatus(), credits };
}

export async function reinitializeDatabase() {
  await initDb();
  const db = await checkDbHealth();
  return { ok: db.connected, db };
}

export async function runLlmConnectionTest() {
  return testLlmConnection();
}
