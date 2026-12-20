import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  Car,
  CheckCircle2,
  Clock,
  Flame,
  HeartHandshake,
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
  CLOTHING_CATEGORY_META,
  DEFAULT_HUB_ID,
  checkBundleMatchesShelter,
  claimBundle,
  getShelterOpenNeedsByCategory,
  listActiveShelters,
  listAllBundles,
  listSplitDropAlerts,
  subscribePortalState,
} from '../services/portalApi';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  fmt,
  translateItemType,
  translateStatus,
  translateUrgencyLabel,
  translateVehicleSize,
} from '../i18n/translations';
import LiveRouteMap from '../components/portal/LiveRouteMap';
import { hasCoords } from '../utils/geo';

const VOLUNTEER_PINS_KEY = 'blanket_run_volunteer_pins_v1';
const VOLUNTEER_VEHICLE_KEY_PREFIX = 'blanket_run_volunteer_vehicle_v1_';

const VEHICLE_SPECS = {
  bike: {
    key: 'bike',
    label: 'Bike',
    preset: 'Bike Bundle',
    maxCapacity: 6,
    icon: Bike,
  },
  car: {
    key: 'car',
    label: 'Car',
    preset: 'Car Trunk',
    maxCapacity: 15,
    icon: Car,
  },
};

function normalizeVehicleType(value) {
  const v = String(value || '').trim().toLowerCase();
  if (!v) return null;
  if (v === 'car' || v === 'car_trunk' || v === 'car trunk') return 'car';
  if (v === 'bike' || v === 'bike_bundle' || v === 'bike bundle') return 'bike';
  return null;
}

function slugifyId(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function loadSavedVehicle(volunteerId) {
  try {
    return normalizeVehicleType(
      window.localStorage.getItem(`${VOLUNTEER_VEHICLE_KEY_PREFIX}${volunteerId}`)
    );
  } catch {
    return null;
  }
}

function saveVehicleChoice(volunteerId, nextType) {
  try {
    window.localStorage.setItem(
      `${VOLUNTEER_VEHICLE_KEY_PREFIX}${volunteerId}`,
      nextType
    );
  } catch {
    // Ignore storage errors.
  }
}

function isExpiredClaim(bundle, nowMs) {
  if (bundle?.status !== 'CLAIMED' || !bundle.reservedUntil) return false;
  const expiry = new Date(bundle.reservedUntil).getTime();
  return Number.isFinite(expiry) && expiry <= nowMs;
}

function formatShortTimestamp(iso, fallbackLabel) {
  if (!iso) return fallbackLabel;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallbackLabel;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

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

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.asin(Math.sqrt(a))).toFixed(1));
}

function getSortedNeedingShelters(bundle, shelters) {
  const bLat = Number(bundle?.lat);
  const bLng = Number(bundle?.lng);
  const hasBundleCoords = Number.isFinite(bLat) && Number.isFinite(bLng);

  return shelters
    .map((s) => {
      const match = checkBundleMatchesShelter(bundle, s);
      const openNeed = match.totalOpenNeed;
      const sLat = Number(s?.lat);
      const sLng = Number(s?.lng);
      const distanceKm =
        hasBundleCoords && Number.isFinite(sLat) && Number.isFinite(sLng)
          ? haversineKm(bLat, bLng, sLat, sLng)
          : null;
      return { ...s, openNeed, distanceKm, matchesBundle: match.matches };
    })
    .filter((s) => s.matchesBundle)
    .sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return (b.urgencyLevel || 0) - (a.urgencyLevel || 0) || b.openNeed - a.openNeed;
    });
}

function getSortedFallbackHubs(bundle, hubs) {
  const bLat = Number(bundle?.lat);
  const bLng = Number(bundle?.lng);
  const hasBundleCoords = Number.isFinite(bLat) && Number.isFinite(bLng);

  return hubs
    .filter((h) => h.hubId !== bundle?.hubId)
    .map((h) => {
      const hLat = Number(h?.lat);
      const hLng = Number(h?.lng);
      const distanceKm =
        hasBundleCoords && Number.isFinite(hLat) && Number.isFinite(hLng)
          ? haversineKm(bLat, bLng, hLat, hLng)
          : null;
      return { ...h, distanceKm };
    })
    .sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return String(a.hubName || a.hubId).localeCompare(String(b.hubName || b.hubId));
    });
}

