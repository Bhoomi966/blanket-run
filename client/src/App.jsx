import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { ArrowRight, Building2, Flame, Home, Truck } from 'lucide-react';
import RoleSwitcherBar from './components/RoleSwitcherBar';
import OpsPulseDrawer from './components/portal/OpsPulseDrawer';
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
  const roles = [
    {
      to: '/hub',
      title: 'Hub Coordinator Portal',
      badge: 'Member 3 · Ready',
      description:
        'Cold-Hands tap-to-bundle pad, Auto-Vehicle sizing, live DynamoDB TTL soft-lock watchdog, offline queue, and 4-digit Pickup PIN verification.',
      icon: Building2,
      accent: 'border-amber-400/40 hover:border-amber-400',
      iconBg: 'bg-amber-500/15 text-amber-300 ring-amber-400/30',
    },
    {
      to: '/shelter',
      title: 'Shelter Staff Portal',
      badge: 'Member 3 · Ready',
      description:
        'Live Need vs. Inbound comparison bar, pre-submit Split-Drop surplus impact preview, Cold-Snap urgency toggle, and 4-digit Drop-Off PIN verification.',
      icon: Home,
      accent: 'border-sky-400/40 hover:border-sky-400',
      iconBg: 'bg-sky-500/15 text-sky-300 ring-sky-400/30',
    },
    {
      to: '/volunteer',
      title: 'Volunteer Delivery View',
      badge: 'Member 2 Slot',
      description:
        'Clean integration stub reserved for Member 2 to plug in the Volunteer claim & navigation workflow.',
      icon: Truck,
      accent: 'border-slate-700 hover:border-slate-500',
      iconBg: 'bg-slate-800 text-slate-300 ring-slate-700',
    },
  ];

  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-10">
      <div className="mb-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30">
          <Flame className="h-3.5 w-3.5" />
          9:00 PM · 6°C · Winter Hacks Night-Shift Console
        </span>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Blanket Run Operations Portal
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-400 sm:text-base">
          Select a station below to launch the high-contrast, tap-first logistics console backed by AWS Conditional Writes, TTL Soft-Locks, Handoff PINs, and Split-Drop rerouting.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {roles.map(({ to, title, badge, description, icon: Icon, accent, iconBg }) => (
          <Link
            key={to}
            to={to}
            className={`group flex flex-col justify-between rounded-3xl border bg-slate-900/90 p-5 shadow-lg transition ${accent}`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-2xl ring-1 ${iconBg}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
                  {badge}
                </span>
              </div>
              <h2 className="mt-4 text-lg font-extrabold text-white">{title}</h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">{description}</p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-sm font-bold text-white group-hover:translate-x-0.5 transition">
              <span>Enter Portal</span>
              <ArrowRight className="h-4 w-4" />
            </div>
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

  // Subscribe to browser online/offline + Simulate Offline toggle + queue changes
  useEffect(() => {
    return subscribeConnectivity((snapshot) => {
      setConnectivity(snapshot);
    });
  }, []);

  // Auto-flush FIFO offline queue whenever connectivity is restored
  useEffect(() => {
    const justCameOnline = wasOfflineRef.current && !connectivity.isOffline;
    wasOfflineRef.current = connectivity.isOffline;

    if (!connectivity.isOffline && connectivity.queuedCount > 0) {
      syncPendingBundles();
    } else if (justCameOnline) {
      syncPendingBundles();
    }
  }, [connectivity.isOffline, connectivity.queuedCount]);

  // Subscribe to Ops Pulse events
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
    <BrowserRouter>
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <RoleSwitcherBar
          connectivity={connectivity}
          onToggleSimulatedOffline={handleToggleSimulatedOffline}
          isOpsPulseOpen={isOpsPulseOpen}
          onToggleOpsPulse={handleToggleOpsPulse}
          unreadCount={unreadCount}
          onResetDemo={handleResetDemo}
        />

        <div className="mx-auto flex max-w-[1600px]">
          <main className="min-w-0 flex-1 px-3 py-5 sm:px-5 lg:px-6">
            <Routes>
              <Route path="/" element={<RolePickerLanding />} />
              <Route
                path="/hub"
                element={<HubPortalPage connectivity={connectivity} />}
              />
              <Route path="/shelter" element={<ShelterPortalPage />} />
              <Route path="/volunteer" element={<VolunteerPlaceholder />} />
            </Routes>
          </main>

          <OpsPulseDrawer
            isOpen={isOpsPulseOpen}
            onClose={() => setIsOpsPulseOpen(false)}
            events={opsEvents}
          />
        </div>
      </div>
    </BrowserRouter>
  );
}
