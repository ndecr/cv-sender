import { useCallback, useEffect, useMemo, useState } from 'react';
import { companyService } from '../API/services';
import type {
  CompaniesQueryParams,
  Company,
  CompanySortKey,
  CompanyStats,
  CompanyStatus,
  CreateManualCompanyPayload,
  EnrichRunOptions,
  PaginationMeta,
  SearchSettings,
  SectorFacet,
  SortDirection,
  TargetingPreset,
} from '../utils/types';
import { useConfig } from './useConfig';
import { useDebounce } from './useDebounce';
import { useJobs } from './useJobs';
import { useSelection } from './useSelection';
import { useUi } from './useUi';

const EMPTY_STATS: CompanyStats = {
  total: 0,
  emails: 0,
  jobEmails: 0,
  phones: 0,
  websites: 0,
  jobPages: 0,
  hiringTech: 0,
  priorityA: 0,
  priorityB: 0,
  sent: 0,
  toContact: 0,
  unenriched: 0,
};

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  pageSize: 25,
  total: 0,
  totalPages: 1,
};

const DEFAULT_SETTINGS: SearchSettings = {
  codePostal: '',
  radiusKm: 30,
  poste: '',
  preset: 'pme-tous-secteurs',
  categories: [],
  customNaf: '',
  section: '',
  effectifs: ['11', '12', '21', '22', '31'],
  categoriesEntreprise: [],
  siegeOnly: false,
  excludeAdmin: true,
  excludeAssociations: true,
  excludeNoise: true,
  excludeOptout: false,
  limit: 0,
  enrich: false,
  enrichLimit: 0,
  skipAlreadyEnriched: true,
  jobMode: true,
  useOsm: true,
  useDomainGuess: true,
  useSerper: true,
  useHunter: true,
  useLlm: true,
  useHeadlessBrowser: true,
  concurrency: 5,
};

