import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { companyService, mailerService } from '../API/services';
import type {
  CompaniesQueryParams,
  Company,
  EmailPreview,
  EmailTemplate,
  PaginationMeta,
} from '../utils/types';
import { useConfig } from './useConfig';
import { useDebounce } from './useDebounce';
import { useJobs } from './useJobs';
import { useSelection } from './useSelection';
import { useUi } from './useUi';

export type EditableTemplateField =
  | 'subject'
  | 'greetingWithContact'
  | 'defaultGreeting'
  | 'message'
  | 'signature';

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  pageSize: 25,
  total: 0,
  totalPages: 1,
};

export function useMailer() {
  const { notify, askConfirm } = useUi();
  const { config, profile, dailyQuota, attachments } = useConfig();
  const {
    activeJobType,
    isCancelling,
    progress,
    logs,
    completedJobsVersion,
    lastDryRunPreviews,
    clearDryRunPreviews,
    lastBatchAiSirens,
    clearBatchAiSirens,
    startBatchAi,
    startCampaign,
    cancelActiveJob,
  } = useJobs();
  const { selectedSirens, toggleSelect, selectMany, replaceSelection, clearSelection } =
    useSelection();

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [activeTemplateId, setActiveTemplateId] = useState<number | null>(null);
  const [tplDraft, setTplDraft] = useState<EmailTemplate | null>(null);
  const [savingTpl, setSavingTpl] = useState(false);

  // Campaign controls
  const [autoMatchSector, setAutoMatchSector] = useState(true);
  const [verifyMx, setVerifyMx] = useState(true);
  const [respectDailyLimit, setRespectDailyLimit] = useState(true);
  const [attachCoverLetter, setAttachCoverLetter] = useState(false);
  const [autoGenerateCoverLetter, setAutoGenerateCoverLetter] = useState(false);
  const [businessHoursOnly, setBusinessHoursOnly] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');
  const [campaignLimit, setCampaignLimit] = useState(20);
  const [delayMinSec, setDelayMinSec] = useState(Math.round((config?.smtp.delayMinMs || 5000) / 1000));
  const [delayMaxSec, setDelayMaxSec] = useState(Math.round((config?.smtp.delayMaxMs || 12000) / 1000));
  const [forceResend, setForceResend] = useState(false);
  const [checkedGlobalAttachments, setCheckedGlobalAttachments] = useState<Set<string>>(new Set());
  const [generatingPreviewLetter, setGeneratingPreviewLetter] = useState(false);
  const [previewPdfVersion, setPreviewPdfVersion] = useState(0);

  // Paginated queue filters
  const [queueSearch, setQueueSearch] = useState('');
  const debouncedQueueSearch = useDebounce(queueSearch, 300);
  const [onlyNotSent, setOnlyNotSent] = useState(true);
  const [onlyPriorityA, setOnlyPriorityA] = useState(false);
  const [onlyValidMx, setOnlyValidMx] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [queueItems, setQueueItems] = useState<Company[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [loadingQueue, setLoadingQueue] = useState(false);

  // Preview & variable picker
  const [previewSiren, setPreviewSiren] = useState<string>('');
  const [previewCompany, setPreviewCompany] = useState<Company | null>(null);
  const [preview, setPreview] = useState<EmailPreview | null>(null);
  const [showVarGuide, setShowVarGuide] = useState(false);
  const [focusedField, setFocusedField] = useState<EditableTemplateField>('message');

  const fieldRefs = useRef<Record<EditableTemplateField, HTMLInputElement | HTMLTextAreaElement | null>>({
    subject: null,
    greetingWithContact: null,
    defaultGreeting: null,
    message: null,
    signature: null,
  });

  useEffect(() => {
    setCheckedGlobalAttachments(new Set(attachments.map((a) => a.filename)));
  }, [attachments]);

  useEffect(() => {
    let cancelled = false;
    mailerService
      .getTemplates()
      .then((list) => {
        if (cancelled) return;
        setTemplates(list);
        if (list.length > 0) {
          const def = list.find((t) => t.isDefault) || list[0];
          setActiveTemplateId((prev) => prev ?? def.id);
          setTplDraft((prev) => prev ?? def);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          notify('error', err instanceof Error ? err.message : 'Erreur chargement templates.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [notify]);

  const queueQuery = useMemo<CompaniesQueryParams>(
    () => ({
      page,
      pageSize,
      search: debouncedQueueSearch,
      onlyWithEmail: true,
      onlyNotSent,
      priority: onlyPriorityA ? 'A' : 'all',
      onlyValidMx,
      excludeIgnored: true,
      excludeBlacklisted: true,
      sortKey: 'score',
      sortDir: 'desc',
    }),
    [page, pageSize, debouncedQueueSearch, onlyNotSent, onlyPriorityA, onlyValidMx]
  );

  const fetchQueuePage = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingQueue(true);
      try {
        const res = await companyService.getPaginated(queueQuery, signal);
        setQueueItems(res.items);
        setPagination(res.pagination);
        if (res.pagination.page !== page) {
          setPage(res.pagination.page);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        notify('error', err instanceof Error ? err.message : 'Erreur chargement file Mailer.');
      } finally {
        setLoadingQueue(false);
      }
    },
    [queueQuery, page, notify]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchQueuePage(controller.signal);
    return () => controller.abort();
  }, [fetchQueuePage, completedJobsVersion]);

  useEffect(() => {
    if (queueItems.length === 0) {
      setPreviewSiren('');
      setPreviewCompany(null);
      return;
    }
    const found = previewSiren ? queueItems.find((c) => c.siren === previewSiren) : null;
    if (found) {
      setPreviewCompany(found);
      return;
    }
    const firstSelected = queueItems.find((c) => selectedSirens.has(c.siren));
    const picked = firstSelected || queueItems[0];
    setPreviewSiren(picked.siren);
    setPreviewCompany(picked);
  }, [queueItems, previewSiren, selectedSirens]);

  useEffect(() => {
    if (!previewSiren || !profile) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await mailerService.previewEmail({
          siren: previewSiren,
          profile,
          templateId: autoMatchSector ? null : activeTemplateId,
          templateOverride: !autoMatchSector && tplDraft ? tplDraft : undefined,
          autoMatchSector,
          isFollowup: Boolean(!autoMatchSector && tplDraft?.isFollowup),
        });
        if (!cancelled) setPreview(res.preview);
      } catch {
        if (!cancelled) setPreview(null);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [previewSiren, profile, tplDraft, activeTemplateId, autoMatchSector]);

  const handleSelectTemplate = useCallback(
    (id: number) => {
      setActiveTemplateId(id);
      const found = templates.find((t) => t.id === id);
      if (found) setTplDraft(found);
    },
    [templates]
  );

  const handleSaveTemplate = useCallback(async () => {
    if (!tplDraft) return;
    setSavingTpl(true);
    try {
      const res = await mailerService.updateTemplate(tplDraft.id, tplDraft);
      setTemplates(res.templates);
      notify('success', `Template « ${tplDraft.name} » enregistré en base PostgreSQL.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur sauvegarde template.');
    } finally {
      setSavingTpl(false);
    }
  }, [tplDraft, notify]);

  const handleCreateTemplate = useCallback(async () => {
    try {
      const res = await mailerService.createTemplate({
        name: `Nouveau template ${templates.length + 1}`,
        sectorIds: [],
        subject: 'Candidature {{poste}} - {{senderName}}',
        greetingWithContact: 'Bonjour {{contactName}},',
        defaultGreeting: 'Madame, Monsieur,',
        message: 'Je vous propose ma candidature au poste de {{poste}} au sein de {{companyName}}.',
        signature: profile?.signature || 'Cordialement,\n{{senderName}}',
        attachments: [],
        isDefault: false,
        isFollowup: false,
      });
      setTemplates(res.templates);
      setActiveTemplateId(res.template.id);
      setTplDraft(res.template);
      notify('success', 'Nouveau template créé.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur création template.');
    }
  }, [templates.length, profile?.signature, notify]);

  const handleDeleteTemplate = useCallback(async () => {
    if (!tplDraft || tplDraft.isDefault) return;
    const ok = await askConfirm({
      title: 'Supprimer le template',
      message: `Supprimer définitivement le template « ${tplDraft.name} » ?`,
      confirmLabel: 'Supprimer',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const nextList = await mailerService.deleteTemplate(tplDraft.id);
      setTemplates(nextList);
      const next = nextList.find((t) => t.isDefault) || nextList[0] || null;
      setActiveTemplateId(next?.id || null);
      setTplDraft(next);
      notify('success', 'Template supprimé.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur suppression.');
    }
  }, [tplDraft, askConfirm, notify]);

  const toggleSectorOnTemplate = useCallback((sectorId: string) => {
    setTplDraft((prev) => {
      if (!prev) return prev;
      const next = prev.sectorIds.includes(sectorId)
        ? prev.sectorIds.filter((s) => s !== sectorId)
        : [...prev.sectorIds, sectorId];
      return { ...prev, sectorIds: next };
    });
  }, []);

  const toggleAttachmentOnTemplate = useCallback((filename: string) => {
    setTplDraft((prev) => {
      if (!prev) return prev;
      const next = prev.attachments.includes(filename)
        ? prev.attachments.filter((a) => a !== filename)
        : [...prev.attachments, filename];
      return { ...prev, attachments: next };
    });
  }, []);

  const toggleGlobalAttachment = useCallback((filename: string) => {
    setCheckedGlobalAttachments((prev) => {
      const next = new Set(prev);
      if (next.has(filename)) next.delete(filename);
      else next.add(filename);
      return next;
    });
  }, []);

  const insertVariable = useCallback(
    (token: string) => {
      if (!tplDraft) return;
      const field = focusedField || 'message';
      const el = fieldRefs.current[field];
      const currentVal = tplDraft[field] || '';

      if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const nextVal = currentVal.slice(0, start) + token + currentVal.slice(end);
        setTplDraft({ ...tplDraft, [field]: nextVal });
        requestAnimationFrame(() => {
          el.focus();
          const cursor = start + token.length;
          el.setSelectionRange(cursor, cursor);
        });
      } else {
        const sep = currentVal && !/\s$/.test(currentVal) ? ' ' : '';
        setTplDraft({ ...tplDraft, [field]: `${currentVal}${sep}${token}` });
      }
    },
    [tplDraft, focusedField]
  );

  const resolveTargetSirens = useCallback(async (): Promise<string[]> => {
    if (selectedSirens.size > 0) {
      return [...selectedSirens];
    }
    const res = await companyService.getFilteredSirens(queueQuery);
    return res.sirens;
  }, [selectedSirens, queueQuery]);

  const handleSelectAllQueue = useCallback(async () => {
    try {
      const res = await companyService.getFilteredSirens(queueQuery);
      replaceSelection(res.sirens);
      notify('info', `${res.total} entreprise(s) de la file sélectionnée(s).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur sélection globale.');
    }
  }, [queueQuery, replaceSelection, notify]);

  const handleVerifyQueueMx = useCallback(async () => {
    try {
      const targets = await resolveTargetSirens();
      if (targets.length === 0) return;
      notify('info', `Vérification DNS MX en cours sur ${targets.length} email(s)…`);
      const res = await companyService.verifyMxBatch(targets);
      await fetchQueuePage();
      notify(
        'success',
        `MX vérifiés (${res.checked}) : ${res.validCount} valides, ${res.invalidCount} invalides.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur vérification MX.');
    }
  }, [resolveTargetSirens, fetchQueuePage, notify]);

  const handleLaunchCampaign = useCallback(
    async (dryRun: boolean) => {
      try {
        const targets = await resolveTargetSirens();
        if (targets.length === 0) {
          notify('error', 'Aucune entreprise éligible avec email dans la file.');
          return;
        }
        if (!dryRun) {
          const countToSend =
            campaignLimit > 0 ? Math.min(targets.length, campaignLimit) : targets.length;
          const confirmed = await askConfirm({
            title: 'Lancer la campagne d’envoi réel',
            message: `Envoyer ${countToSend} email(s) via ${config?.smtp.host || 'SMTP'} (${profile?.email}) ?`,
            confirmLabel: `Envoyer (${countToSend})`,
            tone: 'primary',
          });
          if (!confirmed) return;
        }

        await startCampaign({
          sirens: targets,
          attachments: [...checkedGlobalAttachments],
          templateId: autoMatchSector ? null : activeTemplateId,
          autoMatchSector,
          isFollowup: Boolean(!autoMatchSector && tplDraft?.isFollowup),
          verifyMx,
          respectDailyLimit,
          attachCoverLetter,
          autoGenerateCoverLetter,
          businessHoursOnly,
          scheduledAt: scheduledAt || null,
          dryRun,
          force: forceResend,
          limit: campaignLimit,
          delayMinMs: Math.max(0, delayMinSec) * 1000,
          delayMaxMs: Math.max(delayMinSec, delayMaxSec) * 1000,
        });
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur lancement campagne.');
      }
    },
    [
      resolveTargetSirens,
      notify,
      campaignLimit,
      askConfirm,
      config?.smtp.host,
      profile?.email,
      startCampaign,
      checkedGlobalAttachments,
      autoMatchSector,
      activeTemplateId,
      tplDraft?.isFollowup,
      verifyMx,
      respectDailyLimit,
      attachCoverLetter,
      autoGenerateCoverLetter,
      businessHoursOnly,
      scheduledAt,
      forceResend,
      delayMinSec,
      delayMaxSec,
    ]
  );

  const handleSelectPreview = useCallback((company: Company) => {
    setPreviewSiren(company.siren);
    setPreviewCompany(company);
  }, []);

  const handleGeneratePreviewCoverLetter = useCallback(async () => {
    if (!previewSiren) return;
    setGeneratingPreviewLetter(true);
    try {
      await mailerService.generateCoverLetter(previewSiren);
      setPreviewPdfVersion((v) => v + 1);
      setPreviewCompany((prev) => (prev ? { ...prev, has_cover_letter: true } : prev));
      await fetchQueuePage();
      notify('success', 'Lettre de motivation PDF générée et prête à prévisualiser.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur génération lettre PDF.');
    } finally {
      setGeneratingPreviewLetter(false);
    }
  }, [previewSiren, fetchQueuePage, notify]);

  const handlePrepareQueueAi = useCallback(async () => {
    try {
      const targets = await resolveTargetSirens();
      if (targets.length === 0) {
        notify('error', 'Aucune entreprise dans la file pour la préparation IA.');
        return;
      }
      await startBatchAi({
        sirens: targets,
        generateIcebreaker: true,
        generateCoverLetter: true,
        overwriteExisting: false,
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur préparation IA.');
    }
  }, [resolveTargetSirens, startBatchAi, notify]);

  const getPreviewCoverLetterPdfUrl = useCallback(
    (siren: string) => mailerService.getCoverLetterPdfUrl(siren, String(previewPdfVersion)),
    [previewPdfVersion]
  );

  const handleSetQueueSearch = useCallback((value: string) => {
    setQueueSearch(value);
    setPage(1);
  }, []);

  const toggleQueueFilter = useCallback((filter: 'onlyNotSent' | 'onlyPriorityA' | 'onlyValidMx') => {
    if (filter === 'onlyNotSent') setOnlyNotSent((v) => !v);
    else if (filter === 'onlyPriorityA') setOnlyPriorityA((v) => !v);
    else if (filter === 'onlyValidMx') setOnlyValidMx((v) => !v);
    setPage(1);
  }, []);

  const handlePageSizeChange = useCallback((nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  }, []);

  return {
    categories: config?.categories || [],
    smtp: config?.smtp || null,
    profile,
    dailyQuota,
    attachments,
    templates,
    activeTemplateId,
    tplDraft,
    setTplDraft,
    savingTpl,
    autoMatchSector,
    setAutoMatchSector,
    verifyMx,
    setVerifyMx,
    respectDailyLimit,
    setRespectDailyLimit,
    attachCoverLetter,
    setAttachCoverLetter,
    autoGenerateCoverLetter,
    setAutoGenerateCoverLetter,
    businessHoursOnly,
    setBusinessHoursOnly,
    scheduledAt,
    setScheduledAt,
    campaignLimit,
    setCampaignLimit,
    delayMinSec,
    setDelayMinSec,
    delayMaxSec,
    setDelayMaxSec,
    forceResend,
    setForceResend,
    checkedGlobalAttachments,
    queueSearch,
    onlyNotSent,
    onlyPriorityA,
    onlyValidMx,
    queueItems,
    pagination,
    loadingQueue,
    selectedSirens,
    previewSiren,
    previewCompany,
    preview,
    showVarGuide,
    setShowVarGuide,
    focusedField,
    setFocusedField,
    fieldRefs,
    isCampaignRunning: activeJobType === 'mailer' || activeJobType === 'prepare-ai',
    isCancelling: (activeJobType === 'mailer' || activeJobType === 'prepare-ai') && isCancelling,
    progress: activeJobType === 'mailer' || activeJobType === 'prepare-ai' ? progress : null,
    logs: activeJobType === 'mailer' || activeJobType === 'prepare-ai' ? logs : [],
    lastDryRunPreviews,
    clearDryRunPreviews,
    lastBatchAiSirens,
    clearBatchAiSirens,
    generatingPreviewLetter,
    getPreviewCoverLetterPdfUrl,
    handleGeneratePreviewCoverLetter,
    handlePrepareQueueAi,
    resolveTargetSirens,
    setPage,
    handlePageSizeChange,
    handleSetQueueSearch,
    toggleQueueFilter,
    handleSelectTemplate,
    handleSaveTemplate,
    handleCreateTemplate,
    handleDeleteTemplate,
    toggleSectorOnTemplate,
    toggleAttachmentOnTemplate,
    toggleGlobalAttachment,
    insertVariable,
    toggleSelect,
    selectMany,
    clearSelection,
    handleSelectAllQueue,
    handleSelectPreview,
    handleVerifyQueueMx,
    handleLaunchCampaign,
    handleCancelCampaign: cancelActiveJob,
  };
}
