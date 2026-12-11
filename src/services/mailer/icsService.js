function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIcsUtc(date) {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Génère un fichier calendrier RFC 5545 (.ics) compatible Apple Calendar, Google Calendar et Outlook.
 */
export function buildInterviewIcs({
  company,
  dateIso = null,
  durationMinutes = 45,
  title = '',
  notes = '',
} = {}) {
  const brand = company?.nom_marque || company?.raison_sociale || 'Entreprise';
  const startRaw = dateIso || company?.next_followup_at || new Date(Date.now() + 86_400_000).toISOString();
  const start = new Date(startRaw);
  const validStart = Number.isNaN(start.getTime()) ? new Date(Date.now() + 86_400_000) : start;
  const duration = Math.max(15, Math.min(240, Number(durationMinutes) || 45));
  const end = new Date(validStart.getTime() + duration * 60_000);

  const isInterview = company?.status === 'interview';
  const summary =
    String(title || '').trim() ||
    (isInterview ? `Entretien — ${brand}` : `Suivi candidature — ${brand}`);

  const descriptionParts = [];
  if (company?.poste) descriptionParts.push(`Poste : ${company.poste}`);
  if (company?.contact_name) descriptionParts.push(`Contact : ${company.contact_name}`);
  if (company?.email) descriptionParts.push(`Email : ${company.email}`);
  if (company?.telephone) descriptionParts.push(`Tél : ${company.telephone}`);
  if (company?.site_web) descriptionParts.push(`Site : ${company.site_web}`);
  if (notes || company?.notes) descriptionParts.push(`Notes : ${notes || company.notes}`);

  const location = [company?.adresse_postale, company?.code_postal, company?.commune].filter(Boolean).join(' ').trim();
  const uid = `cv-sender-${company?.siren || 'evt'}-${validStart.getTime()}@cv-sender.local`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CV Sender//Suivi Candidatures//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(validStart)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
    location ? `LOCATION:${escapeIcsText(location)}` : null,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return `${lines.join('\r\n')}\r\n`;
}
