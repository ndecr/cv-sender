import { getCoverLetterBySiren, getSenderProfile, listCompanies } from '../../models/index.js';
import { isAbortError } from '../../utils/index.js';
import { generateCompanyIcebreaker, generateCoverLetterForCompany } from './coverLetterService.js';

/**
 * Génère par lot (job SSE annulable) les accroches {{icebreaker}} et/ou lettres de motivation PDF
 * avant envoi, afin de permettre une relecture complète dans la modale de validation.
 */
export async function runBatchAiPreparation({
  sirens = [],
  generateIcebreaker = true,
  generateCoverLetter = true,
  overwriteExisting = false,
  signal = null,
  onLog = () => {},
  onProgress = () => {},
}) {
  const [companies, profile] = await Promise.all([listCompanies({ sirens }), getSenderProfile()]);
  const total = companies.length;
  let icebreakersGenerated = 0;
  let coverLettersGenerated = 0;
  let skipped = 0;
  let errors = 0;

  onLog(`Préparation IA par lot démarrée pour ${total} entreprise(s).`);

  for (let i = 0; i < total; i += 1) {
    if (signal?.aborted) {
      onLog('Préparation IA annulée par l’utilisateur.');
      break;
    }

    const company = companies[i];
    const label = company.nom_marque || company.raison_sociale;
    onProgress({
      step: 'prepare-ai',
      done: i,
      total,
      percent: Math.round((i / Math.max(1, total)) * 100),
      message: `${i + 1}/${total} — ${label}`,
    });

    try {
      let didWork = false;
      if (generateIcebreaker && (overwriteExisting || !String(company.icebreaker || '').trim())) {
        onLog(`[${i + 1}/${total}] Accroche IA pour ${label}…`);
        await generateCompanyIcebreaker(company, profile, signal);
        icebreakersGenerated += 1;
        didWork = true;
      }

      if (signal?.aborted) break;

      if (generateCoverLetter) {
        const existingLetter = await getCoverLetterBySiren(company.siren);
        if (overwriteExisting || !existingLetter) {
          onLog(`[${i + 1}/${total}] Lettre PDF IA pour ${label}…`);
          await generateCoverLetterForCompany(company, profile, { signal });
          coverLettersGenerated += 1;
          didWork = true;
        }
      }

      if (!didWork) {
        skipped += 1;
      }
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        onLog('Préparation IA interrompue.');
        break;
      }
      errors += 1;
      onLog(`[${i + 1}/${total}] Échec sur ${label} : ${err.message}`);
    }
  }

  onProgress({
    step: 'done',
    done: total,
    total,
    percent: 100,
    message: `${icebreakersGenerated} accroche(s), ${coverLettersGenerated} lettre(s) PDF`,
  });

  return {
    total,
    icebreakersGenerated,
    coverLettersGenerated,
    skipped,
    errors,
    sirens: companies.map((c) => c.siren),
  };
}

/**
 * Charge les entreprises + leurs lettres de motivation pour la file de relecture Précédent / Suivant.
 */
export async function getAiReviewQueue(sirens = []) {
  const companies = await listCompanies({ sirens });
  const items = await Promise.all(
    companies.map(async (c) => {
      const coverLetter = await getCoverLetterBySiren(c.siren);
      return {
        siren: c.siren,
        nom_marque: c.nom_marque || c.raison_sociale,
        email: c.email || '',
        contact_name: c.contact_name || '',
        poste: c.poste || '',
        commune: c.commune || '',
        secteur: c.secteur || '',
        icebreaker: c.icebreaker || '',
        coverLetter,
      };
    })
  );
  return { items };
}
