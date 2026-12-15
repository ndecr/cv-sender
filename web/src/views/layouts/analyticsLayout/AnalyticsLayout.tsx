import { useState } from 'react';
import { BarChart3, Briefcase, Calendar, FileText, Kanban, RefreshCw } from 'lucide-react';
import { useAnalytics, useCompanyCrm, useUi } from '../../../hooks';
import { COMPANY_STATUS_OPTIONS, formatDateTimeFr, getPriorityBadgeClass } from '../../../utils/scripts';
import type { CompanyStatus, KanbanCard } from '../../../utils/types';
import { AppSelect, InterviewBriefModal } from '../../components';
import './AnalyticsLayout.scss';

const KANBAN_COLUMNS: Array<{
  key: 'to_contact' | 'sent' | 'replied' | 'interview';
  label: string;
}> = [
  { key: 'to_contact', label: 'À contacter' },
  { key: 'sent', label: 'Envoyé' },
  { key: 'replied', label: 'Répondu' },
  { key: 'interview', label: 'Entretien' },
];

function pct(part: number, total: number): string {
  if (total <= 0) return '0 %';
  return `${Math.round((part / total) * 100)} %`;
}

export function AnalyticsLayout() {
  const { data, loading, handleRefresh, handleMoveCard } = useAnalytics();
  const { notify } = useUi();
  const [briefSiren, setBriefSiren] = useState<string | null>(null);
  const crm = useCompanyCrm(null);

  const handleOpenBrief = (siren: string) => {
    setBriefSiren(siren);
    void crm.loadBrief(siren);
  };

  const handleCopyBrief = (text: string) => {
    void navigator.clipboard.writeText(text);
    notify('success', 'Fiche d’entretien copiée dans le presse-papiers.');
  };

  if (!data) {
    return (
      <div className="panel" style={{ padding: '1.5rem', color: 'var(--text-muted)' }}>
        {loading ? 'Chargement des statistiques…' : 'Aucune donnée analytique disponible.'}
      </div>
    );
  }

  const { funnel } = data;
  const positiveCount = funnel.replied + funnel.interview;

  return (
    <section className="analytics-stack" aria-label="Tableau de bord Suivi & Statistiques">
      {/* 1. Entonnoir KPI */}
      <div className="analytics-header">
        <div>
          <h2 className="analytics-main-title">
            <BarChart3 size={17} />
            Entonnoir de conversion &amp; Pipeline Kanban
          </h2>
          <span className="field-hint">
            Taux emails : {pct(funnel.withEmail, funnel.total)} · Taux réponses/entretiens :{' '}
            {pct(positiveCount, funnel.contacted)} · {funnel.coverLettersCount} lettre(s) PDF ·{' '}
            {funnel.blacklistCount} blacklistée(s)
          </span>
        </div>
        <button type="button" className="btn" disabled={loading} onClick={handleRefresh}>
          <RefreshCw size={14} />
          Actualiser
        </button>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Collectées</div>
          <div className="kpi-value">{funnel.total.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Avec email</div>
          <div className="kpi-value brand">{funnel.withEmail.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Contactées</div>
          <div className="kpi-value">{funnel.contacted.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Réponses</div>
          <div className="kpi-value brand">{funnel.replied.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Entretiens</div>
          <div className="kpi-value brand">{funnel.interview.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Lettres PDF IA</div>
          <div className="kpi-value">{funnel.coverLettersCount.toLocaleString('fr-FR')}</div>
        </div>
      </div>

      {/* 2. Kanban interactif */}
      <section className="panel">
        <div className="settings-section">
          <h3 className="section-title">
            <span>
              <Kanban size={14} className="analytics-title-icon" />
              Pipeline candidatures (Kanban)
            </span>
          </h3>

          <div className="kanban-grid">
            {KANBAN_COLUMNS.map((col) => {
              const cards: KanbanCard[] = data.kanban[col.key] || [];
              return (
                <div key={col.key} className="kanban-col">
                  <div className="kanban-col-head">
                    <strong>{col.label}</strong>
                    <span className="badge badge-c">{cards.length}</span>
                  </div>
                  <div className="kanban-cards">
                    {cards.length === 0 ? (
                      <div className="field-hint kanban-empty">Aucune entreprise</div>
                    ) : (
                      cards.map((card) => (
                        <div key={card.siren} className="kanban-card">
                          <div className="kanban-card-top">
                            <span className={`badge ${getPriorityBadgeClass(card.priorite)}`}>
                              {card.priorite} · {card.score}
                            </span>
                            {card.has_cover_letter && (
                              <span className="badge badge-sector" title="Lettre de motivation PDF prête">
                                <FileText size={10} /> PDF
                              </span>
                            )}
                          </div>
                          <div className="kanban-card-name">{card.nom_marque}</div>
                          <div className="field-hint">
                            {card.secteur} · {card.commune}
                          </div>
                          {card.email && <div className="field-hint kanban-card-email">{card.email}</div>}
                          {card.next_followup_at && (
                            <div className="field-hint kanban-card-date">
                              <Calendar size={11} /> {formatDateTimeFr(card.next_followup_at)}
                            </div>
                          )}
                          <div className="kanban-card-actions">
                            <button
                              type="button"
                              className="btn btn-xs"
                              onClick={() => handleOpenBrief(card.siren)}
                              title="Ouvrir ou générer le brief d’entretien IA"
                            >
                              <Briefcase size={11} />
                              {card.has_interview_brief ? 'Brief IA ✓' : 'Brief IA'}
                            </button>
                            <a
                              className="btn btn-xs"
                              href={crm.getCalendarIcsUrl(card.siren, card.next_followup_at || undefined)}
                              title="Télécharger l’événement calendrier (.ics)"
                            >
                              <Calendar size={11} />
                              .ics
                            </a>
                          </div>
                          <div className="kanban-card-footer">
                            <AppSelect<CompanyStatus>
                              ariaLabel={`Déplacer ${card.nom_marque}`}
                              variant="status"
                              statusTone={card.status}
                              minWidth={118}
                              value={card.status}
                              options={COMPANY_STATUS_OPTIONS}
                              onChange={(val) => void handleMoveCard(card.siren, val)}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Tableaux Analytics par secteur, template & source */}
      <div className="analytics-tables-grid">
        <section className="panel">
          <div className="settings-section">
            <h3 className="section-title">
              <span>Performance par secteur</span>
            </h3>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Secteur</th>
                    <th>Base</th>
                    <th>Emails</th>
                    <th>Contactées</th>
                    <th>Conv.</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bySector.map((row) => (
                    <tr key={row.secteur}>
                      <td data-label="Secteur">{row.secteur}</td>
                      <td data-label="Base">{row.total}</td>
                      <td data-label="Emails">{row.withEmail}</td>
                      <td data-label="Contactées">{row.contacted}</td>
                      <td data-label="Conversion">
                        <strong>{pct(row.positive, row.contacted)}</strong> ({row.positive})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <div className="analytics-side-stack">
          <section className="panel">
            <div className="settings-section">
              <h3 className="section-title">
                <span>Performance par template</span>
              </h3>
              {data.byTemplate.length === 0 ? (
                <div className="field-hint">Aucun envoi enregistré pour le moment.</div>
              ) : (
                <div className="table-wrapper">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Template</th>
                        <th>Envoyés</th>
                        <th>Échecs</th>
                        <th>Réponses</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byTemplate.map((row) => (
                        <tr key={row.templateName}>
                          <td data-label="Template">{row.templateName}</td>
                          <td data-label="Envoyés">{row.sent}</td>
                          <td data-label="Échecs">{row.failed}</td>
                          <td data-label="Réponses">
                            <strong>{pct(row.positive, row.sent)}</strong> ({row.positive})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="settings-section">
              <h3 className="section-title">
                <span>Sources d’emails trouvées</span>
              </h3>
              {data.bySource.length === 0 ? (
                <div className="field-hint">Aucune source d’enrichissement enregistrée.</div>
              ) : (
                <div className="chips">
                  {data.bySource.map((s) => (
                    <span key={s.source} className="badge badge-sector">
                      {s.source} : {s.count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <InterviewBriefModal
        open={Boolean(briefSiren)}
        companyName={crm.briefCompanyName}
        brief={crm.brief}
        loading={crm.loadingBrief}
        generating={crm.generatingBrief}
        onClose={() => setBriefSiren(null)}
        onGenerate={() => {
          if (briefSiren) void crm.generateBrief(briefSiren);
        }}
        onCopy={handleCopyBrief}
      />
    </section>
  );
}
