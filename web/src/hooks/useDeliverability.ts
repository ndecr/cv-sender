import { useCallback, useState } from 'react';
import { mailerService } from '../API/services';
import type { DomainDeliverabilityAudit, SpamCheckReport, WarmupStatus } from '../utils/types';
import { useUi } from './useUi';

export function useDeliverability() {
  const { notify } = useUi();
  const [dnsAudit, setDnsAudit] = useState<DomainDeliverabilityAudit | null>(null);
  const [warmup, setWarmup] = useState<WarmupStatus | null>(null);
  const [auditingDns, setAuditingDns] = useState(false);

  const [spamReport, setSpamReport] = useState<SpamCheckReport | null>(null);
  const [checkingSpam, setCheckingSpam] = useState(false);

  const runDnsAudit = useCallback(async () => {
    setAuditingDns(true);
    try {
      const res = await mailerService.getDeliverabilityAudit();
      setDnsAudit(res.dnsAudit);
      setWarmup(res.warmup);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Échec de l’audit DNS.');
    } finally {
      setAuditingDns(false);
    }
  }, [notify]);

  const runSpamCheck = useCallback(
    async (payload: { subject: string; message: string; signature: string; attachments: string[] }) => {
      setCheckingSpam(true);
      try {
        const res = await mailerService.checkTemplateSpam(payload);
        setSpamReport(res);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Échec de l’analyse anti-spam.');
      } finally {
        setCheckingSpam(false);
      }
    },
    [notify]
  );

  return {
    dnsAudit,
    warmup,
    auditingDns,
    runDnsAudit,
    spamReport,
    checkingSpam,
    runSpamCheck,
  };
}
