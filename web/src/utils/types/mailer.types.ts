import type { CompanyStatus } from './company.types';
import type { PaginationMeta } from './api.types';

export interface CandidateExperience {
  role: string;
  company: string;
  period: string;
  highlights: string[];
}

export interface CandidateParsedProfile {
  headline: string;
  summary: string;
  currentRole?: string;
  currentCompany?: string;
  skills: string[];
  experiences: CandidateExperience[];
  education?: string[];
  languages?: string[];
  keyStrengths?: string[];
  rawTextExcerpt?: string;
  sourceFilename?: string;
  source?: string;
  parsedBy?: string;
  parsedAt?: string;
}

export interface SenderProfile {
  firstName: string;
  lastName: string;
  senderName?: string;
  email: string;
  phone: string;
  addressLine: string;
  postalCode: string;
  city: string;
  linkedinUrl: string;
  defaultPoste: string;
  subject: string;
  greetingWithContact: string;
  defaultGreeting: string;
  message: string;
  signature: string;
  allowNoAttachments: boolean;
  dailyLimit: number;
  stackKeywords: string;
  cvFilename: string;
  cvParsed: CandidateParsedProfile | null;
  linkedinData: CandidateParsedProfile | null;
  signatureFilename: string;
}

export interface CoverLetter {
  siren: string;
  subject: string;
  salutation: string;
  paragraphs: string[];
  companyResearch: string;
  pdfFilename: string;
  generatedBy: string;
  updatedAt?: string;
}

export interface DryRunPreviewItem {
  siren: string;
  companyName: string;
  recipientEmail: string;
  templateName: string;
  subject: string;
  body: string;
  attachments: string[];
  missingKeys: string[];
}

export interface EmailTemplate {
  id: number;
  name: string;
  sectorIds: string[];
  subject: string;
  greetingWithContact: string;
  defaultGreeting: string;
  message: string;
  signature: string;
  attachments: string[];
  isDefault: boolean;
  isFollowup: boolean;
  updatedAt?: string;
}

export interface AttachmentFile {
  filename: string;
  size: number;
  updatedAt: string;
}

export interface EmailPreview {
  companyName: string;
  recipientEmail: string;
  templateName: string;
  templateAttachments: string[];
  subject: string;
  body: string;
  missingKeys: string[];
}

export interface EmailLogEntry {
  id: number;
  company_siren: string | null;
  company_name: string;
  recipient_email: string;
  subject: string;
  body: string;
  attachments_json: string[];
  status: 'sent' | 'failed';
  is_followup: boolean;
  template_name: string;
  message_id: string | null;
  error_code: string | null;
  error_message: string | null;
  sent_at: string;
  days_since?: number;
  company_status?: CompanyStatus;
  company_secteur?: string;
  company_commune?: string;
}

export interface EmailLogsStats {
  total: number;
  sent: number;
  failed: number;
  replied: number;
  followupReadyCount: number;
}

export interface PaginatedEmailLogsResponse {
  items: EmailLogEntry[];
  pagination: PaginationMeta;
  stats: EmailLogsStats;
  followupReadySirens: string[];
}

export type EmailLogStatusFilter = 'all' | 'sent' | 'failed' | 'followup_ready';

export interface StartCampaignParams {
  sirens: string[];
  attachments: string[];
  templateId?: number | null;
  autoMatchSector?: boolean;
  isFollowup?: boolean;
  verifyMx?: boolean;
  respectDailyLimit?: boolean;
  attachCoverLetter?: boolean;
  autoGenerateCoverLetter?: boolean;
  businessHoursOnly?: boolean;
  scheduledAt?: string | null;
  dryRun: boolean;
  force: boolean;
  limit: number;
  delayMinMs: number;
  delayMaxMs: number;
}
