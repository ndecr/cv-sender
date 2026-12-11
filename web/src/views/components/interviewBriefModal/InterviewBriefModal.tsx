import { Briefcase, Copy, RefreshCw, Sparkles, X } from 'lucide-react';
import { useDialogLifecycle } from '../../../hooks';
import type { InterviewBrief } from '../../../utils/types';
import './InterviewBriefModal.scss';

interface InterviewBriefModalProps {
  open: boolean;
  companyName: string;
  brief: InterviewBrief | null;
  loading: boolean;
  generating: boolean;
  onClose: () => void;
  onGenerate: () => void;
  onCopy: (text: string) => void;
}

function formatBriefAsPlainText(companyName: string, brief: InterviewBrief): string {
  const lines = [
    `BRIEF D'ENTRETIEN — ${companyName}`,
    '',
    '1. SYNTHÈSE ENTREPRISE',
    brief.companySummary,
    '',
    '2. PITCH 30 SECONDES',
    brief.pitch30s,
    '',
    '3. ARGUMENTS CLÉS',
    ...brief.keyArguments.map((a) => `• ${a}`),
    '',
    '4. QUESTIONS PROBABLES & PISTES DE RÉPONSE',
    ...brief.likelyQuestions.map((q) => `Q : ${q.question}\nR : ${q.suggestedAnswer}`),
    '',
    '5. QUESTIONS À POSER AU RECRUTEUR',
    ...brief.questionsToAsk.map((q) => `• ${q}`),
  ];
  if (brief.watchouts.length > 0) {
    lines.push('', '6. POINTS DE VIGILANCE', ...brief.watchouts.map((w) => `• ${w}`));
  }
  return lines.join('\n');
}

export function InterviewBriefModal({
  open,
  companyName,
  brief,
  loading,
  generating,
  onClose,
  onGenerate,
  onCopy,
}: InterviewBriefModalProps) {
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(open, onClose);

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog interview-brief-dialog"
      aria-labelledby="interview-brief-title"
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
            <h2 id="interview-brief-title">
              <Briefcase size={16} className="brief-icon" />
              Brief d’entretien IA — {companyName || 'Entreprise'}
            </h2>
            <div className="field-hint">
              Préparation ciblée basée sur votre CV, votre profil LinkedIn, le site web et la lettre
              envoyée.
            </div>
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          {loading && <div className="empty-state">Chargement du brief d’entretien…</div>}
          {!loading && !brief && (
            <div className="brief-empty">
              <p>Aucun brief d’entretien généré pour cette entreprise.</p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={generating}
                onClick={onGenerate}
              >
                <Sparkles size={14} />
                {generating ? 'Génération IA en cours…' : 'Générer la fiche d’entretien IA'}
              </button>
            </div>
          )}

          {!loading && brief && (
            <div className="brief-sections">
              <section className="brief-section">
                <h3>Synthèse de l’entreprise</h3>
                <p>{brief.companySummary}</p>
              </section>

              <section className="brief-section brief-pitch">
                <h3>Pitch de présentation (30 secondes)</h3>
                <p>{brief.pitch30s}</p>
              </section>

              {brief.keyArguments.length > 0 && (
                <section className="brief-section">
                  <h3>Vos arguments clés</h3>
                  <ul>
                    {brief.keyArguments.map((arg) => (
                      <li key={arg}>{arg}</li>
                    ))}
                  </ul>
                </section>
              )}

              {brief.likelyQuestions.length > 0 && (
                <section className="brief-section">
                  <h3>Questions probables du recruteur</h3>
                  <div className="brief-qa-list">
                    {brief.likelyQuestions.map((qa) => (
                      <div key={qa.question} className="brief-qa-item">
                        <strong>{qa.question}</strong>
                        {qa.suggestedAnswer && <p>{qa.suggestedAnswer}</p>}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {brief.questionsToAsk.length > 0 && (
                <section className="brief-section">
                  <h3>Questions pertinentes à poser</h3>
                  <ul>
                    {brief.questionsToAsk.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </section>
              )}

              {brief.watchouts.length > 0 && (
                <section className="brief-section">
                  <h3>Points de vigilance</h3>
                  <ul>
                    {brief.watchouts.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <div className="action-group">
            {brief && (
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onCopy(formatBriefAsPlainText(companyName, brief))}
                >
                  <Copy size={14} />
                  Copier la fiche
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={generating}
                  onClick={onGenerate}
                >
                  <RefreshCw size={14} />
                  {generating ? 'Régénération…' : 'Régénérer'}
                </button>
              </>
            )}
          </div>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </dialog>
  );
}
