import { AlertTriangle, X } from 'lucide-react';
import { useDialogLifecycle, useUi } from '../../../hooks';
import './ConfirmDialog.scss';

export function ConfirmDialog() {
  const { confirmRequest, resolveConfirm } = useUi();
  const handleClose = () => resolveConfirm(false);
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(Boolean(confirmRequest), handleClose);

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog confirm-dialog"
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        resolveConfirm(false);
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {confirmRequest && (
        <div className="dialog-shell">
          <div className="dialog-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              {confirmRequest.tone === 'danger' && (
                <AlertTriangle size={18} style={{ color: 'var(--danger)', flexShrink: 0 }} />
              )}
              <h2 id="confirm-dialog-title">{confirmRequest.title}</h2>
            </div>
            <button
              type="button"
              className="btn"
              style={{ minHeight: 28, padding: '0.2rem 0.4rem' }}
              aria-label="Fermer"
              onClick={() => resolveConfirm(false)}
            >
              <X size={15} />
            </button>
          </div>
          <div className="dialog-body" style={{ paddingBlock: '1rem' }}>
            <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55 }}>{confirmRequest.message}</p>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => resolveConfirm(false)}>
              {confirmRequest.cancelLabel || 'Annuler'}
            </button>
            <button
              type="button"
              className={`btn ${confirmRequest.tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => resolveConfirm(true)}
              autoFocus
            >
              {confirmRequest.confirmLabel || 'Confirmer'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
