import type { Company, SenderProfile } from '../types';

export interface TemplateVariableDef {
  token: string;
  label: string;
  description: string;
  fallbackExample: string;
  resolveExample: (company: Company | null, profile: SenderProfile | null) => string;
}

export const TEMPLATE_VARIABLES: TemplateVariableDef[] = [
  {
    token: '{{companyName}}',
    label: 'Entreprise',
    description: 'Nom de marque nettoyé de l’entreprise ciblée',
    fallbackExample: 'Acme Tech',
    resolveExample: (c) => (c ? c.nom_marque || c.nom_commercial || c.raison_sociale : 'Acme Tech'),
  },
  {
    token: '{{poste}}',
    label: 'Poste visé',
    description: 'Poste défini sur l’entreprise (ou poste par défaut de Configuration)',
    fallbackExample: 'Développeur Full-Stack',
    resolveExample: (c, p) => c?.poste || p?.defaultPoste || 'Développeur Full-Stack',
  },
  {
    token: '{{contactName}}',
    label: 'Nom du contact',
    description: 'Prénom et nom du dirigeant/contact (si vide → utilise la formule par défaut)',
    fallbackExample: 'Camille Durand',
    resolveExample: (c) => (c ? c.contact_name || '(vide → formule par défaut)' : 'Camille Durand'),
  },
  {
    token: '{{senderName}}',
    label: 'Votre nom',
    description: 'Votre prénom et nom (définis dans Configuration)',
    fallbackExample: 'Alex Martin',
    resolveExample: (_c, p) =>
      p ? `${p.firstName} ${p.lastName}`.trim() || 'Votre Nom' : 'Alex Martin',
  },
  {
    token: '{{secteur}}',
    label: 'Secteur',
    description: 'Catégorie d’activité lisible de l’entreprise',
    fallbackExample: 'Tech & Logiciel',
    resolveExample: (c) => c?.secteur || 'Tech & Logiciel',
  },
  {
    token: '{{ville}}',
    label: 'Ville',
    description: 'Commune où est située l’entreprise',
    fallbackExample: 'LYON',
    resolveExample: (c) => c?.commune || 'LYON',
  },
  {
    token: '{{effectif}}',
    label: 'Effectif',
    description: 'Tranche de taille de l’entreprise',
    fallbackExample: '20 à 49 salariés',
    resolveExample: (c) => c?.effectif || '20 à 49 salariés',
  },
  {
    token: '{{icebreaker}}',
    label: 'Accroche IA',
    description: 'Phrase personnalisée générée par IA dans la fiche de l’entreprise',
    fallbackExample: 'Votre positionnement sur les solutions métiers locales rejoint directement mon expérience.',
    resolveExample: (c) =>
      c?.icebreaker || '(générer dans Fiche → Accroche IA)',
  },
];
