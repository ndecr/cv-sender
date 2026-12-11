import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ActiveTab, ConfirmRequest, ToastItem, ToastType } from '../../utils/types';
import { UiContext, type UiContextValue } from './UiContext';

interface ConfirmPendingState {
  request: ConfirmRequest;
  resolve: (confirmed: boolean) => void;
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('collect');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmPendingState | null>(null);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleToastDismiss = useCallback(
    (id: string, durationMs: number) => {
      const existing = toastTimersRef.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => dismissToast(id), durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const pauseToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const resumeToast = useCallback(
    (id: string) => {
      scheduleToastDismiss(id, 2200);
    },
    [scheduleToastDismiss]
  );

  const notify = useCallback(
    (type: ToastType, text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = type === 'error' ? 6500 : 3800;
      setToasts((prev) => [...prev.slice(-3), { id, type, text, durationMs }]);
      scheduleToastDismiss(id, durationMs);
    },
    [scheduleToastDismiss]
  );

  const askConfirm = useCallback((request: ConfirmRequest): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({ request, resolve });
    });
  }, []);

  const resolveConfirm = useCallback((confirmed: boolean) => {
    setConfirmState((current) => {
      if (current) current.resolve(confirmed);
      return null;
    });
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const value = useMemo<UiContextValue>(
    () => ({
      activeTab,
      setActiveTab,
      toasts,
      notify,
      dismissToast,
      pauseToast,
      resumeToast,
      confirmRequest: confirmState?.request ?? null,
      askConfirm,
      resolveConfirm,
    }),
    [
      activeTab,
      toasts,
      notify,
      dismissToast,
      pauseToast,
      resumeToast,
      confirmState,
      askConfirm,
      resolveConfirm,
    ]
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}
