import type { FormEvent, RefObject } from 'react';
import { FileText, Paperclip, Save, Trash2, Upload, User } from 'lucide-react';
import { formatBytes } from '../../../utils/scripts';
import type { AttachmentFile, DailyQuota, SenderProfile } from '../../../utils/types';
import './ProfileConfigCard.scss';

interface ProfileConfigCardProps {
  profileDraft: SenderProfile | null;
  setProfileDraft: (draft: SenderProfile) => void;
  dailyQuota: DailyQuota | null;
  attachments: AttachmentFile[];
  attachmentsDir: string;
  savingProfile: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onSaveProfile: (e: FormEvent) => void;
  onFileUpload: (file: File | undefined) => void;
  onDeleteAttachment: (filename: string) => void;
}

export function ProfileConfigCard({
  profileDraft,
  setProfileDraft,
  dailyQuota,
  attachments,
  attachmentsDir,
  savingProfile,
  fileInputRef,
  onSaveProfile,
  onFileUpload,
  onDeleteAttachment,
}: ProfileConfigCardProps) {
  return (
    <section className="panel profile-config-card">
      <form className="settings-section" onSubmit={onSaveProfile}>
        <h2 className="section-title">
          <span>
            <User size={14} className="config-title-icon" />
            Profil expéditeur, Quota &amp; Stack
          </span>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={savingProfile || !profileDraft}
          >
            <Save size={14} />
            {savingProfile ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </h2>

        {profileDraft && (
          <div className="field-stack">
            <div className="field-grid">
              <div className="field">
                <label htmlFor="cfg-first">Prénom</label>
                <input
                  id="cfg-first"
                  className="input"
                  value={profileDraft.firstName}
                  onChange={(e) => setProfileDraft({ ...profileDraft, firstName: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="cfg-last">Nom</label>
                <input
                  id="cfg-last"
                  className="input"
                  value={profileDraft.lastName}
                  onChange={(e) => setProfileDraft({ ...profileDraft, lastName: e.target.value })}
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="cfg-email">Email expéditeur</label>
                <input
                  id="cfg-email"
                  className="input"
                  type="email"
                  value={profileDraft.email}
                  onChange={(e) => setProfileDraft({ ...profileDraft, email: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="cfg-phone">Téléphone (lettres PDF)</label>
                <input
                  id="cfg-phone"
                  className="input"
                  placeholder="ex: 06 00 00 00 00"
                  value={profileDraft.phone || ''}
                  onChange={(e) => setProfileDraft({ ...profileDraft, phone: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="cfg-address">Adresse postale (en-tête lettres PDF)</label>
              <input
                id="cfg-address"
                className="input"
                placeholder="ex: 10 rue de la République"
                value={profileDraft.addressLine || ''}
                onChange={(e) => setProfileDraft({ ...profileDraft, addressLine: e.target.value })}
              />
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="cfg-cp">Code postal</label>
                <input
                  id="cfg-cp"
                  className="input"
                  placeholder="ex: 69001"
                  value={profileDraft.postalCode || ''}
                  onChange={(e) => setProfileDraft({ ...profileDraft, postalCode: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="cfg-city">Ville (lieu &amp; date des lettres PDF)</label>
                <input
                  id="cfg-city"
                  className="input"
                  placeholder="ex: Lyon"
                  value={profileDraft.city || ''}
                  onChange={(e) => setProfileDraft({ ...profileDraft, city: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="cfg-poste">Poste recherché par défaut</label>
              <input
                id="cfg-poste"
                className="input"
                title="Utilisé automatiquement dans vos emails pour la variable Poste visé ({{poste}})"
                value={profileDraft.defaultPoste}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, defaultPoste: e.target.value })
                }
              />
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="cfg-quota">Quota journalier max (emails/jour)</label>
                <input
                  id="cfg-quota"
                  className="input"
                  type="number"
                  min={1}
                  max={500}
                  value={profileDraft.dailyLimit}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      dailyLimit: Math.max(1, Number(e.target.value) || 35),
                    })
                  }
                />
              </div>
              <div className="field">
                <label>Utilisé aujourd’hui</label>
                <div className="quota-bar profile-quota-box">
                  <div className="profile-quota-value">
                    {dailyQuota?.sentToday || 0} / {dailyQuota?.dailyLimit || profileDraft.dailyLimit}{' '}
                    envoyés{dailyQuota?.warmupActive ? ` (warm-up J${dailyQuota.warmupDay})` : ''}
                  </div>
                </div>
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={Boolean(profileDraft.warmupEnabled)}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, warmupEnabled: e.target.checked })
                }
              />
              <span>
                Mode warm-up progressif anti-spam (5 → 10 → 20 → 30 → {profileDraft.dailyLimit}{' '}
                emails/jour sur 14 jours)
              </span>
            </label>

            <div className="field">
              <label htmlFor="cfg-stack">Mots-clés métier / offres détectés sur /recrutement</label>
              <textarea
                id="cfg-stack"
                className="textarea profile-textarea-compact"
                placeholder="ex: commercial, b2b, vente — ou comptable, paie — ou react, typescript, node..."
                value={profileDraft.stackKeywords}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, stackKeywords: e.target.value })
                }
              />
              <span className="field-hint">
                Séparés par des virgules. Quand ces mots apparaissent sur le site d’une entreprise,
                elle reçoit le badge « Signal recrutement » et un boost en Priorité A.
              </span>
            </div>

            <div className="field">
              <label htmlFor="cfg-sig">Signature par défaut</label>
              <textarea
                id="cfg-sig"
                className="textarea profile-textarea-compact"
                value={profileDraft.signature}
                onChange={(e) => setProfileDraft({ ...profileDraft, signature: e.target.value })}
              />
            </div>

            <label className="switch-row">
              <span>Autoriser l’envoi sans pièce jointe</span>
              <input
                type="checkbox"
                checked={profileDraft.allowNoAttachments}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, allowNoAttachments: e.target.checked })
                }
              />
            </label>
          </div>
        )}
      </form>

      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <Paperclip size={14} className="config-title-icon" />
            Pièces jointes (CV, Lettres)
          </span>
          <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} />
            Ajouter un fichier
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.png,.jpg"
            className="hidden-file-input"
            onChange={(e) => onFileUpload(e.target.files?.[0])}
          />
        </h2>

        <div className="field-stack">
          <span className="field-hint">
            Stockage local ({attachmentsDir || 'data/attachments/'}) — ignoré par Git (
            <code>.gitignore</code>), vos CV ne sont jamais envoyés sur GitHub.
          </span>
          {attachments.length === 0 ? (
            <div className="field-hint">Aucun CV / fichier déposé pour le moment.</div>
          ) : (
            attachments.map((att) => (
              <div key={att.filename} className="attachment-item">
                <div className="attachment-meta">
                  <FileText size={15} />
                  <span className="attachment-name">{att.filename}</span>
                  <span className="field-hint">({formatBytes(att.size)})</span>
                </div>
                <button
                  type="button"
                  className="link-btn attachment-delete-btn"
                  onClick={() => onDeleteAttachment(att.filename)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