function formatCountdown(msRemaining) {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function getUrgencyBadge(t, level) {
  if (level >= 3) {
    return {
      label: translateUrgencyLabel(t, level),
      cls: 'border-rose-400/40 bg-rose-500/20 text-rose-200',
    };
  }
  if (level === 2) {
    return {
      label: translateUrgencyLabel(t, level),
      cls: 'border-amber-300/40 bg-amber-400/20 text-amber-100',
    };
  }
  return {
    label: translateUrgencyLabel(t, level),
    cls: 'border-sky-300/35 bg-sky-400/15 text-sky-200',
  };
}

export default function VolunteerPlaceholder() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const volunteerName =
    user?.name?.trim() || user?.email?.trim() || 'Volunteer';
  const volunteerId =
    user?.id ||
    user?.userId ||
    user?.sub ||
    slugifyId(user?.email || user?.name) ||
    'volunteer-1';

  const accountVehicleType = normalizeVehicleType(user?.vehicleType);
  const [fallbackVehicleType, setFallbackVehicleType] = useState(
    () => loadSavedVehicle(volunteerId) || 'bike'
  );
  const vehicleType = accountVehicleType || fallbackVehicleType;
  const vehicleSpec = VEHICLE_SPECS[vehicleType] || VEHICLE_SPECS.bike;
  const VolunteerVehicleIcon = vehicleSpec.icon;
  const maxCapacity = vehicleSpec.maxCapacity;

  const [bundles, setBundles] = useState([]);
  const [shelters, setShelters] = useState([]);
  const [splitAlerts, setSplitAlerts] = useState([]);
  const [savedPins, setSavedPins] = useState(loadSavedPins);
  const [selectedShelters, setSelectedShelters] = useState({});
  const [vehicleFilter, setVehicleFilter] = useState('ALL');
  const [hubFilter, setHubFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [claimingId, setClaimingId] = useState(null);
  const [errorBanner, setErrorBanner] = useState(null);
  const [claimToast, setClaimToast] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [volunteerCoords, setVolunteerCoords] = useState(() => {
    try {
      const saved = window.localStorage.getItem('blanket_run_vol_gps_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (hasCoords(parsed?.lat, parsed?.lng)) return parsed;
      }
    } catch {
      // Ignore storage errors.
    }
    return null;
  });
  const [locatingGps, setLocatingGps] = useState(false);

  const handleShareGps = () => {
    if (!navigator.geolocation) {
      setErrorBanner(t.locationError);
      return;
    }
    setLocatingGps(true);
    setErrorBanner(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setVolunteerCoords(next);
        try {
          window.localStorage.setItem('blanket_run_vol_gps_v1', JSON.stringify(next));
        } catch {
          // Ignore storage errors.
        }
        setLocatingGps(false);
      },
      () => {
        setErrorBanner(t.locationError);
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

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
      setErrorBanner(err?.message || t.errLoadDispatch);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchVolunteerData, t.errLoadDispatch]);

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
          setErrorBanner(err?.message || t.errLoadDispatch);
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
  }, [fetchVolunteerData, t.errLoadDispatch]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleFallbackVehicleChange = (nextType) => {
    setFallbackVehicleType(nextType);
    saveVehicleChoice(volunteerId, nextType);
  };

  const isMyBundle = useCallback(
    (b) => {
      const ownerId = b.volunteerId || b.claimedBy;
      if (ownerId) {
        return ownerId === volunteerId;
      }
      return Boolean(
        b.volunteerName &&
          volunteerName &&
          b.volunteerName.trim().toLowerCase() === volunteerName.trim().toLowerCase()
      );
    },
    [volunteerId, volunteerName]
  );

  const defaultShelterId = shelters[0]?.shelterId || 'shelter-a';
  const allAvailableBundles = bundles.filter((b) => b.status === 'AVAILABLE');

  // Group available bundles by sub-station/hub so volunteers see exact counts per station
  const stationMap = new Map();
  allAvailableBundles.forEach((b) => {
    const key = b.hubId || 'unknown';
    const qty = Number(b.totalItems ?? b.quantity ?? 0);
    if (!stationMap.has(key)) {
      stationMap.set(key, {
        hubId: key,
        label: b.hubName || b.hubLocation || key,
        location: b.hubLocation || '',
        bundleCount: 0,
        totalItems: 0,
      });
    }
    const entry = stationMap.get(key);
    entry.bundleCount += 1;
    entry.totalItems += qty;
  });
  const hubStations = Array.from(stationMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  );
  const totalAvailableItems = allAvailableBundles.reduce(
    (sum, b) => sum + Number(b.totalItems ?? b.quantity ?? 0),
    0
  );

  const availableBundles = allAvailableBundles.filter((b) => {
    if (hubFilter !== 'ALL' && (b.hubId || 'unknown') !== hubFilter) return false;
    if (vehicleFilter === 'ALL') return true;
    return b.vehicleSize === vehicleFilter;
  });

  // Active runs belonging only to the currently logged-in volunteer (excluding expired locks)
  const myActiveRuns = bundles.filter(
    (b) =>
      (b.status === 'CLAIMED' || b.status === 'IN_TRANSIT') &&
      !isExpiredClaim(b, nowMs) &&
      isMyBundle(b)
  );

  // Delivered bundles belonging ONLY to the currently logged-in volunteer
  const myDeliveredRuns = bundles
    .filter((b) => b.status === 'DELIVERED' && isMyBundle(b))
    .sort((a, b) =>
      String(b.deliveredAt || b.updatedAt || b.createdAt || '').localeCompare(
        String(a.deliveredAt || a.updatedAt || a.createdAt || '')
      )
    );

  // Live capacity tracking against the volunteer's registered vehicle
  const usedCapacity = myActiveRuns.reduce(
    (sum, b) => sum + Number(b.totalItems ?? b.quantity ?? 0),
    0
  );
  const remainingCapacity = Math.max(0, maxCapacity - usedCapacity);
  const isCapacityFull = remainingCapacity === 0;
  const capacityPct = Math.min(
    100,
    Math.round((usedCapacity / Math.max(1, maxCapacity)) * 100)
  );

  // Only show Split-Drop alerts affecting this volunteer's own active runs
  const mySplitAlerts = splitAlerts.filter((al) =>
    myActiveRuns.some(
      (run) =>
        al.activeDeliveries?.some(
          (d) =>
            d.bundleId === run.bundleId ||
            (run.claimId && d.claimId === run.claimId)
        ) || (run.shelterId && al.shelterId === run.shelterId)
    )
  );

  const vehicleLabel = vehicleType === 'car' ? t.carLabel : t.bikeLabel;

  const getBundleFitStatus = (bundle) => {
    const qty = Number(bundle.totalItems ?? bundle.quantity ?? 0);
    if (qty <= 0) {
      return {
        canClaim: false,
        badge: t.fitUnavailable,
        badgeCls: 'border-white/15 bg-white/10 text-slate-300',
        reason: t.reasonInvalidQty,
      };
    }
    if (isCapacityFull) {
      return {
        canClaim: false,
        badge: fmt(t.fitFull, { vehicle: vehicleLabel }),
        badgeCls: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
        reason: fmt(t.reasonFull, {
          vehicle: vehicleLabel,
          used: usedCapacity,
          max: maxCapacity,
        }),
      };
    }
    if (qty > maxCapacity) {
      return {
        canClaim: false,
        badge: t.fitTooLarge,
        badgeCls: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
        reason: fmt(t.reasonTooLarge, {
          vehicle: vehicleLabel,
          qty,
          max: maxCapacity,
        }),
      };
    }
    if (qty > remainingCapacity) {
      return {
        canClaim: false,
        badge: fmt(t.fitNeedsMore, { qty, left: remainingCapacity }),
        badgeCls: 'border-amber-300/40 bg-amber-400/15 text-amber-100',
        reason: fmt(t.reasonDoesntFit, { qty, left: remainingCapacity }),
      };
    }
    const leftAfter = remainingCapacity - qty;
    return {
      canClaim: true,
      badge:
        leftAfter === 0
          ? t.fitFillsVehicle
          : fmt(t.fitFitsAfter, { left: leftAfter }),
      badgeCls: 'border-emerald-300/35 bg-emerald-500/15 text-emerald-200',
      reason: '',
    };
  };

  // Known Hub Coordinators for fallback delivery when no shelter currently needs supplies
  const knownHubsMap = new Map();
  bundles.forEach((b) => {
    const isDonor =
      b.sourceType === 'DONOR' || String(b.hubId || '').startsWith('donor-');
    if (isDonor || !b.hubId) return;
    if (!knownHubsMap.has(b.hubId)) {
      knownHubsMap.set(b.hubId, {
        hubId: b.hubId,
        hubName: b.hubName || b.hubLocation || b.hubId,
        hubLocation: b.hubLocation || '',
        lat: b.lat,
        lng: b.lng,
      });
    }
  });
  if (!knownHubsMap.has(DEFAULT_HUB_ID)) {
    knownHubsMap.set(DEFAULT_HUB_ID, {
      hubId: DEFAULT_HUB_ID,
      hubName: 'City Hall Hub',
      hubLocation: '',
      lat: undefined,
      lng: undefined,
    });
  }
  const knownHubs = Array.from(knownHubsMap.values());

  const getBundleRouting = (bundle) => {
    const needingShelters = getSortedNeedingShelters(bundle, shelters);
    const fallbackHubs = getSortedFallbackHubs(bundle, knownHubs);
    const hasNeedingShelter = needingShelters.length > 0;

    const options = [
      ...needingShelters.map((s) => ({
        value: `SHELTER:${s.shelterId}`,
        id: s.shelterId,
        type: 'SHELTER',
        name: s.name,
        distanceKm: s.distanceKm,
        openNeed: s.openNeed,
      })),
      ...fallbackHubs.map((h) => ({
        value: `HUB:${h.hubId}`,
        id: h.hubId,
        type: 'HUB',
        name: h.hubName,
        location: h.hubLocation,
        distanceKm: h.distanceKm,
      })),
    ];

    const defaultOption = options[0] || null;

    return { needingShelters, fallbackHubs, hasNeedingShelter, options, defaultOption };
  };

  const handleClaim = async (bundle) => {
    if (claimingId) return;
    const fit = getBundleFitStatus(bundle);
    if (!fit.canClaim) {
      setErrorBanner(fit.reason);
      return;
    }

    setClaimingId(bundle.bundleId);
    setErrorBanner(null);
    setClaimToast(null);

    const routing = getBundleRouting(bundle);
    const savedValue = selectedShelters[bundle.bundleId];
    const chosenOption =
      routing.options.find((opt) => opt.value === savedValue) ||
      routing.defaultOption;

    if (!chosenOption) {
      setErrorBanner(t.strictMatchNoDestination);
      setClaimingId(null);
      return;
    }

    const targetId = chosenOption.id || defaultShelterId;
    const targetType = chosenOption.type;
    const targetName = chosenOption.name || targetId;
    const targetEntity =
      targetType === 'HUB'
        ? knownHubs.find((h) => h.hubId === targetId)
        : shelters.find((s) => s.shelterId === targetId);

    try {
      const res = await claimBundle(bundle.bundleId, {
        volunteerId,
        volunteerName,
        shelterId: targetId,
        vehicleType,
        destinationType: targetType,
        destinationName: targetName,
        ...(volunteerCoords
          ? {
              volunteerLat: volunteerCoords.lat,
              volunteerLng: volunteerCoords.lng,
            }
          : {}),
        ...(hasCoords(targetEntity?.lat, targetEntity?.lng)
          ? {
              destinationLat: targetEntity.lat,
              destinationLng: targetEntity.lng,
            }
          : {}),
      });

      const pinCode = res.pin || res.handoffPin || res.claim?.pin || '4821';
      const claimId = res.claimId || res.claim?.claimId;
      const updatedPins = savePinRecord({
        bundleId: bundle.bundleId,
        claimId,
        pin: String(pinCode),
        shelterId: res.shelterId || targetId,
        shelterName: res.destinationName || res.shelterName || targetName,
        reservedUntil: res.reservedUntil,
      });
      setSavedPins(updatedPins);
      setClaimToast(
        fmt(t.claimToastMsg, {
          bundleId: bundle.bundleId,
          pin: pinCode,
          shelter: res.destinationName || res.shelterName || targetName,
        })
      );
      await loadVolunteerData();
    } catch (err) {
      if (err?.code === 'CAPACITY_EXCEEDED' || err?.code === 'ITEM_MISMATCH') {
        setErrorBanner(err.message);
      } else if (err?.status === 409) {
        setErrorBanner(fmt(t.conflict409Msg, { bundleId: bundle.bundleId }));
      } else {
        setErrorBanner(
          err?.message || fmt(t.errClaimFailed, { bundleId: bundle.bundleId })
        );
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
              {t.volHeroBadge}
            </span>
            <span className="font-medium text-amber-200/90">
              {t.volHeroTagline}
            </span>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {t.volConsoleTitle}
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <div className="glass-subcard flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs text-slate-200">
              <User className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-slate-400">{t.driverLabel}:</span>
              <span className="font-semibold text-white">{volunteerName}</span>
            </div>
            {accountVehicleType ? (
              <div className="glass-subcard flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-sky-200">
                <VolunteerVehicleIcon className="h-3.5 w-3.5" />
                <span>
                  {vehicleLabel} · {fmt(t.maxItemsLabel, { max: maxCapacity })}
                </span>
              </div>
            ) : (
              <div className="glass-subcard flex items-center gap-1 rounded-xl p-1 text-xs">
                {Object.values(VEHICLE_SPECS).map((spec) => {
                  const Icon = spec.icon;
                  const active = vehicleType === spec.key;
                  const specLabel = spec.key === 'car' ? t.carLabel : t.bikeLabel;
                  return (
                    <button
                      key={spec.key}
                      type="button"
                      onClick={() => handleFallbackVehicleChange(spec.key)}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                        active
                          ? 'bg-sky-400/25 text-sky-100 border border-sky-300/40'
                          : 'text-slate-300 hover:text-white border border-transparent'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>
                        {specLabel} ({spec.maxCapacity})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <span className="font-mono text-[11px] text-slate-400">
              ID: {volunteerId}
            </span>
            <button
              type="button"
              onClick={handleShareGps}
              disabled={locatingGps}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                volunteerCoords
                  ? 'border-emerald-300/40 bg-emerald-500/15 text-emerald-100'
                  : 'border-sky-300/35 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25'
              } disabled:opacity-50`}
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>
                {locatingGps
                  ? t.locatingGps
                  : volunteerCoords
                  ? `${t.gpsActiveLabel} (${volunteerCoords.lat.toFixed(3)}, ${volunteerCoords.lng.toFixed(3)})`
                  : t.shareMyGps}
              </span>
            </button>
          </div>

          {/* Live Vehicle Capacity Bar */}
          <div className="mt-2 max-w-md space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-slate-300">
                {fmt(t.capacityLabel, { vehicle: vehicleLabel })}:{' '}
                <strong className="text-white">
                  {usedCapacity} / {maxCapacity} {t.items}
                </strong>
              </span>
              <span
                className={
                  isCapacityFull
                    ? 'text-rose-300'
                    : remainingCapacity <= 3
                    ? 'text-amber-200'
                    : 'text-emerald-300'
                }
              >
                {isCapacityFull
                  ? t.capacityFullShort
                  : fmt(t.capacityFreeShort, { count: remainingCapacity })}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full border border-white/10 bg-slate-950/70">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isCapacityFull
                    ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                    : usedCapacity > 0
                    ? 'bg-gradient-to-r from-emerald-300 via-sky-300 to-amber-300'
                    : 'bg-emerald-400/40'
                }`}
                style={{ width: `${usedCapacity === 0 ? 0 : Math.max(6, capacityPct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live Driver Counters + Refresh */}
        <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-emerald-300 sm:text-3xl">
              {bundles.filter((b) => b.status === 'AVAILABLE').length}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.available}
            </div>
          </div>
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-amber-300 sm:text-3xl">
              {myActiveRuns.length}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.statMyActive}
            </div>
          </div>
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div className="font-display text-2xl font-bold tabular-nums text-sky-300 sm:text-3xl">
              {myDeliveredRuns.length}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.statDelivered}
            </div>
          </div>
          <div className="glass-subcard min-w-[84px] rounded-2xl px-3.5 py-3 text-center">
            <div
              className={`font-display text-2xl font-bold tabular-nums sm:text-3xl ${
                isCapacityFull ? 'text-rose-300' : 'text-white'
              }`}
            >
              {usedCapacity}/{maxCapacity}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.statLoad}
            </div>
          </div>
          <button
            type="button"
            onClick={loadVolunteerData}
            disabled={refreshing}
            title={t.refreshLiveTitle}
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
              {t.myActiveRunsTitle}
            </h2>
            <span className="rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
              {t.showPinBadge}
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
              const matchingSplit = mySplitAlerts.find(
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
                        {run.destinationType === 'HUB' && (
                          <span className="rounded-full border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                            {t.hubDropoffBadge}
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            isClaimed
                              ? 'border-amber-300/45 bg-amber-400/20 text-amber-100'
                              : 'border-sky-300/45 bg-sky-400/20 text-sky-100'
                          }`}
                        >
                          {run.status === 'CLAIMED' ? t.claimedAwaitingPickup : t.inTransitEnRoute}
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                        <MapPin className="h-3.5 w-3.5 text-amber-300" />
                        <span>
                          {run.hubName || run.hubId} <ArrowRight className="inline h-3 w-3" />{' '}
                          <strong className="text-white">
                            {run.destinationName || run.shelterName || run.shelterId || t.assignedShelter}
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
                        <div className="text-xs font-bold text-white">{t.handoffPinTitle}</div>
                        <div className="text-[11px] text-slate-300">
                          {isClaimed
                            ? t.handoffPinHubHint
                            : t.handoffPinShelterHint}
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
                        {t.claimIdLabel}: {run.claimId || 'Active'}
                      </span>
                    )}
                  </div>

                  {/* Live Route Map & ETA */}
                  {(() => {
                    const volPoint = volunteerCoords || (hasCoords(run.volunteerLat, run.volunteerLng)
                      ? { lat: run.volunteerLat, lng: run.volunteerLng }
                      : null);
                    const destEntity =
                      run.destinationType === 'HUB'
                        ? knownHubs.find((h) => h.hubId === run.shelterId)
                        : shelters.find((s) => s.shelterId === run.shelterId);
                    const destLat = run.destinationLat ?? destEntity?.lat;
                    const destLng = run.destinationLng ?? destEntity?.lng;

                    if (isClaimed) {
                      return (
                        <LiveRouteMap
                          from={{
                            lat: volPoint?.lat,
                            lng: volPoint?.lng,
                            label: volunteerName,
                            role: 'volunteer',
                          }}
                          to={{
                            lat: run.lat,
                            lng: run.lng,
                            label: run.hubName || run.hubId,
                            role: 'pickup',
                          }}
                          vehicleType={vehicleType}
                          title={t.pickupRouteTitle}
                        />
                      );
                    }
                    return (
                      <LiveRouteMap
                        from={{
                          lat: volPoint?.lat ?? run.lat,
                          lng: volPoint?.lng ?? run.lng,
                          label: volunteerName,
                          role: 'volunteer',
                        }}
                        to={{
                          lat: destLat,
                          lng: destLng,
                          label: run.destinationName || run.shelterName || run.shelterId,
                          role: run.destinationType === 'HUB' ? 'hub' : 'shelter',
                        }}
                        vehicleType={vehicleType}
                        title={t.deliveryRouteTitle}
                      />
                    );
                  })()}

                  {/* Split-Drop Reroute Instruction if triggered */}
                  {matchingSplit?.rerouteSuggestion && (
                    <div className="rounded-2xl border border-amber-300/45 bg-amber-500/15 p-3.5 text-xs">
                      <div className="flex items-center gap-2 font-extrabold text-amber-200">
                        <Navigation className="h-4 w-4 shrink-0" />
                        <span>{t.liveSplitDropBanner}</span>
                      </div>
                      <p className="mt-1.5 leading-relaxed text-slate-100">
                        {fmt(t.splitDropInstruction, {
                          drop: matchingSplit.rerouteSuggestion.dropAtOriginal,
                          shelter: matchingSplit.shelterName,
                          redirect: matchingSplit.rerouteSuggestion.redirectQty,
                          dest: matchingSplit.rerouteSuggestion.name,
                          dist: matchingSplit.rerouteSuggestion.distanceKm,
                          stock: matchingSplit.rerouteSuggestion.currentStock,
                        })}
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
                {t.availableBundlesTitle}
              </h2>
              <p className="text-xs text-slate-300/80 sm:text-sm">
                {fmt(t.availableBundlesSubtitle, {
                  vehicle: vehicleLabel,
                  free: remainingCapacity,
                  max: maxCapacity,
                })}
              </p>
            </div>

            {/* Vehicle Filter Pills */}
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/55 p-1">
              {[
                { key: 'ALL', label: t.all },
                { key: 'Bike Bundle', label: t.bikeLabel },
                { key: 'Car Trunk', label: t.carLabel },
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

          {/* Per-Station Availability Strip */}
          {hubStations.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t.pickupStationLabel}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setHubFilter('ALL')}
                  className={`tap-btn rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    hubFilter === 'ALL'
                      ? 'border-amber-300/45 bg-amber-400/20 text-amber-100'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                  }`}
                >
                  {t.allStations} · {allAvailableBundles.length}{' '}
                  {allAvailableBundles.length === 1 ? t.bundleSingle : t.bundlePlural} ·{' '}
                  {totalAvailableItems} {t.items}
                </button>
                {hubStations.map((st) => {
                  const active = hubFilter === st.hubId;
                  return (
                    <button
                      key={st.hubId}
                      type="button"
                      onClick={() => setHubFilter(st.hubId)}
                      className={`tap-btn flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-emerald-300/45 bg-emerald-500/20 text-emerald-100'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5 text-amber-300" />
                      <span>{st.label}</span>
                      <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">
                        {st.bundleCount}{' '}
                        {st.bundleCount === 1 ? t.bundleSingle : t.bundlePlural} ·{' '}
                        {st.totalItems} {t.items}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {loading ? (
            <div className="glass-subcard rounded-2xl p-6 text-center text-sm text-slate-300">
              {t.loadingLiveBundles}
            </div>
          ) : availableBundles.length === 0 ? (
            <div className="glass-subcard rounded-2xl p-6 text-center text-xs text-slate-300">
              {t.noAvailableBundles}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {availableBundles.map((bundle) => {
                const isBike = bundle.vehicleSize === 'Bike Bundle';
                const VehicleIcon = isBike ? Bike : Car;
                const isDonorPickup =
                  bundle.sourceType === 'DONOR' ||
                  String(bundle.hubId || '').startsWith('donor-');
                const routing = getBundleRouting(bundle);
                const savedValue = selectedShelters[bundle.bundleId];
                const selectedValue = routing.options.some(
                  (opt) => opt.value === savedValue
                )
                  ? savedValue
                  : routing.defaultOption?.value || '';
                const hasDestination = Boolean(routing.defaultOption);
                const fit = getBundleFitStatus(bundle);
                const isClaiming = claimingId === bundle.bundleId;
                const isDisabled = isClaiming || !fit.canClaim || !hasDestination;
                const disabledReason = !fit.canClaim
                  ? fit.reason
                  : !hasDestination
                  ? t.strictMatchBlockedBtn
                  : '';

                return (
                  <article
                    key={bundle.bundleId}
                    className={`glass-subcard flex flex-col justify-between space-y-4 rounded-2xl p-4 ${
                      !fit.canClaim || !hasDestination ? 'opacity-80' : ''
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-lg font-semibold text-white">
                              {bundle.bundleId}
                            </span>
                            {isDonorPickup && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                                <HeartHandshake className="h-3 w-3" />
                                {t.donorPickupBadge}
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${fit.badgeCls}`}
                            >
                              {fit.badge}
                            </span>
                          </div>
                          <p className="mt-1 flex items-center gap-1 text-xs text-slate-300">
                            <MapPin className="h-3.5 w-3.5 text-amber-300" />
                            <span>
                              {bundle.hubName || bundle.hubId}
                              {bundle.hubLocation ? ` · ${bundle.hubLocation}` : ''}
                            </span>
                          </p>
                        </div>

                        <span className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-100">
                          <VehicleIcon className="h-3.5 w-3.5 text-sky-300" />
                          <span>{translateVehicleSize(t, bundle.vehicleSize)}</span>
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
                              {item.qty} × {translateItemType(t, item.type)}
                            </span>
                          </span>
                        ))}
                      </div>

                      {/* Fallback / No-Match Notice when NO shelter accepts this exact item mix */}
                      {!routing.hasNeedingShelter && (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 py-2 text-[11px] font-semibold text-amber-100">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                          <span>
                            {routing.fallbackHubs.length > 0
                              ? t.strictMatchNoShelterFallback
                              : t.strictMatchNoDestination}
                          </span>
                        </div>
                      )}

                      {/* Smart Destination Picker: Needing Shelters first, Hub Coordinators fallback */}
                      {routing.options.length > 0 && (
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            {t.deliverToLabel}
                          </span>
                          <select
                            value={selectedValue}
                            disabled={isDisabled}
                            onChange={(e) =>
                              setSelectedShelters((prev) => ({
                                ...prev,
                                [bundle.bundleId]: e.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-sky-300/50 disabled:opacity-50"
                          >
                            {routing.needingShelters.length > 0 && (
                              <optgroup label={t.sheltersNeedingGroup}>
                                {routing.needingShelters.map((s, idx) => (
                                  <option key={`SHELTER:${s.shelterId}`} value={`SHELTER:${s.shelterId}`}>
                                    {idx === 0 ? `★ ${t.nearestBadge} · ` : ''}
                                    {s.name}
                                    {s.distanceKm !== null ? ` (${s.distanceKm} ${t.kmUnit})` : ''}{' '}
                                    ({t.needsLabel} {s.openNeed})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {routing.fallbackHubs.length > 0 && (
                              <optgroup label={t.hubFallbackGroup}>
                                {routing.fallbackHubs.map((h, idx) => (
                                  <option key={`HUB:${h.hubId}`} value={`HUB:${h.hubId}`}>
                                    {!routing.hasNeedingShelter && idx === 0
                                      ? `★ ${t.routeToNearestHub} · `
                                      : `${t.hubDropoffBadge} · `}
                                    {h.hubName}
                                    {h.hubLocation ? ` (${h.hubLocation})` : ''}
                                    {h.distanceKm !== null ? ` · ${h.distanceKm} ${t.kmUnit}` : ''}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </label>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleClaim(bundle)}
                      disabled={isDisabled}
                      title={disabledReason || undefined}
                      className={`tap-btn flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold disabled:cursor-not-allowed ${
                        !fit.canClaim || !hasDestination
                          ? 'border-white/10 bg-white/5 text-slate-400'
                          : 'border-white/30 bg-gradient-to-r from-teal-300 via-sky-300 to-amber-200 text-slate-950 shadow-[0_8px_24px_rgba(56,189,248,0.24)] hover:brightness-110 disabled:opacity-50'
                      }`}
                    >
                      {fit.canClaim && hasDestination ? (
                        <ShieldCheck className="h-5 w-5" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300/80" />
                      )}
                      <span>
                        {isClaiming
                          ? t.lockingBundle
                          : disabledReason
                          ? disabledReason
                          : myActiveRuns.length > 0
                          ? fmt(t.addBundleCta, {
                              qty: bundle.totalItems,
                              vehicle: vehicleLabel,
                            })
                          : fmt(t.claimBundleCta, { qty: bundle.totalItems })}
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
                {t.liveShelterDemandTitle}
              </h2>
              <Truck className="h-4 w-4 text-sky-300" />
            </div>

            <div className="space-y-2.5">
              {shelters.map((s) => {
                const badge = getUrgencyBadge(t, s.urgencyLevel);
                const openNeeds =
                  s.openNeedsByCategory || getShelterOpenNeedsByCategory(s);
                const allowedCats = CLOTHING_CATEGORY_META.filter(
                  (c) => openNeeds[c.key] > 0
                );
                return (
                  <div key={s.shelterId} className="glass-subcard space-y-2.5 rounded-2xl p-3.5">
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

                    {allowedCats.length > 0 ? (
                      <div className="space-y-1.5 rounded-xl border border-amber-300/25 bg-amber-400/10 p-2.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                          {t.strictMatchOnlyBadge}:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {allowedCats.map((c) => (
                            <span
                              key={c.key}
                              className="rounded-lg border border-white/15 bg-slate-950/60 px-2 py-0.5 text-[11px] font-bold text-white"
                            >
                              {openNeeds[c.key]} × {translateItemType(t, c.itemType)}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200">
                        {t.coveredLabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Latest Split-Drop Reroutes for MY active runs only */}
          {mySplitAlerts.length > 0 && (
            <section className="glass-panel-warm space-y-3 rounded-3xl p-5">
              <div className="flex items-center gap-2">
                <Navigation className="h-4 w-4 text-amber-300" />
                <h2 className="font-display text-lg font-semibold text-white">
                  {t.mySplitReroutesTitle}
                </h2>
              </div>

              <div className="space-y-2.5">
                {mySplitAlerts.slice(0, 3).map((al) => (
                  <div
                    key={al.eventId}
                    className="glass-subcard rounded-2xl p-3 text-xs leading-relaxed text-slate-200"
                  >
                    <div className="font-bold text-amber-200">
                      {al.shelterName || al.shelterId} ({al.oldNeed ?? al.inboundQty} →{' '}
                      {al.newNeed ?? '—'})
                    </div>
                    {al.rerouteSuggestion ? (
                      <p className="mt-1 text-slate-300">
                        {fmt(t.redirectLine, {
                          qty: al.rerouteSuggestion.redirectQty,
                          dest: al.rerouteSuggestion.name,
                          dist: al.rerouteSuggestion.distanceKm,
                        })}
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

      {/* MY DELIVERED BUNDLES (strictly scoped to the signed-in volunteer) */}
      <section
        aria-label={t.myDeliveredTitle}
        className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
              {t.myDeliveredTitle}
            </h2>
            <p className="text-xs text-slate-300/80 sm:text-sm">
              {fmt(t.myDeliveredSubtitle, { name: volunteerName })}
            </p>
          </div>
          <span className="rounded-full border border-emerald-300/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
            {fmt(t.completedCountBadge, { count: myDeliveredRuns.length })}
          </span>
        </div>

        {myDeliveredRuns.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-6 text-center text-xs text-slate-300">
            {t.noDeliveredYet}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {myDeliveredRuns.map((run) => (
              <article
                key={run.bundleId}
                className="glass-subcard space-y-3 rounded-2xl p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-bold text-white">
                        {run.bundleId}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        <CheckCircle2 className="h-3 w-3" />
                        {translateStatus(t, 'DELIVERED')}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-300">
                      <MapPin className="h-3.5 w-3.5 text-emerald-300" />
                      <span>
                        {run.destinationName || run.shelterName || run.shelterId || t.deliveredShelterFallback}
                        {run.destinationType === 'HUB' ? ` · ${t.hubDropoffBadge}` : ''}
                      </span>
                    </p>
                  </div>
                  <span className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-mono text-xs font-semibold text-white">
                    {run.totalItems} {t.items}
                  </span>
                </div>

                {run.items?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {run.items.map((item) => (
                      <span
                        key={item.type}
                        className="rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-200"
                      >
                        {item.qty} × {translateItemType(t, item.type)}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-slate-400">
                  <span>{translateVehicleSize(t, run.vehicleSize)}</span>
                  <span>
                    {formatShortTimestamp(
                      run.deliveredAt || run.updatedAt || run.createdAt,
                      t.justNow
                    )}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