export function useCompanies() {
  const { notify, askConfirm, setActiveTab } = useUi();
  const { config, profile, refreshConfig } = useConfig();
  const {
    activeJobType,
    isCancelling,
    progress,
    logs,
    completedJobsVersion,
    lastBatchAiSirens,
    clearBatchAiSirens,
    startCollect,
    startFranceTravail,
    startBodacc,
    startLba,
    startLaBonneBoite,
    startBoamp,
    startBatchAi,
    startEnrich,
    cancelActiveJob,
  } = useJobs();
  const { selectedSirens, toggleSelect, selectMany, replaceSelection, removeFromSelection, clearSelection } =
    useSelection();

  const [settings, setSettings] = useState<SearchSettings>(DEFAULT_SETTINGS);
  const [defaultsApplied, setDefaultsApplied] = useState(false);

  useEffect(() => {
    if (!config?.defaults || defaultsApplied) return;
    setDefaultsApplied(true);
    setSettings((prev) => ({
      ...prev,
      codePostal: prev.codePostal || config.defaults?.postalCode || '',
      radiusKm: config.defaults?.radiusKm || prev.radiusKm,
    }));
  }, [config?.defaults, defaultsApplied]);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);

  const [sectorFilter, setSectorFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'A' | 'B' | 'C'>('all');
  const [onlyWithEmail, setOnlyWithEmail] = useState(false);
  const [onlyJobEmail, setOnlyJobEmail] = useState(false);
  const [onlyHiringTech, setOnlyHiringTech] = useState(false);
  const [onlyUnenriched, setOnlyUnenriched] = useState(false);
  const [sortKey, setSortKey] = useState<CompanySortKey>('score');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [stats, setStats] = useState<CompanyStats>(EMPTY_STATS);
  const [sectors, setSectors] = useState<SectorFacet[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectingAllFiltered, setSelectingAllFiltered] = useState(false);

  const [drawerCompany, setDrawerCompany] = useState<Company | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [importCsvOpen, setImportCsvOpen] = useState(false);
  const [enrichModalSirens, setEnrichModalSirens] = useState<string[] | null>(null);

  const queryParams = useMemo<CompaniesQueryParams>(
    () => ({
      page,
      pageSize,
      runId: activeRunId,
      search: debouncedSearch,
      sector: sectorFilter,
      status: statusFilter,
      priority: priorityFilter,
      onlyWithEmail,
      onlyJobEmail,
      onlyHiringTech,
      onlyUnenriched,
      sortKey,
      sortDir,
    }),
    [
      page,
      pageSize,
      activeRunId,
      debouncedSearch,
      sectorFilter,
      statusFilter,
      priorityFilter,
      onlyWithEmail,
      onlyJobEmail,
      onlyHiringTech,
      onlyUnenriched,
      sortKey,
      sortDir,
    ]
  );

  const fetchCurrentPage = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const res = await companyService.getPaginated(queryParams, signal);
        setCompanies(res.items);
        setPagination(res.pagination);
        if (res.pagination.page !== page) {
          setPage(res.pagination.page);
        }
        setStats(res.stats);
        setSectors(res.facets.sectors);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        notify('error', err instanceof Error ? err.message : 'Erreur chargement base PostgreSQL.');
      } finally {
        setLoading(false);
      }
    },
    [queryParams, page, notify]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchCurrentPage(controller.signal);
    return () => controller.abort();
  }, [fetchCurrentPage, completedJobsVersion]);

  // Si le lot actif a été supprimé (ex: depuis Config), revenir sur toute la base
  useEffect(() => {
    if (activeRunId === null || !config?.runs) return;
    if (!config.runs.some((r) => r.id === activeRunId)) {
      setActiveRunId(null);
      setPage(1);
    }
  }, [activeRunId, config?.runs]);

  // Remettre à la page 1 dès qu'un filtre change
  const resetPage = useCallback(() => setPage(1), []);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      activeRunId !== null ||
      sectorFilter !== 'all' ||
      statusFilter !== 'all' ||
      priorityFilter !== 'all' ||
      onlyWithEmail ||
      onlyJobEmail ||
      onlyHiringTech ||
      onlyUnenriched
  );

  const handleResetFilters = useCallback(() => {
    setSearchInput('');
    setActiveRunId(null);
    setSectorFilter('all');
    setStatusFilter('all');
    setPriorityFilter('all');
    setOnlyWithEmail(false);
    setOnlyJobEmail(false);
    setOnlyHiringTech(false);
    setOnlyUnenriched(false);
    setPage(1);
  }, []);

  const handleSetSearchInput = useCallback(
    (value: string) => {
      setSearchInput(value);
      resetPage();
    },
    [resetPage]
  );

  const handleSelectRun = useCallback(
    (runId: number | null) => {
      setActiveRunId(runId);
      resetPage();
    },
    [resetPage]
  );

  const handleSetSectorFilter = useCallback(
    (value: string) => {
      setSectorFilter(value);
      resetPage();
    },
    [resetPage]
  );

  const handleSetStatusFilter = useCallback(
    (value: string) => {
      setStatusFilter(value);
      resetPage();
    },
    [resetPage]
  );

  const handleSetPriorityFilter = useCallback(
    (value: 'all' | 'A' | 'B' | 'C') => {
      setPriorityFilter(value);
      resetPage();
    },
    [resetPage]
  );

  const toggleFilterFlag = useCallback(
    (flag: 'onlyWithEmail' | 'onlyJobEmail' | 'onlyHiringTech' | 'onlyUnenriched') => {
      if (flag === 'onlyWithEmail') setOnlyWithEmail((v) => !v);
      else if (flag === 'onlyJobEmail') setOnlyJobEmail((v) => !v);
      else if (flag === 'onlyHiringTech') setOnlyHiringTech((v) => !v);
      else if (flag === 'onlyUnenriched') setOnlyUnenriched((v) => !v);
      resetPage();
    },
    [resetPage]
  );

  const handleSort = useCallback(
    (key: CompanySortKey) => {
      if (sortKey === key) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortKey(key);
        setSortDir(key === 'score' ? 'desc' : 'asc');
      }
      resetPage();
    },
    [sortKey, resetPage]
  );

  const handlePageSizeChange = useCallback((nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  }, []);

  const handleApplyPreset = useCallback((preset: TargetingPreset) => {
    setSettings((prev) => ({
      ...prev,
      preset: preset.id,
      categories: [...preset.categories],
      effectifs: [...preset.effectifs],
      categoriesEntreprise: [...preset.categoriesEntreprise],
      siegeOnly: preset.siegeOnly,
      excludeAdmin: preset.excludeAdmin,
      excludeAssociations: preset.excludeAssociations,
      excludeNoise: preset.excludeNoise,
      excludeOptout: preset.excludeOptout,
      jobMode: preset.jobMode,
    }));
  }, []);

  const handleStartCollect = useCallback(async () => {
    await startCollect(settings);
  }, [settings, startCollect]);

  const handleSelectAllFiltered = useCallback(async () => {
    setSelectingAllFiltered(true);
    try {
      const res = await companyService.getFilteredSirens(queryParams);
      replaceSelection(res.sirens);
      notify('info', `${res.total} entreprise(s) sélectionnée(s) (${res.withEmailCount} avec email).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur sélection globale.');
    } finally {
      setSelectingAllFiltered(false);
    }
  }, [queryParams, replaceSelection, notify]);

  const handleSaveCompanyField = useCallback(
    async (siren: string, patch: Partial<Company>) => {
      try {
        const updated = await companyService.patch(siren, patch);
        setCompanies((prev) => prev.map((c) => (c.siren === siren ? { ...c, ...updated } : c)));
        setDrawerCompany((prev) => (prev?.siren === siren ? { ...prev, ...updated } : prev));
        if (patch.email !== undefined || patch.status !== undefined) {
          void refreshConfig();
        }
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Échec de mise à jour en BDD.');
      }
    },
    [notify, refreshConfig]
  );

  const handleBulkStatus = useCallback(
    async (sirens: string[], status: CompanyStatus) => {
      try {
        const res = await companyService.bulkUpdateStatus(sirens, status);
        await fetchCurrentPage();
        notify('success', `${res.updated} entreprise(s) mise(s) à jour.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur mise à jour en lot.');
      }
    },
    [fetchCurrentPage, notify]
  );

  const handleVerifyMx = useCallback(
    async (sirens: string[]) => {
      try {
        notify('info', `Vérification DNS MX en cours sur ${sirens.length} entreprise(s)…`);
        const res = await companyService.verifyMxBatch(sirens);
        await fetchCurrentPage();
        notify(
          'success',
          `MX vérifiés (${res.checked}) : ${res.validCount} valides, ${res.invalidCount} invalides.`
        );
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur vérification MX.');
      }
    },
    [fetchCurrentPage, notify]
  );

  const handleCreateManualCompany = useCallback(
    async (payload: CreateManualCompanyPayload) => {
      try {
        const created = await companyService.createManual(payload);
        await Promise.all([fetchCurrentPage(), refreshConfig()]);
        notify('success', `Entreprise « ${created.nom_marque} » ajoutée dans PostgreSQL.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Impossible d’ajouter l’entreprise.');
        throw err;
      }
    },
    [fetchCurrentPage, refreshConfig, notify]
  );

  const handleImportCsv = useCallback(
    async (payload: { csvText: string; mapping: Record<string, string>; defaultPoste: string }) => {
      try {
        const res = await companyService.importCsv(payload);
        await Promise.all([fetchCurrentPage(), refreshConfig()]);
        const skippedInfo = res.skippedBlacklisted
          ? ` (${res.skippedBlacklisted} blacklistée(s) ignorée(s))`
          : '';
        notify('success', `${res.imported} entreprise(s) importée(s) depuis CSV${skippedInfo}.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Échec de l’import CSV.');
        throw err;
      }
    },
    [fetchCurrentPage, refreshConfig, notify]
  );

  const handleBlacklistCompany = useCallback(
    async (company: Company) => {
      const domain = company.email?.includes('@') ? company.email.split('@')[1] : '';
      const targetType = domain ? 'domain' : 'siren';
      const targetValue = domain || company.siren;
      const targetLabel =
        targetType === 'domain' ? `le domaine « ${targetValue} »` : `le SIREN « ${targetValue} »`;
      const ok = await askConfirm({
        title: `Blacklister ${company.nom_marque || company.raison_sociale}`,
        message: `Ajouter ${targetLabel} à la blacklist persistante et passer cette entreprise en « Ignoré » ?`,
        confirmLabel: 'Blacklister',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        await companyService.addBlacklist({
          type: targetType,
          value: targetValue,
          reason: company.nom_marque || company.raison_sociale,
        });
        await companyService.patch(company.siren, { status: 'ignored' });
        await Promise.all([fetchCurrentPage(), refreshConfig()]);
        notify('success', `${targetValue} ajouté à la blacklist.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur ajout blacklist.');
      }
    },
    [askConfirm, fetchCurrentPage, refreshConfig, notify]
  );

  const handleDeleteActiveRun = useCallback(
    async (runId: number) => {
      const targetRun = config?.runs.find((r) => r.id === runId);
      const label = targetRun ? `Run #${targetRun.id} (${targetRun.code_postal})` : `Run #${runId}`;
      const ok = await askConfirm({
        title: `Supprimer le ${label}`,
        message: `Supprimer le lot ${label} ? Les entreprises déjà en base PostgreSQL sont conservées (pour supprimer aussi les entreprises, utilisez l’onglet Configuration). Si aucun lot ne reste, la numérotation repartira à #1.`,
        confirmLabel: 'Supprimer le lot',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        const res = await companyService.deleteRun(runId, false);
        setActiveRunId(null);
        setPage(1);
        await Promise.all([refreshConfig(), fetchCurrentPage()]);
        notify(
          'success',
          res.sequenceReset
            ? `${label} supprimé. Plus aucun lot : la prochaine collecte repartira au #1.`
            : `${label} supprimé.`
        );
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression du lot.');
      }
    },
    [config?.runs, askConfirm, refreshConfig, fetchCurrentPage, notify]
  );

  const handleDeleteSelected = useCallback(
    async (sirens: string[]) => {
      const ok = await askConfirm({
        title: 'Supprimer les entreprises',
        message: `Supprimer définitivement ${sirens.length} entreprise(s) de la base PostgreSQL ?`,
        confirmLabel: 'Supprimer',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        const res = await companyService.removeMany(sirens);
        removeFromSelection(sirens);
        await Promise.all([fetchCurrentPage(), refreshConfig()]);
        notify('success', `${res.deleted} entreprise(s) supprimée(s).`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression.');
      }
    },
    [askConfirm, removeFromSelection, fetchCurrentPage, refreshConfig, notify]
  );

  const handleDownloadExport = useCallback(
    async (format: 'full-csv' | 'mailer-csv' | 'json') => {
      try {
        let sirens: string[];
        if (selectedSirens.size > 0) {
          sirens = [...selectedSirens];
        } else {
          const res = await companyService.getFilteredSirens(queryParams);
          sirens = res.sirens;
        }
        await companyService.downloadExport(
          format,
          sirens,
          settings.poste || profile?.defaultPoste || ''
        );
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur d’export.');
      }
    },
    [selectedSirens, queryParams, settings.poste, profile?.defaultPoste, notify]
  );

  const handleConfirmEnrich = useCallback(
    async (options: EnrichRunOptions) => {
      const sirens = enrichModalSirens || [];
      if (sirens.length === 0) return;
      await startEnrich(sirens, options);
    },
    [enrichModalSirens, startEnrich]
  );

  const handleOpenInMailer = useCallback(
    (sirens: string[]) => {
      replaceSelection(sirens);
      setActiveTab('mailer');
    },
    [replaceSelection, setActiveTab]
  );

  const handleStartFranceTravail = useCallback(
    (keywords: string) => {
      void startFranceTravail({
        codePostal: settings.codePostal,
        radiusKm: settings.radiusKm,
        keywords: keywords.trim() || settings.poste.trim(),
        limit: Math.min(150, settings.limit || 50),
      });
    },
    [startFranceTravail, settings.codePostal, settings.radiusKm, settings.poste, settings.limit]
  );

  const handleStartBodacc = useCallback(
    (days = 90) => {
      void startBodacc({
        codePostal: settings.codePostal,
        days,
        limit: Math.min(100, settings.limit || 60),
        companiesOnly: true,
      });
    },
    [startBodacc, settings.codePostal, settings.limit]
  );

  const handleStartLba = useCallback(
    (romes: string) => {
      void startLba({
        codePostal: settings.codePostal,
        radiusKm: settings.radiusKm,
        romes: romes.trim(),
      });
    },
    [startLba, settings.codePostal, settings.radiusKm]
  );

  const handleStartLaBonneBoite = useCallback(
    (romes: string) => {
      void startLaBonneBoite({
        codePostal: settings.codePostal,
        radiusKm: settings.radiusKm,
        romes: romes.trim(),
        limit: Math.min(150, settings.limit || 60),
      });
    },
    [startLaBonneBoite, settings.codePostal, settings.radiusKm, settings.limit]
  );

  const handleStartBoamp = useCallback(
    (keywords: string, days = 90) => {
      void startBoamp({
        codePostal: settings.codePostal,
        days,
        keywords: keywords.trim(),
        limit: Math.min(100, settings.limit || 60),
      });
    },
    [startBoamp, settings.codePostal, settings.limit]
  );

  const handleStartBatchAi = useCallback(
    (sirens: string[]) => {
      if (sirens.length === 0) return;
      void startBatchAi({
        sirens,
        generateIcebreaker: true,
        generateCoverLetter: true,
        overwriteExisting: false,
      });
    },
    [startBatchAi]
  );

  const isCollectTabJob =
    activeJobType === 'collect' ||
    activeJobType === 'france-travail' ||
    activeJobType === 'la-bonne-boite' ||
    activeJobType === 'bodacc' ||
    activeJobType === 'boamp' ||
    activeJobType === 'lba' ||
    activeJobType === 'prepare-ai';

  const selectedCompaniesOnPage = useMemo(
    () => companies.filter((c) => enrichModalSirens?.includes(c.siren)),
    [companies, enrichModalSirens]
  );

  return {
    config,
    profile,
    settings,
    setSettings,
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
    page,
    pageSize,
    companies,
    pagination,
    stats,
    sectors,
    loading,
    selectingAllFiltered,
    selectedSirens,
    isRunning: isCollectTabJob,
    isCancelling: isCollectTabJob && isCancelling,
    hasActiveFilters,
    progress: isCollectTabJob ? progress : null,
    logs: isCollectTabJob ? logs : [],
    lastBatchAiSirens,
    clearBatchAiSirens,
    drawerCompany,
    setDrawerCompany,
    addModalOpen,
    setAddModalOpen,
    importCsvOpen,
    setImportCsvOpen,
    enrichModalSirens,
    setEnrichModalSirens,
    selectedCompaniesOnPage,
    setPage,
    handlePageSizeChange,
    handleSetSearchInput,
    handleSelectRun,
    handleDeleteActiveRun,
    handleResetFilters,
    handleSetSectorFilter,
    handleSetStatusFilter,
    handleSetPriorityFilter,
    toggleFilterFlag,
    handleSort,
    handleApplyPreset,
    handleStartCollect,
    handleCancelJob: cancelActiveJob,
    toggleSelect,
    selectMany,
    clearSelection,
    handleSelectAllFiltered,
    handleSaveCompanyField,
    handleBulkStatus,
    handleVerifyMx,
    handleCreateManualCompany,
    handleImportCsv,
    handleBlacklistCompany,
    handleDeleteSelected,
    handleDownloadExport,
    handleConfirmEnrich,
    handleOpenInMailer,
    handleStartFranceTravail,
    handleStartBodacc,
    handleStartLba,
    handleStartLaBonneBoite,
    handleStartBoamp,
    handleStartBatchAi,
  };
}
