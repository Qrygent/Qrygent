import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { useRouteMetaAndScroll } from './hooks/useDocumentMeta';
import { LandingPage } from './pages/LandingPage';
import { OverviewPage } from './pages/OverviewPage';
import { VaultAndMandatesPage } from './pages/VaultAndMandatesPage';
import { AgentsPqcPage } from './pages/AgentsPqcPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { SecurityAndBenchmarksPage } from './pages/SecurityAndBenchmarksPage';
import { SettingsPage } from './pages/SettingsPage';

function AppWorkspace() {
  return (
    <AppShell>
      <Routes>
        <Route index element={<OverviewPage />} />
        <Route path="vault" element={<VaultAndMandatesPage initialTab="vault" />} />
        <Route path="mandates" element={<VaultAndMandatesPage initialTab="mandates" />} />
        <Route path="agents" element={<AgentsPqcPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="security" element={<SecurityAndBenchmarksPage initialTab="security" />} />
        <Route path="benchmarks" element={<SecurityAndBenchmarksPage initialTab="benchmarks" />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  useRouteMetaAndScroll();

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/app/*" element={<AppWorkspace />} />

      {/* Backwards-compatible legacy redirects */}
      <Route path="/vault" element={<Navigate to="/app/vault" replace />} />
      <Route path="/mandates" element={<Navigate to="/app/mandates" replace />} />
      <Route path="/agents" element={<Navigate to="/app/agents" replace />} />
      <Route path="/payments" element={<Navigate to="/app/payments" replace />} />
      <Route path="/security" element={<Navigate to="/app/security" replace />} />
      <Route path="/benchmarks" element={<Navigate to="/app/benchmarks" replace />} />
      <Route path="/settings" element={<Navigate to="/app/settings" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
