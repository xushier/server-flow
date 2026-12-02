import { useEffect } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import TopologyPage from '@/pages/TopologyPage';
import RacksPage from '@/pages/RacksPage';
import ServicesPage from '@/pages/ServicesPage';
import DiscoverPage from '@/pages/DiscoverPage';
import SettingsPage from '@/pages/SettingsPage';
import LoginScreen from '@/components/auth/LoginScreen';
import { useTopologyStore } from '@/store/useTopologyStore';
import { useAuthStore } from '@/store/useAuthStore';

export default function App() {
  const load = useTopologyStore((state) => state.load);
  const loaded = useTopologyStore((state) => state.loaded);
  const ready = useAuthStore((state) => state.ready);
  const user = useAuthStore((state) => state.user);
  const authRequired = useAuthStore((state) => state.authRequired);
  const siteName = useAuthStore((state) => state.siteName);
  const refreshAuth = useAuthStore((state) => state.refresh);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    document.title = siteName;
  }, [siteName]);

  const canLoad = !authRequired || Boolean(user);

  useEffect(() => {
    if (canLoad && !loaded) void load();
  }, [canLoad, loaded, load]);

  if (!ready) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--ink)] text-[var(--dim)]">
        <Loader2 size={20} className="animate-spin" />
      </div>
    );
  }

  if (!canLoad) {
    return <LoginScreen />;
  }

  return (
    <Router>
      <Routes>
        <Route path="/" element={<TopologyPage />} />
        <Route path="/racks" element={<RacksPage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/discover" element={<DiscoverPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}
