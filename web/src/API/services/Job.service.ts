import { apiCalls } from '../APICalls';
import type { ActiveJobSnapshot, SearchSettings } from '../../utils/types';

export class JobService {
  private static instance: JobService;

  private constructor() {}

  public static getInstance(): JobService {
    if (!JobService.instance) {
      JobService.instance = new JobService();
    }
    return JobService.instance;
  }

  public startCollectJob(settings: SearchSettings): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/jobs/start', settings);
  }

  public startFranceTravailJob(payload: {
    codePostal: string;
    radiusKm: number;
    keywords?: string;
    limit?: number;
  }): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/jobs/france-travail', payload);
  }

  public startBodaccJob(payload: {
    codePostal: string;
    days?: number;
    limit?: number;
    companiesOnly?: boolean;
  }): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/jobs/bodacc', payload);
  }

  public startLbaJob(payload: {
    codePostal: string;
    radiusKm: number;
    romes?: string;
  }): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/jobs/lba', payload);
  }

  public startLaBonneBoiteJob(payload: {
    codePostal: string;
    radiusKm: number;
    romes?: string;
    limit?: number;
  }): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/jobs/la-bonne-boite', payload);
  }

  public startBoampJob(payload: {
    codePostal: string;
    days?: number;
    keywords?: string;
    limit?: number;
  }): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/jobs/boamp', payload);
  }

  public startBatchAiJob(payload: {
    sirens: string[];
    generateIcebreaker?: boolean;
    generateCoverLetter?: boolean;
    overwriteExisting?: boolean;
  }): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/jobs/prepare-ai', payload);
  }

  public getActiveJobs(): Promise<{ jobs: ActiveJobSnapshot[] }> {
    return apiCalls.get<{ jobs: ActiveJobSnapshot[] }>('/jobs/active');
  }

  public async cancelJob(jobId: string): Promise<void> {
    await apiCalls.post(`/jobs/${encodeURIComponent(jobId)}/cancel`);
  }

  public createEventSource(jobId: string): EventSource {
    return new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/stream`);
  }
}

export const jobService = JobService.getInstance();
