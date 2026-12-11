import { createContext } from 'react';
import type { ActiveTab, ConfirmRequest, ToastItem, ToastType } from '../../utils/types';

export interface UiContextValue {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  toasts: ToastItem[];
  notify: (type: ToastType, text: string) => void;
  dismissToast: (id: string) => void;
  pauseToast: (id: string) => void;
  resumeToast: (id: string) => void;
  confirmRequest: ConfirmRequest | null;
  askConfirm: (request: ConfirmRequest) => Promise<boolean>;
  resolveConfirm: (confirmed: boolean) => void;
}

export const UiContext = createContext<UiContextValue | undefined>(undefined);
