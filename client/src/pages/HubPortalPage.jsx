import { useCallback, useEffect, useState } from 'react';
import {
  Baby,
  BedDouble,
  Bike,
  Car,
  CheckCircle2,
  KeyRound,
  MapPin,
  Package,
  RefreshCw,
  Shirt,
  Snowflake,
  User,
  WifiOff,
} from 'lucide-react';
import ColdHandsStepper from '../components/portal/ColdHandsStepper';
import LiveRouteMap from '../components/portal/LiveRouteMap';
import PinVerifyModal from '../components/portal/PinVerifyModal';
import {
  DEFAULT_HUB_ID,
  IS_MOCK_MODE,
  createBundle,
  expireClaimIfTimedOut,
  listActiveShelters,
  listAllBundles,
  listHubBundles,
  subscribePortalState,
  verifyDropoffPin,
  verifyPickupPin,
} from '../services/portalApi';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import {
  fmt,
  translateItemType,
  translateStatus,
  translateVehicleSize,
} from '../i18n/translations';

const STATUS_BADGES = {
  AVAILABLE: 'border-emerald-300/35 bg-emerald-500/15 text-emerald-200',
  CLAIMED: 'border-amber-300/35 bg-amber-500/15 text-amber-200',
  IN_TRANSIT: 'border-sky-300/30 bg-sky-500/15 text-sky-200',
  DELIVERED: 'border-emerald-300/40 bg-emerald-500/20 text-emerald-100',
};

const FILTER_TABS = [
  { key: 'ALL', labelKey: 'all' },
  { key: 'AVAILABLE', labelKey: 'available' },
  { key: 'CLAIMED', labelKey: 'locked' },
  { key: 'IN_TRANSIT', labelKey: 'transit' },
];

function slugifyHubId(value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug ? `hub-${slug}` : '';
}

