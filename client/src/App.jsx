import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  Home,
  LampFloor,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Truck,
} from 'lucide-react';
import RoleSwitcherBar from './components/RoleSwitcherBar';
import WinterAtmosphere from './components/WinterAtmosphere';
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
      title: 'Hub Coordinator',
      badge: 'Collection Point',
      description:
        'Pack donated blankets and jackets in seconds, size loads for bikes or cars, track active pickups, and verify handoffs with a 4-digit PIN—even on patchy signal.',
      icon: Building2,
      glow: 'hover:border-amber-300/45 hover:shadow-[0_0_32px_rgba(251,191,36,0.18)]',
      iconClass: 'border-amber-300/35 bg-amber-300/15 text-amber-200',
    },
    {
      to: '/shelter',
      title: 'Shelter Staff',
      badge: 'Night Shelter',
      description:
        'Track incoming deliveries, flag urgent cold-snap shortages, and adjust requests mid-route to redirect extra supplies to nearby shelters in real time.',
      icon: Home,
      glow: 'hover:border-sky-300/45 hover:shadow-[0_0_32px_rgba(56,189,248,0.18)]',
      iconClass: 'border-sky-300/35 bg-sky-300/15 text-sky-200',
    },
    {
      to: '/volunteer',
      title: 'Volunteer Driver',
      badge: 'On the Road',
      description:
        'Browse nearby bundles sized for your vehicle, claim pickups with conflict-free locking, and receive live Split-Drop reroutes whenever a shelter’s needs change.',
      icon: Truck,
      glow: 'hover:border-white/30',
      iconClass: 'border-white/20 bg-white/10 text-slate-200',
    },
  ];

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 py-6 lg:grid-cols-12 lg:py-12">
      {/* Left Hero Column — leaves the glowing streetlamp visible in negative space */}
      <div className="space-y-6 lg:col-span-6">
        <div className="glass-subcard inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-amber-100">
          <LampFloor className="h-3.5 w-3.5 text-amber-300" />
          <span>Night Shift Active · 6°C Tonight</span>
          <Snowflake className="h-3.5 w-3.5 text-sky-200" />
        </div>

        <div className="space-y-3">
          <h1 className="text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] sm:text-5xl">
            Right Blanket. Right Shelter.
            <br />
            <span className="bg-gradient-to-r from-amber-200 via-amber-100 to-sky-200 bg-clip-text text-transparent">
              Right Now.
            </span>
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-slate-200/90 sm:text-base">
            Real-time coordination for donated blankets and winter jackets. Zero double-bookings, instant reroutes when shelter needs shift, and fast handoffs built for freezing nights.
          </p>
        </div>

        {/* Telemetry Glass Chips */}
        <div className="grid grid-cols-3 gap-2.5 sm:max-w-lg">
          <div className="glass-panel rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Safe Handoff</span>
            </div>
            <div className="mt-1 font-mono text-lg font-extrabold text-white">4-Digit PIN</div>
          </div>
          <div className="glass-panel rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>No Double-Claims</span>
            </div>
            <div className="mt-1 font-mono text-lg font-extrabold text-white">30-Min Hold</div>
          </div>
          <div className="glass-panel rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
              <Snowflake className="h-3.5 w-3.5" />
              <span>Dynamic Routing</span>
            </div>
            <div className="mt-1 font-mono text-lg font-extrabold text-white">Split-Drop</div>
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
      </div>
    </BrowserRouter>
  );
}
