import type { FormEvent } from 'react';
import { Database, KeyRound, RefreshCw, Save, Trash2 } from 'lucide-react';
import type { KeysFormState, LocalEnvFormState } from '../../../hooks/useConfigForm';
import type { CreditsStatus, DbStatus, SafeEnvSettings } from '../../../utils/types';
import './EnvKeysConfigCard.scss';

interface EnvKeysConfigCardProps {
  keysForm: KeysFormState;
  setKeysForm: (next: KeysFormState) => void;
  localEnvForm: LocalEnvFormState;
  setLocalEnvForm: (next: LocalEnvFormState) => void;
  envInfo: SafeEnvSettings | null;
  credits: CreditsStatus | null;
  dbStatus: DbStatus | null;
  savingKeys: boolean;
  migratingDb: boolean;
  onSaveKeys: (e: FormEvent) => void;
  onClearSecret: (keyName: string) => void;
  onDbInit: () => void;
}

function getHunterHint(
  credits: CreditsStatus | null,
  envInfo: SafeEnvSettings | null
): string {
  if (credits?.hunter.account) {
    const { remaining, available, plan } = credits.hunter.account;
    return `${remaining}/${available} crédits restants (${plan})`;
  }
  if (envInfo?.HUNTER_API_KEY_SET) {
    return envInfo.HUNTER_API_KEY_MASKED;
  }
  return 'Non configurée';
}

