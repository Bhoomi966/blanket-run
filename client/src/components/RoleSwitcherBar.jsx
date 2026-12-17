import { NavLink, Link } from 'react-router-dom';
import {
  Activity,
  Building2,
  Flame,
  Home,
  RotateCcw,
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
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand mark */}
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition hover:bg-slate-900"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-400/30">
            <Flame className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-white">
                Blanket Run
              </span>
              <span className="hidden rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300 ring-1 ring-sky-400/30 sm:inline-block">
                6°C Night Shift
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {IS_MOCK_MODE ? 'Demo Mock Mode · AWS Contract Ready' : 'Live AWS API Mode'}
            </p>
          </div>
        </Link>

        {/* Role switcher tabs */}
        <nav
          aria-label="Portal Role Switcher"
          className="order-3 flex w-full items-center gap-1 rounded-xl bg-slate-900 p-1 ring-1 ring-slate-800 md:order-2 md:w-auto"
        >
          {NAV_ITEMS.map(({ to, label, shortLabel, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition md:flex-none sm:text-sm ${
                  isActive
                    ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-700'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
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
          {/* Online / Offline status + Simulate Offline toggle */}
          <button
            type="button"
            onClick={onToggleSimulatedOffline}
            aria-pressed={simulatedOffline}
            title="Toggle simulated offline mode to test localStorage FIFO queueing"
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ring-1 ${
              isOffline
                ? 'bg-amber-500/15 text-amber-300 ring-amber-400/40 hover:bg-amber-500/25'
                : 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30 hover:bg-emerald-500/20'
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
              <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                {queuedCount}
              </span>
            )}
          </button>

          {IS_MOCK_MODE && onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              title="Reset mock data to initial demo state"
              className="hidden items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-400 ring-1 ring-slate-800 transition hover:bg-slate-800 hover:text-slate-100 sm:flex"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Reset</span>
            </button>
          )}

          {/* Ops Pulse toggle */}
          <button
            type="button"
            onClick={onToggleOpsPulse}
            aria-expanded={isOpsPulseOpen}
            className={`relative flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ring-1 ${
              isOpsPulseOpen
                ? 'bg-sky-500/20 text-sky-200 ring-sky-400/50'
                : 'bg-slate-900 text-slate-200 ring-slate-700 hover:bg-slate-800'
            }`}
          >
            <Activity className="h-4 w-4 text-sky-400" />
            <span>Ops Pulse</span>
            {unreadCount > 0 && (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-sky-400 px-1 text-[11px] font-bold text-slate-950">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
