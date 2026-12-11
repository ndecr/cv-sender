import { useState, type FormEvent } from 'react';
import { Ban, Database, Eraser, FolderX, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { formatDateTimeFr } from '../../../utils/scripts';
import type { BlacklistEntry, BlacklistType, GlobalCounts, SearchRun } from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './DataMaintenanceCard.scss';

const BLACKLIST_PLACEHOLDERS: Record<BlacklistType, string> = {
  domain: 'ex: esn-indesirable.fr',
  email: 'ex: spam@domaine.fr',
  siren: 'ex: 123456789',
};

const BLACKLIST_TYPE_OPTIONS = [
  { value: 'domain' as const, label: 'Domaine' },
  { value: 'email' as const, label: 'Email' },
  { value: 'siren' as const, label: 'SIREN' },
];

interface DataMaintenanceCardProps {
  runs: SearchRun[];
  counts: GlobalCounts | null;
  blacklist: BlacklistEntry[];
  cleaningData: boolean;
  onDeleteRun: (runId: number, deleteCompanies: boolean) => void;
  onDeleteAllRuns: (deleteCompanies: boolean) => void;
  onPurgeCompaniesWithoutEmail: () => void;
  onPurgeEmailLogs: (status: 'failed' | 'all') => void;
  onAddBlacklist: (type: BlacklistType, value: string, reason: string) => void;
  onRemoveBlacklist: (id: number) => void;
}

export function DataMaintenanceCard({
  runs,
  counts,
  blacklist,
  cleaningData,
  onDeleteRun,
  onDeleteAllRuns,
  onPurgeCompaniesWithoutEmail,
  onPurgeEmailLogs,
  onAddBlacklist,
  onRemoveBlacklist,
}: DataMaintenanceCardProps) {
  const [blType, setBlType] = useState<BlacklistType>('domain');
  const [blValue, setBlValue] = useState('');
  const [blReason, setBlReason] = useState('');

  const handleSubmitBlacklist = (e: FormEvent) => {
    e.preventDefault();
    if (!blValue.trim()) return;
    onAddBlacklist(blType, blValue.trim(), blReason.trim());
    setBlValue('');
    setBlReason('');
  };
  const withoutEmailCount = counts
    ? Math.max(0, counts.totalCompanies - counts.companiesWithEmail)
    : 0;

  return (
    <section className="panel data-maintenance-card">
      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <Database size={14} className="maintenance-title-icon" />
            Lots de recherche (Runs) ({runs.length})
          </span>
          {runs.length > 0 && (
            <div className="action-group">
              <button
                type="button"
                className="btn btn-danger"
                disabled={cleaningData}
                onClick={() => onDeleteAllRuns(false)}
                title="Supprime tous les lots (conserve les entreprises) et réinitialise le compteur à #1"
              >
                <RotateCcw size={13} />
                Tout purger (#1)
              </button>
            </div>
          )}
        </h2>

        <div className="field-stack">
          <span className="field-hint">
            Supprimez des lots de recherche individuellement (avec ou sans leurs entreprises
            rattachées). Dès qu’il ne reste plus aucun lot en base, la numérotation repart
            automatiquement à <strong>#1</strong>.
          </span>

          {runs.length === 0 ? (
            <div className="field-hint">
              Aucun lot de recherche enregistré. La prochaine collecte portera le numéro{' '}
              <strong>Run #1</strong>.
            </div>
          ) : (
            <div className="runs-list">
              {runs.map((run) => (
                <div key={run.id} className="run-item">
                  <div className="run-item-info">
                    <div className="run-item-title">
                      <strong>Run #{run.id}</strong> · {run.code_postal} {run.commune_origine} (
                      {run.rayon_km} km)
                    </div>
                    <div className="field-hint">
                      {run.linked_companies} entreprise(s) · {run.linked_emails} avec email ·{' '}
                      {formatDateTimeFr(run.created_at)}
                    </div>
                  </div>
                  <div className="action-group">
                    <button
                      type="button"
                      className="btn maintenance-sm-btn"
                      disabled={cleaningData}
                      title="Supprimer uniquement ce lot (conserver les entreprises)"
                      onClick={() => onDeleteRun(run.id, false)}
                    >
                      <FolderX size={13} />
                      Lot seul
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger maintenance-sm-btn"
                      disabled={cleaningData}
                      title="Supprimer ce lot ET toutes ses entreprises rattachées"
                      onClick={() => onDeleteRun(run.id, true)}
                    >
                      <Trash2 size={13} />
                      + Entreprises
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <Eraser size={14} className="maintenance-title-icon" />
            Nettoyage rapide PostgreSQL
          </span>
        </h2>

        <div className="maintenance-actions">
          <div className="maintenance-action-row">
            <div>
              <strong>Entreprises sans email</strong>
              <div className="field-hint">
                {withoutEmailCount.toLocaleString('fr-FR')} entreprise(s) sans adresse email en base
              </div>
            </div>
            <button
              type="button"
              className="btn btn-danger"
              disabled={cleaningData || withoutEmailCount === 0}
              onClick={onPurgeCompaniesWithoutEmail}
            >
              <Trash2 size={13} />
              Purger ({withoutEmailCount})
            </button>
          </div>

          <div className="maintenance-action-row">
            <div>
              <strong>Historique d’envois SMTP</strong>
              <div className="field-hint">
                {(counts?.emailLogs || 0).toLocaleString('fr-FR')} entrée(s) dans{' '}
                <code>email_logs</code>
              </div>
            </div>
            <div className="action-group">
              <button
                type="button"
                className="btn"
                disabled={cleaningData || !counts?.emailLogs}
                onClick={() => onPurgeEmailLogs('failed')}
              >
                Purger échecs
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={cleaningData || !counts?.emailLogs}
                onClick={() => onPurgeEmailLogs('all')}
              >
                <Trash2 size={13} />
                Vider l’historique
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <Ban size={14} className="maintenance-title-icon" />
            Blacklist persistante ({blacklist.length})
          </span>
        </h2>

        <div className="field-stack">
          <span className="field-hint">
            Les SIREN, domaines ou emails listés ici sont ignorés automatiquement lors des collectes
            SIRENE, imports CSV et campagnes Mailer.
          </span>

          <form className="blacklist-form" onSubmit={handleSubmitBlacklist}>
            <AppSelect<BlacklistType>
              ariaLabel="Type blacklist"
              size="sm"
              minWidth={112}
              value={blType}
              options={BLACKLIST_TYPE_OPTIONS}
              onChange={setBlType}
            />
            <input
              className="input input-sm"
              placeholder={BLACKLIST_PLACEHOLDERS[blType]}
              value={blValue}
              onChange={(e) => setBlValue(e.target.value)}
            />
            <input
              className="input input-sm"
              placeholder="Raison (opt.)"
              value={blReason}
              onChange={(e) => setBlReason(e.target.value)}
            />
            <button type="submit" className="btn" disabled={!blValue.trim()}>
              <Plus size={14} />
              Ajouter
            </button>
          </form>

          {blacklist.length > 0 && (
            <div className="runs-list">
              {blacklist.map((entry) => (
                <div key={entry.id} className="run-item">
                  <div className="run-item-info">
                    <span className="badge badge-c" style={{ marginRight: 6 }}>
                      {entry.type}
                    </span>
                    <strong>{entry.value}</strong>
                    {entry.reason && <span className="field-hint"> — {entry.reason}</span>}
                  </div>
                  <button
                    type="button"
                    className="link-btn"
                    style={{ color: 'var(--danger)' }}
                    aria-label={`Retirer ${entry.value} de la blacklist`}
                    onClick={() => onRemoveBlacklist(entry.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
