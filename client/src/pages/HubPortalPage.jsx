import { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  Car,
  CheckCircle2,
  KeyRound,
  MapPin,
  Package,
  RefreshCw,
  User,
  WifiOff,
} from 'lucide-react';
import ColdHandsStepper from '../components/portal/ColdHandsStepper';
import PinVerifyModal from '../components/portal/PinVerifyModal';
import {
  DEFAULT_HUB_ID,
  IS_MOCK_MODE,
  createBundle,
  expireClaimIfTimedOut,
  listHubBundles,
  subscribePortalState,
  verifyPickupPin,
} from '../services/portalApi';

const STATUS_BADGES = {
  AVAILABLE: 'border-emerald-300/35 bg-emerald-500/15 text-emerald-200',
  CLAIMED: 'border-amber-300/35 bg-amber-500/15 text-amber-200',
  IN_TRANSIT: 'border-sky-300/30 bg-sky-500/15 text-sky-200',
  DELIVERED: 'border-emerald-300/40 bg-emerald-500/20 text-emerald-100',
};

const FILTER_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'AVAILABLE', label: 'Available' },
  { key: 'CLAIMED', label: 'Locked' },
  { key: 'IN_TRANSIT', label: 'Transit' },
];

function formatCountdown(msRemaining) {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function HubPortalPage({ connectivity }) {
  const [hub, setHub] = useState(null);
  const [bundles, setBundles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activePinBundle, setActivePinBundle] = useState(null);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await listHubBundles(DEFAULT_HUB_ID);
      setHub(data.hub);
      setBundles(data.bundles);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const data = await listHubBundles(DEFAULT_HUB_ID);
        if (!active) return;
        setHub(data.hub);
        setBundles(data.bundles);
      } finally {
        if (active) setLoading(false);
      }
    };
    sync();
    const unsubscribe = subscribePortalState(() => {
      sync();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    bundles.forEach((b) => {
      if (b.status === 'CLAIMED' && b.reservedUntil) {
        const remaining = new Date(b.reservedUntil).getTime() - nowMs;
        if (remaining <= 0) {
          expireClaimIfTimedOut(b.bundleId);
        }
      }
    });
  }, [bundles, nowMs]);

  const handlePublishBundle = async (bundlePayload) => {
    setPublishing(true);
    try {
      const res = await createBundle({
        hubId: DEFAULT_HUB_ID,
        ...bundlePayload,
      });
      await loadData();
      return res;
    } finally {
      setPublishing(false);
    }
  };

  const handleConfirmPickupPin = async (pin) => {
    if (!activePinBundle?.claimId) return;
    await verifyPickupPin(activePinBundle.claimId, pin);
    await loadData();
  };

  const countsByStatus = {
    ALL: bundles.length,
    AVAILABLE: bundles.filter((b) => b.status === 'AVAILABLE').length,
    CLAIMED: bundles.filter((b) => b.status === 'CLAIMED').length,
    IN_TRANSIT: bundles.filter((b) => b.status === 'IN_TRANSIT').length,
  };

  const filteredBundles =
    statusFilter === 'ALL'
      ? bundles
      : bundles.filter((b) => b.status === statusFilter);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* CITY HALL HUB HERO CARD */}
      <section className="glass-panel relative flex flex-col justify-between gap-5 overflow-hidden rounded-3xl p-5 sm:p-6 md:flex-row md:items-center">
        {/* Subtle warm corner glow */}
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amber-400/15 blur-3xl" />

        <div className="relative space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-200">
              Hub Coordinator · {DEFAULT_HUB_ID}
            </span>
            <span className="font-medium text-sky-200/85">
              {hub?.ambientTempC ?? 6}°C · Midnight Snowfall
            </span>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {hub?.name || 'City Hall Hub'}
          </h1>
          <p className="text-xs text-slate-300/85 sm:text-sm">
            Warmth Station Active · {hub?.area || 'AWS Live Hub · ap-southeast-2'}
          </p>
        </div>

        {/* Available / Locked / Transit Counters + Refresh */}
        <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="glass-subcard min-w-[88px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-emerald-300 sm:text-3xl">
              {countsByStatus.AVAILABLE}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Available
            </div>
          </div>
          <div className="glass-subcard min-w-[88px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-amber-300 sm:text-3xl">
              {countsByStatus.CLAIMED}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Locked
            </div>
          </div>
          <div className="glass-subcard min-w-[88px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-sky-300 sm:text-3xl">
              {countsByStatus.IN_TRANSIT}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Transit
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={refreshing}
            title="Refresh live hub inventory"
            className="tap-btn glass-subcard flex h-12 w-12 items-center justify-center rounded-2xl text-slate-200 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {/* Offline Queue Banner */}
      {(connectivity.queuedCount > 0 || connectivity.isOffline) && (
        <div
          role="status"
          className="glass-panel-warm flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-amber-100"
        >
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-5 w-5 shrink-0 text-amber-300" />
            <span>
              {connectivity.queuedCount > 0
                ? `Queued offline (${connectivity.queuedCount}) — Syncing when online`
                : 'Offline Mode Active — New bundles will queue safely in localStorage'}
            </span>
          </div>
          <span className="glass-subcard rounded-full px-2.5 py-1 font-mono text-xs text-amber-200">
            FIFO Idempotent Queue
          </span>
        </div>
      )}

      {/* COLD-HANDS TAP-TO-BUNDLE PAD */}
      <ColdHandsStepper
        onPublish={handlePublishBundle}
        isPublishing={publishing}
        isOffline={connectivity.isOffline}
      />

      {/* ACTIVE CLAIMS & LIVE TTL WATCHDOG */}
      <section
        aria-label="Active Claims and Hub Bundles"
        className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
              Active Claims &amp; Live TTL Watchdog
            </h2>
            <p className="text-xs text-slate-300/80 sm:text-sm">
              Real-time soft locks tick down live — unverified claims auto-return to Available at 00:00.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Tabs */}
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/55 p-1">
              {FILTER_TABS.map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`tap-btn flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border border-amber-400/35 bg-amber-500/20 text-amber-200'
                        : 'border border-transparent text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] opacity-80">
                      {countsByStatus[tab.key]}
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="rounded-full border border-sky-300/25 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200">
              Live Countdown
            </span>
          </div>
        </div>

        {loading ? (
          <div className="glass-subcard rounded-2xl p-6 text-center text-sm text-slate-300">
            Loading hub bundles…
          </div>
        ) : filteredBundles.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-6 text-center text-xs text-slate-300">
            No bundles match the <strong>{statusFilter}</strong> filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredBundles.map((bundle) => {
              const statusClass =
                STATUS_BADGES[bundle.status] || 'border-white/15 bg-white/10 text-slate-200';
              const isClaimed = bundle.status === 'CLAIMED';
              const ttlDuration = bundle.ttlDurationMs || 30 * 60 * 1000;
              const msRemaining =
                isClaimed && bundle.reservedUntil
                  ? Math.max(0, new Date(bundle.reservedUntil).getTime() - nowMs)
                  : 0;
              const pctRemaining = isClaimed
                ? Math.min(100, Math.max(4, Math.round((msRemaining / ttlDuration) * 100)))
                : 100;

              const VehicleIcon = bundle.vehicleSize === 'Bike Bundle' ? Bike : Car;

              return (
                <article
                  key={bundle.bundleId}
                  className={`glass-subcard flex flex-col justify-between space-y-3 rounded-2xl p-4 ${
                    isClaimed ? 'hearth-active' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-semibold text-white">
                            {bundle.bundleId}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusClass}`}
                          >
                            {bundle.status}
                          </span>
                        </div>
                        {bundle.shelterName && (
                          <p className="mt-1 flex items-center gap-1 text-sm font-medium text-slate-200">
                            <MapPin className="h-3.5 w-3.5 text-amber-300" />
                            <span>{bundle.shelterName}</span>
                          </p>
                        )}
                      </div>

                      {isClaimed && bundle.reservedUntil && (
                        <span
                          className={`rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                            msRemaining < 180000 ? 'text-amber-300' : 'text-sky-200'
                          }`}
                        >
                          TTL {formatCountdown(msRemaining)}
                        </span>
                      )}
                    </div>

                    {/* Items summary pills */}
                    <div className="flex flex-wrap gap-1.5">
                      {bundle.items?.map((item) => (
                        <span
                          key={item.type}
                          className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200"
                        >
                          <Package className="h-3.5 w-3.5 text-sky-300" />
                          <span>
                            {item.qty} × {item.type}
                          </span>
                        </span>
                      ))}
                    </div>

                    {/* Person & Vehicle row */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <User className="h-3.5 w-3.5 text-sky-300" />
                        <span>{bundle.volunteerName || 'Ready for Volunteer Claim'}</span>
                      </span>
                      <span className="flex items-center gap-1 text-slate-300">
                        <VehicleIcon className="h-3.5 w-3.5 text-amber-300" />
                        <span>{bundle.vehicleSize}</span>
                      </span>
                    </div>

                    {/* TTL Progress Bar */}
                    {isClaimed && bundle.reservedUntil && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950/70">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${
                            msRemaining < 180000
                              ? 'bg-gradient-to-r from-amber-400 to-rose-400'
                              : 'bg-gradient-to-r from-sky-400 to-amber-300'
                          }`}
                          style={{ width: `${pctRemaining}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Verify Pickup PIN CTA */}
                  {isClaimed && (
                    <div className="space-y-1.5 pt-1">
                      {IS_MOCK_MODE && bundle.demoPinHint && (
                        <div className="flex items-center justify-between text-[11px] text-slate-300">
                          <span>Volunteer Handoff Code</span>
                          <span className="rounded-md border border-amber-300/35 bg-amber-300/15 px-2 py-0.5 font-mono font-bold text-amber-200">
                            Demo PIN: {bundle.demoPinHint}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setActivePinBundle(bundle)}
                        className="tap-btn flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-gradient-to-r from-amber-300 to-orange-300 px-4 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(251,191,36,0.24)] hover:brightness-110"
                      >
                        <KeyRound className="h-5 w-5" />
                        <span>Verify Pickup PIN</span>
                      </button>
                    </div>
                  )}

                  {bundle.status === 'DELIVERED' && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Delivery confirmed via 4-digit PIN</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Pickup Handoff PIN Modal */}
      <PinVerifyModal
        isOpen={Boolean(activePinBundle)}
        title="Verify Pickup Handoff PIN"
        subtitle={
          activePinBundle
            ? `${activePinBundle.volunteerName || 'Volunteer'} · ${activePinBundle.bundleId} (${activePinBundle.totalItems} items)`
            : ''
        }
        demoPinHint={activePinBundle?.demoPinHint}
        onClose={() => setActivePinBundle(null)}
        onConfirm={handleConfirmPickupPin}
      />
    </div>
  );
}
