import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Eye, Send, X } from 'lucide-react';
import { useDialogLifecycle } from '../../../hooks';
import type { DryRunPreviewItem, SenderProfile } from '../../../utils/types';
import './DryRunModal.scss';

interface DryRunModalProps {
  previews: DryRunPreviewItem[];
  profile: SenderProfile | null;
  onClose: () => void;
  onLaunchRealSend: () => void;
}

export function DryRunModal({ previews, profile, onClose, onLaunchRealSend }: DryRunModalProps) {
  const open = previews.length > 0;
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(open, onClose);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [previews]);

  const current = previews[index] || previews[0] || null;

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog dry-run-dialog"
      aria-labelledby="dry-run-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {current && (
        <div className="dialog-shell">
          <div className="dialog-header">
            <div>
              <h2 id="dry-run-title">
                <Eye size={16} className="dry-run-title-icon" />
                Revue de simulation Dry-Run ({index + 1} / {previews.length})
              </h2>
              <div className="field-hint">
                Aucun email n’a été envoyé. Vérifiez chaque message et ses pièces jointes avant
                l’envoi réel.
              </div>
            </div>
            <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
              <X size={16} />
            </button>
          </div>

          <div className="dialog-body">
            <div className="dry-run-nav">
              <button
                type="button"
                className="btn"
                disabled={index === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} />
                Précédent
              </button>
              <div className="chips">
                {current.templateName && (
                  <span className="badge badge-sector">Template : {current.templateName}</span>
                )}
                {current.missingKeys.length > 0 && (
                  <span className="badge badge-danger">
                    Variables manquantes : {current.missingKeys.map((k) => `{{${k}}}`).join(', ')}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn"
                disabled={index >= previews.length - 1}
                onClick={() => setIndex((i) => Math.min(previews.length - 1, i + 1))}
              >
                Suivant
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="email-preview-box">
              <dl className="email-preview-meta">
                <dt>De</dt>
                <dd>
                  {profile?.firstName} {profile?.lastName} &lt;{profile?.email}&gt;
                </dd>
                <dt>À</dt>
                <dd>
                  <strong>{current.companyName}</strong> &lt;{current.recipientEmail}&gt;
                </dd>
                <dt>Objet</dt>
                <dd>
                  <strong>{current.subject}</strong>
                </dd>
                <dt>PJ</dt>
                <dd>
                  {current.attachments.length > 0 ? current.attachments.join(', ') : '(aucune)'}
                  {current.attachments.some((a) => /lettre.*motivation/i.test(a)) && (
                    <a
                      className="link-btn"
                      style={{ marginLeft: '0.6rem' }}
                      href={`/api/mailer/cover-letters/${encodeURIComponent(current.siren)}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={12} style={{ verticalAlign: '-2px', marginRight: 3 }} />
                      Prévisualiser lettre PDF
                    </a>
                  )}
                </dd>
              </dl>
              <pre className="email-preview-body">{current.body}</pre>
            </div>
          </div>

          <div className="dialog-footer">
            <button type="button" className="btn" onClick={onClose}>
              Fermer
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onLaunchRealSend();
              }}
            >
              <Send size={14} />
              Valider &amp; lancer l’envoi réel
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