export function EnvKeysConfigCard({
  keysForm,
  setKeysForm,
  localEnvForm,
  setLocalEnvForm,
  envInfo,
  credits,
  dbStatus,
  savingKeys,
  migratingDb,
  onSaveKeys,
  onClearSecret,
  onDbInit,
}: EnvKeysConfigCardProps) {
  return (
    <section className="panel env-keys-config-card">
      <form className="settings-section" onSubmit={onSaveKeys}>
        <h2 className="section-title">
          <span>
            <KeyRound size={14} className="env-title-icon" />
            Clés API d’enrichissement &amp; PostgreSQL (.env)
          </span>
          <button type="submit" className="btn btn-primary" disabled={savingKeys}>
            <Save size={14} />
            {savingKeys ? 'Enregistrement…' : 'Enregistrer .env'}
          </button>
        </h2>

        <div className="field-stack">
          <div className="field">
            <label htmlFor="k-serper">
              <span>Serper.dev (2 500 recherches gratuites)</span>
              <span className="field-hint">
                {envInfo?.SERPER_API_KEY_SET
                  ? `${envInfo.SERPER_API_KEY_MASKED} · ${credits?.serper.usedLocal || 0} appels suivis`
                  : 'Non configurée'}
              </span>
            </label>
            <div className="secret-row">
              <input
                id="k-serper"
                name="secret_serper"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder={
                  envInfo?.SERPER_API_KEY_SET
                    ? 'Laisser vide pour conserver la clé actuelle'
                    : 'Clé Serper'
                }
                value={keysForm.SERPER_API_KEY}
                onChange={(e) => setKeysForm({ ...keysForm, SERPER_API_KEY: e.target.value })}
              />
              {envInfo?.SERPER_API_KEY_SET && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => onClearSecret('SERPER_API_KEY')}
                  title="Effacer la clé"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="field">
            <label htmlFor="k-hunter">
              <span>Hunter.io (secours email par domaine)</span>
              <span className="field-hint">{getHunterHint(credits, envInfo)}</span>
            </label>
            <div className="secret-row">
              <input
                id="k-hunter"
                name="secret_hunter"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder={
                  envInfo?.HUNTER_API_KEY_SET
                    ? 'Laisser vide pour conserver la clé actuelle'
                    : 'Clé Hunter'
                }
                value={keysForm.HUNTER_API_KEY}
                onChange={(e) => setKeysForm({ ...keysForm, HUNTER_API_KEY: e.target.value })}
              />
              {envInfo?.HUNTER_API_KEY_SET && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => onClearSecret('HUNTER_API_KEY')}
                  title="Effacer la clé"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="k-brave">
                <span>Brave Search (opt.)</span>
                {envInfo?.BRAVE_SEARCH_API_KEY_SET && (
                  <span className="field-hint">{envInfo.BRAVE_SEARCH_API_KEY_MASKED}</span>
                )}
              </label>
              <input
                id="k-brave"
                name="secret_brave"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder={envInfo?.BRAVE_SEARCH_API_KEY_SET ? 'Configurée' : 'Optionnel'}
                value={keysForm.BRAVE_SEARCH_API_KEY}
                onChange={(e) =>
                  setKeysForm({ ...keysForm, BRAVE_SEARCH_API_KEY: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="k-gplaces">
                <span>Google Places (opt.)</span>
                {envInfo?.GOOGLE_PLACES_API_KEY_SET && (
                  <span className="field-hint">{envInfo.GOOGLE_PLACES_API_KEY_MASKED}</span>
                )}
              </label>
              <input
                id="k-gplaces"
                name="secret_gplaces"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder={envInfo?.GOOGLE_PLACES_API_KEY_SET ? 'Configurée' : 'Optionnel'}
                value={keysForm.GOOGLE_PLACES_API_KEY}
                onChange={(e) =>
                  setKeysForm({ ...keysForm, GOOGLE_PLACES_API_KEY: e.target.value })
                }
              />
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="k-ft-id">
                <span>France Travail Client ID (Offres + La Bonne Boîte v2)</span>
                {envInfo?.FRANCE_TRAVAIL_CLIENT_ID_SET && (
                  <span className="field-hint">{envInfo.FRANCE_TRAVAIL_CLIENT_ID_MASKED}</span>
                )}
              </label>
              <div className="secret-row">
                <input
                  id="k-ft-id"
                  name="secret_ft_id"
                  autoComplete="new-password"
                  className="input"
                  type="password"
                  placeholder={envInfo?.FRANCE_TRAVAIL_CLIENT_ID_SET ? 'Configurée' : 'francetravail.io'}
                  value={keysForm.FRANCE_TRAVAIL_CLIENT_ID}
                  onChange={(e) =>
                    setKeysForm({ ...keysForm, FRANCE_TRAVAIL_CLIENT_ID: e.target.value })
                  }
                />
                {envInfo?.FRANCE_TRAVAIL_CLIENT_ID_SET && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => onClearSecret('FRANCE_TRAVAIL_CLIENT_ID')}
                    title="Effacer Client ID"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
            <div className="field">
              <label htmlFor="k-ft-secret">
                <span>France Travail Client Secret</span>
                {envInfo?.FRANCE_TRAVAIL_CLIENT_SECRET_SET && (
                  <span className="field-hint">{envInfo.FRANCE_TRAVAIL_CLIENT_SECRET_MASKED}</span>
                )}
              </label>
              <div className="secret-row">
                <input
                  id="k-ft-secret"
                  name="secret_ft_secret"
                  autoComplete="new-password"
                  className="input"
                  type="password"
                  placeholder={envInfo?.FRANCE_TRAVAIL_CLIENT_SECRET_SET ? 'Configurée' : 'Secret OAuth2'}
                  value={keysForm.FRANCE_TRAVAIL_CLIENT_SECRET}
                  onChange={(e) =>
                    setKeysForm({ ...keysForm, FRANCE_TRAVAIL_CLIENT_SECRET: e.target.value })
                  }
                />
                {envInfo?.FRANCE_TRAVAIL_CLIENT_SECRET_SET && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => onClearSecret('FRANCE_TRAVAIL_CLIENT_SECRET')}
                    title="Effacer Client Secret"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="k-lba">
              <span>La Bonne Alternance API Key (gratuit · api.apprentissage.beta.gouv.fr)</span>
              {envInfo?.LBA_API_KEY_SET && (
                <span className="field-hint">{envInfo.LBA_API_KEY_MASKED}</span>
              )}
            </label>
            <div className="secret-row">
              <input
                id="k-lba"
                name="secret_lba_key"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder={
                  envInfo?.LBA_API_KEY_SET
                    ? 'Laisser vide pour conserver la clé actuelle'
                    : 'Clé Bearer gratuite LBA'
                }
                value={keysForm.LBA_API_KEY}
                onChange={(e) => setKeysForm({ ...keysForm, LBA_API_KEY: e.target.value })}
              />
              {envInfo?.LBA_API_KEY_SET && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => onClearSecret('LBA_API_KEY')}
                  title="Effacer clé LBA"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="k-inpi-user">
                <span>INPI RNE — Identifiant (data.inpi.fr · gratuit)</span>
                {envInfo?.INPI_USERNAME && <span className="field-hint">Configuré</span>}
              </label>
              <input
                id="k-inpi-user"
                name="inpi_username"
                autoComplete="off"
                className="input"
                type="text"
                placeholder="email@entreprise.fr (compte data.inpi.fr)"
                value={keysForm.INPI_USERNAME}
                onChange={(e) => setKeysForm({ ...keysForm, INPI_USERNAME: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="k-inpi-pass">
                <span>INPI RNE — Mot de passe (dirigeants &amp; capital)</span>
                {envInfo?.INPI_PASSWORD_SET && (
                  <span className="field-hint">{envInfo.INPI_PASSWORD_MASKED}</span>
                )}
              </label>
              <div className="secret-row">
                <input
                  id="k-inpi-pass"
                  name="secret_inpi_password"
                  autoComplete="new-password"
                  className="input"
                  type="password"
                  placeholder={
                    envInfo?.INPI_PASSWORD_SET
                      ? 'Laisser vide pour conserver le mot de passe'
                      : 'Mot de passe INPI'
                  }
                  value={keysForm.INPI_PASSWORD}
                  onChange={(e) => setKeysForm({ ...keysForm, INPI_PASSWORD: e.target.value })}
                />
                {envInfo?.INPI_PASSWORD_SET && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => onClearSecret('INPI_PASSWORD')}
                    title="Effacer mot de passe INPI"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="k-db">
              <span>
                <Database size={13} className="env-db-icon" />
                PostgreSQL (DATABASE_URL)
              </span>
              <span className="field-hint">
                {dbStatus?.connected ? `${dbStatus.database} · ${dbStatus.version}` : 'Déconnecté'}
              </span>
            </label>
            <div className="secret-row">
              <input
                id="k-db"
                className="input"
                value={localEnvForm.DATABASE_URL}
                onChange={(e) =>
                  setLocalEnvForm({ ...localEnvForm, DATABASE_URL: e.target.value })
                }
              />
              <button type="button" className="btn" disabled={migratingDb} onClick={onDbInit}>
                <RefreshCw size={14} />
                {migratingDb ? 'Vérif…' : 'Migrer DB'}
              </button>
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="k-default-cp">Code postal par défaut (DEFAULT_POSTAL_CODE)</label>
              <input
                id="k-default-cp"
                className="input"
                inputMode="numeric"
                maxLength={5}
                placeholder="ex: 75001"
                value={localEnvForm.DEFAULT_POSTAL_CODE}
                onChange={(e) =>
                  setLocalEnvForm({
                    ...localEnvForm,
                    DEFAULT_POSTAL_CODE: e.target.value.replace(/\D/g, '').slice(0, 5),
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="k-default-radius">Rayon par défaut (km)</label>
              <input
                id="k-default-radius"
                className="input"
                type="number"
                min={5}
                max={150}
                value={localEnvForm.DEFAULT_RADIUS_KM}
                onChange={(e) =>
                  setLocalEnvForm({
                    ...localEnvForm,
                    DEFAULT_RADIUS_KM: Math.max(5, Math.min(150, Number(e.target.value) || 30)),
                  })
                }
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="k-attachments-dir">
              Dossier des pièces jointes / CV (ATTACHMENTS_DIR, opt.)
            </label>
            <input
              id="k-attachments-dir"
              className="input"
              placeholder="Vide = data/attachments/ (ignoré par Git)"
              value={localEnvForm.ATTACHMENTS_DIR}
              onChange={(e) =>
                setLocalEnvForm({ ...localEnvForm, ATTACHMENTS_DIR: e.target.value })
              }
            />
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="k-overpass">Miroir Overpass OSM (OVERPASS_URL, opt.)</label>
              <input
                id="k-overpass"
                className="input"
                placeholder="Vide = maps.mail.ru par défaut"
                value={localEnvForm.OVERPASS_URL}
                onChange={(e) =>
                  setLocalEnvForm({ ...localEnvForm, OVERPASS_URL: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="k-chrome">Chemin Chrome headless (CHROME_PATH, opt.)</label>
              <input
                id="k-chrome"
                className="input"
                placeholder="Vide = détection automatique"
                value={localEnvForm.CHROME_PATH}
                onChange={(e) =>
                  setLocalEnvForm({ ...localEnvForm, CHROME_PATH: e.target.value })
                }
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="k-api-port">Port serveur API local (API_PORT)</label>
            <input
              id="k-api-port"
              className="input"
              placeholder="3001"
              value={localEnvForm.API_PORT}
              onChange={(e) => setLocalEnvForm({ ...localEnvForm, API_PORT: e.target.value })}
            />
          </div>
        </div>
      </form>
    </section>
  );
}
