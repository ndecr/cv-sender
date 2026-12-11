import { useCallback, useEffect, useState } from 'react';
import { enrichmentService, mailerService } from '../API/services';
import type { CoverLetter } from '../utils/types';
import { useUi } from './useUi';

export function useCompanyCoverLetter(
  siren: string | null,
  onIcebreakerUpdated?: (siren: string, icebreaker: string) => void
) {
  const { notify } = useUi();
  const [coverLetter, setCoverLetter] = useState<CoverLetter | null>(null);
  const [hasPdf, setHasPdf] = useState(false);
  const [pdfVersion, setPdfVersion] = useState(() => String(Date.now()));
  const [loadingLetter, setLoadingLetter] = useState(false);
  const [generatingLetter, setGeneratingLetter] = useState(false);
  const [savingLetter, setSavingLetter] = useState(false);
  const [generatingIcebreaker, setGeneratingIcebreaker] = useState(false);

  useEffect(() => {
    if (!siren) {
      setCoverLetter(null);
      setHasPdf(false);
      return;
    }
    let cancelled = false;
    setLoadingLetter(true);
    mailerService
      .getCoverLetter(siren)
      .then((res) => {
        if (cancelled) return;
        setCoverLetter(res.coverLetter);
        setHasPdf(res.hasPdf);
      })
      .catch(() => {
        if (!cancelled) {
          setCoverLetter(null);
          setHasPdf(false);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLetter(false);
      });

    return () => {
      cancelled = true;
    };
  }, [siren]);

  const handleGenerateIcebreaker = useCallback(async () => {
    if (!siren) return;
    setGeneratingIcebreaker(true);
    try {
      const res = await enrichmentService.generateIcebreaker(siren);
      onIcebreakerUpdated?.(siren, res.icebreaker);
      notify('success', `Accroche IA générée (${res.provider}).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Impossible de générer l’accroche IA.');
    } finally {
      setGeneratingIcebreaker(false);
    }
  }, [siren, onIcebreakerUpdated, notify]);

  const handleGenerateCoverLetter = useCallback(async () => {
    if (!siren) return;
    setGeneratingLetter(true);
    try {
      const res = await mailerService.generateCoverLetter(siren);
      setCoverLetter(res.coverLetter);
      setHasPdf(res.hasPdf);
      setPdfVersion(String(Date.now()));
      notify('success', 'Lettre de motivation personnalisée générée au format PDF A4.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur génération lettre de motivation.');
    } finally {
      setGeneratingLetter(false);
    }
  }, [siren, notify]);

  const handleSaveCoverLetter = useCallback(
    async (subject: string, salutation: string, bodyText: string) => {
      if (!siren) return;
      const paragraphs = bodyText
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      setSavingLetter(true);
      try {
        const res = await mailerService.updateCoverLetter(siren, { subject, salutation, paragraphs });
        setCoverLetter(res.coverLetter);
        setHasPdf(res.hasPdf);
        setPdfVersion(String(Date.now()));
        notify('success', 'Lettre modifiée et PDF regénéré.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur mise à jour lettre PDF.');
      } finally {
        setSavingLetter(false);
      }
    },
    [siren, notify]
  );

  const handleDeleteCoverLetter = useCallback(async () => {
    if (!siren) return;
    try {
      await mailerService.deleteCoverLetter(siren);
      setCoverLetter(null);
      setHasPdf(false);
      notify('success', 'Lettre de motivation supprimée.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur suppression lettre.');
    }
  }, [siren, notify]);

  return {
    coverLetter,
    hasPdf,
    pdfUrl: siren && hasPdf ? mailerService.getCoverLetterPdfUrl(siren, pdfVersion) : '',
    loadingLetter,
    generatingLetter,
    savingLetter,
    generatingIcebreaker,
    handleGenerateIcebreaker,
    handleGenerateCoverLetter,
    handleSaveCoverLetter,
    handleDeleteCoverLetter,
  };
}
