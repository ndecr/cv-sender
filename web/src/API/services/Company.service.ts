import { apiCalls } from '../APICalls';
import { CompanyModel, EmailLogModel } from '../models';
import { buildQueryString } from '../../utils/scripts';
import type {
  AiReviewItem,
  AnalyticsDashboard,
  BlacklistEntry,
  BlacklistType,
  CompaniesQueryParams,
  Company,
  CompanyActivity,
  CompanyActivityType,
  CompanyStatus,
  CreateManualCompanyPayload,
  CsvImportResult,
  EmailLogEntry,
  FilteredSirensResponse,
  InterviewBrief,
  PaginatedCompaniesResponse,
} from '../../utils/types';

export class CompanyService {
  private static instance: CompanyService;

  private constructor() {}

  public static getInstance(): CompanyService {
    if (!CompanyService.instance) {
      CompanyService.instance = new CompanyService();
    }
    return CompanyService.instance;
  }

  public async getPaginated(
    params: CompaniesQueryParams = {},
    signal?: AbortSignal
  ): Promise<PaginatedCompaniesResponse> {
    const query = buildQueryString({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 25,
      runId: params.runId ?? undefined,
      search: params.search?.trim() || undefined,
      sector: params.sector && params.sector !== 'all' ? params.sector : undefined,
      status: params.status && params.status !== 'all' ? params.status : undefined,
      priority: params.priority && params.priority !== 'all' ? params.priority : undefined,
      onlyWithEmail: params.onlyWithEmail || undefined,
      onlyJobEmail: params.onlyJobEmail || undefined,
      onlyHiringTech: params.onlyHiringTech || undefined,
      onlyUnenriched: params.onlyUnenriched || undefined,
      onlyNotSent: params.onlyNotSent || undefined,
      onlyValidMx: params.onlyValidMx || undefined,
      excludeIgnored: params.excludeIgnored || undefined,
      excludeBlacklisted: params.excludeBlacklisted || undefined,
      facetsOnlyWithEmail: params.facetsOnlyWithEmail || undefined,
      sortKey: params.sortKey || undefined,
      sortDir: params.sortDir || undefined,
    });
    const res = await apiCalls.get<PaginatedCompaniesResponse>(`/companies${query}`, signal);
    return {
      ...res,
      items: res.items.map(CompanyModel.fromJSON),
    };
  }

  public getFilteredSirens(params: CompaniesQueryParams = {}): Promise<FilteredSirensResponse> {
    const query = buildQueryString({
      runId: params.runId ?? undefined,
      search: params.search?.trim() || undefined,
      sector: params.sector && params.sector !== 'all' ? params.sector : undefined,
      status: params.status && params.status !== 'all' ? params.status : undefined,
      priority: params.priority && params.priority !== 'all' ? params.priority : undefined,
      onlyWithEmail: params.onlyWithEmail || undefined,
      onlyJobEmail: params.onlyJobEmail || undefined,
      onlyHiringTech: params.onlyHiringTech || undefined,
      onlyUnenriched: params.onlyUnenriched || undefined,
      onlyNotSent: params.onlyNotSent || undefined,
      onlyValidMx: params.onlyValidMx || undefined,
      excludeIgnored: params.excludeIgnored || undefined,
      excludeBlacklisted: params.excludeBlacklisted || undefined,
      sortKey: params.sortKey || undefined,
      sortDir: params.sortDir || undefined,
    });
    return apiCalls.get<FilteredSirensResponse>(`/companies/sirens${query}`);
  }

  public async createManual(payload: CreateManualCompanyPayload): Promise<Company> {
    const res = await apiCalls.post<{ company: Company }>('/companies', payload);
    return CompanyModel.fromJSON(res.company);
  }

  public async getLogs(siren: string): Promise<EmailLogEntry[]> {
    const res = await apiCalls.get<{ logs: EmailLogEntry[] }>(
      `/companies/${encodeURIComponent(siren)}/logs`
    );
    return res.logs.map(EmailLogModel.fromJSON);
  }

  public async patch(siren: string, patch: Partial<Company>): Promise<Company> {
    const res = await apiCalls.patch<{ company: Company }>(
      `/companies/${encodeURIComponent(siren)}`,
      patch
    );
    return CompanyModel.fromJSON(res.company);
  }

  public bulkUpdateStatus(sirens: string[], status: CompanyStatus): Promise<{ ok: boolean; updated: number }> {
    return apiCalls.post('/companies/bulk-status', { sirens, status });
  }

