export interface ActivityCategory {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  nafCodes: string[];
}

export interface TargetingPreset {
  id: string;
  label: string;
  description: string;
  categories: string[];
  effectifs: string[];
  categoriesEntreprise: string[];
  siegeOnly: boolean;
  excludeAdmin: boolean;
  excludeAssociations: boolean;
  excludeNoise: boolean;
  excludeOptout: boolean;
  jobMode: boolean;
}

export interface EffectifOption {
  code: string;
  label: string;
}

export interface ApiKeysStatus {
  serper: boolean;
  hunter: boolean;
  brave: boolean;
  googlePlaces: boolean;
}

export interface LlmStatus {
  configured: boolean;
  configuredCount?: number;
  fallbackChain?: string[];
  activeProvider: string | null;
  activeLabel: string | null;
  activeModel: string | null;
  preferredProvider: string;
  customModel: string;
  usedLocal?: number;
  providers: Record<string, boolean>;
}

export interface CreditsStatus {
  serper: {
    configured: boolean;
    usedLocal: number;
    freeQuota: number;
  };
  hunter: {
    configured: boolean;
    usedLocal: number;
    account: {
      plan: string;
      used: number;
      available: number;
      remaining: number;
    } | null;
  };
  llm?: LlmStatus;
}

export interface SmtpStatus {
  configured: boolean;
  host: string;
  port: number;
  user: string;
  delayMinMs: number;
  delayMaxMs: number;
}

export interface ImapStatus {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
}

export interface DailyQuota {
  sentToday: number;
  dailyLimit: number;
  configuredLimit?: number;
  warmupActive?: boolean;
  warmupDay?: number;
  stageLabel?: string;
}

export interface DbStatus {
  connected: boolean;
  database?: string;
  version?: string;
  error?: string;
}

export interface SearchRun {
  id: number;
  code_postal: string;
  commune_origine: string;
  rayon_km: number;
  preset: string;
  total_found: number;
  linked_companies: number;
  linked_emails: number;
  created_at: string;
}

export interface GlobalCounts {
  totalCompanies: number;
  companiesWithEmail: number;
  emailLogs: number;
}

export interface AppConfig {
  presets: TargetingPreset[];
  categories: ActivityCategory[];
  effectifs: EffectifOption[];
  noiseNafCodes: string[];
  apiKeys: ApiKeysStatus;
  credits: CreditsStatus;
  headlessBrowser?: {
    available: boolean;
    executablePath: string;
  };
  franceTravail?: {
    configured: boolean;
  };
  laBonneBoite?: {
    configured: boolean;
  };
  lba?: {
    configured: boolean;
  };
  inpi?: {
    configured: boolean;
    username?: string;
  };
  smtp: SmtpStatus;
  imap?: ImapStatus;
  dailyQuota: DailyQuota;
  defaults?: {
    postalCode: string;
    radiusKm: number;
  };
  counts?: GlobalCounts;
  db: DbStatus;
  runs: SearchRun[];
}

export interface SafeEnvSettings {
  DATABASE_URL: string;
  API_PORT: string;
  DEFAULT_POSTAL_CODE: string;
  DEFAULT_RADIUS_KM: number;
  ATTACHMENTS_DIR: string;
  OVERPASS_URL: string;
  CHROME_PATH: string;
  SMTP_HOST: string;
  SMTP_PORT: string;
  SMTP_SECURE: boolean;
  SMTP_USER: string;
  SMTP_PASSWORD_SET: boolean;
  SMTP_PASSWORD_MASKED: string;
  IMAP_HOST: string;
  IMAP_PORT: string;
  IMAP_SECURE: boolean;
  IMAP_USER: string;
  IMAP_PASSWORD_SET: boolean;
  IMAP_PASSWORD_MASKED: string;
  LINKEDIN_API_TOKEN_SET: boolean;
  LINKEDIN_API_TOKEN_MASKED: string;
  FRANCE_TRAVAIL_CLIENT_ID_SET?: boolean;
  FRANCE_TRAVAIL_CLIENT_ID_MASKED?: string;
  FRANCE_TRAVAIL_CLIENT_SECRET_SET?: boolean;
  FRANCE_TRAVAIL_CLIENT_SECRET_MASKED?: string;
  LBA_API_KEY_SET?: boolean;
  LBA_API_KEY_MASKED?: string;
  INPI_USERNAME?: string;
  INPI_PASSWORD_SET?: boolean;
  INPI_PASSWORD_MASKED?: string;
  DELAY_MIN_MS: number;
  DELAY_MAX_MS: number;
  SERPER_API_KEY_SET: boolean;
  SERPER_API_KEY_MASKED: string;
  HUNTER_API_KEY_SET: boolean;
  HUNTER_API_KEY_MASKED: string;
  BRAVE_SEARCH_API_KEY_SET: boolean;
  BRAVE_SEARCH_API_KEY_MASKED: string;
  GOOGLE_PLACES_API_KEY_SET: boolean;
  GOOGLE_PLACES_API_KEY_MASKED: string;
  LLM_PROVIDER: string;
  LLM_MODEL: string;
  GEMINI_API_KEY_SET: boolean;
  GEMINI_API_KEY_MASKED: string;
  GROQ_API_KEY_SET: boolean;
  GROQ_API_KEY_MASKED: string;
  MISTRAL_API_KEY_SET: boolean;
  MISTRAL_API_KEY_MASKED: string;
  GITHUB_MODELS_TOKEN_SET: boolean;
  GITHUB_MODELS_TOKEN_MASKED: string;
  CEREBRAS_API_KEY_SET: boolean;
  CEREBRAS_API_KEY_MASKED: string;
  OPENROUTER_API_KEY_SET: boolean;
  OPENROUTER_API_KEY_MASKED: string;
  OPENAI_API_KEY_SET: boolean;
  OPENAI_API_KEY_MASKED: string;
  ANTHROPIC_API_KEY_SET: boolean;
  ANTHROPIC_API_KEY_MASKED: string;
}

export interface SearchSettings {
  codePostal: string;
  radiusKm: number;
  poste: string;
  preset: string;
  categories: string[];
  customNaf: string;
  section: string;
  effectifs: string[];
  categoriesEntreprise: string[];
  siegeOnly: boolean;
  excludeAdmin: boolean;
  excludeAssociations: boolean;
  excludeNoise: boolean;
  excludeOptout: boolean;
  limit: number;
  enrich: boolean;
  enrichLimit: number;
  skipAlreadyEnriched: boolean;
  jobMode: boolean;
  useOsm: boolean;
  useDomainGuess: boolean;
  useSerper: boolean;
  useHunter: boolean;
  useLlm: boolean;
  useInpi?: boolean;
  useHeadlessBrowser: boolean;
  concurrency: number;
}
