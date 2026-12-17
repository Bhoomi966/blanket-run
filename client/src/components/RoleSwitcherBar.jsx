import { NavLink, Link } from 'react-router-dom';
import {
  Activity,
  Building2,
  Home,
  LampFloor,
  RotateCcw,
  Snowflake,
  Truck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { IS_MOCK_MODE } from '../services/portalApi';

const NAV_ITEMS = [
  { to: '/hub', label: 'Hub Coordinator', shortLabel: 'Hub', icon: Building2 },
  { to: '/shelter', label: 'Shelter Staff', shortLabel: 'Shelter', icon: Home },
  { to: '/volunteer', label: 'Volunteer', shortLabel: 'Volunteer', icon: Truck },
];

export default function RoleSwitcherBar({
  connectivity,
  onToggleSimulatedOffline,
  isOpsPulseOpen,
  onToggleOpsPulse,
  unreadCount,
  onResetDemo,
}) {
  const { isOffline, simulatedOffline, queuedCount } = connectivity;

  return (
    <div className="sticky top-0 z-30 px-3 pt-3 sm:px-5">
      <header className="glass-dock mx-auto max-w-[1600px] rounded-2xl px-3.5 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Brand mark */}
          <Link
            to="/"
            className="group flex items-center gap-3 rounded-xl px-1.5 py-1 transition hover:bg-white/5"
          >
            <span className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/35 bg-gradient-to-br from-amber-300/25 via-amber-500/15 to-sky-400/10 text-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.28)]">
              <LampFloor className="h-5 w-5 transition group-hover:scale-105" />
            </span>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-white">
                  Blanket Run
                </span>
                <span className="hidden items-center gap-1 rounded-full border border-amber-300/25 bg-amber-300/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 sm:inline-flex">
                  <Snowflake className="h-3 w-3 text-sky-200" />
                  Live Relief Network
                </span>
              </div>
              <p className="text-[11px] text-slate-300/80">
                Powered by AWS
              </p>
            </div>
          </Link>

          {/* Floating Segmented Glass Role Tabs */}
          <nav
            aria-label="Portal Role Switcher"
            className="glass-subcard order-3 flex w-full items-center gap-1 rounded-xl p-1 md:order-2 md:w-auto"
          >
            {NAV_ITEMS.map(({ to, label, shortLabel, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition md:flex-none sm:text-sm ${isActive
                    ? 'border border-amber-200/35 bg-gradient-to-r from-amber-300/20 to-sky-300/15 text-white shadow-[0_0_18px_rgba(251,191,36,0.18)]'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{label}</span>
                <span className="sm:hidden">{shortLabel}</span>
              </NavLink>
            ))}
          </nav>

          {/* Status controls & Ops Pulse toggle */}
          <div className="order-2 flex items-center gap-2 md:order-3">
            <button
              type="button"
              onClick={onToggleSimulatedOffline}
              aria-pressed={simulatedOffline}
              title="Toggle simulated offline mode to test localStorage FIFO queueing"
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold backdrop-blur-md transition ${isOffline
                ? 'border-amber-300/45 bg-amber-400/20 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.2)] hover:bg-amber-400/30'
                : 'border-emerald-300/30 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/20'
                }`}
            >
              {isOffline ? (
                <WifiOff className="h-4 w-4 shrink-0" />
              ) : (
                <Wifi className="h-4 w-4 shrink-0" />
              )}
              <span>
                {isOffline
                  ? simulatedOffline
                    ? 'Offline (Sim)'
                    : 'Offline'
                  : 'Online'}
              </span>
              {queuedCount > 0 && (
                <span className="ml-0.5 rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                  {queuedCount}
                </span>
              )}
            </button>

            {IS_MOCK_MODE && onResetDemo && (
              <button
                type="button"
                onClick={onResetDemo}
                title="Reset mock data to initial demo state"
                className="glass-btn hidden items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 transition sm:flex"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Reset</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleOpsPulse}
              aria-expanded={isOpsPulseOpen}
              className={`relative flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold backdrop-blur-md transition ${isOpsPulseOpen
                ? 'border-sky-300/45 bg-sky-400/20 text-white shadow-[0_0_18px_rgba(56,189,248,0.22)]'
                : 'border-white/15 bg-white/10 text-slate-100 hover:bg-white/15'
                }`}
            >
              <Activity className="h-4 w-4 text-sky-300" />
              <span>Ops Pulse</span>
              {unreadCount > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-300 px-1 text-[11px] font-extrabold text-slate-950">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>
    </div>
  );
}
