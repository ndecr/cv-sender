import type { PaginationMeta, SectorFacet } from './api.types';

export type CompanyStatus = 'new' | 'to_contact' | 'sent' | 'replied' | 'interview' | 'ignored';
export type CompanyPriority = 'A' | 'B' | 'C';
export type CompanySortKey = 'score' | 'nom_marque' | 'distance_km' | 'commune' | 'email' | 'status';
export type SortDirection = 'asc' | 'desc';

export interface Company {
  siren: string;
  siret: string;
  raison_sociale: string;
  nom_commercial: string;
  nom_marque: string;
  dirigeant: string;
  contact_name: string;
  poste: string;
  code_naf: string;
  activite: string;
  secteur_id: string;
  secteur: string;
  score: number;
  priorite: CompanyPriority;
  email: string;
  all_emails: string[];
  mx_valid: boolean | null;
  email_verification_status?: 'verified' | 'catch_all' | 'invalid' | 'mx_only' | 'unknown';
  email_trust_score?: number;
  email_trust_grade?: string;
  ats_provider?: string;
  telephone: string;
  site_web: string;
  page_recrutement: string;
  linkedin_url: string;
  detected_keywords: string[];
  is_hiring_tech: boolean;
  adresse_postale: string;
  code_postal: string;
  commune: string;
  effectif: string;
  tranche_effectif_code: string;
  categorie_entreprise: string;
  date_creation: string;
  est_siege_dans_rayon: string;
  distance_km: number;
  opposition_prospection: string;
  source_contact: string;
  status: CompanyStatus;
  notes: string;
  last_run_id: number | null;
  enriched_at: string | null;
  sent_count: number;
  last_sent_at: string | null;
  icebreaker?: string;
  has_cover_letter?: boolean;
  has_interview_brief?: boolean;
  interview_brief?: InterviewBrief | null;
  job_offers?: CompanyJobOffer[];
  next_followup_at?: string | null;
  email_duplicate_count?: number;
}

export interface CompanyJobOffer {
  id: string;
  title: string;
  contractType: string;
  salary: string;
  location: string;
  url: string;
  publishedAt: string;
  source: string;
}

export type CompanyActivityType =
  | 'note'
  | 'call'
  | 'interview'
  | 'email_sent'
  | 'email_reply'
  | 'email_bounce'
  | 'status_change'
  | 'job_offer';

export interface CompanyActivity {
  id: number;
  companySiren: string;
  type: CompanyActivityType;
  title: string;
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface InterviewBriefQuestion {
  question: string;
  suggestedAnswer: string;
}

export interface InterviewBrief {
  companySummary: string;
  pitch30s: string;
  keyArguments: string[];
  likelyQuestions: InterviewBriefQuestion[];
  questionsToAsk: string[];
  watchouts: string[];
  generatedBy: string;
  generatedAt: string;
}

export interface AiReviewItem {
  siren: string;
  nom_marque: string;
  email: string;
  contact_name: string;
  poste: string;
  commune: string;
  secteur: string;
  icebreaker: string;
  coverLetter: {
    siren: string;
    subject: string;
    salutation: string;
    paragraphs: string[];
    companyResearch: string;
    pdfFilename: string;
    generatedBy: string;
    updatedAt?: string;
  } | null;
}

export interface CompanyStats {
  total: number;
  emails: number;
  jobEmails: number;
  phones: number;
  websites: number;
  jobPages: number;
  hiringTech: number;
  priorityA: number;
  priorityB: number;
  sent: number;
  toContact: number;
  unenriched: number;
}

export interface CompaniesQueryParams {
  page?: number;
  pageSize?: number;
  runId?: number | null;
  search?: string;
  sector?: string;
  status?: string;
  priority?: string;
  onlyWithEmail?: boolean;
  onlyJobEmail?: boolean;
  onlyHiringTech?: boolean;
  onlyUnenriched?: boolean;
  onlyNotSent?: boolean;
  onlyValidMx?: boolean;
  excludeIgnored?: boolean;
  excludeBlacklisted?: boolean;
  facetsOnlyWithEmail?: boolean;
  sortKey?: CompanySortKey;
  sortDir?: SortDirection;
}

export interface PaginatedCompaniesResponse {
  items: Company[];
  pagination: PaginationMeta;
  stats: CompanyStats;
  facets: {
    sectors: SectorFacet[];
  };
}

export interface FilteredSirensResponse {
  sirens: string[];
  total: number;
  withEmailCount: number;
  unenrichedCount: number;
}

export interface CreateManualCompanyPayload {
  nom_marque: string;
  email?: string;
  contact_name?: string;
  poste?: string;
  secteur_id?: string;
  secteur?: string;
  telephone?: string;
  site_web?: string;
  page_recrutement?: string;
  linkedin_url?: string;
  code_postal?: string;
  commune?: string;
  effectif?: string;
  notes?: string;
}

export interface EnrichRunOptions {
  radiusKm?: number;
  concurrency: number;
  useOsm: boolean;
  useDomainGuess: boolean;
  useSerper: boolean;
  useWebsiteCrawl: boolean;
  useHeadlessBrowser: boolean;
  useLlm: boolean;
  useInpi?: boolean;
  useHunter: boolean;
  skipAlreadyEnriched: boolean;
  onlyMissingEmail: boolean;
  jobMode: boolean;
}

export type BlacklistType = 'siren' | 'domain' | 'email';

export interface BlacklistEntry {
  id: number;
  type: BlacklistType;
  value: string;
  reason: string;
  created_at: string;
}

export interface CsvImportResult {
  ok: boolean;
  imported: number;
  skippedEmpty: number;
  skippedBlacklisted: number;
  headers: string[];
  mappingUsed: Record<string, string>;
}

export interface KanbanCard {
  siren: string;
  nom_marque: string;
  email: string;
  contact_name: string;
  secteur: string;
  commune: string;
  score: number;
  priorite: 'A' | 'B' | 'C';
  status: CompanyStatus;
  poste: string;
  has_cover_letter: boolean;
  has_interview_brief?: boolean;
  next_followup_at?: string | null;
  updated_at: string;
}

export interface AnalyticsDashboard {
  funnel: {
    total: number;
    withEmail: number;
    enriched: number;
    toContact: number;
    contacted: number;
    sent: number;
    replied: number;
    interview: number;
    ignored: number;
    coverLettersCount: number;
    blacklistCount: number;
  };
  bySector: Array<{
    secteur: string;
    total: number;
    withEmail: number;
    contacted: number;
    positive: number;
  }>;
  byTemplate: Array<{
    templateName: string;
    sent: number;
    failed: number;
    positive: number;
  }>;
  bySource: Array<{
    source: string;
    count: number;
  }>;
  kanban: {
    to_contact: KanbanCard[];
    sent: KanbanCard[];
    replied: KanbanCard[];
    interview: KanbanCard[];
  };
}
