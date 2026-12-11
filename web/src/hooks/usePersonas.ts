import { useCallback, useEffect, useState } from 'react';
import { mailerService } from '../API/services';
import type { CandidatePersona } from '../utils/types';
import { useConfig } from './useConfig';
import { useUi } from './useUi';

export function usePersonas() {
  const { notify } = useUi();
  const { refreshConfig, refreshProfile } = useConfig();
  const [personas, setPersonas] = useState<CandidatePersona[]>([]);
  const [activePersonaId, setActivePersonaId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadPersonas = useCallback(async () => {
    setLoading(true);
    try {
      const res = await mailerService.listPersonas();
      setPersonas(res.personas);
      setActivePersonaId(res.activePersonaId);
    } catch {
      // Silencieux au chargement initial
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPersonas();
  }, [loadPersonas]);

  const createPersona = useCallback(
    async (payload: {
      name: string;
      defaultPoste: string;
      cvFilename?: string;
      stackKeywords?: string;
      defaultTemplateId?: number | null;
    }) => {
      try {
        const res = await mailerService.createPersona(payload);
        setPersonas(res.personas);
        notify('success', `Profil « ${res.persona.name} » créé.`);
        return res.persona;
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur création du profil.');
        return null;
      }
    },
    [notify]
  );

  const activatePersona = useCallback(
    async (id: number) => {
      setBusyId(id);
      try {
        const res = await mailerService.activatePersona(id);
        setPersonas(res.personas);
        setActivePersonaId(res.persona.id);
        await Promise.all([refreshConfig(), refreshProfile()]);
        notify('success', `Profil actif basculé sur « ${res.persona.name} ».`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur activation du profil.');
      } finally {
        setBusyId(null);
      }
    },
    [notify, refreshConfig, refreshProfile]
  );

  const parsePersonaCv = useCallback(
    async (id: number, filename?: string) => {
      setBusyId(id);
      try {
        const res = await mailerService.parsePersonaCv(id, filename);
        setPersonas(res.personas);
        await refreshProfile();
        notify('success', `CV analysé pour « ${res.persona.name} ».`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur analyse CV du profil.');
      } finally {
        setBusyId(null);
      }
    },
    [notify, refreshProfile]
  );

  const updatePersonaCv = useCallback(
    async (id: number, cvFilename: string) => {
      setBusyId(id);
      try {
        const res = await mailerService.updatePersona(id, { cvFilename });
        setPersonas(res.personas);
        if (id === activePersonaId) {
          await mailerService.activatePersona(id);
          await refreshProfile();
        }
        notify('success', `CV associé mis à jour pour « ${res.persona.name} ».`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur mise à jour du CV.');
      } finally {
        setBusyId(null);
      }
    },
    [activePersonaId, notify, refreshProfile]
  );

  const removePersona = useCallback(
    async (id: number) => {
      setBusyId(id);
      try {
        const res = await mailerService.deletePersona(id);
        setPersonas(res.personas);
        setActivePersonaId(res.profile?.activePersonaId || null);
        await refreshConfig();
        notify('success', 'Profil supprimé.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur suppression du profil.');
      } finally {
        setBusyId(null);
      }
    },
    [notify, refreshConfig]
  );

  return {
    personas,
    activePersonaId,
    loading,
    busyId,
    loadPersonas,
    createPersona,
    activatePersona,
    updatePersonaCv,
    parsePersonaCv,
    removePersona,
  };
}
