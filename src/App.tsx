import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Layout } from './components/Layout.tsx';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { CheckerPage } from './pages/CheckerPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { GeneratorPage } from './pages/GeneratorPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { SavedSplitsPage } from './pages/SavedSplitsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StatisticsPage } from './pages/StatisticsPage.tsx';
import { SyncPage } from './pages/SyncPage.tsx';

function AppShell() {
  const { activePage } = useApp();

  return (
    <Layout>
      {activePage === 'dashboard' && <DashboardPage />}
      {activePage === 'estatisticas' && <StatisticsPage />}
      {activePage === 'desdobramento' && <GeneratorPage />}
      {activePage === 'meus-desdobramentos' && <SavedSplitsPage />}
      {activePage === 'conferencia' && <CheckerPage />}
      {activePage === 'historico' && <HistoryPage />}
      {activePage === 'atualizacao' && <SyncPage />}
      {activePage === 'configuracoes' && <SettingsPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
