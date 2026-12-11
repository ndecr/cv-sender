import { CheckCircle2, CheckSquare, Eye, FileText, Mail, Search } from 'lucide-react';
import { getMxDotClass, getPriorityBadgeClass } from '../../../utils/scripts';
import type { Company, PaginationMeta } from '../../../utils/types';
import { PaginationBar } from '../paginationBar';
import './MailerQueueCard.scss';

interface MailerQueueCardProps {
  queueSearch: string;
  onlyNotSent: boolean;
  onlyPriorityA: boolean;
  onlyValidMx: boolean;
  queueItems: Company[];
  pagination: PaginationMeta;
  loadingQueue: boolean;
  selectedSirens: Set<string>;
  previewSiren: string | null;
  onSetQueueSearch: (value: string) => void;
  onToggleQueueFilter: (filter: 'onlyNotSent' | 'onlyPriorityA' | 'onlyValidMx') => void;
  onToggleSelect: (siren: string) => void;
  onSelectMany: (sirens: string[], checked: boolean) => void;
  onClearSelection: () => void;
  onSelectAllQueue: () => void;
  onSelectPreview: (company: Company) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

export function MailerQueueCard({
  queueSearch,
  onlyNotSent,
  onlyPriorityA,
  onlyValidMx,
  queueItems,
  pagination,
  loadingQueue,
  selectedSirens,
  previewSiren,
  onSetQueueSearch,
  onToggleQueueFilter,
  onToggleSelect,
  onSelectMany,
  onClearSelection,
  onSelectAllQueue,
  onSelectPreview,
  onPageChange,
  onPageSizeChange,
}: MailerQueueCardProps) {
  const pageSirens = queueItems.map((c) => c.siren);
  const allPageSelected =
    pageSirens.length > 0 && pageSirens.every((s) => selectedSirens.has(s));

  return (
    <section className="panel mailer-queue-card">
      <div className="toolbar">
        <div className="toolbar-row">
          <div className="search-box">
            <Search size={15} aria-hidden="true" />
            <input
              className="input input-sm"
              type="search"
              placeholder="Filtrer la file (entreprise, email, ville…)"
              value={queueSearch}
              onChange={(e) => onSetQueueSearch(e.target.value)}
            />
          </div>

          <div className="chips">
            <button
              type="button"
              className={`chip ${onlyNotSent ? 'selected' : ''}`}
              onClick={() => onToggleQueueFilter('onlyNotSent')}
            >
              Non envoyées
            </button>
            <button
              type="button"
              className={`chip ${onlyPriorityA ? 'selected' : ''}`}
              onClick={() => onToggleQueueFilter('onlyPriorityA')}
            >
              Priorité A
            </button>
            <button
              type="button"
              className={`chip ${onlyValidMx ? 'selected' : ''}`}
              onClick={() => onToggleQueueFilter('onlyValidMx')}
            >
              Exclure MX invalides
            </button>
          </div>
        </div>

        {(selectedSirens.size > 0 || pagination.total > queueItems.length) && (
          <div className="selection-banner">
            <span>
              {selectedSirens.size > 0
                ? `${selectedSirens.size} sélectionnée(s)`
                : `${pagination.total} entreprise(s) avec email dans la file`}
            </span>
            <div className="mini-actions">
              {pagination.total > queueItems.length && (
                <button type="button" className="link-btn" onClick={onSelectAllQueue}>
                  <CheckSquare size={12} className="queue-select-all-icon" />
                  Sélectionner toute la file ({pagination.total})
                </button>
              )}
              {selectedSirens.size > 0 && (
                <button type="button" className="link-btn" onClick={onClearSelection}>
                  Désélectionner
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {queueItems.length === 0 && !loadingQueue ? (
        <div className="empty-state">
          <Mail size={32} strokeWidth={1.5} />
          <h2>Aucune entreprise prête à contacter</h2>
          <p>Collectez et enrichissez d’abord des entreprises dans Collecte &amp; Base.</p>
        </div>
      ) : (
        <>
          <div
            tabIndex={0}
            role="region"
            aria-label="File d'envoi Mailer"
            className={`table-wrapper ${loadingQueue ? 'table-loading' : ''}`}
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th className="queue-check-col">
                    <input
                      type="checkbox"
                      aria-label="Sélectionner la page courante"
                      checked={allPageSelected}
                      onChange={(e) => onSelectMany(pageSirens, e.target.checked)}
                    />
                  </th>
                  <th>Prio</th>
                  <th>Entreprise</th>
                  <th>Email &amp; MX</th>
                  <th>Contact</th>
                  <th>Aperçu</th>
                </tr>
              </thead>
              <tbody>
                {queueItems.map((row) => {
                  const checked = selectedSirens.has(row.siren);
                  const isPreview = previewSiren === row.siren;
                  return (
                    <tr
                      key={row.siren}
                      className={`${checked ? 'row-selected' : ''} ${isPreview ? 'row-preview-active' : ''}`.trim()}
                    >
                      <td data-label="Sélection">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleSelect(row.siren)}
                        />
                      </td>
                      <td data-label="Priorité">
                        <span className={`badge ${getPriorityBadgeClass(row.priorite)}`}>
                          {row.priorite}
                        </span>
                      </td>
                      <td data-label="Entreprise">
                        <span className="cell-company-name">
                          {row.nom_marque || row.raison_sociale}
                        </span>
                        <span className="cell-sub">
                          {row.secteur} · {row.commune}
                        </span>
                      </td>
                      <td data-label="Email">
                        <div className="queue-email-cell">
                          <span className={`mx-dot ${getMxDotClass(row.mx_valid)}`} />
                          <span>{row.email}</span>
                        </div>
                        <div className="chips" style={{ marginTop: 3, gap: '0.25rem' }}>
                          {row.sent_count > 0 && (
                            <span className="badge badge-a queue-sent-badge">
                              <CheckCircle2 size={11} /> Envoyé ({row.sent_count})
                            </span>
                          )}
                          {(row.email_duplicate_count || 0) > 1 && (
                            <span
                              className="badge badge-b queue-sent-badge"
                              title={`Cet email apparaît sur ${row.email_duplicate_count} entreprises en base (dédupliqué automatiquement en campagne)`}
                            >
                              Doublon ({row.email_duplicate_count})
                            </span>
                          )}
                          {row.has_cover_letter && (
                            <span className="badge badge-sector queue-sent-badge">
                              <FileText size={10} /> Lettre PDF
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-label="Contact">
                        {row.contact_name || <span className="field-hint">Madame, Monsieur</span>}
                      </td>
                      <td data-label="Aperçu">
                        <button
                          type="button"
                          className="btn queue-preview-btn"
                          onClick={() => onSelectPreview(row)}
                        >
                          <Eye size={13} />
                          Voir
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PaginationBar
            pagination={pagination}
            loading={loadingQueue}
            itemLabel="entreprise(s) avec email"
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </>
      )}
    </section>
  );
}
