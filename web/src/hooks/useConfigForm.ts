import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { companyService, configService, mailerService } from '../API/services';
import type { BlacklistEntry, BlacklistType, SafeEnvSettings, SenderProfile } from '../utils/types';
import { useConfig } from './useConfig';
import { useSelection } from './useSelection';
import { useUi } from './useUi';

export interface SmtpFormState {
  SMTP_HOST: string;
  SMTP_PORT: string;
  SMTP_SECURE: boolean;
  SMTP_USER: string;
  SMTP_PASSWORD: string;
  IMAP_HOST: string;
  IMAP_PORT: string;
  IMAP_SECURE: boolean;
  IMAP_USER: string;
  IMAP_PASSWORD: string;
  DELAY_MIN_SEC: number;
  DELAY_MAX_SEC: number;
}

export interface KeysFormState {
  SERPER_API_KEY: string;
  HUNTER_API_KEY: string;
  BRAVE_SEARCH_API_KEY: string;
  GOOGLE_PLACES_API_KEY: string;
  FRANCE_TRAVAIL_CLIENT_ID: string;
  FRANCE_TRAVAIL_CLIENT_SECRET: string;
  LBA_API_KEY: string;
  INPI_USERNAME: string;
  INPI_PASSWORD: string;
}

export interface LlmFormState {
  LLM_PROVIDER: string;
  LLM_MODEL: string;
  GEMINI_API_KEY: string;
  GROQ_API_KEY: string;
  MISTRAL_API_KEY: string;
  GITHUB_MODELS_TOKEN: string;
  CEREBRAS_API_KEY: string;
  OPENROUTER_API_KEY: string;
  OPENAI_API_KEY: string;
  ANTHROPIC_API_KEY: string;
}

export interface LocalEnvFormState {
  DATABASE_URL: string;
  API_PORT: string;
  DEFAULT_POSTAL_CODE: string;
  DEFAULT_RADIUS_KM: number;
  ATTACHMENTS_DIR: string;
  OVERPASS_URL: string;
  CHROME_PATH: string;
}

