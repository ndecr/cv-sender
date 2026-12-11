import type { MutableRefObject } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  HelpCircle,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { EditableTemplateField } from '../../../hooks';
import { TEMPLATE_VARIABLES } from '../../../utils/scripts';
import type {
  ActivityCategory,
  AttachmentFile,
  Company,
  EmailTemplate,
  SenderProfile,
  SpamCheckReport,
} from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './TemplateEditorCard.scss';

const FIELD_LABELS: Record<EditableTemplateField, string> = {
  subject: 'Objet',
  greetingWithContact: 'Formule si contact',
  defaultGreeting: 'Formule par défaut',
  message: 'Corps du message',
  signature: 'Signature',
};

interface TemplateEditorCardProps {
  templates: EmailTemplate[];
  activeTemplateId: number | null;
  tplDraft: EmailTemplate | null;
  setTplDraft: (next: EmailTemplate) => void;
  savingTpl: boolean;
  categories: ActivityCategory[];
  attachments: AttachmentFile[];
  checkedGlobalAttachments: Set<string>;
  previewCompany: Company | null;
  profile: SenderProfile | null;
  showVarGuide: boolean;
  setShowVarGuide: (updater: (prev: boolean) => boolean) => void;
  focusedField: EditableTemplateField;
  setFocusedField: (field: EditableTemplateField) => void;
  fieldRefs: MutableRefObject<
    Record<EditableTemplateField, HTMLInputElement | HTMLTextAreaElement | null>
  >;
  onCreateTemplate: () => void;
  onSaveTemplate: () => void;
  onSelectTemplate: (id: number) => void;
  onDeleteTemplate: () => void;
  onToggleSector: (sectorId: string) => void;
  onToggleAttachment: (filename: string) => void;
  onToggleGlobalAttachment: (filename: string) => void;
  onInsertVariable: (token: string) => void;
  spamReport?: SpamCheckReport | null;
  checkingSpam?: boolean;
  onCheckSpam?: () => void;
}

