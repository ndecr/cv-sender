import { useState } from 'react';
import { Award, Briefcase, Building2, ChevronDown, ChevronUp, Play, SlidersHorizontal, Sparkles, Target, TrendingUp } from 'lucide-react';
import type { AppConfig, SearchSettings, TargetingPreset } from '../../../utils/types';
import './SettingsPanel.scss';

interface SettingsPanelProps {
  config: AppConfig;
  settings: SearchSettings;
  isRunning: boolean;
  onChange: (next: SearchSettings) => void;
  onApplyPreset: (preset: TargetingPreset) => void;
  onStart: () => void;
  onStartFranceTravail?: (keywords: string) => void;
  onStartBodacc?: (days?: number) => void;
  onStartLba?: (romes: string) => void;
  onStartLaBonneBoite?: (romes: string) => void;
  onStartBoamp?: (keywords: string, days?: number) => void;
}

const COMPANY_CATEGORIES = ['PME', 'ETI', 'GE'];

export function SettingsPanel({
  config,
  settings,
  isRunning,
  onChange,
  onApplyPreset,
  onStart,
  onStartFranceTravail,
  onStartBodacc,
  onStartLba,
  onStartLaBonneBoite,
  onStartBoamp,
}: SettingsPanelProps) {
  const [ftKeywords, setFtKeywords] = useState('');
  const [lbaRomes, setLbaRomes] = useState('M1805,M1802,M1806');
  const [mobileOpen, setMobileOpen] = useState(false);
  const update = <K extends keyof SearchSettings>(key: K, value: SearchSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const toggleArrayItem = (
    key: 'categories' | 'effectifs' | 'categoriesEntreprise',
    item: string
  ) => {
    const current = settings[key];
    const next = current.includes(item)
      ? current.filter((x) => x !== item)
      : [...current, item];
    onChange({ ...settings, preset: 'custom', [key]: next });
  };

  const setEffectifShortcut = (codes: string[]) => {
    onChange({ ...settings, preset: 'custom', effectifs: codes });
  };

  return (
    <aside
      className={`panel settings-panel ${mobileOpen ? 'settings-mobile-open' : 'settings-mobile-collapsed'}`}
      aria-label="Réglages de ciblage et de collecte"
    >
      <button
        type="button"
        className="settings-mobile-toggle"
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen((prev) => !prev)}
      >
        <span className="settings-mobile-toggle-main">
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>Collecte &amp; Boosters</span>
        </span>
        <span className="settings-mobile-toggle-meta">
          <span className="badge badge-sector">
            {settings.codePostal || 'CP —'} · {settings.radiusKm} km
          </span>
          {mobileOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </span>
      </button>

      <form
        className="settings-panel-form"
        onSubmit={(e) => {
          e.preventDefault();
          onStart();
        }}
      >
        <div className="settings-section">
          <h2 className="section-title">
            <span>1. Zone &amp; Poste visé</span>
          </h2>
          <div className="field-stack">
            <div className="field-grid">
              <div className="field">
                <label htmlFor="cp-input">Code postal</label>
                <input
                  id="cp-input"
                  className="input"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  pattern="\d{5}"
                  required
                  placeholder="ex: 75001"
                  value={settings.codePostal}
                  onChange={(e) => update('codePostal', e.target.value.replace(/\D/g, '').slice(0, 5))}
                />
              </div>
              <div className="field">
                <label htmlFor="limit-input">Limite (0 = illimité)</label>
                <input
                  id="limit-input"
                  className="input"
                  type="number"
                  min={0}
                  max={50000}
                  step={25}
                  value={settings.limit}
                  onChange={(e) => update('limit', Math.max(0, Number(e.target.value) || 0))}
                  title="0 = aucune limite (recommandé pour ne rien manquer)"
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="rayon-range">
                <span>Rayon de recherche</span>
                <span className="range-value">{settings.radiusKm} km</span>
              </label>
              <div className="range-row">
                <input
                  id="rayon-range"
                  type="range"
                  min={5}
                  max={150}
                  step={5}
                  value={settings.radiusKm}
                  onChange={(e) => update('radiusKm', Number(e.target.value))}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="poste-input">Poste attribué à cette collecte</label>
              <input
                id="poste-input"
                className="input"
                type="text"
                placeholder="Laisser vide = poste par défaut (Config)"
                value={settings.poste}
                onChange={(e) => update('poste', e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h2 className="section-title">
            <span>2. Ciblage rapide (Presets)</span>
          </h2>
          <div className="preset-list">
            {config.presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-btn ${settings.preset === preset.id ? 'active' : ''}`}
                onClick={() => onApplyPreset(preset)}
              >
                <span className="preset-btn-title">{preset.label}</span>
                <span className="preset-btn-desc">{preset.description}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="settings-section">
          <h2 className="section-title">
            <span>3. Secteurs d’activité</span>
            <div className="mini-actions">
              <button
                type="button"
                className="link-btn"
                onClick={() => onChange({ ...settings, preset: 'custom', categories: [] })}
              >
                Tout (sans filtre)
              </button>
            </div>
          </h2>
          <div className="field-stack">
            <div className="chips" role="group" aria-label="Secteurs d'activité">
              {config.categories.map((cat) => {
                const selected = settings.categories.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    title={cat.description}
                    className={`chip ${selected ? 'selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => toggleArrayItem('categories', cat.id)}
                  >
                    {cat.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="field">
              <label htmlFor="naf-input">Codes NAF précis (optionnel)</label>
              <input
                id="naf-input"
                className="input input-sm"
                type="text"
                placeholder="ex: 62.01Z, 73.11Z, 47.91B"
                value={settings.customNaf}
                onChange={(e) =>
                  onChange({ ...settings, preset: 'custom', customNaf: e.target.value })
                }
              />
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h2 className="section-title">
            <span>4. Effectifs &amp; Taille</span>
            <div className="mini-actions">
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  setEffectifShortcut([
                    'NN',
                    '01',
                    '02',
                    '03',
                    '11',
                    '12',
                    '21',
                    '22',
                    '31',
                    '32',
                    '41',
                    '42',
                    '51',
                    '52',
                    '53',
                  ])
                }
              >
                1+ &amp; NN
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  setEffectifShortcut([
                    '02',
                    '03',
                    '11',
                    '12',
                    '21',
                    '22',
                    '31',
                    '32',
                    '41',
                    '42',
                    '51',
                    '52',
                    '53',
                  ])
                }
              >
                3+
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  setEffectifShortcut(['11', '12', '21', '22', '31', '32', '41', '42', '51', '52', '53'])
                }
              >
                10+
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => setEffectifShortcut(['21', '22', '31', '32', '41', '42', '51', '52', '53'])}
              >
                50+
              </button>
              <button type="button" className="link-btn" onClick={() => setEffectifShortcut([])}>
                Tout
              </button>
            </div>
          </h2>
          <div className="field-stack">
            <div className="chips" role="group" aria-label="Tranches d'effectifs">
              {config.effectifs.map((eff) => {
                const selected = settings.effectifs.includes(eff.code);
                return (
                  <button
                    key={eff.code}
                    type="button"
                    className={`chip ${selected ? 'selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => toggleArrayItem('effectifs', eff.code)}
                  >
                    {eff.label}
                  </button>
                );
              })}
            </div>

            <div className="chips" role="group" aria-label="Catégorie entreprise">
              {COMPANY_CATEGORIES.map((cat) => {
                const selected = settings.categoriesEntreprise.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    className={`chip ${selected ? 'selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => toggleArrayItem('categoriesEntreprise', cat)}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h2 className="section-title">
            <span>5. Filtres de propreté</span>
            <SlidersHorizontal size={14} aria-hidden="true" />
          </h2>
          <div className="switch-list">
            <label className="switch-row">
              <span>
                Siège social dans le rayon
                <small>Évite les antennes locales de grands groupes parisiens</small>
              </span>
              <input
                type="checkbox"
                checked={settings.siegeOnly}
                onChange={(e) => update('siegeOnly', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Exclure holdings &amp; SCI
                <small>Retire les codes 64.20Z, 70.10Z, 68.20A/B…</small>
              </span>
              <input
                type="checkbox"
                checked={settings.excludeNoise}
                onChange={(e) => update('excludeNoise', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>Exclure administrations publiques</span>
              <input
                type="checkbox"
                checked={settings.excludeAdmin}
                onChange={(e) => update('excludeAdmin', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>Exclure associations</span>
              <input
                type="checkbox"
                checked={settings.excludeAssociations}
                onChange={(e) => update('excludeAssociations', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Exclure oppositions INSEE
                <small>Respect strict de l’opt-out prospection commerciale</small>
              </span>
              <input
                type="checkbox"
                checked={settings.excludeOptout}
                onChange={(e) => update('excludeOptout', e.target.checked)}
              />
            </label>
          </div>
        </div>

        <div className="settings-section">
          <h2 className="section-title">
            <span>6. Enrichissement emails</span>
            <Sparkles size={14} aria-hidden="true" />
          </h2>
          <div className="field-stack">
            <div className="switch-list">
              <label className="switch-row">
                <span>
                  Enrichir automatiquement après collecte
                  <small>Décochez pour trier d’abord gratuitement à 0 crédit</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.enrich}
                  onChange={(e) => update('enrich', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>
                  Ignorer les entreprises déjà enrichies
                  <small>Évite de re-consommer Serper / Hunter deux fois</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.skipAlreadyEnriched}
                  onChange={(e) => update('skipAlreadyEnriched', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>
                  Priorité pages &amp; emails recrutement
                  <small>Crawl /recrutement + détection mots-clés métier + LinkedIn</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.jobMode}
                  onChange={(e) => update('jobMode', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>OpenStreetMap (gratuit)</span>
                <input
                  type="checkbox"
                  checked={settings.useOsm}
                  onChange={(e) => update('useOsm', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>Découverte DNS vérifiée (gratuit)</span>
                <input
                  type="checkbox"
                  checked={settings.useDomainGuess}
                  onChange={(e) => update('useDomainGuess', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>
                  Serper.dev {config.apiKeys.serper ? '(clé active)' : '(non configurée)'}
                  <small>Trouve le site officiel via Google</small>
                </span>
                <input
                  type="checkbox"
                  disabled={!config.apiKeys.serper}
                  checked={config.apiKeys.serper && settings.useSerper}
                  onChange={(e) => update('useSerper', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>
                  Navigateur headless Chrome{' '}
                  {config.headlessBrowser?.available ? '(Chrome détecté)' : '(non détecté)'}
                  <small>Renfort uniquement si fetch() ne trouve rien (sites React/Wix/JS)</small>
                </span>
                <input
                  type="checkbox"
                  disabled={!config.headlessBrowser?.available}
                  checked={Boolean(config.headlessBrowser?.available) && settings.useHeadlessBrowser}
                  onChange={(e) => update('useHeadlessBrowser', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>
                  Extraction IA / LLM{' '}
                  {config.credits?.llm?.configured
                    ? `(${config.credits.llm.configuredCount || 1} en cascade)`
                    : '(non configurée)'}
                  <small>Bascule auto sur les clés configurées en cas de 429</small>
                </span>
                <input
                  type="checkbox"
                  disabled={!config.credits?.llm?.configured}
                  checked={Boolean(config.credits?.llm?.configured) && settings.useLlm}
                  onChange={(e) => update('useLlm', e.target.checked)}
                />
              </label>
              <label className="switch-row">
                <span>
                  Hunter.io {config.apiKeys.hunter ? '(clé active)' : '(non configurée)'}
                  <small>Secours uniquement si aucun email trouvé sur le site</small>
                </span>
                <input
                  type="checkbox"
                  disabled={!config.apiKeys.hunter}
                  checked={config.apiKeys.hunter && settings.useHunter}
                  onChange={(e) => update('useHunter', e.target.checked)}
                />
              </label>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="enrich-limit">Plafond enrich.</label>
                <input
                  id="enrich-limit"
                  className="input input-sm"
                  type="number"
                  min={0}
                  max={10000}
                  value={settings.enrichLimit}
                  onChange={(e) => update('enrichLimit', Math.max(0, Number(e.target.value) || 0))}
                  title="0 = tout enrichir"
                />
              </div>
              <div className="field">
                <label htmlFor="concurrency-input">Parallélisme</label>
                <input
                  id="concurrency-input"
                  className="input input-sm"
                  type="number"
                  min={1}
                  max={12}
                  value={settings.concurrency}
                  onChange={(e) =>
                    update('concurrency', Math.max(1, Math.min(12, Number(e.target.value) || 5)))
                  }
                />
              </div>
            </div>
          </div>
        </div>

        {onStartFranceTravail && (
          <div className="settings-section">
            <h2 className="section-title">
              <span>
                <Briefcase size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                Offres actives (France Travail)
              </span>
              <span className="field-hint">
                {config.franceTravail?.configured ? 'API prête' : 'Clé gratuite requise'}
              </span>
            </h2>
            <div className="field-stack">
              <div className="field">
                <label htmlFor="ft-keywords">Mots-clés métier (optionnel)</label>
                <input
                  id="ft-keywords"
                  className="input input-sm"
                  placeholder="ex: développeur, react, node, commercial…"
                  value={ftKeywords}
                  onChange={(e) => setFtKeywords(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-full"
                disabled={isRunning || !settings.codePostal.trim()}
                onClick={() => onStartFranceTravail(ftKeywords)}
                title="Importe les entreprises ayant une offre active dans le rayon (API officielle gratuite)"
              >
                <Briefcase size={14} aria-hidden="true" />
                Importer les offres France Travail
              </button>

              {onStartBodacc && (
                <button
                  type="button"
                  className="btn btn-full"
                  disabled={isRunning || !settings.codePostal.trim()}
                  onClick={() => onStartBodacc(90)}
                  title="100 % gratuit sans clé API : créations & modifications récentes (90 j) sur votre département"
                >
                  <TrendingUp size={14} aria-hidden="true" />
                  BODACC : Créations &amp; Croissance (0 clé)
                </button>
              )}

              {onStartLba && (
                <>
                  <div className="field">
                    <label htmlFor="lba-romes">
                      <span>Codes ROME La Bonne Alternance</span>
                      <span className="field-hint">
                        {config.lba?.configured ? 'Clé active' : 'Clé gratuite'}
                      </span>
                    </label>
                    <input
                      id="lba-romes"
                      className="input input-sm"
                      placeholder="M1805,M1802,M1806"
                      value={lbaRomes}
                      onChange={(e) => setLbaRomes(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-full"
                    disabled={isRunning || !settings.codePostal.trim()}
                    onClick={() => onStartLba(lbaRomes)}
                    title="API officielle État : entreprises à fort potentiel d’embauche (DSN/DPAE) + emails recruteurs directs"
                  >
                    <Building2 size={14} aria-hidden="true" />
                    La Bonne Alternance (fort potentiel)
                  </button>
                </>
              )}

              {onStartLaBonneBoite && (
                <button
                  type="button"
                  className="btn btn-full"
                  disabled={isRunning || !settings.codePostal.trim()}
                  onClick={() => onStartLaBonneBoite(lbaRomes)}
                  title="API France Travail (même token OAuth2) : entreprises à fort potentiel d’embauche CDI/CDD (marché caché) par codes ROME"
                >
                  <Target size={14} aria-hidden="true" />
                  La Bonne Boîte v2 (marché caché CDI/CDD)
                </button>
              )}

              {onStartBoamp && (
                <button
                  type="button"
                  className="btn btn-full"
                  disabled={isRunning || !settings.codePostal.trim()}
                  onClick={() => onStartBoamp(ftKeywords, 90)}
                  title="100 % gratuit sans clé API : entreprises ayant remporté un marché public récemment (90 j) dans le département"
                >
                  <Award size={14} aria-hidden="true" />
                  BOAMP : Marchés publics gagnés (0 clé)
                </button>
              )}
            </div>
          </div>
        )}

        <div className="sticky-submit">
          <button type="submit" className="btn btn-primary btn-full" disabled={isRunning}>
            <Play size={16} aria-hidden="true" />
            {(() => {
              if (isRunning) return 'Exécution en cours…';
              return settings.enrich
                ? 'Collecter + Enrichir dans PostgreSQL'
                : 'Collecter en BDD (0 crédit)';
            })()}
          </button>
          <span className="field-hint" style={{ textAlign: 'center' }}>
            Tout est sauvegardé automatiquement dans PostgreSQL (<code>cv_sender</code>).
          </span>
        </div>
      </form>
    </aside>
  );
}
