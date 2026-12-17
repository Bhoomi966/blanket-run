import { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  Car,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  Package,
  User,
  WifiOff,
} from 'lucide-react';
import ColdHandsStepper from '../components/portal/ColdHandsStepper';
import PinVerifyModal from '../components/portal/PinVerifyModal';
import {
  IS_MOCK_MODE,
  createBundle,
  expireClaimIfTimedOut,
  listHubBundles,
  subscribePortalState,
  verifyPickupPin,
} from '../services/portalApi';

const STATUS_BADGES = {
  AVAILABLE: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40',
  CLAIMED: 'bg-amber-500/15 text-amber-300 ring-amber-400/40',
  IN_TRANSIT: 'bg-sky-500/15 text-sky-300 ring-sky-400/40',
  DELIVERED: 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/50',
};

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
  const [publishing, setPublishing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activePinBundle, setActivePinBundle] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const data = await listHubBundles('hub-01');
      setHub(data.hub);
      setBundles(data.bundles);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const data = await listHubBundles('hub-01');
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

  // 1-second live TTL Watchdog tick
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-release expired CLAIMED bundles in mock mode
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
        hubId: 'hub-01',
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

  return (
    <div className="space-y-6">
      {/* Hub Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30">
              Hub Coordinator Console · hub-01
            </span>
            <span className="text-xs font-semibold text-sky-300">
              {hub?.ambientTempC ?? 6}°C · 9:00 PM Night Shift
            </span>
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            {hub?.name || 'Connaught Place Community Drop-Off Hub'}
          </h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            {hub?.area || 'Central Delhi · Sector B'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-center">
            <div className="text-lg font-extrabold tabular-nums text-emerald-300">
              {bundles.filter((b) => b.status === 'AVAILABLE').length}
            </div>
            <div className="text-[11px] font-semibold text-slate-400">Available</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-center">
            <div className="text-lg font-extrabold tabular-nums text-amber-300">
              {bundles.filter((b) => b.status === 'CLAIMED').length}
            </div>
            <div className="text-[11px] font-semibold text-slate-400">Locked (TTL)</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-center">
            <div className="text-lg font-extrabold tabular-nums text-sky-300">
              {bundles.filter((b) => b.status === 'IN_TRANSIT').length}
            </div>
            <div className="text-[11px] font-semibold text-slate-400">In Transit</div>
          </div>
        </div>
      </div>

      {/* Offline Queue Banner */}
      {(connectivity.queuedCount > 0 || connectivity.isOffline) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-3 text-sm font-semibold text-amber-200"
        >
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-5 w-5 shrink-0 text-amber-300" />
            <span>
              {connectivity.queuedCount > 0
                ? `Queued offline (${connectivity.queuedCount}) — Syncing when online`
                : 'Offline Mode Active — New bundles will queue safely in localStorage'}
            </span>
          </div>
          <span className="rounded-full bg-slate-950/70 px-2.5 py-1 text-xs font-mono text-amber-300">
            FIFO Idempotent Queue
          </span>
        </div>
      )}

      {/* Cold-Hands Tap-to-Bundle Pad */}
      <ColdHandsStepper
        onPublish={handlePublishBundle}
        isPublishing={publishing}
        isOffline={connectivity.isOffline}
      />

      {/* Active Claims & Live TTL Watchdog */}
      <section aria-label="Active Claims and Hub Bundles" className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              Active Claims & Live TTL Watchdog
            </h2>
            <p className="text-xs text-slate-400">
              DynamoDB TTL soft-locks auto-release unverified claims back to AVAILABLE at 00:00.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-sm text-slate-400">
            Loading hub bundles…
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {bundles.map((bundle) => {
              const statusClass =
                STATUS_BADGES[bundle.status] || 'bg-slate-800 text-slate-200 ring-slate-700';
              const isClaimed = bundle.status === 'CLAIMED';
              const ttlDuration = bundle.ttlDurationMs || 30 * 60 * 1000;
              const msRemaining =
                isClaimed && bundle.reservedUntil
                  ? Math.max(0, new Date(bundle.reservedUntil).getTime() - nowMs)
                  : 0;
              const pctRemaining = isClaimed
                ? Math.min(100, Math.max(0, (msRemaining / ttlDuration) * 100))
                : 0;

              let ttlBarColor = 'bg-emerald-400';
              let ttlTextColor = 'text-emerald-300';
              if (msRemaining < 3 * 60 * 1000) {
                ttlBarColor = 'bg-rose-500';
                ttlTextColor = 'text-rose-300';
              } else if (msRemaining < 10 * 60 * 1000) {
                ttlBarColor = 'bg-amber-400';
                ttlTextColor = 'text-amber-300';
              }

              const VehicleIcon = bundle.vehicleSize === 'Bike Bundle' ? Bike : Car;

              return (
                <article
                  key={bundle.bundleId}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                    isClaimed
                      ? 'border-amber-400/40 bg-slate-900'
                      : 'border-slate-800 bg-slate-900/80'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-300">
                          {bundle.bundleId}
                        </span>
                        <span className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-200">
                          <VehicleIcon className="h-3.5 w-3.5 text-sky-300" />
                          {bundle.vehicleSize}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-extrabold tracking-wide ring-1 ${statusClass}`}
                      >
                        {bundle.status}
                      </span>
                    </div>

                    {/* Items breakdown */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {bundle.items?.map((item) => (
                        <span
                          key={item.type}
                          className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-slate-200"
                        >
                          <Package className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            {item.qty} × {item.type}
                          </span>
                        </span>
                      ))}
                    </div>

                    {/* Volunteer & Shelter metadata */}
                    {(bundle.volunteerName || bundle.shelterName) && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                        {bundle.volunteerName && (
                          <span className="flex items-center gap-1">
                            <User className="h-3.5 w-3.5 text-sky-400" />
                            <strong>{bundle.volunteerName}</strong>
                          </span>
                        )}
                        {bundle.shelterName && (
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-amber-400" />
                            <span>{bundle.shelterName}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Live TTL Watchdog countdown */}
                    {isClaimed && bundle.reservedUntil && (
                      <div className="mt-3.5 rounded-xl border border-slate-800 bg-slate-950 p-3">
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="flex items-center gap-1.5 font-semibold text-slate-300">
                            <Clock className="h-3.5 w-3.5 text-amber-300" />
                            TTL Soft-Lock Watchdog
                          </span>
                          <span
                            className={`font-mono text-sm font-extrabold tabular-nums ${ttlTextColor}`}
                          >
                            {formatCountdown(msRemaining)} before auto-release
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-1000 ${ttlBarColor}`}
                            style={{ width: `${pctRemaining}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Action footer */}
                  {isClaimed && (
                    <div className="mt-4 flex flex-col gap-2">
                      {IS_MOCK_MODE && bundle.demoPinHint && (
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>Volunteer Handoff Verification</span>
                          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono font-bold text-amber-300">
                            Demo PIN: {bundle.demoPinHint}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setActivePinBundle(bundle)}
                        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-extrabold text-slate-950 transition active:scale-[0.99] hover:bg-amber-300"
                      >
                        <KeyRound className="h-5 w-5" />
                        <span>Verify Pickup PIN</span>
                      </button>
                    </div>
                  )}

                  {bundle.status === 'DELIVERED' && (
                    <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Delivery confirmed via 4-digit Drop-Off PIN</span>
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
