import { apiCalls } from '../APICalls';
import { EmailLogModel, EmailTemplateModel } from '../models';
import { buildQueryString } from '../../utils/scripts';
import type {
  AttachmentFile,
  CandidateParsedProfile,
  CandidatePersona,
  CoverLetter,
  DailyQuota,
  DomainDeliverabilityAudit,
  EmailLogEntry,
  EmailLogStatusFilter,
  EmailPreview,
  EmailTemplate,
  PaginatedEmailLogsResponse,
  SenderProfile,
  SmtpStatus,
  SpamCheckReport,
  StartCampaignParams,
  WarmupStatus,
} from '../../utils/types';

export class MailerService {
  private static instance: MailerService;

  private constructor() {}

  public static getInstance(): MailerService {
    if (!MailerService.instance) {
      MailerService.instance = new MailerService();
    }
    return MailerService.instance;
  }

  public getProfile(): Promise<{
    profile: SenderProfile;
    smtp: SmtpStatus;
    dailyQuota: DailyQuota;
  }> {
    return apiCalls.get('/mailer/profile');
  }

  public saveProfile(profile: SenderProfile): Promise<{
    profile: SenderProfile;
    dailyQuota: DailyQuota;
  }> {
    return apiCalls.put('/mailer/profile', profile);
  }

  public async getTemplates(): Promise<EmailTemplate[]> {
    const res = await apiCalls.get<{ templates: EmailTemplate[] }>('/mailer/templates');
    return res.templates.map(EmailTemplateModel.fromJSON);
  }

  public async createTemplate(
    tpl: Omit<EmailTemplate, 'id'>
  ): Promise<{ template: EmailTemplate; templates: EmailTemplate[] }> {
    const res = await apiCalls.post<{ template: EmailTemplate; templates: EmailTemplate[] }>(
      '/mailer/templates',
      tpl
    );
    return {
      template: EmailTemplateModel.fromJSON(res.template),
      templates: res.templates.map(EmailTemplateModel.fromJSON),
    };
  }

  public async updateTemplate(
    id: number,
    tpl: Partial<EmailTemplate>
  ): Promise<{ template: EmailTemplate; templates: EmailTemplate[] }> {
    const res = await apiCalls.put<{ template: EmailTemplate; templates: EmailTemplate[] }>(
      `/mailer/templates/${id}`,
      tpl
    );
    return {
      template: EmailTemplateModel.fromJSON(res.template),
      templates: res.templates.map(EmailTemplateModel.fromJSON),
    };
  }

  public async deleteTemplate(id: number): Promise<EmailTemplate[]> {
    const res = await apiCalls.delete<{ templates: EmailTemplate[] }>(`/mailer/templates/${id}`);
    return res.templates.map(EmailTemplateModel.fromJSON);
  }

  public async getAttachments(): Promise<AttachmentFile[]> {
    const res = await apiCalls.get<{ attachments: AttachmentFile[] }>('/mailer/attachments');
    return res.attachments;
  }

  public async uploadAttachment(filename: string, base64: string): Promise<AttachmentFile[]> {
    const res = await apiCalls.post<{ attachments: AttachmentFile[] }>('/mailer/attachments', {
      filename,
      base64,
    });
    return res.attachments;
  }

  public async deleteAttachment(filename: string): Promise<{
    attachments: AttachmentFile[];
    profile?: SenderProfile;
  }> {
    return apiCalls.delete<{ attachments: AttachmentFile[]; profile?: SenderProfile }>(
      `/mailer/attachments/${encodeURIComponent(filename)}`
    );
  }

  public verifySmtp(): Promise<{ ok: boolean; message: string }> {
    return apiCalls.post('/mailer/verify');
  }

  public previewEmail(params: {
    siren: string;
    profile?: SenderProfile;
    templateId?: number | null;
    templateOverride?: Partial<EmailTemplate>;
    autoMatchSector?: boolean;
    isFollowup?: boolean;
  }): Promise<{ preview: EmailPreview }> {
    return apiCalls.post('/mailer/preview', params);
  }

  public startCampaign(params: StartCampaignParams): Promise<{ jobId: string }> {
    return apiCalls.post('/mailer/send', params);
  }

  public async getEmailLogsPaginated(
    params: {
      page?: number;
      pageSize?: number;
      search?: string;
      status?: EmailLogStatusFilter;
    } = {},
    signal?: AbortSignal
  ): Promise<PaginatedEmailLogsResponse> {
    const query = buildQueryString({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 25,
      search: params.search?.trim() || undefined,
      status: params.status && params.status !== 'all' ? params.status : undefined,
    });
    const res = await apiCalls.get<PaginatedEmailLogsResponse>(`/mailer/logs${query}`, signal);
    return {
      ...res,
      items: res.items.map(EmailLogModel.fromJSON),
    };
  }

  public getEmailLogDetail(id: number): Promise<{
    log: EmailLogEntry;
    archivedAttachments: Array<{ filename: string; size: number; url: string }>;
  }> {
    return apiCalls.get(`/mailer/logs/${id}`);
  }

  public deleteEmailLog(id: number): Promise<{ ok: boolean; deleted: number; sequenceReset: boolean }> {
    return apiCalls.delete(`/mailer/logs/${id}`);
  }

  public purgeEmailLogs(
    status: 'failed' | 'all' = 'failed'
  ): Promise<{ ok: boolean; status: string; deleted: number; sequenceReset: boolean }> {
    const query = buildQueryString({ status });
    return apiCalls.delete(`/mailer/logs${query}`);
  }

