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
  lastBatchAiSirens: string[];
  clearBatchAiSirens: () => void;
  startCollect: (settings: SearchSettings) => Promise<void>;
  startFranceTravail: (payload: {
    codePostal: string;
    radiusKm: number;
    keywords?: string;
    limit?: number;
  }) => Promise<void>;
  startBodacc: (payload: {
    codePostal: string;
    days?: number;
    limit?: number;
    companiesOnly?: boolean;
  }) => Promise<void>;
  startLba: (payload: {
    codePostal: string;
    radiusKm: number;
    romes?: string;
  }) => Promise<void>;
  startLaBonneBoite: (payload: {
    codePostal: string;
    radiusKm: number;
    romes?: string;
    limit?: number;
  }) => Promise<void>;
  startBoamp: (payload: {
    codePostal: string;
    days?: number;
    keywords?: string;
    limit?: number;
  }) => Promise<void>;
  startBatchAi: (payload: {
    sirens: string[];
    generateIcebreaker?: boolean;
    generateCoverLetter?: boolean;
    overwriteExisting?: boolean;
  }) => Promise<void>;
  startEnrich: (sirens: string[], options: EnrichRunOptions) => Promise<void>;
  startCampaign: (params: StartCampaignParams) => Promise<void>;
  cancelActiveJob: () => Promise<void>;
}

export const JobsContext = createContext<JobsContextValue | undefined>(undefined);