export function useConfigForm() {
  const { notify, askConfirm } = useUi();
  const { clearSelection } = useSelection();
  const {
    config,
    profile,
    dailyQuota,
    attachments,
    refreshConfig,
    refreshAttachments,
    setProfileAndQuota,
    setAttachments,
  } = useConfig();

  const [envInfo, setEnvInfo] = useState<SafeEnvSettings | null>(null);
  const [profileDraft, setProfileDraft] = useState<SenderProfile | null>(profile);
  const [smtpForm, setSmtpForm] = useState<SmtpFormState>({
    SMTP_HOST: '',
    SMTP_PORT: '587',
    SMTP_SECURE: false,
    SMTP_USER: '',
    SMTP_PASSWORD: '',
    IMAP_HOST: '',
    IMAP_PORT: '993',
    IMAP_SECURE: true,
    IMAP_USER: '',
    IMAP_PASSWORD: '',
    DELAY_MIN_SEC: 5,
    DELAY_MAX_SEC: 12,
  });
  const [keysForm, setKeysForm] = useState<KeysFormState>({
    SERPER_API_KEY: '',
    HUNTER_API_KEY: '',
    BRAVE_SEARCH_API_KEY: '',
    GOOGLE_PLACES_API_KEY: '',
    FRANCE_TRAVAIL_CLIENT_ID: '',
    FRANCE_TRAVAIL_CLIENT_SECRET: '',
    LBA_API_KEY: '',
    INPI_USERNAME: '',
    INPI_PASSWORD: '',
  });
  const [llmForm, setLlmForm] = useState<LlmFormState>({
    LLM_PROVIDER: 'auto',
    LLM_MODEL: '',
    GEMINI_API_KEY: '',
    GROQ_API_KEY: '',
    MISTRAL_API_KEY: '',
    GITHUB_MODELS_TOKEN: '',
    CEREBRAS_API_KEY: '',
    OPENROUTER_API_KEY: '',
    OPENAI_API_KEY: '',
    ANTHROPIC_API_KEY: '',
  });
  const [localEnvForm, setLocalEnvForm] = useState<LocalEnvFormState>({
    DATABASE_URL: '',
    API_PORT: '3001',
    DEFAULT_POSTAL_CODE: '',
    DEFAULT_RADIUS_KM: 30,
    ATTACHMENTS_DIR: '',
    OVERPASS_URL: '',
    CHROME_PATH: '',
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [savingKeys, setSavingKeys] = useState(false);
  const [savingLlm, setSavingLlm] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [verifyingSmtp, setVerifyingSmtp] = useState(false);
  const [verifyingImap, setVerifyingImap] = useState(false);
  const [migratingDb, setMigratingDb] = useState(false);
  const [cleaningData, setCleaningData] = useState(false);
  const [parsingCv, setParsingCv] = useState(false);
  const [syncingLinkedin, setSyncingLinkedin] = useState(false);
  const [linkedinTokenDraft, setLinkedinTokenDraft] = useState('');
  const [signatureVersion, setSignatureVersion] = useState(() => String(Date.now()));
  const [blacklist, setBlacklist] = useState<BlacklistEntry[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const signatureInputRef = useRef<HTMLInputElement | null>(null);
  const linkedinPdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (profile) setProfileDraft(profile);
  }, [profile]);

  const loadEnv = useCallback(async () => {
    try {
      const { env } = await configService.getEnvSettings();
      setEnvInfo(env);
      setLocalEnvForm({
        DATABASE_URL: env.DATABASE_URL,
        API_PORT: env.API_PORT || '3001',
        DEFAULT_POSTAL_CODE: env.DEFAULT_POSTAL_CODE || '',
        DEFAULT_RADIUS_KM: Number(env.DEFAULT_RADIUS_KM) || 30,
        ATTACHMENTS_DIR: env.ATTACHMENTS_DIR || '',
        OVERPASS_URL: env.OVERPASS_URL || '',
        CHROME_PATH: env.CHROME_PATH || '',
      });
      setSmtpForm({
        SMTP_HOST: env.SMTP_HOST,
        SMTP_PORT: env.SMTP_PORT || '587',
        SMTP_SECURE: env.SMTP_SECURE,
        SMTP_USER: env.SMTP_USER,
        SMTP_PASSWORD: '',
        IMAP_HOST: env.IMAP_HOST || '',
        IMAP_PORT: env.IMAP_PORT || '993',
        IMAP_SECURE: env.IMAP_SECURE !== false,
        IMAP_USER: env.IMAP_USER || '',
        IMAP_PASSWORD: '',
        DELAY_MIN_SEC: Math.round((env.DELAY_MIN_MS || 5000) / 1000),
        DELAY_MAX_SEC: Math.round((env.DELAY_MAX_MS || 12000) / 1000),
      });
      setKeysForm((prev) => ({
        ...prev,
        INPI_USERNAME: env.INPI_USERNAME || '',
      }));
      setLlmForm((prev) => ({
        ...prev,
        LLM_PROVIDER: env.LLM_PROVIDER || 'auto',
        LLM_MODEL: env.LLM_MODEL || '',
      }));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Impossible de lire .env');
    }
  }, [notify]);

  useEffect(() => {
    void loadEnv();
    companyService
      .getBlacklist()
      .then(setBlacklist)
      .catch(() => {});
  }, [loadEnv]);

  const handleSaveProfile = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!profileDraft) return;
      setSavingProfile(true);
      try {
        const res = await mailerService.saveProfile(profileDraft);
        setProfileAndQuota(res.profile, res.dailyQuota);
        notify('success', 'Profil expéditeur, quota journalier et mots-clés sauvegardés.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur sauvegarde profil.');
      } finally {
        setSavingProfile(false);
      }
    },
    [profileDraft, setProfileAndQuota, notify]
  );

  const handleSaveSmtp = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setSavingSmtp(true);
      try {
        const res = await configService.saveEnvSettings({
          SMTP_HOST: smtpForm.SMTP_HOST,
          SMTP_PORT: smtpForm.SMTP_PORT,
          SMTP_SECURE: smtpForm.SMTP_SECURE,
          SMTP_USER: smtpForm.SMTP_USER,
          SMTP_PASSWORD: smtpForm.SMTP_PASSWORD,
          IMAP_HOST: smtpForm.IMAP_HOST,
          IMAP_PORT: smtpForm.IMAP_PORT,
          IMAP_SECURE: smtpForm.IMAP_SECURE,
          IMAP_USER: smtpForm.IMAP_USER,
          IMAP_PASSWORD: smtpForm.IMAP_PASSWORD,
          DELAY_MIN_MS: Math.max(0, smtpForm.DELAY_MIN_SEC) * 1000,
          DELAY_MAX_MS: Math.max(smtpForm.DELAY_MIN_SEC, smtpForm.DELAY_MAX_SEC) * 1000,
        });
        setEnvInfo(res.env);
        setSmtpForm((prev) => ({ ...prev, SMTP_PASSWORD: '', IMAP_PASSWORD: '' }));
        await refreshConfig();
        notify('success', 'Configuration SMTP & IMAP enregistrée dans .env.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur sauvegarde SMTP.');
      } finally {
        setSavingSmtp(false);
      }
    },
    [smtpForm, refreshConfig, notify]
  );

  const handleSaveKeys = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setSavingKeys(true);
      try {
        const res = await configService.saveEnvSettings({
          SERPER_API_KEY: keysForm.SERPER_API_KEY,
          HUNTER_API_KEY: keysForm.HUNTER_API_KEY,
          BRAVE_SEARCH_API_KEY: keysForm.BRAVE_SEARCH_API_KEY,
          GOOGLE_PLACES_API_KEY: keysForm.GOOGLE_PLACES_API_KEY,
          FRANCE_TRAVAIL_CLIENT_ID: keysForm.FRANCE_TRAVAIL_CLIENT_ID,
          FRANCE_TRAVAIL_CLIENT_SECRET: keysForm.FRANCE_TRAVAIL_CLIENT_SECRET,
          LBA_API_KEY: keysForm.LBA_API_KEY,
          INPI_USERNAME: keysForm.INPI_USERNAME,
          INPI_PASSWORD: keysForm.INPI_PASSWORD,
          DATABASE_URL: localEnvForm.DATABASE_URL,
          API_PORT: localEnvForm.API_PORT,
          DEFAULT_POSTAL_CODE: localEnvForm.DEFAULT_POSTAL_CODE,
          DEFAULT_RADIUS_KM: localEnvForm.DEFAULT_RADIUS_KM,
          ATTACHMENTS_DIR: localEnvForm.ATTACHMENTS_DIR,
          OVERPASS_URL: localEnvForm.OVERPASS_URL,
          CHROME_PATH: localEnvForm.CHROME_PATH,
        });
        setEnvInfo(res.env);
        setKeysForm({
          SERPER_API_KEY: '',
          HUNTER_API_KEY: '',
          BRAVE_SEARCH_API_KEY: '',
          GOOGLE_PLACES_API_KEY: '',
          FRANCE_TRAVAIL_CLIENT_ID: '',
          FRANCE_TRAVAIL_CLIENT_SECRET: '',
          LBA_API_KEY: '',
          INPI_USERNAME: res.env.INPI_USERNAME || '',
          INPI_PASSWORD: '',
        });
        await Promise.all([refreshConfig(), refreshAttachments()]);
        notify('success', 'Clés API et variables .env mises à jour à chaud.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur sauvegarde clés API.');
      } finally {
        setSavingKeys(false);
      }
    },
    [keysForm, localEnvForm, refreshConfig, refreshAttachments, notify]
  );

  const handleSaveLlm = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setSavingLlm(true);
      try {
        const res = await configService.saveEnvSettings({
          LLM_PROVIDER: llmForm.LLM_PROVIDER,
          LLM_MODEL: llmForm.LLM_MODEL,
          GEMINI_API_KEY: llmForm.GEMINI_API_KEY,
          GROQ_API_KEY: llmForm.GROQ_API_KEY,
          MISTRAL_API_KEY: llmForm.MISTRAL_API_KEY,
          GITHUB_MODELS_TOKEN: llmForm.GITHUB_MODELS_TOKEN,
          CEREBRAS_API_KEY: llmForm.CEREBRAS_API_KEY,
          OPENROUTER_API_KEY: llmForm.OPENROUTER_API_KEY,
          OPENAI_API_KEY: llmForm.OPENAI_API_KEY,
          ANTHROPIC_API_KEY: llmForm.ANTHROPIC_API_KEY,
        });
        setEnvInfo(res.env);
        setLlmForm((prev) => ({
          ...prev,
          GEMINI_API_KEY: '',
          GROQ_API_KEY: '',
          MISTRAL_API_KEY: '',
          GITHUB_MODELS_TOKEN: '',
          CEREBRAS_API_KEY: '',
          OPENROUTER_API_KEY: '',
          OPENAI_API_KEY: '',
          ANTHROPIC_API_KEY: '',
        }));
        await refreshConfig();
        notify('success', 'Configuration LLM enregistrée et chaîne de fallback mise à jour.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur sauvegarde LLM.');
      } finally {
        setSavingLlm(false);
      }
    },
    [llmForm, refreshConfig, notify]
  );

  const handleTestLlm = useCallback(async () => {
    setTestingLlm(true);
    try {
      const res = await configService.testLlm();
      notify(res.ok ? 'success' : 'error', res.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Échec test LLM.');
    } finally {
      setTestingLlm(false);
    }
  }, [notify]);

  const handleClearSecret = useCallback(
    async (keyName: string) => {
      const ok = await askConfirm({
        title: 'Effacer la clé API',
        message: `Effacer la clé ${keyName} du fichier .env ?`,
        confirmLabel: 'Effacer',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        const res = await configService.saveEnvSettings({}, [keyName]);
        setEnvInfo(res.env);
        await refreshConfig();
        notify('success', `Clé ${keyName} supprimée.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression clé.');
      }
    },
    [askConfirm, clearSelection, refreshConfig, notify]
  );

  const handleVerifySmtp = useCallback(async () => {
    setVerifyingSmtp(true);
    try {
      const res = await mailerService.verifySmtp();
      notify(res.ok ? 'success' : 'error', res.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Échec vérification SMTP.');
    } finally {
      setVerifyingSmtp(false);
    }
  }, [notify]);

  const handleVerifyImap = useCallback(async () => {
    setVerifyingImap(true);
    try {
      const res = await mailerService.verifyImap();
      notify(res.ok ? 'success' : 'error', res.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Échec vérification IMAP.');
    } finally {
      setVerifyingImap(false);
    }
  }, [notify]);

  const readFileAsBase64 = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve(result.includes(',') ? result.split(',')[1] : result);
      };
      reader.onerror = () => reject(new Error('Lecture du fichier impossible'));
      reader.readAsDataURL(file);
    });

  const handleParseCv = useCallback(
    async (filename: string) => {
      if (!filename) {
        notify('error', 'Choisissez un CV PDF à analyser.');
        return;
      }
      setParsingCv(true);
      try {
        const res = await mailerService.parseCv(filename);
        setProfileDraft(res.profile);
        setProfileAndQuota(res.profile, dailyQuota || { sentToday: 0, dailyLimit: res.profile.dailyLimit });
        notify('success', `CV « ${filename} » analysé et mis en mémoire pour vos lettres de motivation.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur analyse CV.');
      } finally {
        setParsingCv(false);
      }
    },
    [dailyQuota, setProfileAndQuota, notify]
  );

  const handleUploadSignature = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      try {
        const base64 = await readFileAsBase64(file);
        const res = await mailerService.uploadSignature(file.name, base64);
        setProfileDraft(res.profile);
        setProfileAndQuota(res.profile, dailyQuota || { sentToday: 0, dailyLimit: res.profile.dailyLimit });
        setSignatureVersion(String(Date.now()));
        notify('success', 'Signature enregistrée : elle sera apposée sur vos lettres de motivation PDF.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur upload signature.');
      } finally {
        if (signatureInputRef.current) signatureInputRef.current.value = '';
      }
    },
    [dailyQuota, setProfileAndQuota, notify]
  );

  const handleDeleteSignature = useCallback(async () => {
    try {
      const res = await mailerService.deleteSignature();
      setProfileDraft(res.profile);
      setProfileAndQuota(res.profile, dailyQuota || { sentToday: 0, dailyLimit: res.profile.dailyLimit });
      notify('success', 'Signature supprimée.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur suppression signature.');
    }
  }, [dailyQuota, setProfileAndQuota, notify]);

  const handleUploadLinkedinPdf = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setSyncingLinkedin(true);
      try {
        const base64 = await readFileAsBase64(file);
        const res = await mailerService.uploadLinkedinPdf(
          file.name,
          base64,
          profileDraft?.linkedinUrl || ''
        );
        setProfileDraft(res.profile);
        setProfileAndQuota(res.profile, dailyQuota || { sentToday: 0, dailyLimit: res.profile.dailyLimit });
        notify('success', 'Export PDF LinkedIn analysé et mis en mémoire.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur import PDF LinkedIn.');
      } finally {
        setSyncingLinkedin(false);
        if (linkedinPdfInputRef.current) linkedinPdfInputRef.current.value = '';
      }
    },
    [profileDraft?.linkedinUrl, dailyQuota, setProfileAndQuota, notify]
  );

  const handleSyncLinkedinUrl = useCallback(async () => {
    const url = profileDraft?.linkedinUrl?.trim() || '';
    if (!url) {
      notify('error', 'Renseignez votre URL LinkedIn (https://www.linkedin.com/in/...).');
      return;
    }
    setSyncingLinkedin(true);
    try {
      if (linkedinTokenDraft.trim()) {
        const envRes = await configService.saveEnvSettings({
          LINKEDIN_API_TOKEN: linkedinTokenDraft.trim(),
        });
        setEnvInfo(envRes.env);
        setLinkedinTokenDraft('');
      }
      const res = await mailerService.syncLinkedinUrl(url);
      setProfileDraft(res.profile);
      setProfileAndQuota(res.profile, dailyQuota || { sentToday: 0, dailyLimit: res.profile.dailyLimit });
      notify('success', res.message || 'Profil LinkedIn synchronisé.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Échec synchronisation LinkedIn.');
    } finally {
      setSyncingLinkedin(false);
    }
  }, [profileDraft?.linkedinUrl, linkedinTokenDraft, dailyQuota, setProfileAndQuota, notify]);

  const handleSaveLinkedinManual = useCallback(
    async (headline: string, summary: string, skills: string) => {
      setSyncingLinkedin(true);
      try {
        const res = await mailerService.saveLinkedinManual({
          linkedinUrl: profileDraft?.linkedinUrl || '',
          headline,
          summary,
          skills,
        });
        setProfileDraft(res.profile);
        setProfileAndQuota(res.profile, dailyQuota || { sentToday: 0, dailyLimit: res.profile.dailyLimit });
        notify('success', 'Informations LinkedIn enregistrées en mémoire.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur sauvegarde LinkedIn.');
      } finally {
        setSyncingLinkedin(false);
      }
    },
    [profileDraft?.linkedinUrl, dailyQuota, setProfileAndQuota, notify]
  );

  const handleAddBlacklist = useCallback(
    async (type: BlacklistType, value: string, reason: string) => {
      try {
        const next = await companyService.addBlacklist({ type, value, reason });
        setBlacklist(next);
        notify('success', `Ajouté à la blacklist (${type} : ${value}).`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur ajout blacklist.');
      }
    },
    [notify]
  );

  const handleRemoveBlacklist = useCallback(
    async (id: number) => {
      try {
        const next = await companyService.removeBlacklist(id);
        setBlacklist(next);
        notify('success', 'Entrée retirée de la blacklist.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression blacklist.');
      }
    },
    [notify]
  );

  const handleDbInit = useCallback(async () => {
    setMigratingDb(true);
    try {
      const res = await configService.runDbInit();
      await refreshConfig();
      notify(
        res.ok ? 'success' : 'error',
        res.ok ? `PostgreSQL OK : ${res.db.database} (${res.db.version})` : res.db.error || 'Erreur DB'
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur migration PostgreSQL.');
    } finally {
      setMigratingDb(false);
    }
  }, [refreshConfig, notify]);

  const handleFileUpload = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result || '');
            resolve(result.includes(',') ? result.split(',')[1] : result);
          };
          reader.onerror = () => reject(new Error('Lecture du fichier impossible'));
          reader.readAsDataURL(file);
        });
        const nextAttachments = await mailerService.uploadAttachment(file.name, base64);
        setAttachments(nextAttachments);
        notify('success', `Pièce jointe ajoutée : ${file.name}`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur upload.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [setAttachments, notify]
  );

  const handleDeleteAttachment = useCallback(
    async (filename: string) => {
      try {
        const res = await mailerService.deleteAttachment(filename);
        setAttachments(res.attachments);
        if (res.profile) {
          setProfileDraft(res.profile);
          setProfileAndQuota(
            res.profile,
            dailyQuota || { sentToday: 0, dailyLimit: res.profile.dailyLimit }
          );
        }
        notify('success', `Pièce jointe supprimée : ${filename}`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression.');
      }
    },
    [setAttachments, setProfileAndQuota, dailyQuota, notify]
  );

  const handleDeleteRun = useCallback(
    async (runId: number, deleteCompanies: boolean) => {
      const ok = await askConfirm({
        title: deleteCompanies ? `Supprimer Run #${runId} + entreprises` : `Supprimer Run #${runId}`,
        message: deleteCompanies
          ? `Supprimer le lot #${runId} ET toutes les entreprises qui lui sont rattachées ? Si aucun lot ne reste, la numérotation repartira au #1.`
          : `Supprimer uniquement le lot #${runId} (les entreprises restent en base) ? Si aucun lot ne reste, la numérotation repartira au #1.`,
        confirmLabel: deleteCompanies ? 'Supprimer lot + entreprises' : 'Supprimer le lot',
        tone: 'danger',
      });
      if (!ok) return;
      setCleaningData(true);
      try {
        const res = await companyService.deleteRun(runId, deleteCompanies);
        if (deleteCompanies) clearSelection();
        await refreshConfig();
        const extra = deleteCompanies ? ` (${res.deletedCompanies} entreprise(s) supprimée(s))` : '';
        notify(
          'success',
          res.sequenceReset
            ? `Run #${runId} supprimé${extra}. Aucun lot restant : la séquence est réinitialisée à #1.`
            : `Run #${runId} supprimé${extra}.`
        );
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression du lot.');
      } finally {
        setCleaningData(false);
      }
    },
    [askConfirm, clearSelection, refreshConfig, notify]
  );

  const handleDeleteAllRuns = useCallback(
    async (deleteCompanies: boolean) => {
      const runCount = config?.runs.length || 0;
      const ok = await askConfirm({
        title: deleteCompanies ? 'Purger tous les lots et leurs entreprises' : 'Supprimer tous les lots',
        message: deleteCompanies
          ? `Supprimer les ${runCount} lot(s) de recherche ET toutes leurs entreprises rattachées, puis repartir au #1 ?`
          : `Supprimer les ${runCount} lot(s) de recherche (en conservant les entreprises) et repartir au #1 ?`,
        confirmLabel: 'Confirmer la suppression',
        tone: 'danger',
      });
      if (!ok) return;
      setCleaningData(true);
      try {
        const res = await companyService.deleteAllRuns(deleteCompanies);
        if (deleteCompanies) clearSelection();
        await refreshConfig();
        const extra = deleteCompanies ? ` et ${res.deletedCompanies} entreprise(s)` : '';
        notify(
          'success',
          `${res.deletedRuns} lot(s)${extra} supprimé(s). Numérotation réinitialisée à #1.`
        );
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression des lots.');
      } finally {
        setCleaningData(false);
      }
    },
    [config?.runs.length, askConfirm, clearSelection, refreshConfig, notify]
  );

  const handlePurgeCompaniesWithoutEmail = useCallback(async () => {
    const ok = await askConfirm({
      title: 'Supprimer les entreprises sans email',
      message: 'Supprimer définitivement toutes les entreprises qui n’ont aucune adresse email en base ?',
      confirmLabel: 'Supprimer sans email',
      tone: 'danger',
    });
    if (!ok) return;
    setCleaningData(true);
    try {
      const res = await companyService.purgeWithoutEmail();
      clearSelection();
      await refreshConfig();
      notify('success', `${res.deleted} entreprise(s) sans email supprimée(s).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur nettoyage entreprises.');
    } finally {
      setCleaningData(false);
    }
  }, [askConfirm, clearSelection, refreshConfig, notify]);

  const handlePurgeEmailLogs = useCallback(
    async (status: 'failed' | 'all') => {
      const ok = await askConfirm({
        title: status === 'all' ? 'Vider tout l’historique d’envois' : 'Purger les échecs SMTP',
        message:
          status === 'all'
            ? 'Supprimer définitivement tout l’historique des emails envoyés (table email_logs) ?'
            : 'Supprimer toutes les entrées en échec SMTP de l’historique ?',
        confirmLabel: status === 'all' ? 'Tout vider' : 'Purger les échecs',
        tone: 'danger',
      });
      if (!ok) return;
      setCleaningData(true);
      try {
        const res = await mailerService.purgeEmailLogs(status);
        await refreshConfig();
        notify('success', `${res.deleted} entrée(s) supprimée(s) de l’historique.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur purge historique.');
      } finally {
        setCleaningData(false);
      }
    },
    [askConfirm, clearSelection, refreshConfig, notify]
  );

  return {
    envInfo,
    profileDraft,
    setProfileDraft,
    smtpForm,
    setSmtpForm,
    keysForm,
    setKeysForm,
    llmForm,
    setLlmForm,
    localEnvForm,
    setLocalEnvForm,
    attachments,
    runs: config?.runs || [],
    counts: config?.counts || null,
    credits: config?.credits || null,
    dbStatus: config?.db || null,
    dailyQuota,
    savingProfile,
    savingSmtp,
    savingKeys,
    savingLlm,
    testingLlm,
    verifyingSmtp,
    verifyingImap,
    migratingDb,
    cleaningData,
    parsingCv,
    syncingLinkedin,
    linkedinTokenDraft,
    setLinkedinTokenDraft,
    signatureVersion,
    signatureImageUrl: profileDraft?.signatureFilename
      ? mailerService.getSignatureImageUrl(signatureVersion)
      : '',
    blacklist,
    fileInputRef,
    signatureInputRef,
    linkedinPdfInputRef,
    handleSaveProfile,
    handleSaveSmtp,
    handleSaveKeys,
    handleSaveLlm,
    handleTestLlm,
    handleClearSecret,
    handleVerifySmtp,
    handleVerifyImap,
    handleDbInit,
    handleFileUpload,
    handleDeleteAttachment,
    handleParseCv,
    handleUploadSignature,
    handleDeleteSignature,
    handleUploadLinkedinPdf,
    handleSyncLinkedinUrl,
    handleSaveLinkedinManual,
    handleAddBlacklist,
    handleRemoveBlacklist,
    handleDeleteRun,
    handleDeleteAllRuns,
    handlePurgeCompaniesWithoutEmail,
    handlePurgeEmailLogs,
  };
}
