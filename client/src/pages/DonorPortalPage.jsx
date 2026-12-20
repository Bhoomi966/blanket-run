import { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  Car,
  CheckCircle2,
  HeartHandshake,
  KeyRound,
  MapPin,
  Package,
  RefreshCw,
  User,
  WifiOff,
} from 'lucide-react';
import ColdHandsStepper from '../components/portal/ColdHandsStepper';
import LiveRouteMap from '../components/portal/LiveRouteMap';
import PinVerifyModal from '../components/portal/PinVerifyModal';
import {
  IS_MOCK_MODE,
  createBundle,
  expireClaimIfTimedOut,
  listHubBundles,
  subscribePortalState,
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

function slugifyDonorId(value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug ? `donor-${slug}` : 'donor-local';
}

function formatCountdown(msRemaining) {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function DonorPortalPage({ connectivity }) {
  const { user } = useAuth();
  const { t } = useLanguage();

  const donorName = user?.hubName || user?.name?.trim() || user?.email?.split('@')[0] || 'Donor';
  const donorLocation = (user?.hubLocation || '').trim();
  const donorHubId =
    user?.hubId ||
    slugifyDonorId(`${donorName}-${donorLocation || user?.email || 'home'}`);
  const donorLat = Number.isFinite(Number(user?.lat)) ? Number(user.lat) : undefined;
  const donorLng = Number.isFinite(Number(user?.lng)) ? Number(user.lng) : undefined;

  const [bundles, setBundles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activePinBundle, setActivePinBundle] = useState(null);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await listHubBundles(donorHubId);
      setBundles(data.bundles.filter((b) => !b.hubId || b.hubId === donorHubId));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [donorHubId]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const data = await listHubBundles(donorHubId);
        if (!active) return;
        setBundles(data.bundles.filter((b) => !b.hubId || b.hubId === donorHubId));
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
  }, [donorHubId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    bundles.forEach((b) => {
      if (b.status === 'CLAIMED' && b.reservedUntil) {
        if (new Date(b.reservedUntil).getTime() - nowMs <= 0) {
          expireClaimIfTimedOut(b.bundleId);
        }
      }
    });
  }, [bundles, nowMs]);

  const handlePublishDonation = async (bundlePayload) => {
    setPublishing(true);
    try {
      const res = await createBundle({
        hubId: donorHubId,
        hubName: donorName,
        ...(donorLocation ? { hubLocation: donorLocation } : {}),
        sourceType: 'DONOR',
        ...(donorLat !== undefined && donorLng !== undefined
          ? { lat: donorLat, lng: donorLng }
          : {}),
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

  const counts = {
    available: bundles.filter((b) => b.status === 'AVAILABLE').length,
    availableItems: bundles
      .filter((b) => b.status === 'AVAILABLE')
      .reduce((sum, b) => sum + Number(b.totalItems ?? b.quantity ?? 0), 0),
    claimed: bundles.filter((b) => b.status === 'CLAIMED').length,
    delivered: bundles.filter((b) => b.status === 'DELIVERED').length,
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* DONOR HERO CARD */}
      <section className="glass-panel relative flex flex-col justify-between gap-5 overflow-hidden rounded-3xl p-5 sm:p-6 md:flex-row md:items-center">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/15 blur-3xl" />

        <div className="relative space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/35 bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-200">
              <HeartHandshake className="h-3.5 w-3.5" />
              {t.donorBadge}
            </span>
            {donorLat !== undefined && donorLng !== undefined && (
              <span className="rounded-full border border-sky-300/30 bg-sky-500/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-sky-200">
                {t.locationCaptured}: {donorLat.toFixed(3)}, {donorLng.toFixed(3)}
              </span>
            )}
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {donorName}
          </h1>
          <p className="flex items-center gap-1.5 text-xs text-slate-300/85 sm:text-sm">
            <MapPin className="h-4 w-4 text-amber-300" />
            <span>{donorLocation || t.donorWelcome}</span>
          </p>
        </div>

        {/* Live Counters */}
        <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-emerald-300 sm:text-3xl">
              {counts.available}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.available}
            </div>
          </div>
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-teal-200 sm:text-3xl">
              {counts.availableItems}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.availableItemsLabel}
            </div>
          </div>
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-amber-300 sm:text-3xl">
              {counts.claimed}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.locked}
            </div>
          </div>
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-sky-300 sm:text-3xl">
              {counts.delivered}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.delivered}
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={refreshing}
            title={t.refreshLiveTitle}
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

      {/* DONATION STEPPER (Reuses ColdHandsStepper) */}
      <ColdHandsStepper
        onPublish={handlePublishDonation}
        isPublishing={publishing}
        isOffline={connectivity.isOffline}
      />

      {/* MY POSTED DONATIONS */}
      <section aria-label={t.myDonationsTitle} className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
            {t.myDonationsTitle}
          </h2>
          <p className="text-xs text-slate-300/80 sm:text-sm">
            {t.myDonationsSubtitle}
          </p>
        </div>

        {loading ? (
          <div className="glass-subcard rounded-2xl p-6 text-center text-sm text-slate-300">
            {t.loadingDonations}
          </div>
        ) : bundles.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-6 text-center text-xs text-slate-300">
            {t.noDonationsYet}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {bundles.map((bundle) => {
              const statusClass =
                STATUS_BADGES[bundle.status] || 'border-white/15 bg-white/10 text-slate-200';
              const isClaimed = bundle.status === 'CLAIMED';
              const msRemaining =
                isClaimed && bundle.reservedUntil
                  ? Math.max(0, new Date(bundle.reservedUntil).getTime() - nowMs)
                  : 0;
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
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-semibold text-white">
                            {bundle.bundleId}
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusClass}`}>
                            {translateStatus(t, bundle.status)}
                          </span>
                        </div>
                        {bundle.shelterName && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-slate-200">
                            <MapPin className="h-3.5 w-3.5 text-amber-300" />
                            <span>{bundle.shelterName}</span>
                          </p>
                        )}
                      </div>

                      {isClaimed && bundle.reservedUntil && (
                        <span className="rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-sky-200">
                          TTL {formatCountdown(msRemaining)}
                        </span>
                      )}
                    </div>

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
                  </div>

                  {isClaimed && (
                    <div className="space-y-3">
                      <LiveRouteMap
                        compact
                        from={{
                          lat: bundle.volunteerLat,
                          lng: bundle.volunteerLng,
                          label: bundle.volunteerName || t.volunteerShort,
                          role: 'volunteer',
                        }}
                        to={{
                          lat: bundle.lat ?? donorLat,
                          lng: bundle.lng ?? donorLng,
                          label: donorName,
                          role: 'pickup',
                        }}
                        vehicleType={bundle.volunteerVehicleType || bundle.vehicleSize}
                        title={t.volunteerToDonorTitle}
                      />
                      <button
                        type="button"
                        onClick={() => setActivePinBundle(bundle)}
                        className="tap-btn flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-gradient-to-r from-amber-300 to-orange-300 px-4 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(251,191,36,0.24)] hover:brightness-110"
                      >
                        <KeyRound className="h-5 w-5" />
                        <span>{t.verifyPickupPinDonor}</span>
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

      <PinVerifyModal
        isOpen={Boolean(activePinBundle)}
        title={t.verifyPickupPinDonorTitle}
        subtitle={
          activePinBundle
            ? `${activePinBundle.volunteerName || t.volunteerShort} · ${activePinBundle.bundleId} (${activePinBundle.totalItems} ${t.items})`
            : ''
        }
        demoPinHint={activePinBundle?.demoPinHint}
        onClose={() => setActivePinBundle(null)}
        onConfirm={handleConfirmPickupPin}
      />
    </div>
  );
}
