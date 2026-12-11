import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useUi } from '../../../hooks';
import './ToastContainer.scss';

export function ToastContainer() {
  const { toasts, dismissToast, pauseToast, resumeToast } = useUi();

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast toast-${toast.type}`}
          role={toast.type === 'error' ? 'alert' : 'status'}
          onMouseEnter={() => pauseToast(toast.id)}
          onMouseLeave={() => resumeToast(toast.id)}
        >
          <span className="toast-icon" aria-hidden="true">
            {toast.type === 'success' && <CheckCircle2 size={17} />}
            {toast.type === 'error' && <AlertCircle size={17} />}
            {toast.type === 'info' && <Info size={17} />}
          </span>
          <span className="toast-text">{toast.text}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Fermer la notification"
            onClick={() => dismissToast(toast.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
