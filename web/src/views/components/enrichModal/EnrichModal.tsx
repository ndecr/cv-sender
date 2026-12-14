import { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useDialogLifecycle } from '../../../hooks';
import type { AppConfig, Company, EnrichRunOptions, SearchSettings } from '../../../utils/types';
import './EnrichModal.scss';

interface EnrichModalProps {
  open: boolean;
  totalSelected: number;
  selectedCompaniesOnPage: Company[];
  config: AppConfig;
  defaultSettings: SearchSettings;
  onClose: () => void;
  onConfirm: (options: EnrichRunOptions) => void;
}

type EnrichPresetId = 'free-all' | 'llm-only' | 'serper-llm' | 'hunter-only' | 'full' | 'custom';

export function EnrichModal({
  open,
  totalSelected,
  selectedCompaniesOnPage,
  config,
  defaultSettings,
  onClose,
  onConfirm,
}: EnrichModalProps) {
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(open, onClose);
  const [activePreset, setActivePreset] = useState<EnrichPresetId>('custom');
  const [opts, setOpts] = useState<EnrichRunOptions>({
    radiusKm: defaultSettings.radiusKm,
    concurrency: defaultSettings.concurrency,
    useOsm: defaultSettings.useOsm,
    useDomainGuess: defaultSettings.useDomainGuess,
    useSerper: config.apiKeys.serper && defaultSettings.useSerper,
    useWebsiteCrawl: true,
    useHeadlessBrowser:
      Boolean(config.headlessBrowser?.available) && defaultSettings.useHeadlessBrowser,
    useLlm: Boolean(config.credits?.llm?.configured) && defaultSettings.useLlm,
    useInpi: Boolean(config.inpi?.configured),
    useHunter: config.apiKeys.hunter && defaultSettings.useHunter,
    skipAlreadyEnriched: false,
    onlyMissingEmail: true,
    jobMode: defaultSettings.jobMode,
  });

  useEffect(() => {
    if (!open) return;
    setOpts({
      radiusKm: defaultSettings.radiusKm,
      concurrency: defaultSettings.concurrency,
      useOsm: defaultSettings.useOsm,
      useDomainGuess: defaultSettings.useDomainGuess,
      useSerper: config.apiKeys.serper && defaultSettings.useSerper,
      useWebsiteCrawl: true,
      useHeadlessBrowser:
        Boolean(config.headlessBrowser?.available) && defaultSettings.useHeadlessBrowser,
      useLlm: Boolean(config.credits?.llm?.configured) && defaultSettings.useLlm,
      useInpi: Boolean(config.inpi?.configured),
      useHunter: config.apiKeys.hunter && defaultSettings.useHunter,
      skipAlreadyEnriched: false,
      onlyMissingEmail: true,
      jobMode: defaultSettings.jobMode,
    });
    setActivePreset('custom');
  }, [open, config, defaultSettings]);

  const llmReady = Boolean(config.credits?.llm?.configured);
  const inpiReady = Boolean(config.inpi?.configured);
  const chromeReady = Boolean(config.headlessBrowser?.available);

  const applyPreset = (id: EnrichPresetId) => {
    setActivePreset(id);
    if (id === 'free-all') {
      setOpts((prev) => ({
        ...prev,
        useOsm: true,
        useDomainGuess: true,
        useSerper: false,
        useWebsiteCrawl: true,
        useHeadlessBrowser: chromeReady,
        useLlm: llmReady,
        useInpi: inpiReady,
        useHunter: false,
        skipAlreadyEnriched: false,
        onlyMissingEmail: true,
      }));
    } else if (id === 'llm-only') {
      setOpts((prev) => ({
        ...prev,
        useOsm: false,
        useDomainGuess: false,
        useSerper: false,
        useWebsiteCrawl: false,
        useHeadlessBrowser: chromeReady,
        useLlm: llmReady,
        useHunter: false,
        skipAlreadyEnriched: false,
        onlyMissingEmail: true,
      }));
    } else if (id === 'serper-llm') {
      setOpts((prev) => ({
        ...prev,
        useOsm: false,
        useDomainGuess: false,
        useSerper: config.apiKeys.serper,
        useWebsiteCrawl: true,
        useHeadlessBrowser: chromeReady,
        useLlm: llmReady,
        useHunter: false,
        skipAlreadyEnriched: false,
        onlyMissingEmail: true,
      }));
    } else if (id === 'hunter-only') {
      setOpts((prev) => ({
        ...prev,
        useOsm: false,
        useDomainGuess: false,
        useSerper: false,
        useWebsiteCrawl: false,
        useHeadlessBrowser: false,
        useLlm: false,
        useHunter: config.apiKeys.hunter,
        skipAlreadyEnriched: false,
        onlyMissingEmail: true,
      }));
    } else if (id === 'full') {
      setOpts((prev) => ({
        ...prev,
        useOsm: true,
        useDomainGuess: true,
        useSerper: config.apiKeys.serper,
        useWebsiteCrawl: true,
        useHeadlessBrowser: chromeReady,
        useLlm: llmReady,
        useInpi: inpiReady,
        useHunter: config.apiKeys.hunter,
        skipAlreadyEnriched: false,
        onlyMissingEmail: true,
      }));
    }
  };

  const toggle = <K extends keyof EnrichRunOptions>(key: K, value: EnrichRunOptions[K]) => {
    setActivePreset('custom');
    setOpts((prev) => ({ ...prev, [key]: value }));
  };

  const isMultiPageSelection = totalSelected > selectedCompaniesOnPage.length;

  const estimation = useMemo(() => {
    if (isMultiPageSelection) {
      return {
        eligibleCount: totalSelected,
        maxSerperCalls: opts.useSerper ? totalSelected : 0,
        maxHunterCalls: opts.useHunter ? totalSelected : 0,
      };
    }
    const eligible = selectedCompaniesOnPage.filter((c) => {
      if (opts.skipAlreadyEnriched && c.enriched_at) return false;
      if (opts.onlyMissingEmail && c.email) return false;
      return true;
    });
    const withoutSite = eligible.filter((c) => !c.site_web).length;
    const withSiteNoEmail = eligible.filter((c) => Boolean(c.site_web) && !c.email).length;

    let maxHunterCalls = 0;
    if (opts.useHunter) {
      maxHunterCalls = opts.useSerper ? eligible.length : withSiteNoEmail;
    }

    return {
      eligibleCount: eligible.length,
      maxSerperCalls: opts.useSerper ? withoutSite : 0,
      maxHunterCalls,
    };
  }, [isMultiPageSelection, totalSelected, selectedCompaniesOnPage, opts]);

  const anySourceEnabled =
    opts.useOsm ||
    opts.useDomainGuess ||
    opts.useSerper ||
    opts.useWebsiteCrawl ||
    opts.useHeadlessBrowser ||
    opts.useLlm ||
    Boolean(opts.useInpi) ||
    opts.useHunter;

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog enrich-modal-dialog"
      aria-labelledby="enrich-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-shell">
        <div className="dialog-header">
          <div>
            <h2 id="enrich-modal-title">
              Enrichir {totalSelected.toLocaleString('fr-FR')} entreprise(s) — Choix des sources
            </h2>
            <div className="field-hint">
              Composez une passe sur-mesure (ex. LLM seul, Hunter seul sans Serper, 100 % gratuit…)
            </div>
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          <div>
            <div className="detail-meta-label" style={{ marginBottom: '0.45rem' }}>
              Passes rapides en 1 clic
            </div>
            <div className="chips">
              <button
                type="button"
                className={`chip ${activePreset === 'free-all' ? 'selected' : ''}`}
                onClick={() => applyPreset('free-all')}
              >
                100 % Gratuit (OSM + DNS + Chrome + LLM)
              </button>
              <button
                type="button"
                className={`chip ${activePreset === 'llm-only' ? 'selected' : ''}`}
                disabled={!llmReady}
                onClick={() => applyPreset('llm-only')}
              >
                LLM only (sur sites en BDD)
              </button>
              <button
                type="button"
                className={`chip ${activePreset === 'serper-llm' ? 'selected' : ''}`}
                disabled={!config.apiKeys.serper}
                onClick={() => applyPreset('serper-llm')}
              >
                Serper + Site + LLM (sans Hunter)
              </button>
              <button
                type="button"
                className={`chip ${activePreset === 'hunter-only' ? 'selected' : ''}`}
                disabled={!config.apiKeys.hunter}
                onClick={() => applyPreset('hunter-only')}
              >
                Hunter only (sans Serper)
              </button>
              <button
                type="button"
                className={`chip ${activePreset === 'full' ? 'selected' : ''}`}
                onClick={() => applyPreset('full')}
              >
                Cascade complète
              </button>
            </div>
          </div>

          <div className="switch-list">
            <div className="detail-meta-label">1. Trouver le site web officiel</div>
            <label className="switch-row">
              <span>
                OpenStreetMap (gratuit)
                <small>Téléphones, sites et emails déjà présents sur OSM</small>
              </span>
              <input
                type="checkbox"
                checked={opts.useOsm}
                onChange={(e) => toggle('useOsm', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Découverte DNS vérifiée (gratuit)
                <small>Teste les domaines probables .fr/.com et vérifie SIREN/CP</small>
              </span>
              <input
                type="checkbox"
                checked={opts.useDomainGuess}
                onChange={(e) => toggle('useDomainGuess', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Serper.dev {config.apiKeys.serper ? '' : '(clé non configurée)'}
                <small>
                  Max {estimation.maxSerperCalls} requête(s) Google sur cette passe
                </small>
              </span>
              <input
                type="checkbox"
                disabled={!config.apiKeys.serper}
                checked={config.apiKeys.serper && opts.useSerper}
                onChange={(e) => toggle('useSerper', e.target.checked)}
              />
            </label>

            <label className="switch-row">
              <span>
                INPI RNE {inpiReady ? '(compte gratuit actif)' : '(non configuré)'}
                <small>Récupère les dirigeants officiels, le capital social et les actes récents (SIREN)</small>
              </span>
              <input
                type="checkbox"
                disabled={!inpiReady}
                checked={inpiReady && Boolean(opts.useInpi)}
                onChange={(e) => toggle('useInpi', e.target.checked)}
              />
            </label>

            <div className="detail-meta-label" style={{ marginTop: '0.4rem' }}>
              2. Extraire l’email depuis le site web / domaine
            </div>
            <label className="switch-row">
              <span>
                Crawl site web classique (gratuit, rapide)
                <small>Regex sur accueil + /recrutement + /contact + /mentions-legales</small>
              </span>
              <input
                type="checkbox"
                checked={opts.useWebsiteCrawl}
                onChange={(e) => toggle('useWebsiteCrawl', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Navigateur headless Chrome {chromeReady ? '(gratuit)' : '(non détecté)'}
                <small>Exécute le JS (sites React/Wix) si aucun email trouvé via fetch</small>
              </span>
              <input
                type="checkbox"
                disabled={!chromeReady}
                checked={chromeReady && opts.useHeadlessBrowser}
                onChange={(e) => toggle('useHeadlessBrowser', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Extraction IA / LLM{' '}
                {llmReady ? `(${config.credits.llm?.fallbackChain?.join(' → ')})` : '(non configurée)'}
                <small>Dé-obfuscation + filtre anti-agence web sur le texte du site</small>
              </span>
              <input
                type="checkbox"
                disabled={!llmReady}
                checked={llmReady && opts.useLlm}
                onChange={(e) => toggle('useLlm', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Hunter.io{' '}
                {(() => {
                  if (config.credits.hunter.account) {
                    return `(${config.credits.hunter.account.remaining} crédits restants)`;
                  }
                  return config.apiKeys.hunter ? '(clé active)' : '(non configurée)';
                })()}
                <small>
                  Appelé sur le domaine des entreprises sans email (max {estimation.maxHunterCalls})
                </small>
              </span>
              <input
                type="checkbox"
                disabled={!config.apiKeys.hunter}
                checked={config.apiKeys.hunter && opts.useHunter}
                onChange={(e) => toggle('useHunter', e.target.checked)}
              />
            </label>

            <div className="detail-meta-label" style={{ marginTop: '0.4rem' }}>
              3. Périmètre de cette passe
            </div>
            <label className="switch-row">
              <span>
                Uniquement les entreprises sans email
                <small>Idéal pour enchaîner Passe 1 (gratuit) → Passe 2 (LLM) → Passe 3 (Hunter)</small>
              </span>
              <input
                type="checkbox"
                checked={opts.onlyMissingEmail}
                onChange={(e) => toggle('onlyMissingEmail', e.target.checked)}
              />
            </label>
            <label className="switch-row">
              <span>
                Ignorer celles déjà passées une fois (enriched_at)
                <small>Décochez pour relancer une 2e passe avec une nouvelle source</small>
              </span>
              <input
                type="checkbox"
                checked={opts.skipAlreadyEnriched}
                onChange={(e) => toggle('skipAlreadyEnriched', e.target.checked)}
              />
            </label>
          </div>

          <div className="quota-bar">
            <div style={{ fontSize: '0.82rem' }}>
              <strong>{estimation.eligibleCount.toLocaleString('fr-FR')}</strong> entreprise(s)
              {isMultiPageSelection ? ' sélectionnées (multi-pages)' : ` sur ${totalSelected}`}
              {opts.useSerper && ` · Max ${estimation.maxSerperCalls} crédit(s) Serper`}
              {opts.useHunter && ` · Max ${estimation.maxHunterCalls} crédit(s) Hunter`}
              {!opts.useSerper && !opts.useHunter && ' · 0 crédit payant/limité'}
            </div>
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!anySourceEnabled || estimation.eligibleCount === 0}
            onClick={() => {
              onConfirm(opts);
              onClose();
            }}
          >
            <Sparkles size={15} />
            Lancer cette passe ({estimation.eligibleCount})
          </button>
        </div>
      </div>
    </dialog>
  );
}
