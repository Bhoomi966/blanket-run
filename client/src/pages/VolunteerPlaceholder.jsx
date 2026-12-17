import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  Car,
  CheckCircle2,
  Clock,
  Flame,
  KeyRound,
  MapPin,
  Navigation,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
  User,
} from 'lucide-react';
import {
  claimBundle,
  listActiveShelters,
  listAllBundles,
  listSplitDropAlerts,
  subscribePortalState,
} from '../services/portalApi';

const VOLUNTEER_PINS_KEY = 'blanket_run_volunteer_pins_v1';
const VOLUNTEER_PROFILE_KEY = 'blanket_run_volunteer_profile_v1';

function loadSavedPins() {
  try {
    const raw = window.localStorage.getItem(VOLUNTEER_PINS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePinRecord(record) {
  try {
    const current = loadSavedPins();
    const next = {
      ...current,
      [record.bundleId]: record,
      ...(record.claimId ? { [record.claimId]: record } : {}),
    };
    window.localStorage.setItem(VOLUNTEER_PINS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return {};
  }
}

function loadVolunteerName() {
  try {
    return window.localStorage.getItem(VOLUNTEER_PROFILE_KEY) || 'Rahul';
  } catch {
    return 'Rahul';
  }
}

function formatCountdown(msRemaining) {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function getUrgencyBadge(level) {
  if (level >= 3) {
    return {
      label: 'Critical — Zero Stock',
      cls: 'border-rose-400/40 bg-rose-500/20 text-rose-200',
    };
  }
  if (level === 2) {
    return {
      label: 'Cold Snap Tonight',
      cls: 'border-amber-300/40 bg-amber-400/20 text-amber-100',
    };
  }
  return {
    label: 'Standard',
    cls: 'border-sky-300/35 bg-sky-400/15 text-sky-200',
  };
}

export default function VolunteerPlaceholder() {
  const [volunteerName, setVolunteerName] = useState(loadVolunteerName);
  const [bundles, setBundles] = useState([]);
  const [shelters, setShelters] = useState([]);
  const [splitAlerts, setSplitAlerts] = useState([]);
  const [savedPins, setSavedPins] = useState(loadSavedPins);
  const [selectedShelters, setSelectedShelters] = useState({});
  const [vehicleFilter, setVehicleFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [claimingId, setClaimingId] = useState(null);
  const [errorBanner, setErrorBanner] = useState(null);
  const [claimToast, setClaimToast] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const volunteerId =
    volunteerName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'volunteer-1';

  const fetchVolunteerData = useCallback(async () => {
    const [allBundles, activeShelters, alerts] = await Promise.all([
      listAllBundles(),
      listActiveShelters(),
      listSplitDropAlerts(10).catch(() => []),
    ]);
    return { allBundles, activeShelters, alerts };
  }, []);

  const loadVolunteerData = useCallback(async () => {
    setRefreshing(true);
    try {
      const { allBundles, activeShelters, alerts } = await fetchVolunteerData();
      setBundles(allBundles);
      setShelters(activeShelters);
      setSplitAlerts(alerts);
    } catch (err) {
      setErrorBanner(err?.message || 'Unable to load live volunteer dispatch data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchVolunteerData]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const { allBundles, activeShelters, alerts } = await fetchVolunteerData();
        if (!active) return;
        setBundles(allBundles);
        setShelters(activeShelters);
        setSplitAlerts(alerts);
      } catch (err) {
        if (active) {
          setErrorBanner(err?.message || 'Unable to load live volunteer dispatch data.');
        }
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
  }, [fetchVolunteerData]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleNameChange = (nextName) => {
    setVolunteerName(nextName);
    try {
      window.localStorage.setItem(VOLUNTEER_PROFILE_KEY, nextName);
    } catch {
      // Ignore storage errors.
    }
  };

  const defaultShelterId = shelters[0]?.shelterId || 'shelter-a';

  const availableBundles = bundles.filter((b) => {
    if (b.status !== 'AVAILABLE') return false;
    if (vehicleFilter === 'ALL') return true;
    return b.vehicleSize === vehicleFilter;
  });

  // Active runs belonging to this driver or saved locally in this session
  const myActiveRuns = bundles.filter((b) => {
    if (b.status !== 'CLAIMED' && b.status !== 'IN_TRANSIT') return false;
    const saved = savedPins[b.bundleId] || (b.claimId && savedPins[b.claimId]);
    const sameVolunteer =
      b.volunteerId === volunteerId ||
      (b.volunteerName &&
        b.volunteerName.toLowerCase() === volunteerName.trim().toLowerCase());
    return Boolean(saved || sameVolunteer);
  });

  const handleClaim = async (bundle) => {
    if (claimingId) return;
    setClaimingId(bundle.bundleId);
    setErrorBanner(null);
    setClaimToast(null);

    const targetShelterId =
      selectedShelters[bundle.bundleId] || defaultShelterId;
    const targetShelterObj = shelters.find(
      (s) => s.shelterId === targetShelterId
    );

    try {
      const res = await claimBundle(bundle.bundleId, {
        volunteerId,
        volunteerName: volunteerName.trim() || 'Rahul',
        shelterId: targetShelterId,
      });

      const pinCode = res.pin || res.handoffPin || res.claim?.pin || '4821';
      const claimId = res.claimId || res.claim?.claimId;
      const updatedPins = savePinRecord({
        bundleId: bundle.bundleId,
        claimId,
        pin: String(pinCode),
        shelterId: res.shelterId || targetShelterId,
        shelterName: res.shelterName || targetShelterObj?.name || targetShelterId,
        reservedUntil: res.reservedUntil,
      });
      setSavedPins(updatedPins);
      setClaimToast(
        `Locked ${bundle.bundleId} for 30m! Handoff PIN: ${pinCode} -> ${
          res.shelterName || targetShelterObj?.name || targetShelterId
        }`
      );
      await loadVolunteerData();
    } catch (err) {
      if (err?.status === 409) {
        setErrorBanner(
          `Conflict (409): ${bundle.bundleId} was just claimed by another volunteer. DynamoDB Conditional Write blocked the double-booking.`
        );
      } else {
        setErrorBanner(err?.message || `Failed to claim ${bundle.bundleId}.`);
      }
      await loadVolunteerData();
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* VOLUNTEER HERO & DRIVER BAR */}
      <section className="glass-panel relative flex flex-col justify-between gap-5 overflow-hidden rounded-3xl p-5 sm:p-6 lg:flex-row lg:items-center">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-sky-400/15 blur-3xl" />

        <div className="relative space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-sky-300/35 bg-sky-500/15 px-2.5 py-0.5 font-medium text-sky-200">
              On the Road · Volunteer Driver
            </span>
            <span className="font-medium text-amber-200/90">
              Conflict-Free TTL Claims · Live Split-Drop Reroutes
            </span>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Volunteer Delivery Console
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <label className="glass-subcard flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs text-slate-200">
              <User className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-slate-400">Driver:</span>
              <input
                type="text"
                value={volunteerName}
                onChange={(e) => handleNameChange(e.target.value)}
                aria-label="Driver Name"
                className="w-28 bg-transparent font-semibold text-white outline-none focus:text-amber-200"
              />
            </label>
            <span className="font-mono text-[11px] text-slate-400">
              ID: {volunteerId}
            </span>
          </div>
        </div>

        {/* Live Driver Counters + Refresh */}
        <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="glass-subcard min-w-[92px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-emerald-300 sm:text-3xl">
              {bundles.filter((b) => b.status === 'AVAILABLE').length}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Available
            </div>
          </div>
          <div className="glass-subcard min-w-[92px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-amber-300 sm:text-3xl">
              {myActiveRuns.length}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              My Runs
            </div>
          </div>
          <div className="glass-subcard min-w-[92px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-sky-300 sm:text-3xl">
              {splitAlerts.length}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Split-Drops
            </div>
          </div>
          <button
            type="button"
            onClick={loadVolunteerData}
            disabled={refreshing}
            title="Refresh live bundles and alerts"
            className="tap-btn glass-subcard flex h-12 w-12 items-center justify-center rounded-2xl text-slate-200 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {/* Banners */}
      {errorBanner && (
        <div
          role="alert"
          className="glass-panel-warm flex items-center gap-2.5 rounded-2xl border-rose-400/50 px-4 py-3 text-xs font-semibold text-rose-100 sm:text-sm"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-300" />
          <span>{errorBanner}</span>
        </div>
      )}

      {claimToast && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-emerald-300/40 bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-100 backdrop-blur-md sm:text-sm"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
          <span>{claimToast}</span>
        </div>
      )}

      {/* MY ACTIVE RUNS & 4-DIGIT HANDOFF PIN */}
      {myActiveRuns.length > 0 && (
        <section aria-label="My Active Delivery Runs" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
              My Active Runs &amp; Handoff PIN
            </h2>
            <span className="rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
              Show PIN at Hub &amp; Shelter
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {myActiveRuns.map((run) => {
              const localPin =
                savedPins[run.bundleId]?.pin ||
                (run.claimId && savedPins[run.claimId]?.pin) ||
                run.pin ||
                run.demoPinHint;
              const isClaimed = run.status === 'CLAIMED';
              const ttlMs =
                isClaimed && run.reservedUntil
                  ? Math.max(0, new Date(run.reservedUntil).getTime() - nowMs)
                  : 0;

              // Find matching Split-Drop reroute alert for this active run
              const matchingSplit = splitAlerts.find(
                (al) =>
                  al.activeDeliveries?.some(
                    (d) => d.bundleId === run.bundleId || (run.claimId && d.claimId === run.claimId)
                  ) || al.shelterId === run.shelterId
              );

              return (
                <article
                  key={run.bundleId}
                  className="glass-panel-warm space-y-4 rounded-3xl p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-xl font-bold text-white">
                          {run.bundleId}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            isClaimed
                              ? 'border-amber-300/45 bg-amber-400/20 text-amber-100'
                              : 'border-sky-300/45 bg-sky-400/20 text-sky-100'
                          }`}
                        >
                          {run.status === 'CLAIMED' ? 'CLAIMED · Awaiting Hub Pickup' : 'IN_TRANSIT · En Route'}
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                        <MapPin className="h-3.5 w-3.5 text-amber-300" />
                        <span>
                          {run.hubName || run.hubId} <ArrowRight className="inline h-3 w-3" />{' '}
                          <strong className="text-white">
                            {run.shelterName || run.shelterId || 'Assigned Shelter'}
                          </strong>
                        </span>
                      </p>
                    </div>

                    {isClaimed && run.reservedUntil && (
                      <span className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-1.5 font-mono text-xs font-bold text-amber-200">
                        <Clock className="h-3.5 w-3.5" />
                        TTL {formatCountdown(ttlMs)}
                      </span>
                    )}
                  </div>

                  {/* Giant 4-Digit Handoff PIN Display */}
                  <div className="glass-subcard flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/35 bg-amber-400/15 text-amber-200">
                        <KeyRound className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="text-xs font-bold text-white">4-Digit Handoff PIN</div>
                        <div className="text-[11px] text-slate-300">
                          {isClaimed
                            ? 'Read this code to the Hub Coordinator'
                            : 'Read this code to Shelter Staff on arrival'}
                        </div>
                      </div>
                    </div>

                    {localPin ? (
                      <div className="flex gap-1.5">
                        {String(localPin)
                          .slice(0, 4)
                          .split('')
                          .map((digit, idx) => (
                            <span
                              key={idx}
                              className="flex h-12 w-10 items-center justify-center rounded-xl border border-amber-300/45 bg-amber-400/20 font-mono text-xl font-extrabold text-amber-100"
                            >
                              {digit}
                            </span>
                          ))}
                      </div>
                    ) : (
                      <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-mono text-xs text-slate-300">
                        Claim ID: {run.claimId || 'Active'}
                      </span>
                    )}
                  </div>

                  {/* Split-Drop Reroute Instruction if triggered */}
                  {matchingSplit?.rerouteSuggestion && (
                    <div className="rounded-2xl border border-amber-300/45 bg-amber-500/15 p-3.5 text-xs">
                      <div className="flex items-center gap-2 font-extrabold text-amber-200">
                        <Navigation className="h-4 w-4 shrink-0" />
                        <span>LIVE SPLIT-DROP REROUTE TRIGGERED</span>
                      </div>
                      <p className="mt-1.5 leading-relaxed text-slate-100">
                        Drop <strong>{matchingSplit.rerouteSuggestion.dropAtOriginal}</strong> at{' '}
                        {matchingSplit.shelterName}, then redirect{' '}
                        <strong className="text-amber-200">
                          {matchingSplit.rerouteSuggestion.redirectQty} surplus
                        </strong>{' '}
                        to <strong>{matchingSplit.rerouteSuggestion.name}</strong> (
                        {matchingSplit.rerouteSuggestion.distanceKm} km away ·{' '}
                        {matchingSplit.rerouteSuggestion.currentStock} in stock).
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* MAIN 2-COLUMN DISPATCH: AVAILABLE BUNDLES + LIVE SHELTER NEEDS */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Available Bundles Board */}
        <section
          aria-label="Available Bundles to Claim"
          className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
                Available Bundles Nearby
              </h2>
              <p className="text-xs text-slate-300/80 sm:text-sm">
                Pick a target shelter and claim a load with an atomic 30-minute soft lock.
              </p>
            </div>

            {/* Vehicle Filter Pills */}
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/55 p-1">
              {[
                { key: 'ALL', label: 'All' },
                { key: 'Bike Bundle', label: 'Bike' },
                { key: 'Car Trunk', label: 'Car' },
              ].map((tab) => {
                const active = vehicleFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setVehicleFilter(tab.key)}
                    className={`tap-btn rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border border-sky-300/40 bg-sky-500/20 text-sky-100'
                        : 'border border-transparent text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="glass-subcard rounded-2xl p-6 text-center text-sm text-slate-300">
              Loading live bundles…
            </div>
          ) : availableBundles.length === 0 ? (
            <div className="glass-subcard rounded-2xl p-6 text-center text-xs text-slate-300">
              No available bundles match this vehicle filter right now. Hub Coordinators can publish new loads from `/hub`.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {availableBundles.map((bundle) => {
                const isBike = bundle.vehicleSize === 'Bike Bundle';
                const VehicleIcon = isBike ? Bike : Car;
                const chosenShelterId =
                  selectedShelters[bundle.bundleId] || defaultShelterId;

                return (
                  <article
                    key={bundle.bundleId}
                    className="glass-subcard flex flex-col justify-between space-y-4 rounded-2xl p-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-lg font-semibold text-white">
                              {bundle.bundleId}
                            </span>
                            <span className="rounded-full border border-emerald-300/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                              AVAILABLE
                            </span>
                          </div>
                          <p className="mt-1 flex items-center gap-1 text-xs text-slate-300">
                            <MapPin className="h-3.5 w-3.5 text-amber-300" />
                            <span>{bundle.hubName || bundle.hubId}</span>
                          </p>
                        </div>

                        <span className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-100">
                          <VehicleIcon className="h-3.5 w-3.5 text-sky-300" />
                          <span>{bundle.vehicleSize}</span>
                        </span>
                      </div>

                      {/* Items */}
                      <div className="flex flex-wrap gap-1.5">
                        {bundle.items?.map((item) => (
                          <span
                            key={item.type}
                            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            <Package className="h-3.5 w-3.5 text-amber-300" />
                            <span>
                              {item.qty} × {item.type}
                            </span>
                          </span>
                        ))}
                      </div>

                      {/* Destination Shelter Picker */}
                      {shelters.length > 0 && (
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Deliver To Shelter
                          </span>
                          <select
                            value={chosenShelterId}
                            onChange={(e) =>
                              setSelectedShelters((prev) => ({
                                ...prev,
                                [bundle.bundleId]: e.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-sky-300/50"
                          >
                            {shelters.map((s) => (
                              <option key={s.shelterId} value={s.shelterId}>
                                {s.name} (Needs {s.deficit ?? s.jacketsNeeded})
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleClaim(bundle)}
                      disabled={claimingId === bundle.bundleId}
                      className="tap-btn flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-gradient-to-r from-teal-300 via-sky-300 to-amber-200 px-4 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(56,189,248,0.24)] hover:brightness-110 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-5 w-5" />
                      <span>
                        {claimingId === bundle.bundleId
                          ? 'Locking Bundle…'
                          : `Claim Bundle (${bundle.totalItems} items · 30m Hold)`}
                      </span>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Live Shelter Deficits + Network Split-Drop Feed */}
        <aside className="space-y-4 lg:col-span-4">
          <section className="glass-panel space-y-3 rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">
                Live Shelter Demand
              </h2>
              <Truck className="h-4 w-4 text-sky-300" />
            </div>

            <div className="space-y-2.5">
              {shelters.map((s) => {
                const badge = getUrgencyBadge(s.urgencyLevel);
                return (
                  <div key={s.shelterId} className="glass-subcard space-y-2 rounded-2xl p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">{s.name}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {s.shelterId}
                        </div>
                      </div>
                      <span
                        className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                      >
                        {s.urgencyLevel >= 3 ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : (
                          <Flame className="h-3 w-3" />
                        )}
                        {badge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs">
                      <div className="rounded-lg bg-white/5 py-1.5">
                        <div className="font-bold text-amber-200">{s.jacketsNeeded}</div>
                        <div className="text-[10px] text-slate-400">Needed</div>
                      </div>
                      <div className="rounded-lg bg-white/5 py-1.5">
                        <div className="font-bold text-sky-200">{s.inboundQty}</div>
                        <div className="text-[10px] text-slate-400">Inbound</div>
                      </div>
                      <div className="rounded-lg bg-white/5 py-1.5">
                        <div className="font-bold text-rose-200">{s.currentStockQty}</div>
                        <div className="text-[10px] text-slate-400">On Hand</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Latest Network Split-Drop Reroutes */}
          {splitAlerts.length > 0 && (
            <section className="glass-panel-warm space-y-3 rounded-3xl p-5">
              <div className="flex items-center gap-2">
                <Navigation className="h-4 w-4 text-amber-300" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Recent Split-Drop Reroutes
                </h2>
              </div>

              <div className="space-y-2.5">
                {splitAlerts.slice(0, 3).map((al) => (
                  <div
                    key={al.eventId}
                    className="glass-subcard rounded-2xl p-3 text-xs leading-relaxed text-slate-200"
                  >
                    <div className="font-bold text-amber-200">
                      {al.shelterName || al.shelterId} ({al.oldNeed ?? al.inboundQty} →{' '}
                      {al.newNeed ?? 'Reduced'})
                    </div>
                    {al.rerouteSuggestion ? (
                      <p className="mt-1 text-slate-300">
                        Redirect <strong>{al.rerouteSuggestion.redirectQty}</strong> surplus to{' '}
                        <strong className="text-white">{al.rerouteSuggestion.name}</strong> (
                        {al.rerouteSuggestion.distanceKm} km)
                      </p>
                    ) : (
                      <p className="mt-1 text-slate-300">{al.label}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
