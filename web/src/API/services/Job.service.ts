import { apiCalls } from '../APICalls';
import type { SearchSettings } from '../../utils/types';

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

  public async cancelJob(jobId: string): Promise<void> {
    await apiCalls.post(`/jobs/${encodeURIComponent(jobId)}/cancel`);
  }

  public createEventSource(jobId: string): EventSource {
    return new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/stream`);
  }
}

export const jobService = JobService.getInstance();