  public verifyImap(): Promise<{ ok: boolean; message: string }> {
    return apiCalls.post('/mailer/imap/verify');
  }

  public syncImap(days = 30): Promise<{
    ok: boolean;
    scanned: number;
    repliesDetected: number;
    bouncesDetected: number;
    updatedSirens: string[];
    message: string;
  }> {
    return apiCalls.post('/mailer/imap/sync', { days });
  }

  public parseCv(filename: string): Promise<{
    profile: SenderProfile;
    parsed: CandidateParsedProfile;
  }> {
    return apiCalls.post('/mailer/profile/parse-cv', { filename });
  }

  public uploadLinkedinPdf(
    filename: string,
    base64: string,
    linkedinUrl = ''
  ): Promise<{ profile: SenderProfile; linkedinData: CandidateParsedProfile }> {
    return apiCalls.post('/mailer/profile/linkedin-pdf', { filename, base64, linkedinUrl });
  }

  public syncLinkedinUrl(linkedinUrl: string): Promise<{
    profile: SenderProfile;
    linkedinData: CandidateParsedProfile;
    message?: string;
  }> {
    return apiCalls.post('/mailer/profile/linkedin-sync', { linkedinUrl });
  }

  public saveLinkedinManual(payload: {
    linkedinUrl?: string;
    headline?: string;
    summary: string;
    skills?: string | string[];
  }): Promise<{ profile: SenderProfile; linkedinData: CandidateParsedProfile }> {
    return apiCalls.put('/mailer/profile/linkedin-manual', payload);
  }

  public uploadSignature(filename: string, base64: string): Promise<{ profile: SenderProfile }> {
    return apiCalls.post('/mailer/signature', { filename, base64 });
  }

  public deleteSignature(): Promise<{ profile: SenderProfile }> {
    return apiCalls.delete('/mailer/signature');
  }

  public getSignatureImageUrl(cacheBuster = ''): string {
    const suffix = cacheBuster ? `?t=${encodeURIComponent(cacheBuster)}` : '';
    return `/api/mailer/signature/image${suffix}`;
  }

  public getCoverLetter(siren: string): Promise<{ coverLetter: CoverLetter | null; hasPdf: boolean }> {
    return apiCalls.get(`/mailer/cover-letters/${encodeURIComponent(siren)}`);
  }

  public generateCoverLetter(siren: string): Promise<{ coverLetter: CoverLetter; hasPdf: boolean }> {
    return apiCalls.post(`/mailer/cover-letters/${encodeURIComponent(siren)}/generate`);
  }

  public updateCoverLetter(
    siren: string,
    payload: { subject: string; salutation: string; paragraphs: string[] }
  ): Promise<{ coverLetter: CoverLetter; hasPdf: boolean }> {
    return apiCalls.put(`/mailer/cover-letters/${encodeURIComponent(siren)}`, payload);
  }

  public deleteCoverLetter(siren: string): Promise<{ ok: boolean }> {
    return apiCalls.delete(`/mailer/cover-letters/${encodeURIComponent(siren)}`);
  }

  public getCoverLetterPdfUrl(siren: string, cacheBuster = ''): string {
    const suffix = cacheBuster ? `?t=${encodeURIComponent(cacheBuster)}` : '';
    return `/api/mailer/cover-letters/${encodeURIComponent(siren)}/pdf${suffix}`;
  }

  public getDeliverabilityAudit(): Promise<{
    dnsAudit: DomainDeliverabilityAudit;
    warmup: WarmupStatus;
  }> {
    return apiCalls.get('/mailer/deliverability');
  }

  public checkTemplateSpam(payload: {
    subject: string;
    message: string;
    signature: string;
    attachments: string[];
  }): Promise<SpamCheckReport> {
    return apiCalls.post('/mailer/spam-check', payload);
  }

  public listPersonas(): Promise<{ personas: CandidatePersona[]; activePersonaId: number | null }> {
    return apiCalls.get('/mailer/personas');
  }

  public createPersona(payload: {
    name: string;
    defaultPoste: string;
    cvFilename?: string;
    stackKeywords?: string;
    defaultTemplateId?: number | null;
  }): Promise<{ persona: CandidatePersona; personas: CandidatePersona[] }> {
    return apiCalls.post('/mailer/personas', payload);
  }

  public updatePersona(
    id: number,
    payload: Partial<{
      name: string;
      defaultPoste: string;
      cvFilename: string;
      stackKeywords: string;
      defaultTemplateId: number | null;
    }>
  ): Promise<{ persona: CandidatePersona; personas: CandidatePersona[] }> {
    return apiCalls.put(`/mailer/personas/${id}`, payload);
  }

  public parsePersonaCv(
    id: number,
    filename?: string
  ): Promise<{
    persona: CandidatePersona;
    profile: SenderProfile;
    personas: CandidatePersona[];
  }> {
    return apiCalls.post(`/mailer/personas/${id}/parse-cv`, { filename });
  }

  public activatePersona(id: number): Promise<{
    persona: CandidatePersona;
    profile: SenderProfile;
    personas: CandidatePersona[];
  }> {
    return apiCalls.post(`/mailer/personas/${id}/activate`);
  }

  public deletePersona(id: number): Promise<{
    ok: boolean;
    personas: CandidatePersona[];
    profile: SenderProfile;
  }> {
    return apiCalls.delete(`/mailer/personas/${id}`);
  }
}

export const mailerService = MailerService.getInstance();
