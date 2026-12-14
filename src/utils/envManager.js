import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ENV_FILE_PATH = path.resolve(__dirname, '../../.env');

export const MANAGED_KEYS = [
  'DATABASE_URL',
  'API_PORT',
  'DEFAULT_POSTAL_CODE',
  'DEFAULT_RADIUS_KM',
  'ATTACHMENTS_DIR',
  'OVERPASS_URL',
  'CHROME_PATH',
  'SERPER_API_KEY',
  'HUNTER_API_KEY',
  'BRAVE_SEARCH_API_KEY',
  'GOOGLE_PLACES_API_KEY',
  'LLM_PROVIDER',
  'LLM_MODEL',
  'GEMINI_API_KEY',
  'GROQ_API_KEY',
  'MISTRAL_API_KEY',
  'GITHUB_MODELS_TOKEN',
  'CEREBRAS_API_KEY',
  'OPENROUTER_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'IMAP_HOST',
  'IMAP_PORT',
  'IMAP_SECURE',
  'IMAP_USER',
  'IMAP_PASSWORD',
  'LINKEDIN_API_TOKEN',
  'FRANCE_TRAVAIL_CLIENT_ID',
  'FRANCE_TRAVAIL_CLIENT_SECRET',
  'LBA_API_KEY',
  'INPI_USERNAME',
  'INPI_PASSWORD',
  'DELAY_MIN_MS',
  'DELAY_MAX_MS',
];

const SECRET_KEYS = new Set([
  'SERPER_API_KEY',
  'HUNTER_API_KEY',
  'BRAVE_SEARCH_API_KEY',
  'GOOGLE_PLACES_API_KEY',
  'GEMINI_API_KEY',
  'GROQ_API_KEY',
  'MISTRAL_API_KEY',
  'GITHUB_MODELS_TOKEN',
  'CEREBRAS_API_KEY',
  'OPENROUTER_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'SMTP_PASSWORD',
  'IMAP_PASSWORD',
  'LINKEDIN_API_TOKEN',
  'FRANCE_TRAVAIL_CLIENT_ID',
  'FRANCE_TRAVAIL_CLIENT_SECRET',
  'LBA_API_KEY',
  'INPI_PASSWORD',
]);

function maskSecret(val) {
  if (!val) return '';
  const s = String(val).trim();
  if (s.length <= 6) return '••••••';
  return `${s.slice(0, 3)}••••••${s.slice(-3)}`;
}

/**
 * Masque un éventuel mot de passe intégré dans DATABASE_URL.
 */
export function maskDatabaseUrl(urlStr) {
  if (!urlStr) return '';
  try {
    const parsed = new URL(urlStr);
    if (parsed.password) {
      parsed.password = '******';
      return parsed.toString();
    }
    return urlStr;
  } catch {
    return urlStr;
  }
}

