import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { enrichmentService, jobService, mailerService } from '../../API/services';
import type {
  DryRunPreviewItem,
  EnrichRunOptions,
  JobDonePayload,
  JobKind,
  JobLogEntry,
  JobProgress,
  SearchSettings,
  StartCampaignParams,
} from '../../utils/types';
import { ConfigContext } from '../configContext';
import { UiContext } from '../uiContext';
import { JobsContext, type JobsContextValue } from './JobsContext';

export function JobsProvider({ children }: { children: ReactNode }) {
  const ui = useContext(UiContext);
  const configCtx = useContext(ConfigContext);
  const notify = ui?.notify;
  const refreshConfig = configCtx?.refreshConfig;

  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobType, setActiveJobType] = useState<JobKind | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [progress, setProgress] = useState<JobProgress | null>(null);
  const [logs, setLogs] = useState<JobLogEntry[]>([]);
  const [completedJobsVersion, setCompletedJobsVersion] = useState(0);
  const [lastDryRunPreviews, setLastDryRunPreviews] = useState<DryRunPreviewItem[]>([]);

  const clearDryRunPreviews = useCallback(() => setLastDryRunPreviews([]), []);

  const eventSourceRef = useRef<EventSource | null>(null);

  const attachJobStream = useCallback(
    (jobId: string, kind: JobKind) => {
      eventSourceRef.current?.close();
      setActiveJobId(jobId);
      setActiveJobType(kind);
      setIsCancelling(false);

      const es = jobService.createEventSource(jobId);
      eventSourceRef.current = es;

      es.addEventListener('phase', (evt) => {
        const data = JSON.parse((evt as MessageEvent<string>).data) as {
          phase: JobProgress['phase'];
          message?: string;
        };
        setProgress((prev) => ({ ...prev, phase: data.phase, message: data.message }));
      });

      es.addEventListener('progress', (evt) => {
        const data = JSON.parse((evt as MessageEvent<string>).data) as JobProgress;
        setProgress(data);
      });

      es.addEventListener('log', (evt) => {
        const entry = JSON.parse((evt as MessageEvent<string>).data) as JobLogEntry;
        setLogs((prev) => [...prev.slice(-100), entry]);
      });

      es.addEventListener('done', async (evt) => {
        const data = JSON.parse((evt as MessageEvent<string>).data) as JobDonePayload;
        es.close();
        setActiveJobId(null);
        setActiveJobType(null);
        setIsCancelling(false);
        setProgress(null);

        setCompletedJobsVersion((v) => v + 1);
        await refreshConfig?.();

        if (kind === 'mailer') {
          const st = data.stats || {};
          if (st.dryRun && Array.isArray(st.previews)) {
            setLastDryRunPreviews(st.previews);
          }
          const campaignKind = st.isFollowup ? 'Relance' : 'Campagne';
          const message = st.dryRun
            ? `Simulation terminée : ${st.sent || 0} email(s) vérifiés (${st.mxBlocked || 0} MX invalides, ${st.skipped || 0} ignorés).`
            : `${campaignKind} terminée : ${st.sent || 0} envoyé(s), ${st.failed || 0} échec(s), ${st.mxBlocked || 0} MX bloqués.`;
          notify?.('success', message);
        } else {
          notify?.(
            'success',
            data.status === 'cancelled'
              ? 'Opération stoppée : les données déjà collectées/enrichies sont sauvegardées en PostgreSQL.'
              : 'Traitement terminé et sauvegardé dans PostgreSQL.'
          );
        }
      });

      es.addEventListener('error', (evt) => {
        const raw = (evt as MessageEvent<string>).data;
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as { message?: string };
            notify?.('error', parsed.message || 'Erreur pendant le traitement.');
          } catch {
            notify?.('error', 'Erreur pendant le traitement.');
          }
        } else {
          notify?.(
            'error',
            'Connexion temps réel interrompue avec le serveur. Actualisation des données…'
          );
          setCompletedJobsVersion((v) => v + 1);
          void refreshConfig?.();
        }
        es.close();
        setActiveJobId(null);
        setActiveJobType(null);
        setIsCancelling(false);
        setProgress(null);
      });
    },
    [notify, refreshConfig]
  );

  const startCollect = useCallback(
    async (settings: SearchSettings) => {
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'geo' });
      try {
        const { jobId } = await jobService.startCollectJob(settings);
        attachJobStream(jobId, 'collect');
      } catch (err) {
        setProgress(null);
        notify?.('error', err instanceof Error ? err.message : 'Impossible de démarrer la collecte.');
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const startEnrich = useCallback(
    async (sirens: string[], options: EnrichRunOptions) => {
      if (sirens.length === 0) return;
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'enrich', completed: 0, total: sirens.length });
      try {
        const { jobId } = await enrichmentService.startEnrichSelected(sirens, options);
        attachJobStream(jobId, 'collect');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de lancer l’enrichissement.'
        );
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const startCampaign = useCallback(
    async (params: StartCampaignParams) => {
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'mailer', processed: 0, total: params.sirens.length });
      try {
        const { jobId } = await mailerService.startCampaign(params);
        attachJobStream(jobId, 'mailer');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de démarrer la campagne.'
        );
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const cancelActiveJob = useCallback(async () => {
    if (!activeJobId || isCancelling) return;
    setIsCancelling(true);
    try {
      await jobService.cancelJob(activeJobId);
      notify?.('info', 'Arrêt demandé… sauvegarde des données déjà traitées en cours.');
    } catch (err) {
      // Si le job s'est déjà terminé côté serveur (404), on débloque proprement l'UI
      eventSourceRef.current?.close();
      setActiveJobId(null);
      setActiveJobType(null);
      setIsCancelling(false);
      setProgress(null);
      setCompletedJobsVersion((v) => v + 1);
      await refreshConfig?.();
      notify?.(
        'info',
        err instanceof Error ? `Opération déjà arrêtée (${err.message}).` : 'Opération arrêtée.'
      );
    }
  }, [activeJobId, isCancelling, notify, refreshConfig]);

  useEffect(() => {
    return () => {
      eventSourceRef.current?.close();
    };
  }, []);

  const value = useMemo<JobsContextValue>(
    () => ({
      activeJobId,
      activeJobType,
      isCancelling,
      progress,
      logs,
      completedJobsVersion,
      lastDryRunPreviews,
      clearDryRunPreviews,
      startCollect,
      startEnrich,
      startCampaign,
      cancelActiveJob,
    }),
    [
      activeJobId,
      activeJobType,
      isCancelling,
      progress,
      logs,
      completedJobsVersion,
      lastDryRunPreviews,
      clearDryRunPreviews,
      startCollect,
      startEnrich,
      startCampaign,
      cancelActiveJob,
    ]
  );

  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
}
