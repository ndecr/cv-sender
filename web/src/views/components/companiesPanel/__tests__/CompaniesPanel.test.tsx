import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CompaniesPanel } from '..';
import type { Company, CompanyStats } from '../../../../utils/types';

const SAMPLE_COMPANY: Company = {
  siren: '900000001',
  siret: '90000000100011',
  raison_sociale: 'ALPHA TECH SAS',
  nom_commercial: 'Alpha Tech',
  nom_marque: 'Alpha Tech',
  dirigeant: 'Jean Martin',
  contact_name: 'Claire Dev',
  poste: '',
  code_naf: '62.01Z',
  activite: '62.01Z - Programmation informatique',
  secteur_id: 'tech',
  secteur: 'Tech & Logiciel',
  score: 92,
  priorite: 'A',
  email: 'recrutement@alpha.fr',
  all_emails: ['recrutement@alpha.fr'],
  mx_valid: true,
  telephone: '05 46 00 00 01',
  site_web: 'https://alpha.fr',
  page_recrutement: 'https://alpha.fr/jobs',
  linkedin_url: '',
  detected_keywords: ['react', 'typescript'],
  is_hiring_tech: true,
  adresse_postale: '1 rue du Port',
  code_postal: '69001',
  commune: 'LYON',
  effectif: '20 à 49 salariés',
  tranche_effectif_code: '12',
  categorie_entreprise: 'PME',
  date_creation: '2020-01-01',
  est_siege_dans_rayon: 'oui',
  distance_km: 2.4,
  opposition_prospection: 'non',
  source_contact: 'site_web',
  status: 'new',
  notes: '',
  last_run_id: 1,
  enriched_at: '2026-01-01T00:00:00Z',
  sent_count: 0,
  last_sent_at: null,
};

const SAMPLE_STATS: CompanyStats = {
  total: 42,
  emails: 20,
  jobEmails: 8,
  phones: 15,
  websites: 30,
  jobPages: 6,
  hiringTech: 6,
  priorityA: 10,
  priorityB: 12,
  sent: 3,
  toContact: 5,
  unenriched: 12,
};

function makeProps(overrides: Partial<Parameters<typeof CompaniesPanel>[0]> = {}) {
  return {
    companies: [SAMPLE_COMPANY],
    pagination: { page: 1, pageSize: 25, total: 42, totalPages: 2 },
    stats: SAMPLE_STATS,
    sectors: [{ name: 'Tech & Logiciel', count: 42 }],
    runs: [],
    activeRunId: null,
    searchInput: '',
    sectorFilter: 'all',
    statusFilter: 'all',
    priorityFilter: 'all' as const,
    onlyWithEmail: false,
    onlyJobEmail: false,
    onlyHiringTech: false,
    onlyUnenriched: false,
    sortKey: 'score' as const,
    sortDir: 'desc' as const,
    loading: false,
    selectingAllFiltered: false,
    isRunning: false,
    progress: null,
    logs: [],
    selectedSirens: new Set<string>(),
    onSearchChange: vi.fn(),
    onSelectRun: vi.fn(),
    onSectorChange: vi.fn(),
    onStatusChange: vi.fn(),
    onPriorityChange: vi.fn(),
    onToggleFilter: vi.fn(),
    onSort: vi.fn(),
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    onToggleSelect: vi.fn(),
    onSelectMany: vi.fn(),
    onSelectAllFiltered: vi.fn(),
    onClearSelection: vi.fn(),
    onSaveCompanyField: vi.fn(),
    onBulkStatus: vi.fn(),
    onVerifyMx: vi.fn(),
    onOpenDrawer: vi.fn(),
    onOpenAddModal: vi.fn(),
    onCancel: vi.fn(),
    onEnrichSelected: vi.fn(),
    onOpenInMailer: vi.fn(),
    onDeleteSelected: vi.fn(),
    onDownloadExport: vi.fn(),
    ...overrides,
  };
}

describe('CompaniesPanel', () => {
  it('affiche les KPI, la bannière multi-pages et sauvegarde les éditions inline au blur', () => {
    const props = makeProps();
    render(<CompaniesPanel {...props} />);

    // Bannière multi-pages (42 résultats vs 1 affiché)
    const selectAllBtn = screen.getByRole('button', {
      name: /Sélectionner les 42 résultats filtrés/i,
    });
    fireEvent.click(selectAllBtn);
    expect(props.onSelectAllFiltered).toHaveBeenCalledTimes(1);

    // Édition inline de l'email
    const emailInput = screen.getByLabelText('Adresse email');
    fireEvent.change(emailInput, { target: { value: 'jobs@alpha.fr' } });
    fireEvent.blur(emailInput);
    expect(props.onSaveCompanyField).toHaveBeenCalledWith('900000001', { email: 'jobs@alpha.fr' });

    // Filtre chip
    fireEvent.click(screen.getByRole('button', { name: 'Avec email' }));
    expect(props.onToggleFilter).toHaveBeenCalledWith('onlyWithEmail');
  });

  it('affiche un état vide explicite quand aucun résultat ne correspond', () => {
    render(
      <CompaniesPanel
        {...makeProps({
          companies: [],
          pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 },
        })}
      />
    );
    expect(screen.getByText('Aucun résultat pour ces filtres')).toBeInTheDocument();
  });
});