function parseEnvFile(content) {
  const map = new Map();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

/**
 * Retourne les réglages .env actuels avec les secrets masqués pour affichage sécurisé côté UI.
 */
export function getSafeEnvSettings() {
  return {
    DATABASE_URL: maskDatabaseUrl(process.env.DATABASE_URL || ''),
    API_PORT: process.env.API_PORT || '3001',
    DEFAULT_POSTAL_CODE: process.env.DEFAULT_POSTAL_CODE || '',
    DEFAULT_RADIUS_KM: Number(process.env.DEFAULT_RADIUS_KM) || 30,
    ATTACHMENTS_DIR: process.env.ATTACHMENTS_DIR || '',
    OVERPASS_URL: process.env.OVERPASS_URL || '',
    CHROME_PATH: process.env.CHROME_PATH || '',
    SMTP_HOST: process.env.SMTP_HOST || '',
    SMTP_PORT: process.env.SMTP_PORT || '587',
    SMTP_SECURE: process.env.SMTP_SECURE === 'true',
    SMTP_USER: process.env.SMTP_USER || '',
    SMTP_PASSWORD_SET: Boolean(process.env.SMTP_PASSWORD?.trim()),
    SMTP_PASSWORD_MASKED: maskSecret(process.env.SMTP_PASSWORD),
    IMAP_HOST: process.env.IMAP_HOST || '',
    IMAP_PORT: process.env.IMAP_PORT || '993',
    IMAP_SECURE: process.env.IMAP_SECURE !== 'false',
    IMAP_USER: process.env.IMAP_USER || '',
    IMAP_PASSWORD_SET: Boolean(process.env.IMAP_PASSWORD?.trim()),
    IMAP_PASSWORD_MASKED: maskSecret(process.env.IMAP_PASSWORD),
    LINKEDIN_API_TOKEN_SET: Boolean(process.env.LINKEDIN_API_TOKEN?.trim()),
    LINKEDIN_API_TOKEN_MASKED: maskSecret(process.env.LINKEDIN_API_TOKEN),
    FRANCE_TRAVAIL_CLIENT_ID_SET: Boolean(process.env.FRANCE_TRAVAIL_CLIENT_ID?.trim()),
    FRANCE_TRAVAIL_CLIENT_ID_MASKED: maskSecret(process.env.FRANCE_TRAVAIL_CLIENT_ID),
    FRANCE_TRAVAIL_CLIENT_SECRET_SET: Boolean(process.env.FRANCE_TRAVAIL_CLIENT_SECRET?.trim()),
    FRANCE_TRAVAIL_CLIENT_SECRET_MASKED: maskSecret(process.env.FRANCE_TRAVAIL_CLIENT_SECRET),
    LBA_API_KEY_SET: Boolean(process.env.LBA_API_KEY?.trim()),
    LBA_API_KEY_MASKED: maskSecret(process.env.LBA_API_KEY),
    INPI_USERNAME: process.env.INPI_USERNAME || '',
    INPI_PASSWORD_SET: Boolean(process.env.INPI_PASSWORD?.trim()),
    INPI_PASSWORD_MASKED: maskSecret(process.env.INPI_PASSWORD),
    DELAY_MIN_MS: Number(process.env.DELAY_MIN_MS) || 5000,
    DELAY_MAX_MS: Number(process.env.DELAY_MAX_MS) || 12000,
    SERPER_API_KEY_SET: Boolean(process.env.SERPER_API_KEY?.trim()),
    SERPER_API_KEY_MASKED: maskSecret(process.env.SERPER_API_KEY),
    HUNTER_API_KEY_SET: Boolean(process.env.HUNTER_API_KEY?.trim()),
    HUNTER_API_KEY_MASKED: maskSecret(process.env.HUNTER_API_KEY),
    BRAVE_SEARCH_API_KEY_SET: Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim()),
    BRAVE_SEARCH_API_KEY_MASKED: maskSecret(process.env.BRAVE_SEARCH_API_KEY),
    GOOGLE_PLACES_API_KEY_SET: Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim()),
    GOOGLE_PLACES_API_KEY_MASKED: maskSecret(process.env.GOOGLE_PLACES_API_KEY),
    LLM_PROVIDER: process.env.LLM_PROVIDER || 'auto',
    LLM_MODEL: process.env.LLM_MODEL || '',
    GEMINI_API_KEY_SET: Boolean(process.env.GEMINI_API_KEY?.trim()),
    GEMINI_API_KEY_MASKED: maskSecret(process.env.GEMINI_API_KEY),
    GROQ_API_KEY_SET: Boolean(process.env.GROQ_API_KEY?.trim()),
    GROQ_API_KEY_MASKED: maskSecret(process.env.GROQ_API_KEY),
    MISTRAL_API_KEY_SET: Boolean(process.env.MISTRAL_API_KEY?.trim()),
    MISTRAL_API_KEY_MASKED: maskSecret(process.env.MISTRAL_API_KEY),
    GITHUB_MODELS_TOKEN_SET: Boolean(process.env.GITHUB_MODELS_TOKEN?.trim()),
    GITHUB_MODELS_TOKEN_MASKED: maskSecret(process.env.GITHUB_MODELS_TOKEN),
    CEREBRAS_API_KEY_SET: Boolean(process.env.CEREBRAS_API_KEY?.trim()),
    CEREBRAS_API_KEY_MASKED: maskSecret(process.env.CEREBRAS_API_KEY),
    OPENROUTER_API_KEY_SET: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    OPENROUTER_API_KEY_MASKED: maskSecret(process.env.OPENROUTER_API_KEY),
    OPENAI_API_KEY_SET: Boolean(process.env.OPENAI_API_KEY?.trim()),
    OPENAI_API_KEY_MASKED: maskSecret(process.env.OPENAI_API_KEY),
    ANTHROPIC_API_KEY_SET: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    ANTHROPIC_API_KEY_MASKED: maskSecret(process.env.ANTHROPIC_API_KEY),
  };
}

