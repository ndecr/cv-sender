import type { FormEvent } from 'react';
import { Save, Server, Wifi } from 'lucide-react';
import type { SmtpFormState } from '../../../hooks/useConfigForm';
import type { SafeEnvSettings } from '../../../utils/types';
import './SmtpConfigCard.scss';

interface SmtpConfigCardProps {
  smtpForm: SmtpFormState;
  setSmtpForm: (next: SmtpFormState) => void;
  envInfo: SafeEnvSettings | null;
  savingSmtp: boolean;
  verifyingSmtp: boolean;
  verifyingImap: boolean;
  onSaveSmtp: (e: FormEvent) => void;
  onVerifySmtp: () => void;
  onVerifyImap: () => void;
}

export function SmtpConfigCard({
  smtpForm,
  setSmtpForm,
  envInfo,
  savingSmtp,
  verifyingSmtp,
  verifyingImap,
  onSaveSmtp,
  onVerifySmtp,
  onVerifyImap,
}: SmtpConfigCardProps) {
  return (
    <section className="panel smtp-config-card">
      <form className="settings-section" onSubmit={onSaveSmtp}>
        <h2 className="section-title">
          <span>
            <Server size={14} className="smtp-title-icon" />
            Serveur SMTP (Nodemailer)
          </span>
          <div className="action-group">
            <button
              type="button"
              className="btn"
              disabled={verifyingSmtp}
              onClick={onVerifySmtp}
            >
              <Wifi size={14} />
              {verifyingSmtp ? 'Test…' : 'Tester SMTP'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingSmtp}>
              <Save size={14} />
              {savingSmtp ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </h2>

        <div className="field-stack">
          <div className="field-grid">
            <div className="field">
              <label htmlFor="smtp-host">Hôte SMTP</label>
              <input
                id="smtp-host"
                className="input"
                placeholder="smtp.mail.me.com"
                value={smtpForm.SMTP_HOST}
                onChange={(e) => setSmtpForm({ ...smtpForm, SMTP_HOST: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="smtp-port">Port SMTP</label>
              <input
                id="smtp-port"
                className="input"
                value={smtpForm.SMTP_PORT}
                onChange={(e) => setSmtpForm({ ...smtpForm, SMTP_PORT: e.target.value })}
              />
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="smtp-user">Utilisateur SMTP</label>
              <input
                id="smtp-user"
                className="input"
                value={smtpForm.SMTP_USER}
                onChange={(e) => setSmtpForm({ ...smtpForm, SMTP_USER: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="smtp-pass">
                <span>Mot de passe d’application</span>
                {envInfo?.SMTP_PASSWORD_SET && (
                  <span className="field-hint">{envInfo.SMTP_PASSWORD_MASKED}</span>
                )}
              </label>
              <input
                id="smtp-pass"
                name="secret_smtp_password"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder={
                  envInfo?.SMTP_PASSWORD_SET ? 'Laisser vide pour conserver' : 'xxxx-xxxx-xxxx-xxxx'
                }
                value={smtpForm.SMTP_PASSWORD}
                onChange={(e) => setSmtpForm({ ...smtpForm, SMTP_PASSWORD: e.target.value })}
              />
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="smtp-dmin">Pause anti-spam min (sec)</label>
              <input
                id="smtp-dmin"
                className="input"
                type="number"
                min={0}
                max={120}
                value={smtpForm.DELAY_MIN_SEC}
                onChange={(e) =>
                  setSmtpForm({
                    ...smtpForm,
                    DELAY_MIN_SEC: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="smtp-dmax">Pause anti-spam max (sec)</label>
              <input
                id="smtp-dmax"
                className="input"
                type="number"
                min={0}
                max={180}
                value={smtpForm.DELAY_MAX_SEC}
                onChange={(e) =>
                  setSmtpForm({
                    ...smtpForm,
                    DELAY_MAX_SEC: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
            </div>
          </div>

          <label className="switch-row">
            <span>
              TLS direct (SMTP_SECURE)
              <small>Activé sur port 465, désactivé (STARTTLS) sur port 587</small>
            </span>
            <input
              type="checkbox"
              checked={smtpForm.SMTP_SECURE}
              onChange={(e) => setSmtpForm({ ...smtpForm, SMTP_SECURE: e.target.checked })}
            />
          </label>

          <div className="detail-meta-label" style={{ marginTop: '0.5rem' }}>
            Réception IMAP (détection auto réponses &amp; bounces)
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="imap-host">Hôte IMAP</label>
              <input
                id="imap-host"
                className="input"
                placeholder="ex: imap.mail.me.com"
                value={smtpForm.IMAP_HOST}
                onChange={(e) => setSmtpForm({ ...smtpForm, IMAP_HOST: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="imap-port">Port IMAP</label>
              <input
                id="imap-port"
                className="input"
                value={smtpForm.IMAP_PORT}
                onChange={(e) => setSmtpForm({ ...smtpForm, IMAP_PORT: e.target.value })}
              />
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="imap-user">Utilisateur IMAP (vide = idem SMTP)</label>
              <input
                id="imap-user"
                className="input"
                placeholder="Laisser vide = utilisateur SMTP"
                value={smtpForm.IMAP_USER}
                onChange={(e) => setSmtpForm({ ...smtpForm, IMAP_USER: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="imap-pass">
                <span>Mot de passe IMAP (opt.)</span>
                {envInfo?.IMAP_PASSWORD_SET && (
                  <span className="field-hint">{envInfo.IMAP_PASSWORD_MASKED}</span>
                )}
              </label>
              <input
                id="imap-pass"
                name="secret_imap_password"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder="Vide = idem mot de passe SMTP"
                value={smtpForm.IMAP_PASSWORD}
                onChange={(e) => setSmtpForm({ ...smtpForm, IMAP_PASSWORD: e.target.value })}
              />
            </div>
          </div>

          <div className="toolbar-row" style={{ justifyContent: 'space-between' }}>
            <label className="switch-row" style={{ flex: 1 }}>
              <span>TLS IMAP (port 993)</span>
              <input
                type="checkbox"
                checked={smtpForm.IMAP_SECURE}
                onChange={(e) => setSmtpForm({ ...smtpForm, IMAP_SECURE: e.target.checked })}
              />
            </label>
            <button
              type="button"
              className="btn"
              disabled={verifyingImap}
              onClick={onVerifyImap}
            >
              <Wifi size={14} />
              {verifyingImap ? 'Test IMAP…' : 'Tester IMAP'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
