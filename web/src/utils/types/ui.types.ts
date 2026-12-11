export type ActiveTab = 'collect' | 'mailer' | 'history' | 'analytics' | 'config';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  text: string;
  durationMs: number;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}
