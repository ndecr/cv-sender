import { ExternalLink, Eye, FileText, Flame, Send, ShieldCheck, Sparkles, Square } from 'lucide-react';
import type {
  CandidatePersona,
  Company,
  DailyQuota,
  EmailPreview,
  JobLogEntry,
  JobProgress,
  SenderProfile,
  SmtpStatus,
} from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './CampaignControlCard.scss';

interface CampaignControlCardProps {
  smtp: SmtpStatus | null;
  profile: SenderProfile | null;
  dailyQuota: DailyQuota | null;
  activeTemplateName?: string;
  selectedCount: number;
  queueTotal: number;
  campaignLimit: number;
  setCampaignLimit: (val: number) => void;
  delayMinSec: number;
  setDelayMinSec: (val: number) => void;
  delayMaxSec: number;
  setDelayMaxSec: (val: number) => void;
  autoMatchSector: boolean;
  setAutoMatchSector: (val: boolean) => void;
  verifyMx: boolean;
  setVerifyMx: (val: boolean) => void;
  respectDailyLimit: boolean;
  setRespectDailyLimit: (val: boolean) => void;
  attachCoverLetter: boolean;
  setAttachCoverLetter: (val: boolean) => void;
  autoGenerateCoverLetter: boolean;
  setAutoGenerateCoverLetter: (val: boolean) => void;
  businessHoursOnly: boolean;
  setBusinessHoursOnly: (val: boolean) => void;
  scheduledAt: string;
  setScheduledAt: (val: string) => void;
  forceResend: boolean;
  setForceResend: (val: boolean) => void;
  isCampaignRunning: boolean;
  isCancelling?: boolean;
  progress: JobProgress | null;
  logs: JobLogEntry[];
  preview: EmailPreview | null;
  previewCompany?: Company | null;
  previewCoverLetterPdfUrl?: string;
  generatingPreviewLetter?: boolean;
  onGeneratePreviewLetter?: () => void;
  onReviewPreviewLetter?: (siren: string) => void;
  onPrepareQueueAi?: () => void;
  onReviewQueueAi?: () => void;
  personas?: CandidatePersona[];
  activePersonaId?: number | null;
  onSwitchPersona?: (id: number) => void;
  checkedGlobalAttachments: Set<string>;
  onCancelCampaign: () => void;
  onVerifyQueueMx: () => void;
  onLaunchCampaign: (dryRun: boolean) => void;
}

function formatPreviewAttachments(
  templateAttachments: string[],
  checkedGlobalAttachments: Set<string>
): string {
  if (templateAttachments.length > 0) return templateAttachments.join(', ');
  if (checkedGlobalAttachments.size > 0) return [...checkedGlobalAttachments].join(', ');
  return '(aucune)';
}

