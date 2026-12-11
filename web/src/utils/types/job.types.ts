import type { DryRunPreviewItem } from './mailer.types';

export type JobKind = 'collect' | 'mailer';

export interface JobLogEntry {
  ts: string;
  msg: string;
}

export interface JobProgress {
  phase?: 'geo' | 'fetch' | 'enrich' | 'mailer' | 'done' | 'cancelled' | 'error';
  message?: string;
  processedBatches?: number;
  totalBatches?: number;
  count?: number;
  apiCalls?: number;
  currentLabel?: string;
  completed?: number;
  total?: number;
  emailsFound?: number;
  phonesFound?: number;
  websitesFound?: number;
  hiringTechFound?: number;
  processed?: number;
  sent?: number;
  failed?: number;
  skipped?: number;
  mxBlocked?: number;
  currentCompany?: string;
}

export interface JobDonePayload {
  status: string;
  runId?: number;
  count?: number;
  stats?: {
    dryRun?: boolean;
    isFollowup?: boolean;
    sent?: number;
    failed?: number;
    skipped?: number;
    mxBlocked?: number;
    previews?: DryRunPreviewItem[];
  };
}
