import { useCallback, useEffect, useState } from 'react';
import { companyService } from '../API/services';
import type { AnalyticsDashboard, CompanyStatus } from '../utils/types';
import { useConfig } from './useConfig';
import { useJobs } from './useJobs';
import { useUi } from './useUi';

export function useAnalytics() {
  const { notify } = useUi();
  const { refreshConfig } = useConfig();
  const { completedJobsVersion } = useJobs();
  const [data, setData] = useState<AnalyticsDashboard | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchAnalytics = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const res = await companyService.getAnalytics(signal);
        setData(res);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        notify('error', err instanceof Error ? err.message : 'Erreur chargement statistiques.');
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchAnalytics(controller.signal);
    return () => controller.abort();
  }, [fetchAnalytics, completedJobsVersion]);

  const handleMoveCard = useCallback(
    async (siren: string, status: CompanyStatus) => {
      try {
        await companyService.patch(siren, { status });
        await Promise.all([fetchAnalytics(), refreshConfig()]);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur changement de statut.');
      }
    },
    [fetchAnalytics, refreshConfig, notify]
  );

  return {
    data,
    loading,
    handleRefresh: () => void fetchAnalytics(),
    handleMoveCard,
  };
}