function formatCountdown(msRemaining) {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function HubPortalPage({ connectivity }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const activeHubLocation = (user?.hubLocation || '').trim();
  const activeHubName = (user?.hubName || '').trim() || activeHubLocation;
  const activeHubId =
    (activeHubLocation &&
    (!user?.hubId || user.hubId === 'hub-1' || user.hubId === 'hub-01') &&
    !activeHubName.toLowerCase().includes('city hall')
      ? slugifyHubId(activeHubName)
      : '') ||
    user?.hubId ||
    slugifyHubId(activeHubName) ||
    DEFAULT_HUB_ID;
  const [hub, setHub] = useState(null);
  const [bundles, setBundles] = useState([]);
  const [inboundDonorDrops, setInboundDonorDrops] = useState([]);
  const [shelters, setShelters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activePinBundle, setActivePinBundle] = useState(null);
  const [activeDropoffBundle, setActiveDropoffBundle] = useState(null);

  const filterToMyHub = useCallback(
    (list = []) =>
      list.filter((b) => {
        if (b.hubId && b.hubId !== activeHubId) return false;
        if (activeHubLocation && b.hubLocation) {
          return (
            String(b.hubLocation).trim().toLowerCase() ===
            activeHubLocation.toLowerCase()
          );
        }
        return true;
      }),
    [activeHubId, activeHubLocation]
  );

  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [data, allBundles, activeShelters] = await Promise.all([
        listHubBundles(activeHubId),
        listAllBundles().catch(() => []),
        listActiveShelters().catch(() => []),
      ]);
      setHub(data.hub);
      setBundles(filterToMyHub(data.bundles));
      setShelters(activeShelters);
      setInboundDonorDrops(
        allBundles.filter(
          (b) =>
            b.destinationType === 'HUB' &&
            b.shelterId === activeHubId &&
            (b.status === 'IN_TRANSIT' || b.status === 'DELIVERED')
        )
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeHubId, filterToMyHub]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const [data, allBundles, activeShelters] = await Promise.all([
          listHubBundles(activeHubId),
          listAllBundles().catch(() => []),
          listActiveShelters().catch(() => []),
        ]);
        if (!active) return;
        setHub(data.hub);
        setBundles(filterToMyHub(data.bundles));
        setShelters(activeShelters);
        setInboundDonorDrops(
          allBundles.filter(
            (b) =>
              b.destinationType === 'HUB' &&
              b.shelterId === activeHubId &&
              (b.status === 'IN_TRANSIT' || b.status === 'DELIVERED')
          )
        );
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
  }, [activeHubId, filterToMyHub]);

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
        hubId: activeHubId,
        ...(activeHubName ? { hubName: activeHubName } : {}),
        ...(activeHubLocation ? { hubLocation: activeHubLocation } : {}),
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

  const handleConfirmHubDropoffPin = async (pin) => {
    if (!activeDropoffBundle?.claimId) return;
    await verifyDropoffPin(activeDropoffBundle.claimId, pin);
    await loadData();
  };

  const countsByStatus = {
    ALL: bundles.length,
    AVAILABLE: bundles.filter((b) => b.status === 'AVAILABLE').length,
    CLAIMED: bundles.filter((b) => b.status === 'CLAIMED').length,
    IN_TRANSIT: bundles.filter((b) => b.status === 'IN_TRANSIT').length,
  };
  const availableItemsCount = bundles
    .filter((b) => b.status === 'AVAILABLE')
    .reduce((sum, b) => sum + Number(b.totalItems ?? b.quantity ?? 0), 0);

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
              {t.hub} · {activeHubId}
            </span>
            <span className="font-medium text-sky-200/85">
              {hub?.ambientTempC ?? 6}°C · {t.hubStationTemp}
            </span>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {activeHubName || hub?.name || activeHubId}
          </h1>
          <p className="text-xs text-slate-300/85 sm:text-sm">
            {t.hubWarmthActive} · {activeHubLocation || hub?.area || 'AWS Live Hub · ap-southeast-2'}
          </p>
        </div>

        {/* Available / Locked / Transit Counters + Refresh */}
        <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="glass-subcard min-w-[88px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-emerald-300 sm:text-3xl">
              {countsByStatus.AVAILABLE}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.available}
            </div>
          </div>
          <div className="glass-subcard min-w-[88px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-teal-200 sm:text-3xl">
              {availableItemsCount}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.availableItemsLabel}
            </div>
          </div>
          <div className="glass-subcard min-w-[88px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-amber-300 sm:text-3xl">
              {countsByStatus.CLAIMED}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.locked}
            </div>
          </div>
          <div className="glass-subcard min-w-[88px] rounded-2xl px-4 py-3.5 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-sky-300 sm:text-3xl">
              {countsByStatus.IN_TRANSIT}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.transit}
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={refreshing}
            title={t.hubRefreshTitle}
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
                ? fmt(t.hubQueuedBanner, { count: connectivity.queuedCount })
                : t.hubOfflineBanner}
            </span>
          </div>
          <span className="glass-subcard rounded-full px-2.5 py-1 font-mono text-xs text-amber-200">
            {t.fifoQueueBadge}
          </span>
        </div>
      )}

      {/* LIVE SHELTER CLOTHING REQUIREMENTS */}
      <section
        aria-label={t.hubShelterNeedsTitle}
        className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
              {t.hubShelterNeedsTitle}
            </h2>
            <p className="text-xs text-slate-300/80 sm:text-sm">
              {t.hubShelterNeedsSubtitle}
            </p>
          </div>
        </div>

        {shelters.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-4 text-center text-sm text-slate-300">
            {t.hubNoShelterNeeds}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {shelters.map((s) => {
              const jackets = Number(s.jacketsNeeded ?? 0);
              const blankets = Number(s.blanketsNeeded ?? 0);
              const kids = Number(s.kidsWinterwearNeeded ?? 0);
              const woolens = Number(s.woolensNeeded ?? 0);
              const total = jackets + blankets + kids + woolens;
              const urgencyClass =
                s.urgencyLevel === 3
                  ? 'border-rose-400/45 bg-rose-500/15 text-rose-100'
                  : s.urgencyLevel === 2
                  ? 'border-amber-300/40 bg-amber-400/15 text-amber-100'
                  : 'border-sky-300/35 bg-sky-400/15 text-sky-100';
              const urgencyLabel =
                s.urgencyLevel === 3
                  ? t.urgency3Label
                  : s.urgencyLevel === 2
                  ? t.urgency2Label
                  : t.urgency1Label;

              return (
                <article
                  key={s.shelterId}
                  className="glass-subcard space-y-3 rounded-2xl p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-white sm:text-base">
                        {s.name || s.shelterId}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {s.shelterId}
                        {s.area ? ` · ${s.area}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${urgencyClass}`}
                    >
                      {urgencyLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center justify-between rounded-xl border border-amber-300/20 bg-amber-400/5 px-2.5 py-2 text-xs">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <Shirt className="h-3.5 w-3.5 text-amber-300" />
                        <span>{t.itemThermalJacket}</span>
                      </span>
                      <span className="font-mono font-extrabold text-white">
                        {jackets}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl border border-sky-300/20 bg-sky-400/5 px-2.5 py-2 text-xs">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <BedDouble className="h-3.5 w-3.5 text-sky-300" />
                        <span>{t.itemHeavyBlanket}</span>
                      </span>
                      <span className="font-mono font-extrabold text-white">
                        {blankets}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl border border-emerald-300/20 bg-emerald-400/5 px-2.5 py-2 text-xs">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <Baby className="h-3.5 w-3.5 text-emerald-300" />
                        <span>{t.itemKidsWinterwear}</span>
                      </span>
                      <span className="font-mono font-extrabold text-white">
                        {kids}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl border border-violet-300/20 bg-violet-400/5 px-2.5 py-2 text-xs">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <Snowflake className="h-3.5 w-3.5 text-violet-300" />
                        <span>{t.itemWoolens}</span>
                      </span>
                      <span className="font-mono font-extrabold text-white">
                        {woolens}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] font-semibold text-slate-300">
                    <span>{t.totalRequestedLabel}</span>
                    <span className="font-mono text-sm font-extrabold text-amber-200">
                      {total}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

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
              {t.hubActiveClaimsTitle}
            </h2>
            <p className="text-xs text-slate-300/80 sm:text-sm">
              {t.hubActiveClaimsSubtitle}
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
                    <span>{t[tab.labelKey]}</span>
                    <span className="font-mono text-[10px] opacity-80">
                      {countsByStatus[tab.key]}
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="rounded-full border border-sky-300/25 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200">
              {t.liveCountdown}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="glass-subcard rounded-2xl p-6 text-center text-sm text-slate-300">
            {t.loadingHubBundles}
          </div>
        ) : filteredBundles.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-6 text-center text-xs text-slate-300">
            {fmt(t.noBundlesFilter, { filter: translateStatus(t, statusFilter) })}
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
                            {translateStatus(t, bundle.status)}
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
                            {item.qty} × {translateItemType(t, item.type)}
                          </span>
                        </span>
                      ))}
                    </div>

                    {/* Person & Vehicle row */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <User className="h-3.5 w-3.5 text-sky-300" />
                        <span>{bundle.volunteerName || t.readyForClaim}</span>
                      </span>
                      <span className="flex items-center gap-1 text-slate-300">
                        <VehicleIcon className="h-3.5 w-3.5 text-amber-300" />
                        <span>{translateVehicleSize(t, bundle.vehicleSize)}</span>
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
                    <div className="space-y-2 pt-1">
                      <LiveRouteMap
                        compact
                        from={{
                          lat: bundle.volunteerLat,
                          lng: bundle.volunteerLng,
                          label: bundle.volunteerName || t.volunteerShort,
                          role: 'volunteer',
                        }}
                        to={{
                          lat: bundle.lat ?? hub?.lat,
                          lng: bundle.lng ?? hub?.lng,
                          label: activeHubName || hub?.name || activeHubId,
                          role: 'hub',
                        }}
                        vehicleType={bundle.volunteerVehicleType || bundle.vehicleSize}
                        title={t.volunteerToHubTitle}
                      />
                      {IS_MOCK_MODE && bundle.demoPinHint && (
                        <div className="flex items-center justify-between text-[11px] text-slate-300">
                          <span>{t.volunteerHandoffCode}</span>
                          <span className="rounded-md border border-amber-300/35 bg-amber-300/15 px-2 py-0.5 font-mono font-bold text-amber-200">
                            {t.pinDemoLabel}: {bundle.demoPinHint}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setActivePinBundle(bundle)}
                        className="tap-btn flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-gradient-to-r from-amber-300 to-orange-300 px-4 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(251,191,36,0.24)] hover:brightness-110"
                      >
                        <KeyRound className="h-5 w-5" />
                        <span>{t.verifyPickupPin}</span>
                      </button>
                    </div>
                  )}

                  {bundle.status === 'DELIVERED' && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{t.deliveryConfirmedPin}</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* INBOUND FROM DONORS (Fallback Drop-Offs when no shelter needs supplies) */}
      {inboundDonorDrops.length > 0 && (
        <section
          aria-label={t.inboundFromDonorTitle}
          className="glass-panel-warm space-y-4 rounded-3xl p-5 sm:p-6"
        >
          <div>
            <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
              {t.inboundFromDonorTitle}
            </h2>
            <p className="text-xs text-slate-300/85 sm:text-sm">
              {t.inboundFromDonorSubtitle}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {inboundDonorDrops.map((drop) => {
              const isDelivered = drop.status === 'DELIVERED';
              return (
                <article
                  key={drop.bundleId}
                  className="glass-subcard flex flex-col justify-between space-y-3 rounded-2xl p-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-base font-bold text-white">
                        {drop.bundleId}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGES[drop.status] || 'border-white/15 bg-white/10 text-slate-200'
                        }`}
                      >
                        {translateStatus(t, drop.status)}
                      </span>
                    </div>
                    <p className="flex items-center gap-1.5 text-xs text-slate-300">
                      <User className="h-3.5 w-3.5 text-amber-300" />
                      <span>{drop.volunteerName || t.volunteerShort}</span>
                      <span>·</span>
                      <span>
                        {drop.totalItems} {t.items}
                      </span>
                    </p>
                  </div>

                  {isDelivered ? (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{t.delivered}</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <LiveRouteMap
                        compact
                        from={{
                          lat: drop.volunteerLat ?? drop.lat,
                          lng: drop.volunteerLng ?? drop.lng,
                          label: drop.volunteerName || t.volunteerShort,
                          role: 'volunteer',
                        }}
                        to={{
                          lat: drop.destinationLat ?? hub?.lat,
                          lng: drop.destinationLng ?? hub?.lng,
                          label: activeHubName || hub?.name || activeHubId,
                          role: 'hub',
                        }}
                        vehicleType={drop.volunteerVehicleType || drop.vehicleSize}
                        title={t.volunteerToHubTitle}
                      />
                      <button
                        type="button"
                        onClick={() => setActiveDropoffBundle(drop)}
                        className="tap-btn flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-300 to-sky-300 px-4 text-sm font-bold text-slate-950 hover:brightness-110"
                      >
                        <KeyRound className="h-5 w-5" />
                        <span>{t.confirmHubDropoffPin}</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Pickup Handoff PIN Modal */}
      <PinVerifyModal
        isOpen={Boolean(activePinBundle)}
        title={t.verifyPickupPinTitle}
        subtitle={
          activePinBundle
            ? `${activePinBundle.volunteerName || t.volunteerShort} · ${activePinBundle.bundleId} (${activePinBundle.totalItems} ${t.items})`
            : ''
        }
        demoPinHint={activePinBundle?.demoPinHint}
        onClose={() => setActivePinBundle(null)}
        onConfirm={handleConfirmPickupPin}
      />

      {/* Inbound Donor Drop-Off PIN Modal */}
      <PinVerifyModal
        isOpen={Boolean(activeDropoffBundle)}
        title={t.confirmHubDropoffPinTitle}
        subtitle={
          activeDropoffBundle
            ? `${activeDropoffBundle.volunteerName || t.volunteerShort} · ${activeDropoffBundle.bundleId} (${activeDropoffBundle.totalItems} ${t.items})`
            : ''
        }
        demoPinHint={activeDropoffBundle?.demoPinHint}
        onClose={() => setActiveDropoffBundle(null)}
        onConfirm={handleConfirmHubDropoffPin}
      />
    </div>
  );
}
