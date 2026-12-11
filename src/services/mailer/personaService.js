import {
  activatePersona,
  clearDeletedCvReferences,
  getPersonaById,
  getSenderProfile,
  listPersonas,
  saveCvParsedProfile,
  savePersonaCvParsed,
  updatePersona,
} from '../../models/index.js';
import { extractAndStructureCvAttachment } from './candidateProfileService.js';
import { listAttachments } from './mailerService.js';

/**
 * Nettoie automatiquement tout cv_filename pointant vers un PDF supprimé du disque
 * (sur sender_profile et sur tous les personas) et bascule vers le PDF disponible.
 */
export async function listReconciledPersonas() {
  const pdfFiles = listAttachments()
    .map((a) => a.filename)
    .filter((f) => f.toLowerCase().endsWith('.pdf'));
  const pdfSet = new Set(pdfFiles);
  const fallbackPdf = pdfFiles[0] || '';

  const [profile, personas] = await Promise.all([getSenderProfile(), listPersonas()]);
  let changed = false;

  if (profile?.cvFilename && !pdfSet.has(profile.cvFilename)) {
    await clearDeletedCvReferences(profile.cvFilename, fallbackPdf);
    changed = true;
  }

  for (const p of personas) {
    if (p.cvFilename && !pdfSet.has(p.cvFilename)) {
      const replacement = p.isDefault || p.id === profile?.activePersonaId ? fallbackPdf : '';
      await updatePersona(p.id, { cvFilename: replacement });
      await savePersonaCvParsed(p.id, replacement, null);
      changed = true;
    } else if (!p.cvFilename && p.id === profile?.activePersonaId && fallbackPdf) {
      await updatePersona(p.id, { cvFilename: fallbackPdf });
      changed = true;
    }
  }

  if (!changed) {
    return { personas, profile };
  }
  const [freshPersonas, freshProfile] = await Promise.all([listPersonas(), getSenderProfile()]);
  return { personas: freshPersonas, profile: freshProfile };
}

/**
 * Analyse le CV PDF rattaché à un persona précis (Passe 1) et synchronise sender_profile si ce persona est actif.
 */
export async function parsePersonaCv(personaId, overrideFilename = '') {
  const { personas } = await listReconciledPersonas();
  const persona = personas.find((p) => p.id === Number(personaId)) || (await getPersonaById(personaId));
  if (!persona) {
    throw new Error('Profil candidat (persona) introuvable.');
  }

  const pdfFiles = listAttachments()
    .map((a) => a.filename)
    .filter((f) => f.toLowerCase().endsWith('.pdf'));
  const requested = String(overrideFilename || persona.cvFilename || '').trim();
  const filename = pdfFiles.includes(requested) ? requested : pdfFiles[0] || requested;

  const { safeName, parsed } = await extractAndStructureCvAttachment(filename);
  const updatedPersona = await savePersonaCvParsed(persona.id, safeName, parsed);

  const senderProfile = await getSenderProfile();
  let updatedProfile = senderProfile;
  if (senderProfile?.activePersonaId === persona.id) {
    updatedProfile = await saveCvParsedProfile(safeName, parsed);
  }

  return { persona: updatedPersona, profile: updatedProfile, parsed };
}

export async function switchActivePersona(personaId) {
  await listReconciledPersonas();
  const res = await activatePersona(personaId);
  if (!res) {
    throw new Error('Profil candidat (persona) introuvable.');
  }
  return res;
}
