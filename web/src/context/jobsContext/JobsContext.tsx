import { createContext } from 'react';
import type {
  DryRunPreviewItem,
  EnrichRunOptions,
  JobKind,
  JobLogEntry,
  JobProgress,
  SearchSettings,
  StartCampaignParams,
} from '../../utils/types';

export interface JobsContextValue {
  activeJobId: string | null;
  activeJobType: JobKind | null;
  isCancelling: boolean;
  progress: JobProgress | null;
  logs: JobLogEntry[];
  completedJobsVersion: number;
  lastDryRunPreviews: DryRunPreviewItem[];
  clearDryRunPreviews: () => void;
  startCollect: (settings: SearchSettings) => Promise<void>;
  startEnrich: (sirens: string[], options: EnrichRunOptions) => Promise<void>;
  startCampaign: (params: StartCampaignParams) => Promise<void>;
  cancelActiveJob: () => Promise<void>;
}

export const JobsContext = createContext<JobsContextValue | undefined>(undefined);
