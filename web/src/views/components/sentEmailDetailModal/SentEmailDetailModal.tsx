import { useState } from 'react';
import { ExternalLink, FileText, Mail, X } from 'lucide-react';
import { useDialogLifecycle } from '../../../hooks';
import { formatDateTimeFr } from '../../../utils/scripts';
import type { EmailLogEntry } from '../../../utils/types';
import './SentEmailDetailModal.scss';

export interface ArchivedAttachmentItem {
  filename: string;
  size: number;
  url: string;
}

interface SentEmailDetailModalProps {
  open: boolean;
  loading: boolean;
  log: EmailLogEntry | null;
  archivedAttachments: ArchivedAttachmentItem[];
  onClose: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function SentEmailDetailModal({
  open,
  loading,
  log,
  archivedAttachments,
  onClose,
}: SentEmailDetailModalProps) {
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(open, onClose);
  const [previewUrl, setPreviewUrl] = useState<string>('');

  const handleClose = () => {
    setPreviewUrl('');
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog sent-detail-dialog"
      aria-labelledby="sent-detail-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-shell">
        <div className="dialog-header">
          <div>
            <h2 id="sent-detail-title">
              <Mail size={16} className="sent-detail-icon" />
              Archive de l’envoi — {log?.company_name || 'Détail'}
            </h2>
            {log && (
              <div className="field-hint">
                Envoyé le {formatDateTimeFr(log.sent_at)} à {log.recipient_email}
                {log.template_name ? ` · Template : ${log.template_name}` : ''}
              </div>
            )}
          </div>
          <button type="button" className="btn" onClick={handleClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          {loading && <div className="empty-state">Chargement de l’archive…</div>}
          {!loading && log && (
            <div className="sent-detail-stack">
              <div className="email-preview-box">
                <dl className="email-preview-meta">
                  <dt>Entreprise</dt>
                  <dd>{log.company_name || '—'}</dd>
                  <dt>Destinataire</dt>
                  <dd>{log.recipient_email}</dd>
                  <dt>Objet</dt>
                  <dd>
                    <strong>{log.subject}</strong>
                  </dd>
                  <dt>Statut</dt>
                  <dd>
                    {log.status === 'sent' ? 'Envoyé' : `Échec (${log.error_message || 'SMTP'})`}
                    {log.is_followup ? ` · Relance #${log.followup_step || 1}` : ''}
                  </dd>
                </dl>
                <div className="email-preview-body">{log.body || '(corps vide)'}</div>
              </div>

              <div className="sent-archive-section">
                <h3>Pièces jointes archivées localement</h3>
                {archivedAttachments.length > 0 ? (
                  <div className="sent-archive-list">
                    {archivedAttachments.map((att) => {
                      const isPdf = att.filename.toLowerCase().endsWith('.pdf');
                      return (
                        <div key={att.filename} className="sent-archive-item">
                          <div className="sent-archive-name">
                            <FileText size={14} />
                            <strong>{att.filename}</strong>
                            <span className="field-hint">({formatSize(att.size)})</span>
                          </div>
                          <div className="action-group">
                            {isPdf && (
                              <button
                                type="button"
                                className="btn btn-xs"
                                onClick={() =>
                                  setPreviewUrl((prev) => (prev === att.url ? '' : att.url))
                                }
                              >
                                {previewUrl === att.url ? 'Masquer aperçu' : 'Aperçu PDF'}
                              </button>
                            )}
                            <a
                              className="btn btn-xs btn-primary"
                              href={att.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink size={12} />
                              Ouvrir
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="field-hint">
                    {Array.isArray(log.attachments_json) && log.attachments_json.length > 0
                      ? `Noms enregistrés en BDD : ${log.attachments_json.join(', ')} (envoi antérieur à l’archivage disque).`
                      : 'Aucune pièce jointe pour cet envoi.'}
                  </div>
                )}

                {previewUrl && (
                  <div className="sent-pdf-frame-wrap">
                    <iframe
                      title="Aperçu PDF archivé"
                      src={previewUrl}
                      className="sent-pdf-iframe"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn btn-primary" onClick={handleClose}>
            Fermer
          </button>
        </div>
      </div>
    </dialog>
  );
}
