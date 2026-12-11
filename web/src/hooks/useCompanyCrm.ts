import { useCallback, useEffect, useState } from 'react';
import { companyService } from '../API/services';
import type { CompanyActivity, CompanyActivityType, InterviewBrief } from '../utils/types';
import { useUi } from './useUi';

export function useCompanyCrm(siren: string | null) {
  const { notify } = useUi();
  const [activities, setActivities] = useState<CompanyActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [submittingActivity, setSubmittingActivity] = useState(false);

  const [brief, setBrief] = useState<InterviewBrief | null>(null);
  const [briefCompanyName, setBriefCompanyName] = useState('');
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [generatingBrief, setGeneratingBrief] = useState(false);

  const loadActivities = useCallback(async (targetSiren: string) => {
    setLoadingActivities(true);
    try {
      const list = await companyService.listActivities(targetSiren);
      setActivities(list);
    } catch {
      setActivities([]);
    } finally {
      setLoadingActivities(false);
    }
  }, []);

  useEffect(() => {
    if (!siren) {
      setActivities([]);
      setBrief(null);
      return;
    }
    void loadActivities(siren);
  }, [siren, loadActivities]);

  const addActivity = useCallback(
    async (payload: { type: CompanyActivityType; title?: string; content: string }) => {
      if (!siren) return;
      setSubmittingActivity(true);
      try {
        const created = await companyService.addActivity(siren, payload);
        setActivities((prev) => [created, ...prev]);
        notify('success', 'Activité ajoutée au journal.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur ajout activité.');
      } finally {
        setSubmittingActivity(false);
      }
    },
    [siren, notify]
  );

  const removeActivity = useCallback(
    async (id: number) => {
      if (!siren) return;
      try {
        await companyService.removeActivity(siren, id);
        setActivities((prev) => prev.filter((a) => a.id !== id));
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression activité.');
      }
    },
    [siren, notify]
  );

  const loadBrief = useCallback(async (targetSiren: string) => {
    setLoadingBrief(true);
    try {
      const res = await companyService.getInterviewBrief(targetSiren);
      setBrief(res.brief);
      setBriefCompanyName(res.companyName);
    } catch {
      setBrief(null);
    } finally {
      setLoadingBrief(false);
    }
  }, []);

  const generateBrief = useCallback(
    async (targetSiren: string) => {
      setGeneratingBrief(true);
      try {
        const res = await companyService.generateInterviewBrief(targetSiren);
        setBrief(res.brief);
        setBriefCompanyName(res.companyName);
        notify('success', `Brief d’entretien généré pour ${res.companyName}.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Échec génération du brief IA.');
      } finally {
        setGeneratingBrief(false);
      }
    },
    [notify]
  );

  const getCalendarIcsUrl = useCallback(
    (targetSiren: string, dateIso?: string) => companyService.getCalendarIcsUrl(targetSiren, dateIso),
    []
  );

  return {
    activities,
    loadingActivities,
    submittingActivity,
    addActivity,
    removeActivity,
    reloadActivities: () => (siren ? loadActivities(siren) : Promise.resolve()),
    brief,
    briefCompanyName,
    loadingBrief,
    generatingBrief,
    loadBrief,
    generateBrief,
    getCalendarIcsUrl,
  };
}