/**
 * Met à jour .env et recharge process.env immédiatement en mémoire.
 */
export function updateEnvSettings(updates = {}, clearKeys = []) {
  const clearSet = new Set(Array.isArray(clearKeys) ? clearKeys : []);
  const existingRaw = fs.existsSync(ENV_FILE_PATH) ? fs.readFileSync(ENV_FILE_PATH, 'utf8') : '';
  const currentMap = parseEnvFile(existingRaw);

  for (const key of MANAGED_KEYS) {
    if (!currentMap.has(key) && process.env[key] !== undefined) {
      currentMap.set(key, String(process.env[key]));
    }
  }

  for (const key of MANAGED_KEYS) {
    if (clearSet.has(key)) {
      currentMap.set(key, '');
      process.env[key] = '';
      continue;
    }
    if (updates[key] === undefined) continue;

    const rawVal =
      typeof updates[key] === 'boolean' ? String(updates[key]) : String(updates[key]).trim();

    if (SECRET_KEYS.has(key) && rawVal === '') {
      continue;
    }
    if (key === 'DATABASE_URL' && rawVal.includes('******')) {
      continue;
    }

    const sanitized = rawVal.replace(/[\r\n]/g, '');
    currentMap.set(key, sanitized);
    process.env[key] = sanitized;
  }

  const lines = [
    '# Généré / mis à jour par CV Sender (page Configuration)',
    '',
    '# Base de données PostgreSQL & serveur local',
    `DATABASE_URL=${currentMap.get('DATABASE_URL') || ''}`,
    `API_PORT=${currentMap.get('API_PORT') || '3001'}`,
    '',
    '# Préférences locales & chemins',
    `DEFAULT_POSTAL_CODE=${currentMap.get('DEFAULT_POSTAL_CODE') || ''}`,
    `DEFAULT_RADIUS_KM=${currentMap.get('DEFAULT_RADIUS_KM') || '30'}`,
    `ATTACHMENTS_DIR=${currentMap.get('ATTACHMENTS_DIR') || ''}`,
    `OVERPASS_URL=${currentMap.get('OVERPASS_URL') || ''}`,
    `CHROME_PATH=${currentMap.get('CHROME_PATH') || ''}`,
    '',
    '# Clés API enrichissement',
    `SERPER_API_KEY=${currentMap.get('SERPER_API_KEY') || ''}`,
    `HUNTER_API_KEY=${currentMap.get('HUNTER_API_KEY') || ''}`,
    `BRAVE_SEARCH_API_KEY=${currentMap.get('BRAVE_SEARCH_API_KEY') || ''}`,
    `GOOGLE_PLACES_API_KEY=${currentMap.get('GOOGLE_PLACES_API_KEY') || ''}`,
    '',
    '# Scraping assisté par LLM (6 gratuits en cascade + 2 optionnels)',
    `LLM_PROVIDER=${currentMap.get('LLM_PROVIDER') || 'auto'}`,
    `LLM_MODEL=${currentMap.get('LLM_MODEL') || ''}`,
    `GEMINI_API_KEY=${currentMap.get('GEMINI_API_KEY') || ''}`,
    `GROQ_API_KEY=${currentMap.get('GROQ_API_KEY') || ''}`,
    `MISTRAL_API_KEY=${currentMap.get('MISTRAL_API_KEY') || ''}`,
    `GITHUB_MODELS_TOKEN=${currentMap.get('GITHUB_MODELS_TOKEN') || ''}`,
    `CEREBRAS_API_KEY=${currentMap.get('CEREBRAS_API_KEY') || ''}`,
    `OPENROUTER_API_KEY=${currentMap.get('OPENROUTER_API_KEY') || ''}`,
    `OPENAI_API_KEY=${currentMap.get('OPENAI_API_KEY') || ''}`,
    `ANTHROPIC_API_KEY=${currentMap.get('ANTHROPIC_API_KEY') || ''}`,
    '',
    '# Configuration SMTP (Nodemailer)',
    `SMTP_HOST=${currentMap.get('SMTP_HOST') || ''}`,
    `SMTP_PORT=${currentMap.get('SMTP_PORT') || '587'}`,
    `SMTP_SECURE=${currentMap.get('SMTP_SECURE') || 'false'}`,
    `SMTP_USER=${currentMap.get('SMTP_USER') || ''}`,
    `SMTP_PASSWORD=${currentMap.get('SMTP_PASSWORD') || ''}`,
    '',
    '# Configuration IMAP (détection automatique réponses & bounces)',
    `IMAP_HOST=${currentMap.get('IMAP_HOST') || ''}`,
    `IMAP_PORT=${currentMap.get('IMAP_PORT') || '993'}`,
    `IMAP_SECURE=${currentMap.get('IMAP_SECURE') || 'true'}`,
    `IMAP_USER=${currentMap.get('IMAP_USER') || ''}`,
    `IMAP_PASSWORD=${currentMap.get('IMAP_PASSWORD') || ''}`,
    '',
    '# Profil LinkedIn (token API optionnel ex: Scrapingdog)',
    `LINKEDIN_API_TOKEN=${currentMap.get('LINKEDIN_API_TOKEN') || ''}`,
    '',
    '# API France Travail (offres d’emploi actives — 100 % gratuit sur francetravail.io)',
    `FRANCE_TRAVAIL_CLIENT_ID=${currentMap.get('FRANCE_TRAVAIL_CLIENT_ID') || ''}`,
    `FRANCE_TRAVAIL_CLIENT_SECRET=${currentMap.get('FRANCE_TRAVAIL_CLIENT_SECRET') || ''}`,
    '',
    '# API La Bonne Alternance (entreprises à fort potentiel d’embauche — clé gratuite api.apprentissage.beta.gouv.fr)',
    `LBA_API_KEY=${currentMap.get('LBA_API_KEY') || ''}`,
    '',
    '# API INPI RNE (Registre National des Entreprises — dirigeants, capital & actes sur data.inpi.fr)',
    `INPI_USERNAME=${currentMap.get('INPI_USERNAME') || ''}`,
    `INPI_PASSWORD=${currentMap.get('INPI_PASSWORD') || ''}`,
    '',
    '# Délai anti-spam entre deux envois (ms)',
    `DELAY_MIN_MS=${currentMap.get('DELAY_MIN_MS') || '5000'}`,
    `DELAY_MAX_MS=${currentMap.get('DELAY_MAX_MS') || '12000'}`,
    '',
  ];

  const managedSet = new Set(MANAGED_KEYS);
  const extraEntries = [...currentMap.entries()].filter(([key]) => !managedSet.has(key));
  if (extraEntries.length > 0) {
    lines.push('# Variables additionnelles personnalisées (préservées)');
    for (const [key, value] of extraEntries) {
      lines.push(`${key}=${value}`);
    }
    lines.push('');
  }

  fs.writeFileSync(ENV_FILE_PATH, lines.join('\n'), 'utf8');
  return getSafeEnvSettings();
}
