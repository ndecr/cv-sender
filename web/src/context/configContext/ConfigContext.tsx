import { createContext } from 'react';
import type {
  AppConfig,
  AttachmentFile,
  DailyQuota,
  SenderProfile,
} from '../../utils/types';

export interface ConfigContextValue {
  config: AppConfig | null;
  profile: SenderProfile | null;
  dailyQuota: DailyQuota | null;
  attachments: AttachmentFile[];
  loadingConfig: boolean;
  refreshConfig: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshAttachments: () => Promise<void>;
  setProfileAndQuota: (nextProfile: SenderProfile, nextQuota: DailyQuota) => void;
  setAttachments: (next: AttachmentFile[]) => void;
}

export const ConfigContext = createContext<ConfigContextValue | undefined>(undefined);
