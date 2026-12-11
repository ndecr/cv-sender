import { lazy, Suspense } from 'react';
import { ConfigProvider, JobsProvider, SelectionProvider, UiProvider } from './context';
import { useUi } from './hooks';
import { ConfirmDialog, ToastContainer, Topbar } from './views/components';
import { CollectLayout } from './views/layouts';

const MailerLayout = lazy(() =>
  import('./views/layouts/mailerLayout').then((m) => ({ default: m.MailerLayout }))
);
const HistoryLayout = lazy(() =>
  import('./views/layouts/historyLayout').then((m) => ({ default: m.HistoryLayout }))
);
const AnalyticsLayout = lazy(() =>
  import('./views/layouts/analyticsLayout').then((m) => ({ default: m.AnalyticsLayout }))
);
const ConfigLayout = lazy(() =>
  import('./views/layouts/configLayout').then((m) => ({ default: m.ConfigLayout }))
);

function TabFallback() {
  return (
    <div className="panel" style={{ padding: '1.25rem', color: 'var(--text-muted)' }}>
      Chargement…
    </div>
  );
}

function AppShell() {
  const { activeTab } = useUi();

  return (
    <>
      <Topbar />

      <main className="page-shell">
        {activeTab === 'collect' && <CollectLayout />}
        {activeTab !== 'collect' && (
          <Suspense fallback={<TabFallback />}>
            {activeTab === 'mailer' && <MailerLayout />}
            {activeTab === 'history' && <HistoryLayout />}
            {activeTab === 'analytics' && <AnalyticsLayout />}
            {activeTab === 'config' && <ConfigLayout />}
          </Suspense>
        )}
      </main>

      <ConfirmDialog />
      <ToastContainer />
    </>
  );
}

export default function App() {
  return (
    <UiProvider>
      <ConfigProvider>
        <SelectionProvider>
          <JobsProvider>
            <AppShell />
          </JobsProvider>
        </SelectionProvider>
      </ConfigProvider>
    </UiProvider>
  );
}
