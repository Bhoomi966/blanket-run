import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  HeartHandshake,
  Home,
  LampFloor,
  ShieldCheck,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import RoleSwitcherBar from './components/RoleSwitcherBar';
import WinterAtmosphere from './components/WinterAtmosphere';
import OpsPulseDrawer from './components/portal/OpsPulseDrawer';
import ProtectedRoute from './components/ProtectedRoute';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthProvider } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import DonorPortalPage from './pages/DonorPortalPage';
import HubPortalPage from './pages/HubPortalPage';
import ShelterPortalPage from './pages/ShelterPortalPage';
import VolunteerPlaceholder from './pages/VolunteerPlaceholder';
import {
  clearOfflineQueue,
  getConnectivitySnapshot,
  setSimulatedOffline,
  subscribeConnectivity,
} from './services/offlineQueue';
import {
  resetDemoData,
  subscribeOpsEvents,
  syncPendingBundles,
} from './services/portalApi';

function RolePickerLanding() {
  const { t } = useLanguage();

  const roles = [
    {
      to: '/hub',
      title: t.hub,
      badge: t.badgeCollectionPoint,
      description: t.hubLandingDesc,
      icon: Building2,
      glow: 'hover:border-amber-300/45 hover:shadow-[0_0_32px_rgba(251,191,36,0.18)]',
      iconClass: 'border-amber-300/35 bg-amber-300/15 text-amber-200',
    },
    {
      to: '/shelter',
      title: t.shelter,
      badge: t.badgeNightShelter,
      description: t.shelterLandingDesc,
      icon: Home,
      glow: 'hover:border-sky-300/45 hover:shadow-[0_0_32px_rgba(56,189,248,0.18)]',
      iconClass: 'border-sky-300/35 bg-sky-300/15 text-sky-200',
    },
    {
      to: '/donor',
      title: t.donor,
      badge: t.badgeDonor,
      description: t.donorLandingDesc,
      icon: HeartHandshake,
      glow: 'hover:border-emerald-300/45 hover:shadow-[0_0_32px_rgba(52,211,153,0.18)]',
      iconClass: 'border-emerald-300/35 bg-emerald-300/15 text-emerald-200',
    },
  ];

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 py-6 lg:grid-cols-12 lg:py-12">
      {/* Left Hero Column — leaves the glowing streetlamp visible in negative space */}
      <div className="space-y-6 lg:col-span-6">
        <div className="glass-subcard inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-amber-100">
          <LampFloor className="h-3.5 w-3.5 text-amber-300" />
          <span>{t.nightShiftBadge}</span>
          <Snowflake className="h-3.5 w-3.5 text-sky-200" />
        </div>

        <div className="space-y-3">
          <h1 className="text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] sm:text-5xl">
            {t.heroTitleTop}
            <br />
            <span className="bg-gradient-to-r from-amber-200 via-amber-100 to-sky-200 bg-clip-text text-transparent">
              {t.heroTitleHighlight}
            </span>
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-slate-200/90 sm:text-base">
            {t.heroSubtitle}
          </p>
        </div>

        {/* Auth Button */}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/auth"
            className="rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-sky-300"
          >
            {t.login} / {t.signup}
          </Link>
        </div>

        {/* Telemetry Glass Chips */}
        <div className="grid grid-cols-3 gap-2.5 sm:max-w-lg">
          <div className="glass-panel rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t.chipSafeHandoff}</span>
            </div>
            <div className="mt-1 font-mono text-lg font-extrabold text-white">{t.chipPinValue}</div>
          </div>
          <div className="glass-panel rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t.chipNoDouble}</span>
            </div>
            <div className="mt-1 font-mono text-lg font-extrabold text-white">{t.chipHoldValue}</div>
          </div>
          <div className="glass-panel rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
              <Snowflake className="h-3.5 w-3.5" />
              <span>{t.chipDynamicRouting}</span>
            </div>
            <div className="mt-1 font-mono text-lg font-extrabold text-white">{t.chipSplitDrop}</div>
          </div>
        </div>
      </div>

      {/* Right Glass Station Stack */}
      <div className="space-y-3.5 lg:col-span-6">
        {roles.map(({ to, title, badge, description, icon: Icon, glow, iconClass }) => (
          <Link
            key={to}
            to={to}
            className={`glass-panel group flex items-start justify-between gap-4 rounded-3xl p-5 transition duration-200 hover:-translate-y-0.5 ${glow}`}
          >
            <div className="flex items-start gap-4">
              <span
                className={`mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${iconClass}`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-extrabold text-white">{title}</h2>
                  <span className="glass-subcard rounded-full px-2.5 py-0.5 text-[11px] font-bold text-slate-200">
                    {badge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300/90 sm:text-sm">
                  {description}
                </p>
              </div>
            </div>
            <span className="glass-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-amber-200 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white">
              <ArrowUpRight className="h-5 w-5" />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [connectivity, setConnectivity] = useState(() => getConnectivitySnapshot());
  const [opsEvents, setOpsEvents] = useState([]);
  const [isOpsPulseOpen, setIsOpsPulseOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1280
  );
  const [seenEventCount, setSeenEventCount] = useState(0);
  const wasOfflineRef = useRef(connectivity.isOffline);

  useEffect(() => {
    return subscribeConnectivity((snapshot) => {
      setConnectivity(snapshot);
    });
  }, []);

  useEffect(() => {
    const justCameOnline = wasOfflineRef.current && !connectivity.isOffline;
    wasOfflineRef.current = connectivity.isOffline;

    if (!connectivity.isOffline && connectivity.queuedCount > 0) {
      syncPendingBundles();
    } else if (justCameOnline) {
      syncPendingBundles();
    }
  }, [connectivity.isOffline, connectivity.queuedCount]);

  useEffect(() => {
    return subscribeOpsEvents((events) => {
      setOpsEvents(events);
    });
  }, []);

  const unreadCount = isOpsPulseOpen
    ? 0
    : Math.max(0, opsEvents.length - seenEventCount);

  const handleToggleSimulatedOffline = () => {
    setSimulatedOffline(!connectivity.simulatedOffline);
  };

  const handleToggleOpsPulse = () => {
    setIsOpsPulseOpen((prev) => {
      setSeenEventCount(opsEvents.length);
      return !prev;
    });
  };

  const handleResetDemo = () => {
    clearOfflineQueue();
    setSimulatedOffline(false);
    resetDemoData();
  };

  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <div className="relative min-h-screen text-slate-100">
            <WinterAtmosphere />
            <div className="relative z-10 flex min-h-screen flex-col">
              <RoleSwitcherBar
                connectivity={connectivity}
                onToggleSimulatedOffline={handleToggleSimulatedOffline}
                isOpsPulseOpen={isOpsPulseOpen}
                onToggleOpsPulse={handleToggleOpsPulse}
                unreadCount={unreadCount}
                onResetDemo={handleResetDemo}
              />

              <div className="mx-auto flex w-full max-w-[1600px] flex-1 gap-4 px-3 py-4 sm:px-5">
                <main className="min-w-0 flex-1">
                  <Routes>
                    <Route path="/" element={<RolePickerLanding />} />
                    <Route path="/auth" element={<AuthPage />} />
                    <Route
                      path="/hub"
                      element={
                        <ProtectedRoute allowedRoles={['hub']}>
                          <HubPortalPage connectivity={connectivity} />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/shelter"
                      element={
                        <ProtectedRoute allowedRoles={['shelter']}>
                          <ShelterPortalPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/donor"
                      element={
                        <ProtectedRoute allowedRoles={['donor']}>
                          <DonorPortalPage connectivity={connectivity} />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/volunteer"
                      element={
                        <ProtectedRoute allowedRoles={['volunteer']}>
                          <VolunteerPlaceholder />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </main>

                <OpsPulseDrawer
                  isOpen={isOpsPulseOpen}
                  onClose={() => setIsOpsPulseOpen(false)}
                  events={opsEvents}
                />
              </div>
            </div>
          </div>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}