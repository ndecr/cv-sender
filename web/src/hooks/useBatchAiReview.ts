import { useCallback, useState } from 'react';
import { companyService, mailerService } from '../API/services';
import type { AiReviewItem } from '../utils/types';
import { useUi } from './useUi';

export function useBatchAiReview() {
  const { notify } = useUi();
  const [items, setItems] = useState<AiReviewItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const openReviewForSirens = useCallback(
    async (sirens: string[]) => {
      if (sirens.length === 0) return;
      setLoading(true);
      setOpen(true);
      try {
        const list = await companyService.getAiReviewQueue(sirens);
        setItems(list);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Impossible de charger la file de relecture IA.');
        setOpen(false);
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  const saveReviewItem = useCallback(
    async (
      siren: string,
      payload: {
        icebreaker: string;
        letterSubject?: string;
        letterSalutation?: string;
        letterParagraphs?: string[];
      }
    ) => {
      setSaving(true);
      try {
        await companyService.patch(siren, { icebreaker: payload.icebreaker });
        let updatedLetter = null;
        if (payload.letterParagraphs && payload.letterParagraphs.length > 0) {
          const res = await mailerService.updateCoverLetter(siren, {
            subject: payload.letterSubject || '',
            salutation: payload.letterSalutation || 'Madame, Monsieur,',
            paragraphs: payload.letterParagraphs,
          });
          updatedLetter = res.coverLetter;
        }
        setItems((prev) =>
          prev.map((it) =>
            it.siren === siren
              ? {
                  ...it,
                  icebreaker: payload.icebreaker,
                  coverLetter: updatedLetter || it.coverLetter,
                }
              : it
          )
        );
        notify('success', 'Accroche et lettre PDF sauvegardées.');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Erreur sauvegarde relecture IA.');
      } finally {
        setSaving(false);
      }
    },
    [notify]
  );

  const getPdfUrl = useCallback(
    (siren: string, cacheBuster = '') => mailerService.getCoverLetterPdfUrl(siren, cacheBuster),
    []
  );

  return {
    items,
    open,
    loading,
    saving,
    openReviewForSirens,
    closeReview: () => setOpen(false),
    saveReviewItem,
    getPdfUrl,
  };
}