  public verifyMxBatch(sirens: string[]): Promise<{
    ok: boolean;
    checked: number;
    validCount: number;
    invalidCount: number;
  }> {
    return apiCalls.post('/companies/verify-mx', { sirens });
  }

  public removeMany(sirens: string[]): Promise<{ ok: boolean; deleted: number }> {
    return apiCalls.post('/companies/delete', { sirens });
  }

  public purgeWithoutEmail(): Promise<{ ok: boolean; deleted: number }> {
    return apiCalls.post('/companies/purge-without-email');
  }

  public deleteRun(
    runId: number,
    deleteCompanies = false
  ): Promise<{
    ok: boolean;
    runId: number;
    deleted: boolean;
    deletedCompanies: number;
    remainingRuns: number;
    sequenceReset: boolean;
  }> {
    const query = buildQueryString({ deleteCompanies: deleteCompanies || undefined });
    return apiCalls.delete(`/runs/${runId}${query}`);
  }

  public deleteAllRuns(deleteCompanies = false): Promise<{
    ok: boolean;
    deletedRuns: number;
    deletedCompanies: number;
    remainingRuns: number;
    sequenceReset: boolean;
  }> {
    const query = buildQueryString({ deleteCompanies: deleteCompanies || undefined });
    return apiCalls.delete(`/runs${query}`);
  }

  public downloadExport(
    format: 'full-csv' | 'mailer-csv' | 'json',
    sirens: string[],
    poste: string
  ): Promise<void> {
    return apiCalls.downloadBlob(
      '/companies/export',
      { format, sirens, poste },
      `cv-sender.${format === 'json' ? 'json' : 'csv'}`
    );
  }

  public importCsv(payload: {
    csvText: string;
    mapping?: Record<string, string>;
    defaultPoste?: string;
  }): Promise<CsvImportResult> {
    return apiCalls.post('/companies/import-csv', payload);
  }

  public async getBlacklist(): Promise<BlacklistEntry[]> {
    const res = await apiCalls.get<{ entries: BlacklistEntry[] }>('/blacklist');
    return res.entries;
  }

  public async addBlacklist(payload: {
    type: BlacklistType;
    value: string;
    reason?: string;
  }): Promise<BlacklistEntry[]> {
    const res = await apiCalls.post<{ entries: BlacklistEntry[] }>('/blacklist', payload);
    return res.entries;
  }

  public async removeBlacklist(id: number): Promise<BlacklistEntry[]> {
    const res = await apiCalls.delete<{ entries: BlacklistEntry[] }>(`/blacklist/${id}`);
    return res.entries;
  }

  public getAnalytics(signal?: AbortSignal): Promise<AnalyticsDashboard> {
    return apiCalls.get<AnalyticsDashboard>('/analytics', signal);
  }

  public async listActivities(siren: string, signal?: AbortSignal): Promise<CompanyActivity[]> {
    const res = await apiCalls.get<{ activities: CompanyActivity[] }>(
      `/companies/${encodeURIComponent(siren)}/activities`,
      signal
    );
    return res.activities || [];
  }

  public async addActivity(
    siren: string,
    payload: { type: CompanyActivityType; title?: string; content: string }
  ): Promise<CompanyActivity> {
    const res = await apiCalls.post<{ activity: CompanyActivity }>(
      `/companies/${encodeURIComponent(siren)}/activities`,
      payload
    );
    return res.activity;
  }

  public async removeActivity(siren: string, id: number): Promise<void> {
    await apiCalls.delete(`/companies/${encodeURIComponent(siren)}/activities/${id}`);
  }

  public getCalendarIcsUrl(siren: string, dateIso?: string): string {
    const q = dateIso ? `?date=${encodeURIComponent(dateIso)}` : '';
    return `/api/companies/${encodeURIComponent(siren)}/calendar.ics${q}`;
  }

  public getInterviewBrief(
    siren: string
  ): Promise<{ siren: string; companyName: string; brief: InterviewBrief | null }> {
    return apiCalls.get(`/companies/${encodeURIComponent(siren)}/interview-brief`);
  }

  public generateInterviewBrief(
    siren: string
  ): Promise<{ siren: string; companyName: string; brief: InterviewBrief }> {
    return apiCalls.post(`/companies/${encodeURIComponent(siren)}/interview-brief/generate`);
  }

  public async getAiReviewQueue(sirens: string[]): Promise<AiReviewItem[]> {
    const res = await apiCalls.post<{ items: AiReviewItem[] }>('/companies/ai-review', { sirens });
    return res.items || [];
  }
}

export const companyService = CompanyService.getInstance();