export function CampaignControlCard({
  smtp,
  profile,
  dailyQuota,
  activeTemplateName,
  selectedCount,
  queueTotal,
  campaignLimit,
  setCampaignLimit,
  delayMinSec,
  setDelayMinSec,
  delayMaxSec,
  setDelayMaxSec,
  autoMatchSector,
  setAutoMatchSector,
  verifyMx,
  setVerifyMx,
  respectDailyLimit,
  setRespectDailyLimit,
  attachCoverLetter,
  setAttachCoverLetter,
  autoGenerateCoverLetter,
  setAutoGenerateCoverLetter,
  businessHoursOnly,
  setBusinessHoursOnly,
  scheduledAt,
  setScheduledAt,
  forceResend,
  setForceResend,
  isCampaignRunning,
  isCancelling = false,
  progress,
  logs,
  preview,
  previewCompany,
  previewCoverLetterPdfUrl,
  generatingPreviewLetter = false,
  onGeneratePreviewLetter,
  onReviewPreviewLetter,
  onPrepareQueueAi,
  onReviewQueueAi,
  personas = [],
  activePersonaId = null,
  onSwitchPersona,
  checkedGlobalAttachments,
  onCancelCampaign,
  onVerifyQueueMx,
  onLaunchCampaign,
}: CampaignControlCardProps) {
  const sentToday = dailyQuota?.sentToday || 0;
  const dailyLimit = dailyQuota?.dailyLimit || profile?.dailyLimit || 35;
  const quotaPct = Math.min(100, Math.round((sentToday / Math.max(1, dailyLimit)) * 100));
  const noTargets = queueTotal === 0 && selectedCount === 0;

  return (
    <>
      <section className="panel campaign-control-card">
        <div className="settings-section">
          <h2 className="section-title">
            <span>Campagne &amp; Quota journalier SMTP</span>
            <span className="field-hint campaign-counter-hint">
              {selectedCount > 0 ? `${selectedCount} sélectionnée(s)` : `${queueTotal} dans la file`}
            </span>
          </h2>

          <div className="field-stack">
            {personas.length > 1 && onSwitchPersona && (
              <div className="campaign-persona-row">
                <label>Profil / CV actif pour cette campagne</label>
                <AppSelect
                  ariaLabel="Choisir le profil candidat actif"
                  size="sm"
                  minWidth={210}
                  value={activePersonaId ? String(activePersonaId) : ''}
                  options={personas.map((p) => ({
                    value: String(p.id),
                    label: `${p.name} (${p.defaultPoste || 'poste'})`,
                  }))}
                  onChange={(val) => onSwitchPersona(Number(val))}
                />
              </div>
            )}

            <div className="quota-bar">
              <div className="campaign-quota-row">
                <span>
                  Envoyés aujourd’hui ({smtp?.host || 'SMTP'}) :{' '}
                  <strong>
                    {sentToday} / {dailyLimit}
                  </strong>
                  {dailyQuota?.warmupActive && (
                    <span className="badge badge-sector campaign-warmup-pill">
                      <Flame size={10} /> Warm-up J{dailyQuota.warmupDay}
                    </span>
                  )}
                </span>
                <span className={quotaPct >= 90 ? 'quota-remaining-danger' : 'quota-remaining-ok'}>
                  {Math.max(0, dailyLimit - sentToday)} restant(s)
                </span>
              </div>
              <progress max={100} value={quotaPct} />
            </div>

            <div className="field-grid campaign-numbers-grid">
              <div className="field">
                <label htmlFor="c-limit">Limite d’envois</label>
                <input
                  id="c-limit"
                  className="input input-sm"
                  type="number"
                  min={0}
                  max={500}
                  value={campaignLimit}
                  onChange={(e) => setCampaignLimit(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div className="field">
                <label htmlFor="c-dmin">Pause min (sec)</label>
                <input
                  id="c-dmin"
                  className="input input-sm"
                  type="number"
                  min={0}
                  max={120}
                  value={delayMinSec}
                  onChange={(e) => setDelayMinSec(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div className="field">
                <label htmlFor="c-dmax">Pause max (sec)</label>
                <input
                  id="c-dmax"
                  className="input input-sm"
                  type="number"
                  min={0}
                  max={180}
                  value={delayMaxSec}
                  onChange={(e) => setDelayMaxSec(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
            </div>

            <div className="switch-list campaign-switch-list">
              <label className="switch-row">
                <span>
                  Auto-sélectionner le template selon le secteur de chaque entreprise
                  <small>
                    Décochez pour forcer le template affiché à gauche ({activeTemplateName})
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={autoMatchSector}
                  onChange={(e) => setAutoMatchSector(e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>Vérification DNS MX avant chaque envoi (anti-bounce gratuit)</span>
                <input
                  type="checkbox"
                  checked={verifyMx}
                  onChange={(e) => setVerifyMx(e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>Respecter le quota journalier ({dailyLimit}/jour)</span>
                <input
                  type="checkbox"
                  checked={respectDailyLimit}
                  onChange={(e) => setRespectDailyLimit(e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>
                  Joindre la lettre de motivation PDF personnalisée
                  <small>
                    Joint le PDF A4 signé généré pour chaque entreprise (Fiche → Lettre PDF)
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={attachCoverLetter}
                  onChange={(e) => setAttachCoverLetter(e.target.checked)}
                />
              </label>
              {attachCoverLetter && (
                <label className="switch-row">
                  <span>
                    Auto-générer la lettre IA (PDF) à la volée si absente
                    <small>Utilise votre CV + LinkedIn en mémoire et la recherche entreprise</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={autoGenerateCoverLetter}
                    onChange={(e) => setAutoGenerateCoverLetter(e.target.checked)}
                  />
                </label>
              )}
              <label className="switch-row">
                <span>
                  Heures ouvrées uniquement (lun–ven, 8h30–18h00)
                  <small>Met en pause automatiquement en dehors des horaires RH</small>
                </span>
                <input
                  type="checkbox"
                  checked={businessHoursOnly}
                  onChange={(e) => setBusinessHoursOnly(e.target.checked)}
                />
              </label>
              <div className="field">
                <label htmlFor="c-scheduled">Envoi différé (optionnel)</label>
                <input
                  id="c-scheduled"
                  className="input input-sm"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                />
              </div>
              <label className="switch-row">
                <span>Forcer le renvoi même si déjà envoyé</span>
                <input
                  type="checkbox"
                  checked={forceResend}
                  onChange={(e) => setForceResend(e.target.checked)}
                />
              </label>
            </div>

            <div className="toolbar-row campaign-actions-row">
              <div className="action-group">
                {isCampaignRunning ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={isCancelling}
                    onClick={onCancelCampaign}
                  >
                    <Square size={14} />
                    {isCancelling ? 'Arrêt en cours…' : 'Stopper la campagne'}
                  </button>
                ) : (
                  <>
                    {onPrepareQueueAi && (
                      <button
                        type="button"
                        className="btn"
                        disabled={noTargets}
                        onClick={onPrepareQueueAi}
                        title="Générer par lot les accroches et lettres PDF avant envoi"
                      >
                        <Sparkles size={14} />
                        Préparer IA
                      </button>
                    )}
                    {onReviewQueueAi && (
                      <button
                        type="button"
                        className="btn"
                        disabled={noTargets}
                        onClick={onReviewQueueAi}
                        title="Relire et prévisualiser les lettres PDF générées (Précédent / Suivant)"
                      >
                        <FileText size={14} />
                        Relire lettres
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn"
                      disabled={noTargets}
                      onClick={onVerifyQueueMx}
                    >
                      <ShieldCheck size={15} />
                      Vérifier MX
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={noTargets}
                      onClick={() => onLaunchCampaign(true)}
                    >
                      <Eye size={15} />
                      Simuler (Dry-run)
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={noTargets}
                      onClick={() => onLaunchCampaign(false)}
                    >
                      <Send size={15} />
                      Lancer l’envoi réel
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {(isCampaignRunning || logs.length > 0) && (
          <div className="settings-section">
            {isCampaignRunning && (
              <div className="campaign-progress-block">
                <div className="progress-head campaign-progress-head">
                  <strong>
                    Envoi en cours : {progress?.processed || 0}/{progress?.total || '?'} (
                    {progress?.sent || 0} OK, {progress?.failed || 0} échecs
                    {progress?.mxBlocked ? `, ${progress.mxBlocked} MX invalides` : ''})
                  </strong>
                  {progress?.currentCompany && (
                    <span className="field-hint">{progress.currentCompany}</span>
                  )}
                </div>
                <div className="progress-bar-wrap">
                  <progress
                    max={100}
                    value={
                      progress?.total
                        ? Math.round(((progress.processed || 0) / progress.total) * 100)
                        : undefined
                    }
                  />
                </div>
              </div>
            )}
            <div className="log-tail">
              {logs.slice(-8).map((l, i) => (
                <div key={`${l.ts}-${i}`}>{l.msg}</div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="settings-section">
          <h2 className="section-title">
            <span>
              <Eye size={14} className="preview-title-icon" />
              Aperçu en direct
            </span>
            <div className="chips preview-badges">
              {preview?.templateName && (
                <span className="badge badge-sector">Template : {preview.templateName}</span>
              )}
              {preview && preview.missingKeys.length > 0 && (
                <span className="badge badge-danger">
                  Variable inconnue : {preview.missingKeys.map((k) => `{{${k}}}`).join(', ')}
                </span>
              )}
            </div>
          </h2>

          {preview ? (
            <div className="email-preview-box">
              <dl className="email-preview-meta">
                <dt>De</dt>
                <dd>
                  {profile?.firstName} {profile?.lastName} &lt;{profile?.email}&gt;
                </dd>
                <dt>À</dt>
                <dd>
                  <strong>{preview.companyName}</strong> &lt;{preview.recipientEmail}&gt;
                </dd>
                <dt>Objet</dt>
                <dd>
                  <strong>{preview.subject}</strong>
                </dd>
                <dt>PJ</dt>
                <dd>
                  {formatPreviewAttachments(preview.templateAttachments, checkedGlobalAttachments)}
                  {attachCoverLetter && ' + Lettre de motivation PDF'}
                </dd>
              </dl>
              {previewCompany && (
                <div className="preview-letter-bar">
                  <span className="preview-letter-status">
                    <FileText size={13} />
                    {previewCompany.has_cover_letter
                      ? 'Lettre de motivation PDF prête pour cette entreprise'
                      : 'Aucune lettre de motivation PDF générée pour cette entreprise'}
                  </span>
                  <div className="action-group">
                    {previewCompany.has_cover_letter && previewCoverLetterPdfUrl && (
                      <a
                        className="btn btn-xs btn-primary"
                        href={previewCoverLetterPdfUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={12} />
                        Prévisualiser PDF
                      </a>
                    )}
                    {previewCompany.has_cover_letter && onReviewPreviewLetter && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => onReviewPreviewLetter(previewCompany.siren)}
                      >
                        Éditer / Aperçu
                      </button>
                    )}
                    {onGeneratePreviewLetter && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={generatingPreviewLetter}
                        onClick={onGeneratePreviewLetter}
                      >
                        <Sparkles size={12} />
                        {(() => {
                          if (generatingPreviewLetter) return 'Génération…';
                          return previewCompany.has_cover_letter ? 'Régénérer' : 'Générer lettre IA';
                        })()}
                      </button>
                    )}
                  </div>
                </div>
              )}
              <pre className="email-preview-body">{preview.body}</pre>
            </div>
          ) : (
            <div className="field-hint">
              Cliquez sur une entreprise dans la file pour prévisualiser le rendu exact.
            </div>
          )}
        </div>
      </section>
    </>
  );
}
