import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AppConfig, SearchSettings } from '../../../../utils/types';
import { SettingsPanel } from '../SettingsPanel';

const MOCK_CONFIG = {
  presets: [],
  categories: [],
  effectifs: [],
  noiseNafCodes: [],
  apiKeys: { serper: false, hunter: false, brave: false, googlePlaces: false },
  credits: {
    serper: { configured: false, usedLocal: 0, freeQuota: 2500 },
    hunter: { configured: false, usedLocal: 0, account: null },
  },
  smtp: { configured: false, host: '', port: 587, user: '', delayMinMs: 5000, delayMaxMs: 12000 },
  dailyQuota: { sentToday: 0, dailyLimit: 35 },
  db: { connected: true },
  runs: [],
} as AppConfig;

const MOCK_SETTINGS: SearchSettings = {
  codePostal: '17139',
  radiusKm: 30,
  poste: '',
  preset: 'custom',
  categories: [],
  customNaf: '',
  section: '',
  effectifs: [],
  categoriesEntreprise: [],
  siegeOnly: false,
  excludeAdmin: true,
  excludeAssociations: true,
  excludeNoise: true,
  excludeOptout: false,
  limit: 0,
  enrich: false,
  enrichLimit: 0,
  skipAlreadyEnriched: true,
  jobMode: true,
  useOsm: true,
  useDomainGuess: true,
  useSerper: false,
  useHunter: false,
  useLlm: false,
  useHeadlessBrowser: false,
  concurrency: 2,
};

describe('SettingsPanel responsive mobile toggle', () => {
  it('déplie et replie le panneau de collecte via le bouton mobile', () => {
    const { container } = render(
      <SettingsPanel
        config={MOCK_CONFIG}
        settings={MOCK_SETTINGS}
        isRunning={false}
        onChange={vi.fn()}
        onApplyPreset={vi.fn()}
        onStart={vi.fn()}
      />
    );

    const aside = container.querySelector('aside.settings-panel');
    const toggleBtn = screen.getByRole('button', { name: /Collecte & Boosters/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(aside?.className).toContain('settings-mobile-collapsed');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(aside?.className).toContain('settings-mobile-open');
  });
});
