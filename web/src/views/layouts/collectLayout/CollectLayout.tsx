import { useEffect } from 'react';
import { useBatchAiReview, useCompanies } from '../../../hooks';
import {
  AddCompanyModal,
  BatchAiReviewModal,
  CompaniesPanel,
  CompanyDrawer,
  EnrichModal,
  ImportCsvModal,
  SettingsPanel,
} from '../../components';
import './CollectLayout.scss';

export function CollectLayout() {
  const state = useCompanies();
  const aiReview = useBatchAiReview();

  useEffect(() => {
    if (state.lastBatchAiSirens.length > 0) {
      void aiReview.openReviewForSirens(state.lastBatchAiSirens);
      state.clearBatchAiSirens();
    }
  }, [state.lastBatchAiSirens, state.clearBatchAiSirens, aiReview.openReviewForSirens]);

  return (
    <>
      <div className="workspace">
        {state.config ? (
          <SettingsPanel
            config={state.config}
            settings={state.settings}
            isRunning={state.isRunning}
            onChange={state.setSettings}
            onApplyPreset={state.handleApplyPreset}
            onStart={state.handleStartCollect}
            onStartFranceTravail={state.handleStartFranceTravail}
            onStartBodacc={state.handleStartBodacc}
            onStartLba={state.handleStartLba}
            onStartLaBonneBoite={state.handleStartLaBonneBoite}
            onStartBoamp={state.handleStartBoamp}
          />
        ) : (
          <div className="panel settings-panel" style={{ padding: '1.25rem' }}>
            Chargement…
          </div>
        )}

        <CompaniesPanel
          companies={state.companies}
          pagination={state.pagination}
          stats={state.stats}
          sectors={state.sectors}
          runs={state.config?.runs || []}
          activeRunId={state.activeRunId}
          searchInput={state.searchInput}
          sectorFilter={state.sectorFilter}
          statusFilter={state.statusFilter}
          priorityFilter={state.priorityFilter}
          onlyWithEmail={state.onlyWithEmail}
          onlyJobEmail={state.onlyJobEmail}
          onlyHiringTech={state.onlyHiringTech}
          onlyUnenriched={state.onlyUnenriched}
          sortKey={state.sortKey}
          sortDir={state.sortDir}
          loading={state.loading}
          selectingAllFiltered={state.selectingAllFiltered}
          isRunning={state.isRunning}
          isCancelling={state.isCancelling}
          hasActiveFilters={state.hasActiveFilters}
          progress={state.progress}
          logs={state.logs}
          selectedSirens={state.selectedSirens}
          onSearchChange={state.handleSetSearchInput}
          onSelectRun={state.handleSelectRun}
          onDeleteRun={(runId) => void state.handleDeleteActiveRun(runId)}
          onResetFilters={state.handleResetFilters}
          onSectorChange={state.handleSetSectorFilter}
          onStatusChange={state.handleSetStatusFilter}
          onPriorityChange={state.handleSetPriorityFilter}
          onToggleFilter={state.toggleFilterFlag}
          onSort={state.handleSort}
          onPageChange={state.setPage}
          onPageSizeChange={state.handlePageSizeChange}
          onToggleSelect={state.toggleSelect}
          onSelectMany={state.selectMany}
          onSelectAllFiltered={state.handleSelectAllFiltered}
          onClearSelection={state.clearSelection}
          onSaveCompanyField={state.handleSaveCompanyField}
          onBulkStatus={state.handleBulkStatus}
          onVerifyMx={state.handleVerifyMx}
          onOpenDrawer={state.setDrawerCompany}
          onOpenAddModal={() => state.setAddModalOpen(true)}
          onOpenImportCsv={() => state.setImportCsvOpen(true)}
          onCancel={state.handleCancelJob}
          onEnrichSelected={state.setEnrichModalSirens}
          onPrepareAiSelected={state.handleStartBatchAi}
          onReviewAiSelected={(sirens) => void aiReview.openReviewForSirens(sirens)}
          onOpenInMailer={state.handleOpenInMailer}
          onDeleteSelected={state.handleDeleteSelected}
          onDownloadExport={state.handleDownloadExport}
        />
      </div>

      <CompanyDrawer
        company={state.drawerCompany}
        onClose={() => state.setDrawerCompany(null)}
        onSave={state.handleSaveCompanyField}
        onOpenInMailer={(siren) => state.handleOpenInMailer([siren])}
        onBlacklistCompany={(company) => void state.handleBlacklistCompany(company)}
      />

      <AddCompanyModal
        open={state.addModalOpen}
        categories={state.config?.categories || []}
        defaultPoste={state.profile?.defaultPoste || 'Développeur Full-Stack'}
        onClose={() => state.setAddModalOpen(false)}
        onSubmit={state.handleCreateManualCompany}
      />

      <ImportCsvModal
        open={state.importCsvOpen}
        defaultPoste={state.profile?.defaultPoste || 'Développeur Full-Stack'}
        onClose={() => state.setImportCsvOpen(false)}
        onImport={state.handleImportCsv}
      />

      <BatchAiReviewModal
        open={aiReview.open}
        loading={aiReview.loading}
        saving={aiReview.saving}
        items={aiReview.items}
        onClose={aiReview.closeReview}
        onSaveItem={aiReview.saveReviewItem}
        getPdfUrl={aiReview.getPdfUrl}
      />

      {state.config && (
        <EnrichModal
          open={Boolean(state.enrichModalSirens && state.enrichModalSirens.length > 0)}
          totalSelected={state.enrichModalSirens?.length || 0}
          selectedCompaniesOnPage={state.selectedCompaniesOnPage}
          config={state.config}
          defaultSettings={state.settings}
          onClose={() => state.setEnrichModalSirens(null)}
          onConfirm={state.handleConfirmEnrich}
        />
      )}
    </>
  );
}
