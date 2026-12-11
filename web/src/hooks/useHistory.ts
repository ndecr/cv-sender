import { useCallback, useEffect, useState } from 'react';
import { companyService, mailerService } from '../API/services';
import type {
  CompanyStatus,
  EmailLogEntry,
  EmailLogsStats,
  EmailLogStatusFilter,
  PaginationMeta,
} from '../utils/types';
import { useConfig } from './useConfig';
import { useDebounce } from './useDebounce';
import { useJobs } from './useJobs';
import { useUi } from './useUi';

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  pageSize: 25,
  total: 0,
  totalPages: 1,
};

const EMPTY_STATS: EmailLogsStats = {
  total: 0,
  sent: 0,
  failed: 0,
  replied: 0,
  followupReadyCount: 0,
};

export function useHistory() {
  const { notify, askConfirm } = useUi();
  const { config, refreshConfig } = useConfig();
  const {
    activeJobType,
    isCancelling,
    progress,
    logs: jobLogs,
    completedJobsVersion,
    startCampaign,
    cancelActiveJob,
  } = useJobs();

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);
  const [statusFilter, setStatusFilter] = useState<EmailLogStatusFilter>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [logs, setLogs] = useState<EmailLogEntry[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [stats, setStats] = useState<EmailLogsStats>(EMPTY_STATS);
  const [followupReadySirens, setFollowupReadySirens] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingImap, setSyncingImap] = useState(false);

  const fetchLogsPage = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const res = await mailerService.getEmailLogsPaginated(
          {
            page,
            pageSize,
            search: debouncedSearch,
            status: statusFilter,
          },
          signal
        );
        setLogs(res.items);
        setPagination(res.pagination);
        if (res.pagination.page !== page) {
          setPage(res.pagination.page);
        }
        setStats(res.stats);
        setFollowupReadySirens(res.followupReadySirens);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        notify('error', err instanceof Error ? err.message : 'Erreur chargement historique.');
      } finally {
        setLoading(false);
      }
    },
    [page, pageSize, debouncedSearch, statusFilter, notify]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchLogsPage(controller.signal);
    return () => controller.abort();
  }, [fetchLogsPage, completedJobsVersion]);

  const handleSetSearch = useCallback((value: string) => {
    setSearchInput(value);
    setPage(1);
  }, []);

  const handleSetStatusFilter = useCallback((value: EmailLogStatusFilter) => {
    setStatusFilter(value);
    setPage(1);
  }, []);

  const handlePageSizeChange = useCallback((nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  }, []);

  const handleUpdateCompanyStatus = useCallback(
    async (siren: string, status: CompanyStatus) => {
      try {
        await companyService.patch(siren, { status });
        await fetchLogsPage();
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur mise à jour statut.');
      }
    },
    [fetchLogsPage, notify]
  );

  const handleSendFollowup = useCallback(
    async (sirens: string[], title: string, message: string, confirmLabel: string) => {
      const ok = await askConfirm({
        title,
        message,
        confirmLabel,
        tone: 'primary',
      });
      if (!ok) return;
      await startCampaign({
        sirens,
        attachments: [],
        isFollowup: true,
        autoMatchSector: false,
        verifyMx: true,
        respectDailyLimit: true,
        dryRun: false,
        force: true,
        limit: 0,
        delayMinMs: config?.smtp.delayMinMs || 5000,
        delayMaxMs: config?.smtp.delayMaxMs || 12000,
      });
    },
    [askConfirm, startCampaign, config?.smtp.delayMinMs, config?.smtp.delayMaxMs]
  );

  const handleDeleteLog = useCallback(
    async (id: number, label: string) => {
      const ok = await askConfirm({
        title: 'Supprimer cette entrée',
        message: `Supprimer le log d’envoi « ${label} » de l’historique ?`,
        confirmLabel: 'Supprimer',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        await mailerService.deleteEmailLog(id);
        await Promise.all([fetchLogsPage(), refreshConfig()]);
        notify('success', 'Entrée d’historique supprimée.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression du log.');
      }
    },
    [askConfirm, fetchLogsPage, refreshConfig, notify]
  );

  const handlePurgeFailedLogs = useCallback(async () => {
    const ok = await askConfirm({
      title: 'Purger les échecs SMTP',
      message: `Supprimer les ${stats.failed} entrée(s) en échec de l’historique ?`,
      confirmLabel: 'Purger les échecs',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const res = await mailerService.purgeEmailLogs('failed');
      setPage(1);
      await Promise.all([fetchLogsPage(), refreshConfig()]);
      notify('success', `${res.deleted} échec(s) supprimé(s) de l’historique.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur purge des échecs.');
    }
  }, [stats.failed, askConfirm, fetchLogsPage, refreshConfig, notify]);

  const handleResetFilters = useCallback(() => {
    setSearchInput('');
    setStatusFilter('all');
    setPage(1);
  }, []);

  const handleSyncImap = useCallback(async () => {
    setSyncingImap(true);
    try {
      const res = await mailerService.syncImap(30);
      await Promise.all([fetchLogsPage(), refreshConfig()]);
      notify('success', res.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur synchronisation IMAP.');
    } finally {
      setSyncingImap(false);
    }
  }, [fetchLogsPage, refreshConfig, notify]);

  return {
    searchInput,
    statusFilter,
    hasActiveFilters: Boolean(searchInput.trim() || statusFilter !== 'all'),
    page,
    pageSize,
    logs,
    pagination,
    stats,
    followupReadySirens,
    loading,
    syncingImap,
    imapConfigured: Boolean(config?.imap?.configured),
    isCampaignRunning: activeJobType === 'mailer',
    isCancelling: activeJobType === 'mailer' && isCancelling,
    campaignProgress: activeJobType === 'mailer' ? progress : null,
    campaignLogs: activeJobType === 'mailer' ? jobLogs : [],
    setPage,
    handlePageSizeChange,
    handleSetSearch,
    handleSetStatusFilter,
    handleResetFilters,
    handleRefresh: () => void fetchLogsPage(),
    handleUpdateCompanyStatus,
    handleSendFollowup,
    handleCancelCampaign: cancelActiveJob,
    handleDeleteLog,
    handlePurgeFailedLogs,
    handleSyncImap,
  };
}
