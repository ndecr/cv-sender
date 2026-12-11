import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Eye, Save, Sparkles, X } from 'lucide-react';
import { useDialogLifecycle } from '../../../hooks';
import type { AiReviewItem } from '../../../utils/types';
import './BatchAiReviewModal.scss';

interface BatchAiReviewModalProps {
  open: boolean;
  loading: boolean;
  saving: boolean;
  items: AiReviewItem[];
  onClose: () => void;
  onSaveItem: (
    siren: string,
    payload: {
      icebreaker: string;
      letterSubject?: string;
      letterSalutation?: string;
      letterParagraphs?: string[];
    }
  ) => Promise<void>;
  getPdfUrl: (siren: string, cacheBuster?: string) => string;
}

export function BatchAiReviewModal({
  open,
  loading,
  saving,
  items,
  onClose,
  onSaveItem,
  getPdfUrl,
}: BatchAiReviewModalProps) {
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(open, onClose);
  const [index, setIndex] = useState(0);
  const [icebreaker, setIcebreaker] = useState('');
  const [subject, setSubject] = useState('');
  const [salutation, setSalutation] = useState('Madame, Monsieur,');
  const [body, setBody] = useState('');
  const [pdfVersion, setPdfVersion] = useState(0);
  const [showPdfPreview, setShowPdfPreview] = useState(false);

  const current = items[index] || items[0] || null;

  useEffect(() => {
    setIndex(0);
  }, [open, items.length]);

  useEffect(() => {
    if (!current) return;
    setIcebreaker(current.icebreaker || '');
    setSubject(current.coverLetter?.subject || '');
    setSalutation(current.coverLetter?.salutation || 'Madame, Monsieur,');
    setBody((current.coverLetter?.paragraphs || []).join('\n\n'));
  }, [current]);

  const handleSave = async () => {
    if (!current) return;
    const paragraphs = body
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    await onSaveItem(current.siren, {
      icebreaker,
      letterSubject: subject,
      letterSalutation: salutation,
      letterParagraphs: paragraphs.length > 0 ? paragraphs : undefined,
    });
    setPdfVersion((v) => v + 1);
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog batch-ai-dialog"
      aria-labelledby="batch-ai-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-shell">
        <div className="dialog-header">
          <div>
            <h2 id="batch-ai-title">
              <Sparkles size={16} className="batch-ai-icon" />
              File de relecture IA ({items.length > 0 ? `${index + 1} / ${items.length}` : '0'})
            </h2>
            <div className="field-hint">
              Relisez et ajustez vos accroches et lettres de motivation PDF avant l’envoi.
            </div>
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          {loading && <div className="empty-state">Chargement de la file de relecture…</div>}
          {!loading && !current && (
            <div className="empty-state">Aucune entreprise chargée dans la file de relecture.</div>
          )}
          {!loading && current && (
            <>
              <div className="batch-ai-nav">
                <button
                  type="button"
                  className="btn"
                  disabled={index === 0}
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft size={14} />
                  Précédent
                </button>
                <div className="batch-ai-company">
                  <strong>{current.nom_marque}</strong>
                  <span className="field-hint">
                    {current.commune} · {current.email || 'sans email'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={index >= items.length - 1}
                  onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
                >
                  Suivant
                  <ChevronRight size={14} />
                </button>
              </div>

              <div className="field-stack">
                <div className="field">
                  <label htmlFor="batch-icebreaker">Accroche IA ({'{{icebreaker}}'})</label>
                  <textarea
                    id="batch-icebreaker"
                    className="textarea batch-ai-short-ta"
                    value={icebreaker}
                    onChange={(e) => setIcebreaker(e.target.value)}
                    placeholder="Aucune accroche générée pour cette entreprise."
                  />
                </div>

                {current.coverLetter ? (
                  <>
                    <div className="field-grid">
                      <div className="field">
                        <label htmlFor="batch-cl-subject">Objet de la lettre PDF</label>
                        <input
                          id="batch-cl-subject"
                          className="input input-sm"
                          value={subject}
                          onChange={(e) => setSubject(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="batch-cl-salutation">Formule d’appel</label>
                        <input
                          id="batch-cl-salutation"
                          className="input input-sm"
                          value={salutation}
                          onChange={(e) => setSalutation(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor="batch-cl-body">
                        Corps de la lettre (paragraphes séparés par une ligne vide)
                      </label>
                      <textarea
                        id="batch-cl-body"
                        className="textarea batch-ai-letter-ta"
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                      />
                    </div>
                    {showPdfPreview && (
                      <div className="batch-ai-pdf-wrap">
                        <iframe
                          title={`Aperçu PDF ${current.nom_marque}`}
                          src={getPdfUrl(current.siren, String(pdfVersion))}
                          className="batch-ai-pdf-iframe"
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <div className="field-hint">
                    Pas encore de lettre de motivation PDF générée pour cette entreprise.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="dialog-footer">
          {current?.coverLetter && (
            <div className="action-group">
              <button
                type="button"
                className="btn"
                onClick={() => setShowPdfPreview((v) => !v)}
              >
                <Eye size={14} />
                {showPdfPreview ? 'Masquer PDF' : 'Aperçu PDF'}
              </button>
              <a
                className="btn"
                href={getPdfUrl(current.siren, String(pdfVersion))}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                Ouvrir PDF
              </a>
            </div>
          )}
          <div className="action-group">
            <button type="button" className="btn" onClick={onClose}>
              Fermer
            </button>
            {current && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                <Save size={14} />
                {saving ? 'Enregistrement…' : 'Enregistrer & régénérer PDF'}
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
