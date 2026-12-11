import { useMemo } from 'react';
import {
  Building2,
  CheckSquare,
  Download,
  Eye,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { COMPANY_STATUS_OPTIONS } from '../../../utils/scripts';
import type {
  Company,
  CompanySortKey,
  CompanyStats,
  CompanyStatus,
  JobLogEntry,
  JobProgress,
  PaginationMeta,
  SearchRun,
  SectorFacet,
  SortDirection,
} from '../../../utils/types';
import { AppSelect } from '../appSelect';
import { PaginationBar } from '../paginationBar';
import { CompanyRow } from './CompanyRow';
import './CompaniesPanel.scss';

interface CompaniesPanelProps {
  companies: Company[];
  pagination: PaginationMeta;
  stats: CompanyStats;
  sectors: SectorFacet[];
  runs: SearchRun[];
  activeRunId: number | null;
  searchInput: string;
  sectorFilter: string;
  statusFilter: string;
  priorityFilter: 'all' | 'A' | 'B' | 'C';
  onlyWithEmail: boolean;
  onlyJobEmail: boolean;
  onlyHiringTech: boolean;
  onlyUnenriched: boolean;
  sortKey: CompanySortKey;
  sortDir: SortDirection;
  loading: boolean;
  selectingAllFiltered: boolean;
  isRunning: boolean;
  isCancelling?: boolean;
  hasActiveFilters?: boolean;
  progress: JobProgress | null;
  logs: JobLogEntry[];
  selectedSirens: Set<string>;
  onSearchChange: (val: string) => void;
  onSelectRun: (runId: number | null) => void;
  onDeleteRun?: (runId: number) => void;
  onResetFilters?: () => void;
  onSectorChange: (val: string) => void;
  onStatusChange: (val: string) => void;
  onPriorityChange: (val: 'all' | 'A' | 'B' | 'C') => void;
  onToggleFilter: (flag: 'onlyWithEmail' | 'onlyJobEmail' | 'onlyHiringTech' | 'onlyUnenriched') => void;
  onSort: (key: CompanySortKey) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onToggleSelect: (siren: string) => void;
  onSelectMany: (sirens: string[], checked: boolean) => void;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onSaveCompanyField: (siren: string, patch: Partial<Company>) => void;
  onBulkStatus: (sirens: string[], status: CompanyStatus) => void;
  onVerifyMx: (sirens: string[]) => void;
  onOpenDrawer: (company: Company) => void;
  onOpenAddModal: () => void;
  onOpenImportCsv?: () => void;
  onCancel: () => void;
  onEnrichSelected: (sirens: string[]) => void;
  onPrepareAiSelected?: (sirens: string[]) => void;
  onReviewAiSelected?: (sirens: string[]) => void;
  onOpenInMailer: (sirens: string[]) => void;
  onDeleteSelected: (sirens: string[]) => void;
  onDownloadExport: (format: 'full-csv' | 'mailer-csv' | 'json') => void;
}

export function CompaniesPanel({
  companies,
  pagination,
  stats,
  sectors,
  runs,
  activeRunId,
  searchInput,
  sectorFilter,
  statusFilter,
  priorityFilter,
  onlyWithEmail,
  onlyJobEmail,
  onlyHiringTech,
  onlyUnenriched,
  sortKey,
  sortDir,
  loading,
  selectingAllFiltered,
  isRunning,
  isCancelling = false,
  hasActiveFilters = false,
  progress,
  logs,
  selectedSirens,
  onSearchChange,
  onSelectRun,
  onDeleteRun,
  onResetFilters,
  onSectorChange,
  onStatusChange,
  onPriorityChange,
  onToggleFilter,
  onSort,
  onPageChange,
  onPageSizeChange,
  onToggleSelect,
  onSelectMany,
  onSelectAllFiltered,
  onClearSelection,
  onSaveCompanyField,
  onBulkStatus,
  onVerifyMx,
  onOpenDrawer,
  onOpenAddModal,
  onOpenImportCsv,
  onCancel,
  onEnrichSelected,
  onPrepareAiSelected,
  onReviewAiSelected,
  onOpenInMailer,
  onDeleteSelected,
  onDownloadExport,
}: CompaniesPanelProps) {
  const pageSirens = useMemo(() => companies.map((c) => c.siren), [companies]);
  const allPageSelected = pageSirens.length > 0 && pageSirens.every((s) => selectedSirens.has(s));

  const progressRatio = useMemo(() => {
    if (!progress) return undefined;
    if (progress.phase === 'fetch' && progress.totalBatches) {
      return Math.min(100, Math.round(((progress.processedBatches || 0) / progress.totalBatches) * 100));
    }
    if (progress.phase === 'enrich' && progress.total) {
      return Math.min(100, Math.round(((progress.completed || 0) / progress.total) * 100));
    }
    return undefined;
  }, [progress]);

  const sortArrow = (key: CompanySortKey) => {
    if (sortKey !== key) return '';
    return sortDir === 'desc' ? '↓' : '↑';
  };

  return (
    <section className="results-col" aria-label="Base PostgreSQL des entreprises">
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">En base PostgreSQL</div>
          <div className="kpi-value">{stats.total.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Emails trouvés</div>
          <div className="kpi-value brand">{stats.emails.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Signal recrutement</div>
          <div className="kpi-value brand">{stats.hiringTech.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Jamais enrichies</div>
          <div className="kpi-value">{stats.unenriched.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Déjà contactées</div>
          <div className="kpi-value">{stats.sent.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Sélection active</div>
          <div className="kpi-value">{selectedSirens.size.toLocaleString('fr-FR')}</div>
        </div>
      </div>

      {isRunning && (
        <div className="panel progress-card" role="status" aria-live="polite">
          <div className="progress-head">
            <div>
              <strong>
                {progress?.phase === 'geo' && 'Résolution géographique…'}
                {progress?.phase === 'fetch' &&
                  `Collecte SIRENE (${progress.processedBatches || 0}/${progress.totalBatches || '?'} lots — ${progress.count || 0} entreprises)`}
                {progress?.phase === 'enrich' &&
                  `Enrichissement (${progress.completed || 0}/${progress.total || '?'} — ${progress.emailsFound || 0} emails, ${progress.hiringTechFound || 0} signaux recrutement)`}
                {progress?.phase === 'prepare-ai' &&
                  `Préparation IA par lot (${progress.done || 0}/${progress.total || '?'} — ${progress.message || ''})`}
                {!progress?.phase && 'Démarrage…'}
              </strong>
              {progress?.currentLabel && (
                <div className="field-hint">Zone en cours : {progress.currentLabel}</div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-danger"
              disabled={isCancelling}
              onClick={onCancel}
            >
              <Square size={14} aria-hidden="true" />
              {isCancelling ? 'Arrêt en cours…' : 'Stopper & garder'}
            </button>
          </div>
          <div className="progress-bar-wrap">
            <progress max={100} value={progressRatio} />
          </div>
          {logs.length > 0 && (
            <div className="log-tail">
              {logs.slice(-4).map((l, idx) => (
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
                placeholder="Rechercher entreprise, ville, email, NAF, dirigeant…"
                value={searchInput}
                onChange={(e) => onSearchChange(e.target.value)}
              />
            </div>

            {runs.length > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <AppSelect
                  ariaLabel="Filtrer par collecte"
                  size="sm"
                  minWidth={205}
                  value={activeRunId ? String(activeRunId) : ''}
                  onChange={(val) => onSelectRun(val ? Number(val) : null)}
                  options={[
                    { value: '', label: 'Toute la base PostgreSQL' },
                    ...runs.map((r) => ({
                      value: String(r.id),
                      label: `Run #${r.id} · ${r.code_postal} (${r.rayon_km}km · ${r.linked_companies} ent.)`,
                    })),
                  ]}
                />
                {activeRunId !== null && onDeleteRun && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={isRunning}
                    aria-label={`Supprimer le lot #${activeRunId}`}
                    title={`Supprimer le lot Run #${activeRunId}`}
                    onClick={() => onDeleteRun(activeRunId)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            <AppSelect
              ariaLabel="Filtrer par secteur"
              size="sm"
              minWidth={170}
              isSearchable
              value={sectorFilter}
              onChange={onSectorChange}
              options={[
                { value: 'all', label: `Tous secteurs (${stats.total})` },
                ...sectors.map((sec) => ({
                  value: sec.name,
                  label: `${sec.name} (${sec.count})`,
                })),
              ]}
            />

            <AppSelect
              ariaLabel="Filtrer par statut"
              size="sm"
              minWidth={140}
              value={statusFilter}
              onChange={onStatusChange}
              options={[
                { value: 'all', label: 'Tous statuts' },
                ...COMPANY_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
              ]}
            />

            <button type="button" className="btn" onClick={onOpenAddModal}>
              <Plus size={15} aria-hidden="true" />
              Ajouter
            </button>
            {onOpenImportCsv && (
              <button
                type="button"
                className="btn"
                onClick={onOpenImportCsv}
                title="Importer des entreprises depuis un fichier CSV"
              >
                <FileSpreadsheet size={15} aria-hidden="true" />
                CSV
              </button>
            )}
          </div>

          <div className="toolbar-row">
            <div className="chips">
              <button
                type="button"
                className={`chip ${onlyWithEmail ? 'selected' : ''}`}
                aria-pressed={onlyWithEmail}
                onClick={() => onToggleFilter('onlyWithEmail')}
              >
                Avec email
              </button>
              <button
                type="button"
                className={`chip ${onlyHiringTech ? 'selected' : ''}`}
                aria-pressed={onlyHiringTech}
                onClick={() => onToggleFilter('onlyHiringTech')}
              >
                Signal recrutement
              </button>
              <button
                type="button"
                className={`chip ${onlyJobEmail ? 'selected' : ''}`}
                aria-pressed={onlyJobEmail}
                onClick={() => onToggleFilter('onlyJobEmail')}
              >
                RH / Job
              </button>
              <button
                type="button"
                className={`chip ${onlyUnenriched ? 'selected' : ''}`}
                aria-pressed={onlyUnenriched}
                onClick={() => onToggleFilter('onlyUnenriched')}
              >
                Jamais enrichies
              </button>
              {(['all', 'A', 'B', 'C'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`chip ${priorityFilter === p ? 'selected' : ''}`}
                  aria-pressed={priorityFilter === p}
                  onClick={() => onPriorityChange(p)}
                >
                  {p === 'all' ? 'Prio: Toutes' : `Prio ${p}`}
                </button>
              ))}
              {hasActiveFilters && onResetFilters && (
                <button
                  type="button"
                  className="chip"
                  onClick={onResetFilters}
                  title="Réinitialiser tous les filtres actifs"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  Réinitialiser
                </button>
              )}
            </div>

            <div className="action-group">
              {selectedSirens.size > 0 && (
                <AppSelect
                  ariaLabel="Changer le statut en lot"
                  size="sm"
                  minWidth={155}
                  value=""
                  placeholder={`Statut (${selectedSirens.size})…`}
                  options={COMPANY_STATUS_OPTIONS}
                  onChange={(val) => onBulkStatus([...selectedSirens], val as CompanyStatus)}
                />
              )}

              <button
                type="button"
                className="btn"
                disabled={isRunning || selectedSirens.size === 0}
                onClick={() => onEnrichSelected([...selectedSirens])}
              >
                <Sparkles size={15} aria-hidden="true" />
                Enrichir ({selectedSirens.size})
              </button>

              {onPrepareAiSelected && (
                <button
                  type="button"
                  className="btn"
                  disabled={isRunning || selectedSirens.size === 0}
                  onClick={() => onPrepareAiSelected([...selectedSirens])}
                  title="Générer par lot les accroches {{icebreaker}} et lettres de motivation PDF avant envoi"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  Préparer IA
                </button>
              )}

              {onReviewAiSelected && (
                <button
                  type="button"
                  className="btn"
                  disabled={isRunning || selectedSirens.size === 0}
                  onClick={() => onReviewAiSelected([...selectedSirens])}
                  title="Relire / prévisualiser les accroches et lettres PDF (Précédent / Suivant)"
                >
                  <Eye size={14} aria-hidden="true" />
                  Relire IA
                </button>
              )}

              <button
                type="button"
                className="btn"
                disabled={isRunning || selectedSirens.size === 0}
                onClick={() => onVerifyMx([...selectedSirens])}
                title="Vérifie gratuitement les enregistrements DNS MX des emails sélectionnés"
              >
                <ShieldCheck size={15} aria-hidden="true" />
                Vérifier MX
              </button>

              <button
                type="button"
                className="btn btn-primary"
                disabled={isRunning || selectedSirens.size === 0}
                onClick={() => onOpenInMailer([...selectedSirens])}
              >
                <Send size={15} aria-hidden="true" />
                Mailer ({selectedSirens.size})
              </button>

              <button
                type="button"
                className="btn"
                disabled={isRunning || pagination.total === 0}
                onClick={() => onDownloadExport('full-csv')}
                title="Export CSV de la sélection (ou des résultats filtrés)"
              >
                <Download size={14} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="btn btn-danger"
                disabled={isRunning || selectedSirens.size === 0}
                onClick={() => onDeleteSelected([...selectedSirens])}
                title="Supprimer les entreprises sélectionnées de PostgreSQL"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          {(selectedSirens.size > 0 || pagination.total > companies.length) && (
            <div className="selection-banner">
              <span>
                {selectedSirens.size > 0 ? (
                  <>
                    <strong>{selectedSirens.size.toLocaleString('fr-FR')}</strong> entreprise(s)
                    sélectionnée(s)
                  </>
                ) : (
                  <>
                    Affichage paginé ({companies.length} sur{' '}
                    <strong>{pagination.total.toLocaleString('fr-FR')}</strong> filtrées)
                  </>
                )}
              </span>
              <div className="mini-actions">
                {pagination.total > companies.length && selectedSirens.size < pagination.total && (
                  <button
                    type="button"
                    className="link-btn"
                    disabled={selectingAllFiltered}
                    onClick={onSelectAllFiltered}
                  >
                    <CheckSquare size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                    {selectingAllFiltered
                      ? 'Sélection…'
                      : `Sélectionner les ${pagination.total.toLocaleString('fr-FR')} résultats filtrés`}
                  </button>
                )}
                {selectedSirens.size > 0 && (
                  <button type="button" className="link-btn" onClick={onClearSelection}>
                    Tout désélectionner
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {companies.length === 0 && !loading ? (
          <div className="empty-state">
            <Building2 size={36} strokeWidth={1.5} aria-hidden="true" />
            <h2>{stats.total === 0 ? 'Base PostgreSQL vide' : 'Aucun résultat pour ces filtres'}</h2>
            <p>
              {stats.total === 0
                ? 'Lancez une collecte SIRENE à gauche ou cliquez sur Ajouter pour saisir une entreprise.'
                : 'Essayez d’assouplir votre recherche ou vos filtres ci-dessus.'}
            </p>
            {hasActiveFilters && onResetFilters && (
              <button
                type="button"
                className="btn"
                style={{ marginTop: '0.65rem' }}
                onClick={onResetFilters}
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
              aria-labelledby="companies-table-caption"
              className={`table-wrapper ${loading ? 'table-loading' : ''}`}
            >
              <table className="data-table">
                <caption id="companies-table-caption" className="sr-only">
                  Entreprises en base PostgreSQL avec pagination serveur
                </caption>
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>
                      <input
                        type="checkbox"
                        aria-label="Sélectionner toute la page courante"
                        checked={allPageSelected}
                        onChange={(e) => onSelectMany(pageSirens, e.target.checked)}
                      />
                    </th>
                    <th className="sortable" onClick={() => onSort('score')}>
                      Prio {sortArrow('score')}
                    </th>
                    <th className="sortable" onClick={() => onSort('status')}>
                      Statut {sortArrow('status')}
                    </th>
                    <th className="sortable" onClick={() => onSort('nom_marque')}>
                      Entreprise {sortArrow('nom_marque')}
                    </th>
                    <th className="sortable" onClick={() => onSort('email')}>
                      Email &amp; Contact {sortArrow('email')}
                    </th>
                    <th>Secteur &amp; Activité</th>
                    <th>Taille</th>
                    <th className="sortable" onClick={() => onSort('distance_km')}>
                      Ville / Dist. {sortArrow('distance_km')}
                    </th>
                    <th>Liens</th>
                    <th style={{ width: 42 }}>Fiche</th>
                  </tr>
                </thead>
                <tbody>
                  {companies.map((row) => (
                    <CompanyRow
                      key={row.siren}
                      row={row}
                      checked={selectedSirens.has(row.siren)}
                      onToggleSelect={onToggleSelect}
                      onSaveField={onSaveCompanyField}
                      onOpenDrawer={onOpenDrawer}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <PaginationBar
              pagination={pagination}
              loading={loading}
              itemLabel="entreprise(s)"
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
            />
          </>
        )}
      </div>
    </section>
  );
}
