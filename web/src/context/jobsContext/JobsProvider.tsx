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

function mapServerJobTypeToKind(serverType: string): JobKind {
  switch (serverType) {
    case 'mailer':
      return 'mailer';
    case 'france-travail':
      return 'france-travail';
    case 'la-bonne-boite':
      return 'la-bonne-boite';
    case 'bodacc':
      return 'bodacc';
    case 'boamp':
      return 'boamp';
    case 'lba':
      return 'lba';
    case 'prepare-ai':
      return 'prepare-ai';
    default:
      return 'collect';
  }
}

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
  const [lastBatchAiSirens, setLastBatchAiSirens] = useState<string[]>([]);

  const clearDryRunPreviews = useCallback(() => setLastDryRunPreviews([]), []);
  const clearBatchAiSirens = useCallback(() => setLastBatchAiSirens([]), []);

  const eventSourceRef = useRef<EventSource | null>(null);
  const activeJobIdRef = useRef<string | null>(null);

  const attachJobStream = useCallback(
    (jobId: string, kind: JobKind) => {
      eventSourceRef.current?.close();
      activeJobIdRef.current = jobId;
      setActiveJobId(jobId);
      setActiveJobType(kind);
      setIsCancelling(false);

      const es = jobService.createEventSource(jobId);
      eventSourceRef.current = es;

      es.addEventListener('init', (evt) => {
        const data = JSON.parse((evt as MessageEvent<string>).data) as {
          progress?: JobProgress;
          logs?: JobLogEntry[];
        };
        if (data.progress) {
          setProgress(data.progress);
        }
        if (Array.isArray(data.logs) && data.logs.length > 0) {
          setLogs(data.logs.slice(-100));
        }
      });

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
        eventSourceRef.current = null;
        activeJobIdRef.current = null;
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
        } else if (kind === 'prepare-ai') {
          const st = data.stats || {};
          if (Array.isArray(st.sirens) && st.sirens.length > 0) {
            setLastBatchAiSirens(st.sirens);
          }
          notify?.(
            'success',
            `Préparation IA terminée : ${st.icebreakersGenerated || 0} accroche(s) et ${st.coverLettersGenerated || 0} lettre(s) PDF générée(s).`
          );
        } else if (
          kind === 'france-travail' ||
          kind === 'la-bonne-boite' ||
          kind === 'bodacc' ||
          kind === 'boamp' ||
          kind === 'lba'
        ) {
          const st = data.stats || {};
          notify?.(
            'success',
            st.message || `Import terminé : ${st.companiesSaved || 0} entreprise(s) ajoutée(s).`
          );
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
        } else if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          notify?.(
            'info',
            'Connexion temps réel interrompue — le traitement continue sur le serveur.'
          );
          setCompletedJobsVersion((v) => v + 1);
          void refreshConfig?.();
        }
        es.close();
        eventSourceRef.current = null;
        activeJobIdRef.current = null;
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

  const startFranceTravail = useCallback(
    async (payload: { codePostal: string; radiusKm: number; keywords?: string; limit?: number }) => {
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'geo', percent: 0 });
      try {
        const { jobId } = await jobService.startFranceTravailJob(payload);
        attachJobStream(jobId, 'france-travail');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de lancer la collecte France Travail.'
        );
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const startBodacc = useCallback(
    async (payload: { codePostal: string; days?: number; limit?: number; companiesOnly?: boolean }) => {
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'geo', percent: 0 });
      try {
        const { jobId } = await jobService.startBodaccJob(payload);
        attachJobStream(jobId, 'bodacc');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de lancer la collecte BODACC.'
        );
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const startLba = useCallback(
    async (payload: { codePostal: string; radiusKm: number; romes?: string }) => {
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'geo', percent: 0 });
      try {
        const { jobId } = await jobService.startLbaJob(payload);
        attachJobStream(jobId, 'lba');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de lancer la collecte La Bonne Alternance.'
        );
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const startLaBonneBoite = useCallback(
    async (payload: { codePostal: string; radiusKm: number; romes?: string; limit?: number }) => {
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'geo', percent: 0 });
      try {
        const { jobId } = await jobService.startLaBonneBoiteJob(payload);
        attachJobStream(jobId, 'la-bonne-boite');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de lancer la collecte La Bonne Boîte v2.'
        );
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const startBoamp = useCallback(
    async (payload: { codePostal: string; days?: number; keywords?: string; limit?: number }) => {
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'geo', percent: 0 });
      try {
        const { jobId } = await jobService.startBoampJob(payload);
        attachJobStream(jobId, 'boamp');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de lancer la collecte BOAMP.'
        );
      }
    },
    [activeJobId, attachJobStream, notify]
  );

  const startBatchAi = useCallback(
    async (payload: {
      sirens: string[];
      generateIcebreaker?: boolean;
      generateCoverLetter?: boolean;
      overwriteExisting?: boolean;
    }) => {
      if (payload.sirens.length === 0) return;
      if (activeJobId) {
        notify?.('info', 'Une opération est déjà en cours. Stoppez-la ou attendez sa fin.');
        return;
      }
      setLogs([]);
      setProgress({ phase: 'prepare-ai', done: 0, total: payload.sirens.length, percent: 0 });
      try {
        const { jobId } = await jobService.startBatchAiJob(payload);
        attachJobStream(jobId, 'prepare-ai');
      } catch (err) {
        setProgress(null);
        notify?.(
          'error',
          err instanceof Error ? err.message : 'Impossible de démarrer la préparation IA par lot.'
        );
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

  const syncActiveJob = useCallback(async () => {
    const currentEs = eventSourceRef.current;
    if (activeJobIdRef.current && currentEs && currentEs.readyState !== EventSource.CLOSED) {
      return;
    }
    try {
      const { jobs } = await jobService.getActiveJobs();
      const active = jobs[0];
      if (!active) return;
      if (active.progress) {
        setProgress(active.progress);
      }
      attachJobStream(active.jobId, mapServerJobTypeToKind(active.type));
    } catch {
      // Silencieux si le serveur redémarre ou est temporairement indisponible
    }
  }, [attachJobStream]);

  useEffect(() => {
    void syncActiveJob();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncActiveJob();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      eventSourceRef.current?.close();
    };
  }, [syncActiveJob]);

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
      startCampaign,
      cancelActiveJob,
    ]
  );

  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
}
