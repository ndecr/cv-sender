import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { configService, mailerService } from '../../API/services';
import type {
  AppConfig,
  AttachmentFile,
  DailyQuota,
  SenderProfile,
} from '../../utils/types';
import { UiContext } from '../uiContext';
import { ConfigContext, type ConfigContextValue } from './ConfigContext';

export function ConfigProvider({ children }: { children: ReactNode }) {
  const ui = useContext(UiContext);
  const notify = ui?.notify;

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [profile, setProfile] = useState<SenderProfile | null>(null);
  const [dailyQuota, setDailyQuota] = useState<DailyQuota | null>(null);
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [loadingConfig, setLoadingConfig] = useState(true);

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await configService.getConfig();
      setConfig(cfg);
      setDailyQuota(cfg.dailyQuota);
    } catch (err) {
      notify?.('error', err instanceof Error ? err.message : 'Serveur API inaccessible.');
    } finally {
      setLoadingConfig(false);
    }
  }, [notify]);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await mailerService.getProfile();
      setProfile(res.profile);
      setDailyQuota(res.dailyQuota);
    } catch (err) {
      notify?.('error', err instanceof Error ? err.message : 'Erreur chargement profil.');
    }
  }, [notify]);

  const refreshAttachments = useCallback(async () => {
    try {
      const list = await mailerService.getAttachments();
      setAttachments(list);
    } catch (err) {
      notify?.('error', err instanceof Error ? err.message : 'Erreur chargement pièces jointes.');
    }
  }, [notify]);

  const setProfileAndQuota = useCallback((nextProfile: SenderProfile, nextQuota: DailyQuota) => {
    setProfile(nextProfile);
    setDailyQuota(nextQuota);
  }, []);

  useEffect(() => {
    void Promise.all([refreshConfig(), refreshProfile(), refreshAttachments()]);
  }, [refreshConfig, refreshProfile, refreshAttachments]);

  const value = useMemo<ConfigContextValue>(
    () => ({
      config,
      profile,
      dailyQuota,
      attachments,
      loadingConfig,
      refreshConfig,
      refreshProfile,
      refreshAttachments,
      setProfileAndQuota,
      setAttachments,
    }),
    [
      config,
      profile,
      dailyQuota,
      attachments,
      loadingConfig,
      refreshConfig,
      refreshProfile,
      refreshAttachments,
      setProfileAndQuota,
    ]
  );

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}
