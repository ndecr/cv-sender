export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function formatDateTimeFr(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const COMPANY_STATUS_OPTIONS = [
  { value: 'new' as const, label: 'Nouveau' },
  { value: 'to_contact' as const, label: 'À contacter' },
  { value: 'sent' as const, label: 'Envoyé' },
  { value: 'replied' as const, label: 'Répondu' },
  { value: 'interview' as const, label: 'Entretien' },
  { value: 'ignored' as const, label: 'Ignoré' },
];

export const FOLLOWUP_STATUS_OPTIONS = [
  { value: 'sent' as const, label: 'Envoyé' },
  { value: 'replied' as const, label: 'Répondu' },
  { value: 'interview' as const, label: 'Entretien' },
  { value: 'ignored' as const, label: 'Refus / Clos' },
];

export function getPriorityBadgeClass(priorite: string): string {
  if (priorite === 'A') return 'badge-a';
  if (priorite === 'B') return 'badge-b';
  return 'badge-c';
}

export function getMxDotClass(mxValid: boolean | null | undefined): string {
  if (mxValid === true) return 'valid';
  if (mxValid === false) return 'invalid';
  return 'unknown';
}

export function getMxDotTitle(mxValid: boolean | null | undefined): string {
  if (mxValid === true) return 'DNS MX valide';
  if (mxValid === false) return 'DNS MX invalide (risque de bounce)';
  return 'MX non encore vérifié';
}
