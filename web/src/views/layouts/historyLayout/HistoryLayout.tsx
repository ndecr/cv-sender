import { Eye, History, Inbox, RefreshCw, Reply, RotateCcw, Search, Square, Trash2 } from 'lucide-react';
import { useHistory } from '../../../hooks';
import { FOLLOWUP_STATUS_OPTIONS, formatDateTimeFr } from '../../../utils/scripts';
import type { CompanyStatus } from '../../../utils/types';
import { AppSelect, PaginationBar, SentEmailDetailModal } from '../../components';
import './HistoryLayout.scss';

export function HistoryLayout() {
  const h = useHistory();

  return (
    <section className="results-col" aria-label="Historique PostgreSQL des candidatures envoyées">
      <div className="kpi-grid history-kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Total tentatives</div>
          <div className="kpi-value">{h.stats.total.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Envoyés avec succès</div>
          <div className="kpi-value brand">{h.stats.sent.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">À relancer (≥ 7j)</div>
          <div className="kpi-value brand">{h.stats.followupReadyCount.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Échecs SMTP</div>
          <div className="kpi-value">{h.stats.failed.toLocaleString('fr-FR')}</div>
        </div>
      </div>

      {h.isCampaignRunning && (
        <div className="panel progress-card" role="status" aria-live="polite">
          <div className="progress-head">
            <strong>
              Relance en cours : {h.campaignProgress?.processed || 0}/
              {h.campaignProgress?.total || '?'} ({h.campaignProgress?.sent || 0} OK,{' '}
              {h.campaignProgress?.failed || 0} échecs)
            </strong>
            <button
              type="button"
              className="btn btn-danger"
              disabled={h.isCancelling}
              onClick={() => void h.handleCancelCampaign()}
            >
              <Square size={14} aria-hidden="true" />
              {h.isCancelling ? 'Arrêt en cours…' : 'Stopper la relance'}
            </button>
          </div>
          <div className="progress-bar-wrap">
            <progress
              max={100}
              value={
                h.campaignProgress?.total
                  ? Math.round(
                      ((h.campaignProgress.processed || 0) / h.campaignProgress.total) * 100
                    )
                  : undefined
              }
            />
          </div>
          {h.campaignLogs.length > 0 && (
            <div className="log-tail">
              {h.campaignLogs.slice(-4).map((l, idx) => (
                <div key={`${l.ts}-${idx}`}>{l.msg}</div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="panel">
        <div className="toolbar">
          <div className="toolbar-row">
            <div className="search-box">
              <Search size={15} aria-hidden="true" />
              <input
                className="input input-sm"
                type="search"
                placeholder="Filtrer par entreprise, email, objet…"
                value={h.searchInput}
                onChange={(e) => h.handleSetSearch(e.target.value)}
              />
            </div>

            <div className="chips">
              <button
                type="button"
                className={`chip ${h.statusFilter === 'all' ? 'selected' : ''}`}
                onClick={() => h.handleSetStatusFilter('all')}
              >
                Tous
              </button>
              <button
                type="button"
                className={`chip ${h.statusFilter === 'followup_ready' ? 'selected' : ''}`}
                onClick={() => h.handleSetStatusFilter('followup_ready')}
              >
                À relancer J+7 ({h.stats.followupStep1Count ?? h.stats.followupReadyCount})
              </button>
              <button
                type="button"
                className={`chip ${h.statusFilter === 'followup_step2' ? 'selected' : ''}`}
                onClick={() => h.handleSetStatusFilter('followup_step2')}
              >
                Dernière relance J+14 ({h.stats.followupStep2Count ?? 0})
              </button>
              <button
                type="button"
                className={`chip ${h.statusFilter === 'sent' ? 'selected' : ''}`}
                onClick={() => h.handleSetStatusFilter('sent')}
              >
                Envoyés
              </button>
              <button
                type="button"
                className={`chip ${h.statusFilter === 'failed' ? 'selected' : ''}`}
                onClick={() => h.handleSetStatusFilter('failed')}
              >
                Échecs
              </button>
            </div>

            <div className="action-group">
              {h.stats.failed > 0 && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={h.isCampaignRunning}
                  onClick={() => void h.handlePurgeFailedLogs()}
                  title="Supprimer toutes les entrées en échec SMTP"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Purger échecs ({h.stats.failed})
                </button>
              )}

              {h.followupStep1Sirens.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={h.isCampaignRunning}
                  onClick={() =>
                    void h.handleSendFollowup(
                      h.followupStep1Sirens,
                      'Envoyer les relances #1 (J+7)',
                      `Envoyer la 1re relance (J+7) à ${h.followupStep1Sirens.length} entreprise(s) sans réponse depuis ≥ 7 jours ?`,
                      `Relancer J+7 (${h.followupStep1Sirens.length})`
                    )
                  }
                >
                  <Reply size={14} />
                  Relancer J+7 ({h.followupStep1Sirens.length})
                </button>
              )}

              {h.followupStep2Sirens.length > 0 && (
                <button
                  type="button"
                  className="btn"
                  disabled={h.isCampaignRunning}
                  onClick={() =>
                    void h.handleSendFollowup(
                      h.followupStep2Sirens,
                      'Envoyer la dernière relance #2 (J+14)',
                      `Envoyer une dernière relance douce (J+14) à ${h.followupStep2Sirens.length} entreprise(s) toujours sans réponse 7j après la 1re relance ?`,
                      `Relancer J+14 (${h.followupStep2Sirens.length})`
                    )
                  }
                >
                  <Reply size={14} />
                  Dernière relance J+14 ({h.followupStep2Sirens.length})
                </button>
              )}

              <button
                type="button"
                className="btn"
                disabled={h.syncingImap}
                onClick={() => void h.handleSyncImap()}
                title={
                  h.imapConfigured
                    ? 'Lit votre boîte IMAP (30j) pour détecter les réponses et bounces'
                    : 'Configurez IMAP_HOST dans Configuration pour activer la détection automatique'
                }
              >
                <Inbox size={14} aria-hidden="true" />
                {h.syncingImap ? 'Sync IMAP…' : 'Sync réponses (IMAP)'}
              </button>

              <button type="button" className="btn" onClick={h.handleRefresh}>
                <RefreshCw size={14} aria-hidden="true" />
                Actualiser
              </button>
            </div>
          </div>
        </div>

        {h.logs.length === 0 && !h.loading ? (
          <div className="empty-state">
            <History size={34} strokeWidth={1.5} aria-hidden="true" />
            <h2>Aucun envoi correspondant</h2>
            <p>
              Tous les emails envoyés depuis l’onglet <strong>Mailer</strong> sont historisés ici
              dans PostgreSQL (table <code>email_logs</code>) avec suivi des relances à J+7.
            </p>
            {h.hasActiveFilters && (
              <button
                type="button"
                className="btn"
                style={{ marginTop: '0.65rem' }}
                onClick={h.handleResetFilters}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Réinitialiser les filtres
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-label="Tableau de l'historique d'envois"
              className={`table-wrapper ${h.loading ? 'table-loading' : ''}`}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Résultat</th>
                    <th>Entreprise</th>
                    <th>Destinataire</th>
                    <th>Objet &amp; Template</th>
                    <th>Suivi &amp; Relance</th>
                  </tr>
                </thead>
                <tbody>
                  {h.logs.map((entry) => {
                    const canFollowup =
                      entry.status === 'sent' &&
                      Boolean(entry.company_siren) &&
                      entry.company_status === 'sent';

                    return (
                      <tr key={entry.id}>
                        <td data-label="Date" style={{ whiteSpace: 'nowrap' }}>
                          <div>{formatDateTimeFr(entry.sent_at)}</div>
                          {typeof entry.days_since === 'number' && (
                            <span className="cell-sub">
                              il y a {Math.floor(entry.days_since)} j
                            </span>
                          )}
                        </td>
                        <td data-label="Résultat">
                          <div className="chips" style={{ gap: '0.25rem' }}>
                            {entry.status === 'sent' ? (
                              <span className="badge badge-a">Envoyé</span>
                            ) : (
                              <span
                                className="badge badge-danger"
                                title={entry.error_message || ''}
                              >
                                Échec
                              </span>
                            )}
                            {entry.is_followup && (
                              <span className="badge badge-b">
                                Relance #{entry.followup_step || 1}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Entreprise">
                          <span className="cell-company-name">{entry.company_name}</span>
                          {entry.company_commune && (
                            <span className="cell-sub">{entry.company_commune}</span>
                          )}
                        </td>
                        <td data-label="Destinataire">{entry.recipient_email}</td>
                        <td data-label="Objet">
                          <button
                            type="button"
                            className="link-btn"
                            style={{ textAlign: 'left', fontWeight: 500 }}
                            onClick={() => void h.handleOpenLogDetail(entry.id)}
                            title="Consulter l’email complet et les pièces jointes archivées"
                          >
                            {entry.subject}
                          </button>
                          <span className="cell-sub">
                            {entry.template_name ? `Template : ${entry.template_name}` : ''}
                            {Array.isArray(entry.attachments_json) &&
                            entry.attachments_json.length > 0
                              ? ` · PJ : ${entry.attachments_json.join(', ')}`
                              : ''}
                          </span>
                          {entry.error_message && (
                            <span className="cell-sub" style={{ color: 'var(--danger)' }}>
                              {entry.error_message}
                            </span>
                          )}
                        </td>
                        <td data-label="Suivi">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            {entry.company_siren ? (
                              <AppSelect<CompanyStatus>
                                ariaLabel={`Suivi candidature ${entry.company_name}`}
                                variant="status"
                                statusTone={entry.company_status || 'sent'}
                                minWidth={122}
                                value={entry.company_status || 'sent'}
                                options={FOLLOWUP_STATUS_OPTIONS}
                                onChange={(val) =>
                                  void h.handleUpdateCompanyStatus(entry.company_siren!, val)
                                }
                              />
                            ) : (
                              <span className="field-hint">—</span>
                            )}
                            {canFollowup && (
                              <button
                                type="button"
                                className="btn"
                                style={{
                                  minHeight: 28,
                                  padding: '0.2rem 0.55rem',
                                  fontSize: '0.74rem',
                                }}
                                disabled={h.isCampaignRunning}
                                title="Envoyer une relance (dans le même fil si supporté)"
                                onClick={() =>
                                  void h.handleSendFollowup(
                                    [entry.company_siren!],
                                    'Envoyer une relance',
                                    `Envoyer une relance à ${entry.company_name} (${entry.recipient_email}) ?`,
                                    'Relancer'
                                  )
                                }
                              >
                                <Reply size={12} />
                                Relancer
                              </button>
                            )}
                            <button
                              type="button"
                              className="link-btn"
                              aria-label={`Consulter l'archive ${entry.company_name}`}
                              title="Consulter l’email et les documents envoyés (archive locale)"
                              onClick={() => void h.handleOpenLogDetail(entry.id)}
                            >
                              <Eye size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="link-btn"
                              style={{ color: 'var(--danger)' }}
                              aria-label={`Supprimer le log ${entry.company_name}`}
                              title="Supprimer cette entrée de l’historique"
                              onClick={() =>
                                void h.handleDeleteLog(
                                  entry.id,
                                  `${entry.company_name} (${entry.recipient_email})`
                                )
                              }
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar
              pagination={h.pagination}
              loading={h.loading}
              itemLabel="envoi(s)"
              onPageChange={h.setPage}
              onPageSizeChange={h.handlePageSizeChange}
            />
          </>
        )}
      </div>

      <SentEmailDetailModal
        open={h.detailOpen}
        loading={h.loadingDetail}
        log={h.detailLog}
        archivedAttachments={h.detailAttachments}
        onClose={h.handleCloseLogDetail}
      />
    </section>
  );
}
