import { useEffect, useState } from 'react';
import {
  Ban,
  Briefcase,
  Calendar,
  ExternalLink,
  FileDown,
  FileText,
  Linkedin,
  Mail,
  MessageSquarePlus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  useCompanyCoverLetter,
  useCompanyCrm,
  useCompanyLogs,
  useDialogLifecycle,
  useUi,
} from '../../../hooks';
import {
  COMPANY_STATUS_OPTIONS,
  formatDateTimeFr,
  getPriorityBadgeClass,
} from '../../../utils/scripts';
import type { Company, CompanyActivityType, CompanyStatus, SelectOption } from '../../../utils/types';
import { AppSelect } from '../appSelect';
import { InterviewBriefModal } from '../interviewBriefModal';
import './CompanyDrawer.scss';

const ACTIVITY_TYPE_OPTIONS: SelectOption<CompanyActivityType>[] = [
  { value: 'note', label: 'Note' },
  { value: 'call', label: 'Appel' },
  { value: 'interview', label: 'Entretien' },
];

const ACTIVITY_BADGE_LABELS: Record<CompanyActivityType, string> = {
  note: 'Note',
  call: 'Appel',
  interview: 'Entretien',
  email_sent: 'Email envoyé',
  email_reply: 'Réponse IMAP',
  email_bounce: 'Bounce',
  status_change: 'Statut',
  job_offer: 'Offre active',
};

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface CompanyDrawerProps {
  company: Company | null;
  onClose: () => void;
  onSave: (siren: string, patch: Partial<Company>) => Promise<void>;
  onOpenInMailer: (siren: string) => void;
  onBlacklistCompany?: (company: Company) => void;
}

