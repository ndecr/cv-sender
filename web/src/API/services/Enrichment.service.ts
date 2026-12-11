import { apiCalls } from '../APICalls';
import type { EnrichRunOptions } from '../../utils/types';

export class EnrichmentService {
  private static instance: EnrichmentService;

  private constructor() {}

  public static getInstance(): EnrichmentService {
    if (!EnrichmentService.instance) {
      EnrichmentService.instance = new EnrichmentService();
    }
    return EnrichmentService.instance;
  }

  public startEnrichSelected(
    sirens: string[],
    options: EnrichRunOptions
  ): Promise<{ jobId: string }> {
    return apiCalls.post<{ jobId: string }>('/companies/enrich', {
      sirens,
      ...options,
    });
  }

  public generateIcebreaker(siren: string): Promise<{ icebreaker: string; provider: string }> {
    return apiCalls.post('/enrichment/icebreaker', { siren });
  }
}

export const enrichmentService = EnrichmentService.getInstance();