export function TemplateEditorCard({
  templates,
  activeTemplateId,
  tplDraft,
  setTplDraft,
  savingTpl,
  categories,
  attachments,
  checkedGlobalAttachments,
  previewCompany,
  profile,
  showVarGuide,
  setShowVarGuide,
  focusedField,
  setFocusedField,
  fieldRefs,
  onCreateTemplate,
  onSaveTemplate,
  onSelectTemplate,
  onDeleteTemplate,
  onToggleSector,
  onToggleAttachment,
  onToggleGlobalAttachment,
  onInsertVariable,
  spamReport,
  checkingSpam = false,
  onCheckSpam,
}: TemplateEditorCardProps) {
  return (
    <div className="template-editor-col">
      <section className="panel">
        <div className="settings-section">
          <h2 className="section-title">
            <span>Templates par secteur ({templates.length})</span>
            <div className="action-group">
              {onCheckSpam && tplDraft && (
                <button
                  type="button"
                  className="btn"
                  disabled={checkingSpam}
                  onClick={onCheckSpam}
                  title="Analyser le score anti-spam de ce template et du poids des pièces jointes"
                >
                  <ShieldCheck size={14} />
                  {checkingSpam ? 'Audit…' : 'Anti-spam'}
                </button>
              )}
              <button type="button" className="btn" onClick={onCreateTemplate}>
                <Plus size={14} />
                Nouveau
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingTpl || !tplDraft}
                onClick={onSaveTemplate}
              >
                <Save size={14} />
                {savingTpl ? 'Enreg…' : 'Sauver'}
              </button>
            </div>
          </h2>

          <div className="field-stack">
            <div className="template-select-row">
              <div className="template-select-grow">
                <AppSelect
                  ariaLabel="Choisir un template à éditer"
                  size="md"
                  value={activeTemplateId ? String(activeTemplateId) : ''}
                  onChange={(val) => onSelectTemplate(Number(val))}
                  options={templates.map((t) => ({
                    value: String(t.id),
                    label: `${t.name}${t.isDefault ? ' ★' : ''}${t.isFollowup ? ' ↻' : ''}`,
                  }))}
                />
              </div>
              {tplDraft && !tplDraft.isDefault && (
                <button
                  type="button"
                  className="btn btn-danger"
                  title="Supprimer ce template"
                  onClick={onDeleteTemplate}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>

            {tplDraft && (
              <>
                <div className="field">
                  <label htmlFor="t-name">Nom du template</label>
                  <input
                    id="t-name"
                    className="input"
                    value={tplDraft.name}
                    onChange={(e) => setTplDraft({ ...tplDraft, name: e.target.value })}
                  />
                </div>

                {!tplDraft.isFollowup && (
                  <div className="field">
                    <label>Secteurs associés automatiquement</label>
                    <div className="chips">
                      {categories.map((cat) => {
                        const active = tplDraft.sectorIds.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            className={`chip ${active ? 'selected' : ''}`}
                            onClick={() => onToggleSector(cat.id)}
                          >
                            {cat.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="var-toolbar">
                  <div className="var-toolbar-head">
                    <span>
                      Insérer dans <strong>{FIELD_LABELS[focusedField]}</strong> (à la position du
                      curseur)
                    </span>
                    <button
                      type="button"
                      className="link-btn var-guide-toggle"
                      onClick={() => setShowVarGuide((v) => !v)}
                    >
                      <HelpCircle size={13} />
                      {showVarGuide ? 'Masquer le guide' : 'Exemples en direct'}
                    </button>
                  </div>

                  <div className="chips">
                    {TEMPLATE_VARIABLES.map((v) => {
                      const liveVal = v.resolveExample(previewCompany, profile);
                      return (
                        <button
                          key={v.token}
                          type="button"
                          className="var-chip"
                          title={`${v.description}\nExemple actuel : ${liveVal}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => onInsertVariable(v.token)}
                        >
                          <span>+ {v.label}</span>
                          <code>{v.token}</code>
                        </button>
                      );
                    })}
                  </div>

                  {showVarGuide && (
                    <div className="var-guide">
                      <div className="field-hint var-guide-intro">
                        Valeurs remplacées automatiquement
                        {previewCompany
                          ? ` (aperçu sur ${previewCompany.nom_marque || previewCompany.raison_sociale})`
                          : ''}
                        {' :'}
                      </div>
                      {TEMPLATE_VARIABLES.map((v) => (
                        <div key={v.token} className="var-guide-row">
                          <span>
                            <strong>{v.label}</strong> <span className="field-hint">{v.token}</span>
                          </span>
                          <span>
                            <span className="var-guide-val">
                              {v.resolveExample(previewCompany, profile)}
                            </span>{' '}
                            <span className="field-hint">— {v.description}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="t-subject">Objet</label>
                  <input
                    id="t-subject"
                    ref={(el) => {
                      fieldRefs.current.subject = el;
                    }}
                    className="input"
                    value={tplDraft.subject}
                    onFocus={() => setFocusedField('subject')}
                    onChange={(e) => setTplDraft({ ...tplDraft, subject: e.target.value })}
                  />
                </div>

                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="t-gc">Si un contact est connu</label>
                    <input
                      id="t-gc"
                      ref={(el) => {
                        fieldRefs.current.greetingWithContact = el;
                      }}
                      className="input input-sm"
                      value={tplDraft.greetingWithContact}
                      onFocus={() => setFocusedField('greetingWithContact')}
                      onChange={(e) =>
                        setTplDraft({ ...tplDraft, greetingWithContact: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="t-gd">Si aucun contact (défaut)</label>
                    <input
                      id="t-gd"
                      ref={(el) => {
                        fieldRefs.current.defaultGreeting = el;
                      }}
                      className="input input-sm"
                      value={tplDraft.defaultGreeting}
                      onFocus={() => setFocusedField('defaultGreeting')}
                      onChange={(e) =>
                        setTplDraft({ ...tplDraft, defaultGreeting: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="t-msg">Corps du message</label>
                  <textarea
                    id="t-msg"
                    ref={(el) => {
                      fieldRefs.current.message = el;
                    }}
                    className="textarea"
                    rows={7}
                    value={tplDraft.message}
                    onFocus={() => setFocusedField('message')}
                    onChange={(e) => setTplDraft({ ...tplDraft, message: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label htmlFor="t-sig">Signature</label>
                  <textarea
                    id="t-sig"
                    ref={(el) => {
                      fieldRefs.current.signature = el;
                    }}
                    className="textarea template-sig-textarea"
                    value={tplDraft.signature}
                    onFocus={() => setFocusedField('signature')}
                    onChange={(e) => setTplDraft({ ...tplDraft, signature: e.target.value })}
                  />
                </div>

                {spamReport && (
                  <div className="spam-report-box">
                    <div className="spam-report-head">
                      <strong>Score anti-spam du template</strong>
                      <span
                        className={`badge spam-grade spam-grade-${spamReport.grade.toLowerCase()}`}
                      >
                        Note {spamReport.grade} · {spamReport.score}/100
                      </span>
                    </div>
                    <div className="spam-checks-list">
                      {spamReport.checks.map((ck) => (
                        <div key={ck.id} className={`spam-check-row spam-check-${ck.status}`}>
                          {ck.status === 'ok' && <CheckCircle2 size={12} />}
                          {ck.status === 'warn' && <AlertTriangle size={12} />}
                          {ck.status === 'error' && <ShieldAlert size={12} />}
                          <span>
                            {ck.label}
                            {ck.tip ? ` — ${ck.tip}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {attachments.length > 0 && (
                  <div className="field">
                    <label>Pièces jointes dédiées à ce template (optionnel)</label>
                    <div className="chips">
                      {attachments.map((att) => {
                        const active = tplDraft.attachments.includes(att.filename);
                        return (
                          <button
                            key={att.filename}
                            type="button"
                            className={`chip ${active ? 'selected' : ''}`}
                            onClick={() => onToggleAttachment(att.filename)}
                          >
                            <FileText size={12} />
                            {att.filename}
                          </button>
                        );
                      })}
                    </div>
                    <span className="field-hint">
                      Si aucune n’est cochée ici, les pièces jointes globales seront utilisées.
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {attachments.length > 0 && (
          <div className="settings-section">
            <h2 className="section-title">
              <span>Pièces jointes globales par défaut</span>
            </h2>
            <div className="chips">
              {attachments.map((att) => {
                const active = checkedGlobalAttachments.has(att.filename);
                return (
                  <button
                    key={att.filename}
                    type="button"
                    className={`chip ${active ? 'selected' : ''}`}
                    onClick={() => onToggleGlobalAttachment(att.filename)}
                  >
                    <FileText size={12} />
                    {att.filename}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