export function CompanyDrawer({
  company,
  onClose,
  onSave,
  onOpenInMailer,
  onBlacklistCompany,
}: CompanyDrawerProps) {
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(Boolean(company), onClose);
  const { notify } = useUi();
  const { logs } = useCompanyLogs(company?.siren ?? null);
  const crm = useCompanyCrm(company?.siren ?? null);
  const [draft, setDraft] = useState<Partial<Company>>({});
  const [saving, setSaving] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [actType, setActType] = useState<CompanyActivityType>('note');
  const [actContent, setActContent] = useState('');

  const cl = useCompanyCoverLetter(company?.siren ?? null, (_siren, icebreaker) => {
    setDraft((prev) => ({ ...prev, icebreaker }));
  });

  const [letterSubject, setLetterSubject] = useState('');
  const [letterSalutation, setLetterSalutation] = useState('Madame, Monsieur,');
  const [letterBody, setLetterBody] = useState('');

  useEffect(() => {
    if (cl.coverLetter) {
      setLetterSubject(cl.coverLetter.subject || '');
      setLetterSalutation(cl.coverLetter.salutation || 'Madame, Monsieur,');
      setLetterBody((cl.coverLetter.paragraphs || []).join('\n\n'));
    } else {
      setLetterSubject('');
      setLetterSalutation('Madame, Monsieur,');
      setLetterBody('');
    }
  }, [cl.coverLetter]);

  useEffect(() => {
    if (!company) return;
    setDraft({
      nom_marque: company.nom_marque,
      email: company.email,
      contact_name: company.contact_name,
      poste: company.poste,
      telephone: company.telephone,
      site_web: company.site_web,
      page_recrutement: company.page_recrutement,
      linkedin_url: company.linkedin_url,
      status: company.status,
      notes: company.notes || '',
      icebreaker: company.icebreaker || '',
      next_followup_at: company.next_followup_at || null,
    });
  }, [company]);

  const handleOpenBrief = () => {
    if (!company) return;
    setBriefOpen(true);
    void crm.loadBrief(company.siren);
  };

  const handleAddActivity = async () => {
    if (!actContent.trim()) return;
    await crm.addActivity({ type: actType, content: actContent.trim() });
    setActContent('');
  };

  const handleSave = async () => {
    if (!company) return;
    setSaving(true);
    try {
      await onSave(company.siren, draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-drawer"
      aria-labelledby="drawer-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {company && (
        <div className="dialog-shell">
          <div className="dialog-header">
            <div>
              <h2 id="drawer-title">{company.nom_marque || company.raison_sociale}</h2>
              <div className="field-hint">
                {company.secteur} · {company.code_postal} {company.commune} ({company.distance_km} km)
              </div>
            </div>
            <button type="button" className="btn" onClick={onClose} aria-label="Fermer la fiche">
              <X size={16} />
            </button>
          </div>

          <div className="dialog-body">
            <div className="chips">
              <span className={`badge ${getPriorityBadgeClass(company.priorite)}`}>
                Priorité {company.priorite} ({company.score}/100)
              </span>
              {company.is_hiring_tech && <span className="badge badge-tech">Signal recrutement</span>}
              {company.mx_valid === true && <span className="badge badge-a">MX valide</span>}
              {company.mx_valid === false && <span className="badge badge-danger">MX invalide</span>}
              {company.site_web && (
                <a className="chip" href={company.site_web} target="_blank" rel="noreferrer">
                  <ExternalLink size={12} /> Site web
                </a>
              )}
              {company.page_recrutement && (
                <a className="chip" href={company.page_recrutement} target="_blank" rel="noreferrer">
                  <Briefcase size={12} /> Recrutement
                </a>
              )}
              {company.linkedin_url && (
                <a className="chip" href={company.linkedin_url} target="_blank" rel="noreferrer">
                  <Linkedin size={12} /> LinkedIn
                </a>
              )}
            </div>

            {company.detected_keywords.length > 0 && (
              <div>
                <div className="detail-meta-label" style={{ marginBottom: '0.35rem' }}>
                  Mots-clés métier détectés sur le site
                </div>
                <div className="chips">
                  {company.detected_keywords.map((kw) => (
                    <span key={kw} className="badge badge-tech">
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="detail-meta-grid">
              <div>
                <div className="detail-meta-label">Raison sociale</div>
                <div>{company.raison_sociale}</div>
              </div>
              <div>
                <div className="detail-meta-label">SIREN / Effectif</div>
                <div>
                  {company.siren} · {company.effectif}
                </div>
              </div>
              <div>
                <div className="detail-meta-label">Activité NAF</div>
                <div>{company.activite || '—'}</div>
              </div>
              <div>
                <div className="detail-meta-label">Dirigeant(s)</div>
                <div>{company.dirigeant || '—'}</div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div className="detail-meta-label">Adresse postale</div>
                <div>{company.adresse_postale || '—'}</div>
              </div>
            </div>

            <div className="field-stack">
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="d-brand">Nom de marque (mailer)</label>
                  <input
                    id="d-brand"
                    className="input"
                    value={draft.nom_marque || ''}
                    onChange={(e) => setDraft({ ...draft, nom_marque: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Statut candidature</label>
                  <AppSelect<CompanyStatus>
                    ariaLabel="Statut candidature"
                    size="md"
                    value={(draft.status as CompanyStatus) || 'new'}
                    options={COMPANY_STATUS_OPTIONS}
                    onChange={(val) => setDraft({ ...draft, status: val })}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="d-email">
                  <span>Email principal</span>
                  {company.all_emails.length > 1 && (
                    <span className="field-hint">{company.all_emails.length} emails trouvés</span>
                  )}
                </label>
                <input
                  id="d-email"
                  className="input"
                  type="email"
                  value={draft.email || ''}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                />
                {company.all_emails.length > 1 && (
                  <div className="chips" style={{ marginTop: '0.25rem' }}>
                    {company.all_emails.map((em) => (
                      <button
                        key={em}
                        type="button"
                        className={`chip ${draft.email === em ? 'selected' : ''}`}
                        onClick={() => setDraft({ ...draft, email: em })}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="d-contact">Contact (personne physique)</label>
                  <input
                    id="d-contact"
                    className="input"
                    placeholder="Vide = Madame, Monsieur"
                    value={draft.contact_name || ''}
                    onChange={(e) => setDraft({ ...draft, contact_name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="d-poste">Poste visé (spécifique)</label>
                  <input
                    id="d-poste"
                    className="input"
                    placeholder="Sinon poste par défaut"
                    title="Remplace le poste par défaut dans les emails envoyés à cette entreprise"
                    value={draft.poste || ''}
                    onChange={(e) => setDraft({ ...draft, poste: e.target.value })}
                  />
                </div>
              </div>

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="d-tel">Téléphone</label>
                  <input
                    id="d-tel"
                    className="input"
                    value={draft.telephone || ''}
                    onChange={(e) => setDraft({ ...draft, telephone: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="d-linkedin">Lien LinkedIn</label>
                  <input
                    id="d-linkedin"
                    className="input"
                    placeholder="https://www.linkedin.com/company/..."
                    value={draft.linkedin_url || ''}
                    onChange={(e) => setDraft({ ...draft, linkedin_url: e.target.value })}
                  />
                </div>
              </div>

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="d-site">Site web</label>
                  <input
                    id="d-site"
                    className="input"
                    value={draft.site_web || ''}
                    onChange={(e) => setDraft({ ...draft, site_web: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="d-jobpage">Page recrutement</label>
                  <input
                    id="d-jobpage"
                    className="input"
                    value={draft.page_recrutement || ''}
                    onChange={(e) => setDraft({ ...draft, page_recrutement: e.target.value })}
                  />
                </div>
              </div>

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="d-followup-at">Prochain suivi / Entretien</label>
                  <input
                    id="d-followup-at"
                    className="input input-sm"
                    type="datetime-local"
                    value={toDatetimeLocalValue(draft.next_followup_at)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        next_followup_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Actions entretien &amp; calendrier</label>
                  <div className="action-group">
                    <a
                      className="btn btn-xs"
                      href={crm.getCalendarIcsUrl(company.siren, draft.next_followup_at || undefined)}
                      title="Exporter l’événement (.ics)"
                    >
                      <Calendar size={12} />
                      Export .ics
                    </a>
                    <button type="button" className="btn btn-xs" onClick={handleOpenBrief}>
                      <Briefcase size={12} />
                      Brief entretien IA
                    </button>
                  </div>
                </div>
              </div>

              {Array.isArray(company.job_offers) && company.job_offers.length > 0 && (
                <div className="crm-offers-box">
                  <div className="detail-meta-label">
                    Offres actives détectées ({company.job_offers.length})
                  </div>
                  {company.job_offers.map((offer) => (
                    <div key={offer.id || offer.title} className="crm-offer-item">
                      <div>
                        <strong>{offer.title}</strong>
                        <div className="field-hint">
                          {[offer.contractType, offer.salary, offer.location].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      {offer.url && (
                        <a href={offer.url} target="_blank" rel="noreferrer" className="link-btn">
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="field">
                <label htmlFor="d-notes">Notes personnelles</label>
                <textarea
                  id="d-notes"
                  className="textarea"
                  style={{ minHeight: 74 }}
                  placeholder="Stack repérée, contact LinkedIn, retour d’appel, date d’entretien…"
                  value={draft.notes || ''}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="d-icebreaker">
                  <span>Accroche personnalisée IA ({'{{icebreaker}}'})</span>
                  <button
                    type="button"
                    className="link-btn"
                    disabled={cl.generatingIcebreaker}
                    onClick={() => void cl.handleGenerateIcebreaker()}
                  >
                    <Sparkles size={12} style={{ verticalAlign: '-2px', marginRight: 3 }} />
                    {cl.generatingIcebreaker ? 'Génération…' : 'Générer accroche IA'}
                  </button>
                </label>
                <textarea
                  id="d-icebreaker"
                  className="textarea"
                  style={{ minHeight: 62 }}
                  placeholder="1 à 2 phrases ciblées insérées via {{icebreaker}} dans vos templates Mailer…"
                  value={draft.icebreaker || ''}
                  onChange={(e) => setDraft({ ...draft, icebreaker: e.target.value })}
                />
              </div>
            </div>

            <div className="cover-letter-box">
              <div className="cover-letter-head">
                <strong>
                  <FileText size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Lettre de motivation PDF (A4)
                </strong>
                <div className="action-group">
                  <button
                    type="button"
                    className="btn"
                    disabled={cl.generatingLetter}
                    onClick={() => void cl.handleGenerateCoverLetter()}
                  >
                    <Sparkles size={13} />
                    {(() => {
                      if (cl.generatingLetter) return 'Recherche & rédaction…';
                      return cl.hasPdf ? 'Régénérer IA' : 'Générer lettre IA';
                    })()}
                  </button>
                  {cl.pdfUrl && (
                    <a
                      className="btn btn-primary"
                      href={cl.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileDown size={13} />
                      Voir PDF
                    </a>
                  )}
                  {cl.coverLetter && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      title="Supprimer cette lettre"
                      onClick={() => void cl.handleDeleteCoverLetter()}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              {cl.coverLetter ? (
                <div className="field-stack" style={{ marginTop: '0.6rem' }}>
                  <div className="field-grid">
                    <div className="field">
                      <label htmlFor="cl-subject">Objet</label>
                      <input
                        id="cl-subject"
                        className="input input-sm"
                        value={letterSubject}
                        onChange={(e) => setLetterSubject(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cl-salutation">Formule d’appel</label>
                      <input
                        id="cl-salutation"
                        className="input input-sm"
                        value={letterSalutation}
                        onChange={(e) => setLetterSalutation(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="cl-body">Paragraphes (séparés par une ligne vide)</label>
                    <textarea
                      id="cl-body"
                      className="textarea"
                      rows={8}
                      value={letterBody}
                      onChange={(e) => setLetterBody(e.target.value)}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn"
                      disabled={cl.savingLetter}
                      onClick={() =>
                        void cl.handleSaveCoverLetter(letterSubject, letterSalutation, letterBody)
                      }
                    >
                      <Save size={13} />
                      {cl.savingLetter ? 'Mise à jour…' : 'Sauver & regénérer PDF'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="field-hint" style={{ marginTop: '0.35rem' }}>
                  Le LLM recherche l’entreprise (site web + activité), croise avec votre CV &amp;
                  LinkedIn en mémoire et génère un PDF A4 signé prêt à joindre au Mailer.
                </div>
              )}
            </div>

            <div className="crm-timeline-box">
              <div className="cover-letter-head">
                <strong>
                  <MessageSquarePlus size={14} className="crm-title-icon" />
                  Journal CRM ({crm.activities.length})
                </strong>
              </div>
              <div className="crm-add-row">
                <AppSelect<CompanyActivityType>
                  ariaLabel="Type d’activité CRM"
                  size="sm"
                  minWidth={112}
                  value={actType}
                  options={ACTIVITY_TYPE_OPTIONS}
                  onChange={setActType}
                />
                <input
                  className="input input-sm crm-add-input"
                  placeholder="Note d’appel, retour RH, prochain objectif…"
                  value={actContent}
                  onChange={(e) => setActContent(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  disabled={crm.submittingActivity || !actContent.trim()}
                  onClick={() => void handleAddActivity()}
                >
                  Ajouter
                </button>
              </div>
              {crm.activities.length === 0 ? (
                <div className="field-hint">
                  Aucune activité enregistrée (envois, réponses IMAP, appels, notes).
                </div>
              ) : (
                <div className="crm-timeline-list">
                  {crm.activities.map((act) => (
                    <div key={act.id} className="crm-timeline-item">
                      <div className="crm-timeline-head">
                        <span className="badge badge-sector">
                          {ACTIVITY_BADGE_LABELS[act.type] || act.type}
                        </span>
                        <span className="field-hint">{formatDateTimeFr(act.createdAt)}</span>
                        <button
                          type="button"
                          className="link-btn crm-del-btn"
                          title="Supprimer cette activité"
                          onClick={() => void crm.removeActivity(act.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      {act.title && <div className="crm-timeline-title">{act.title}</div>}
                      {act.content && <div className="crm-timeline-content">{act.content}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {logs.length > 0 && (
              <div>
                <div className="detail-meta-label" style={{ marginBottom: '0.4rem' }}>
                  Historique des emails envoyés ({logs.length})
                </div>
                <div className="field-stack" style={{ gap: '0.4rem' }}>
                  {logs.map((l) => (
                    <div key={l.id} className="attachment-item">
                      <div>
                        <strong>{l.subject}</strong>
                        <div className="field-hint">
                          {formatDateTimeFr(l.sent_at)} · {l.recipient_email}
                          {l.is_followup ? ' · Relance' : ''}
                        </div>
                      </div>
                      <span className={`badge ${l.status === 'sent' ? 'badge-a' : 'badge-danger'}`}>
                        {l.status === 'sent' ? 'Envoyé' : 'Échec'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="dialog-footer">
            {onBlacklistCompany && (
              <button
                type="button"
                className="btn btn-danger"
                style={{ marginRight: 'auto' }}
                onClick={() => {
                  onBlacklistCompany(company);
                  onClose();
                }}
              >
                <Ban size={14} />
                Blacklister
              </button>
            )}
            {draft.email && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onClose();
                  onOpenInMailer(company.siren);
                }}
              >
                <Mail size={14} />
                Ouvrir dans Mailer
              </button>
            )}
            <button type="button" className="btn" onClick={onClose}>
              Annuler
            </button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
              <Save size={14} />
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </div>
      )}

      {company && (
        <InterviewBriefModal
          open={briefOpen}
          companyName={company.nom_marque || company.raison_sociale}
          brief={crm.brief}
          loading={crm.loadingBrief}
          generating={crm.generatingBrief}
          onClose={() => setBriefOpen(false)}
          onGenerate={() => void crm.generateBrief(company.siren)}
          onCopy={(text) => {
            void navigator.clipboard.writeText(text);
            notify('success', 'Brief d’entretien copié.');
          }}
        />
      )}
    </dialog>
  );
}
