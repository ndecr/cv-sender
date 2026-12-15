import { BarChart3, Database, History, Mail, Radar, Settings } from 'lucide-react';
import { useConfig, useUi } from '../../../hooks';
import './Topbar.scss';

function formatCompactBadgeCount(count: number): string {
  if (count >= 10000) return `${Math.round(count / 1000)}k`;
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace('.0', '')}k`;
  return String(count);
}

export function Topbar() {
  const { activeTab, setActiveTab } = useUi();
  const { config, dailyQuota } = useConfig();

  const hunterRemaining = config?.credits?.hunter?.account?.remaining;
  const serperUsed = config?.credits?.serper?.usedLocal ?? 0;
  const totalCompanies = config?.counts?.totalCompanies ?? 0;
  const companiesWithEmail = config?.counts?.companiesWithEmail ?? 0;
  const totalLogs = config?.counts?.emailLogs ?? 0;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="topbar-brand">
          <div className="topbar-logo" aria-hidden="true">
            <Radar size={18} />
          </div>
          <div>
            <h1>CV Sender</h1>
            <p className="topbar-subtitle">SIRENE · PostgreSQL · Mailer</p>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Navigation principale">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'collect' ? 'active' : ''}`}
            aria-current={activeTab === 'collect' ? 'page' : undefined}
            onClick={() => setActiveTab('collect')}
          >
            <Database size={17} aria-hidden="true" />
            <span className="nav-label-full">Collecte &amp; Base</span>
            <span className="nav-label-short">Collecte</span>
            <span className="nav-count nav-count-desktop">{totalCompanies.toLocaleString('fr-FR')}</span>
            {totalCompanies > 0 && (
              <span className="nav-count nav-count-mobile" aria-hidden="true">
                {formatCompactBadgeCount(totalCompanies)}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'mailer' ? 'active' : ''}`}
            aria-current={activeTab === 'mailer' ? 'page' : undefined}
            onClick={() => setActiveTab('mailer')}
          >
            <Mail size={17} aria-hidden="true" />
            <span className="nav-label-full">Mailer</span>
            <span className="nav-label-short">Mailer</span>
            <span className="nav-count nav-count-desktop">{companiesWithEmail.toLocaleString('fr-FR')}</span>
            {companiesWithEmail > 0 && (
              <span className="nav-count nav-count-mobile" aria-hidden="true">
                {formatCompactBadgeCount(companiesWithEmail)}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'history' ? 'active' : ''}`}
            aria-current={activeTab === 'history' ? 'page' : undefined}
            onClick={() => setActiveTab('history')}
          >
            <History size={17} aria-hidden="true" />
            <span className="nav-label-full">Historique</span>
            <span className="nav-label-short">Histo</span>
            <span className="nav-count nav-count-desktop">{totalLogs.toLocaleString('fr-FR')}</span>
            {totalLogs > 0 && (
              <span className="nav-count nav-count-mobile" aria-hidden="true">
                {formatCompactBadgeCount(totalLogs)}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'analytics' ? 'active' : ''}`}
            aria-current={activeTab === 'analytics' ? 'page' : undefined}
            onClick={() => setActiveTab('analytics')}
          >
            <BarChart3 size={17} aria-hidden="true" />
            <span className="nav-label-full">Suivi &amp; Stats</span>
            <span className="nav-label-short">Suivi</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'config' ? 'active' : ''}`}
            aria-current={activeTab === 'config' ? 'page' : undefined}
            onClick={() => setActiveTab('config')}
          >
            <Settings size={17} aria-hidden="true" />
            <span className="nav-label-full">Configuration</span>
            <span className="nav-label-short">Config</span>
          </button>
        </nav>
      </div>

      <div className="topbar-right">
        {config && (
          <>
            <span
              className={`api-pill ${config.db.connected ? 'active' : 'error'}`}
              title={
                config.db.connected ? `${config.db.database} (${config.db.version})` : config.db.error
              }
            >
              <span className="api-dot" />
              PG
            </span>
            <span
              className={`api-pill ${config.apiKeys.serper ? 'active' : ''}`}
              title="Appels Serper suivis localement (quota gratuit 2 500)"
            >
              <span className="api-dot" />
              Serper {config.apiKeys.serper ? `(${serperUsed}/2500)` : ''}
            </span>
            <span
              className={`api-pill ${config.apiKeys.hunter ? 'active' : ''}`}
              title="Solde réel Hunter.io (/v2/account)"
            >
              <span className="api-dot" />
              Hunter {hunterRemaining !== undefined ? `(${hunterRemaining} rest.)` : ''}
            </span>
            <span
              className={`api-pill ${config.credits?.llm?.configured ? 'active' : ''}`}
              title={
                config.credits?.llm?.fallbackChain?.length
                  ? `Chaîne LLM : ${config.credits.llm.fallbackChain.join(' → ')}`
                  : 'Aucun LLM configuré (Configuration → Extraction IA / LLM)'
              }
            >
              <span className="api-dot" />
              LLM{' '}
              {config.credits?.llm?.configured ? `(${config.credits.llm.configuredCount || 1})` : ''}
            </span>
            <span
              className={`api-pill ${config.smtp.configured ? 'active' : ''}`}
              title="Quota journalier SMTP"
            >
              <span className="api-dot" />
              SMTP {dailyQuota ? `(${dailyQuota.sentToday}/${dailyQuota.dailyLimit} j)` : ''}
            </span>
          </>
        )}
      </div>
    </header>
  );
}
