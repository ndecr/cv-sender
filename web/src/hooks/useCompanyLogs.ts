import { useEffect, useState } from 'react';
import { companyService } from '../API/services';
import type { EmailLogEntry } from '../utils/types';

export function useCompanyLogs(siren: string | null) {
  const [logs, setLogs] = useState<EmailLogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!siren) {
      setLogs([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    companyService
      .getLogs(siren)
      .then((res) => {
        if (!cancelled) setLogs(res);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [siren]);

  return { logs, loading };
}
