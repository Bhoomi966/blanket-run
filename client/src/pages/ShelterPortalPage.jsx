import { useCallback, useEffect, useState } from 'react';
import {
  Baby,
  BedDouble,
  CheckCircle2,
  Clock,
  Flame,
  KeyRound,
  Radio,
  ShieldAlert,
  Shirt,
  Snowflake,
  Truck,
  User,
} from 'lucide-react';
import LiveRouteMap from '../components/portal/LiveRouteMap';
import PinVerifyModal from '../components/portal/PinVerifyModal';
import SurplusImpactBanner from '../components/portal/SurplusImpactBanner';
import {
  DEFAULT_SHELTER_ID,
  IS_MOCK_MODE,
  getShelterState,
  subscribePortalState,
  updateShelterNeeds,
  verifyDropoffPin,
} from '../services/portalApi';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import {
  fmt,
  translateStatus,
  translateVehicleSize,
} from '../i18n/translations';
import {
  estimateTravelMinutes,
  formatEta,
  hasCoords,
  haversineKm,
} from '../utils/geo';

const URGENCY_OPTIONS = [
  {
    level: 1,
    labelKey: 'urgency1Label',
    subKey: 'urgency1Sub',
    icon: Snowflake,
    activeClass: 'border-sky-300/50 bg-sky-400/20 text-white shadow-[0_0_20px_rgba(56,189,248,0.2)]',
  },
  {
    level: 2,
    labelKey: 'urgency2Label',
    subKey: 'urgency2Sub',
    icon: Flame,
    activeClass: 'border-amber-300/55 bg-amber-400/20 text-amber-100 shadow-[0_0_22px_rgba(251,191,36,0.24)]',
  },
  {
    level: 3,
    labelKey: 'urgency3Label',
    subKey: 'urgency3Sub',
    icon: ShieldAlert,
    activeClass: 'border-rose-400/55 bg-rose-500/20 text-rose-100 shadow-[0_0_22px_rgba(244,63,94,0.24)]',
  },
];

export default function ShelterPortalPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const activeShelterId = user?.shelterId || DEFAULT_SHELTER_ID;
  const [shelter, setShelter] = useState(null);
  const [jacketsNeeded, setJacketsNeeded] = useState(30);
  const [blanketsNeeded, setBlanketsNeeded] = useState(15);
  const [kidsWinterwearNeeded, setKidsWinterwearNeeded] = useState(0);
  const [woolensNeeded, setWoolensNeeded] = useState(0);
  const [urgencyLevel, setUrgencyLevel] = useState(2);
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState(null);
  const [activeDropoffClaim, setActiveDropoffClaim] = useState(null);

  const loadShelter = useCallback(
    async (syncInputs = false) => {
      const data = await getShelterState(activeShelterId);
      setShelter(data);
      if (syncInputs || !initialized) {
        setJacketsNeeded(data.jacketsNeeded);
        setBlanketsNeeded(data.blanketsNeeded ?? 0);
        setKidsWinterwearNeeded(data.kidsWinterwearNeeded ?? 0);
        setWoolensNeeded(data.woolensNeeded ?? 0);
        setUrgencyLevel(data.urgencyLevel);
        setInitialized(true);
      }
    },
    [activeShelterId, initialized]
  );

  useEffect(() => {
    let active = true;
    const initialLoad = async () => {
      const data = await getShelterState(activeShelterId);
      if (!active) return;
      setShelter(data);
      setJacketsNeeded(data.jacketsNeeded);
      setBlanketsNeeded(data.blanketsNeeded ?? 0);
      setKidsWinterwearNeeded(data.kidsWinterwearNeeded ?? 0);
      setWoolensNeeded(data.woolensNeeded ?? 0);
      setUrgencyLevel(data.urgencyLevel);
      setInitialized(true);
    };
    initialLoad();
    return () => {
      active = false;
    };
  }, [activeShelterId]);

  useEffect(() => {
    const unsubscribe = subscribePortalState(() => {
      loadShelter(false);
    });
    return unsubscribe;
  }, [loadShelter]);

  const inboundClaims = shelter?.inboundClaims || [];
  const inTransitClaims = inboundClaims.filter((c) => c.status === 'IN_TRANSIT');
  const inboundInTransitQty = shelter?.inboundInTransitQty ?? 0;
  const inboundByCategory = shelter?.inboundByCategory || {
    jackets: inboundInTransitQty,
    blankets: 0,
    kidsWinterwear: 0,
    woolens: 0,
  };

  const clampNeed = (val) => Math.max(0, Math.min(60, val));

  const adjustJackets = (delta) => {
    setBroadcastFeedback(null);
    setJacketsNeeded((prev) => clampNeed(prev + delta));
  };

  const adjustBlankets = (delta) => {
    setBroadcastFeedback(null);
    setBlanketsNeeded((prev) => clampNeed(prev + delta));
  };

  const adjustKidsWinterwear = (delta) => {
    setBroadcastFeedback(null);
    setKidsWinterwearNeeded((prev) => clampNeed(prev + delta));
  };

  const adjustWoolens = (delta) => {
    setBroadcastFeedback(null);
    setWoolensNeeded((prev) => clampNeed(prev + delta));
  };

  const totalClothingNeeded =
    jacketsNeeded + blanketsNeeded + kidsWinterwearNeeded + woolensNeeded;
  const matchedInboundSupply =
    (jacketsNeeded > 0 ? inboundByCategory.jackets : 0) +
    (blanketsNeeded > 0 ? inboundByCategory.blankets : 0) +
    (kidsWinterwearNeeded > 0 ? inboundByCategory.kidsWinterwear : 0) +
    (woolensNeeded > 0 ? inboundByCategory.woolens : 0);

  const clothingAdjusters = [
    {
      key: 'Thermal Jacket',
      labelKey: 'itemThermalJacket',
      subKey: 'itemThermalJacketSub',
      icon: Shirt,
      accent: 'text-amber-300',
      borderClass: 'border-amber-300/25 bg-amber-400/5',
      barClass:
        'bg-gradient-to-r from-amber-300 to-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.45)]',
      value: jacketsNeeded,
      inbound: inboundByCategory.jackets,
      onAdjust: adjustJackets,
    },
    {
      key: 'Heavy Blanket',
      labelKey: 'itemHeavyBlanket',
      subKey: 'itemHeavyBlanketSub',
      icon: BedDouble,
      accent: 'text-sky-300',
      borderClass: 'border-sky-300/25 bg-sky-400/5',
      barClass:
        'bg-gradient-to-r from-sky-300 to-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.45)]',
      value: blanketsNeeded,
      inbound: inboundByCategory.blankets,
      onAdjust: adjustBlankets,
    },
    {
      key: 'Kids Winterwear',
      labelKey: 'itemKidsWinterwear',
      subKey: 'itemKidsWinterwearSub',
      icon: Baby,
      accent: 'text-emerald-300',
      borderClass: 'border-emerald-300/25 bg-emerald-400/5',
      barClass:
        'bg-gradient-to-r from-emerald-300 to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.45)]',
      value: kidsWinterwearNeeded,
      inbound: inboundByCategory.kidsWinterwear,
      onAdjust: adjustKidsWinterwear,
    },
    {
      key: 'Woolens',
      labelKey: 'itemWoolens',
      subKey: 'itemWoolensSub',
      icon: Snowflake,
      accent: 'text-violet-300',
      borderClass: 'border-violet-300/25 bg-violet-400/5',
      barClass:
        'bg-gradient-to-r from-violet-300 to-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.45)]',
      value: woolensNeeded,
      inbound: inboundByCategory.woolens,
      onAdjust: adjustWoolens,
    },
  ];

  const categoryScale = Math.max(
    60,
    ...clothingAdjusters.map((c) => Math.max(c.value, c.inbound)),
    1
  );

  const handleBroadcast = async () => {
    if (saving) return;
    setSaving(true);
    setBroadcastFeedback(null);
    try {
      const res = await updateShelterNeeds(activeShelterId, {
        jacketsNeeded,
        blanketsNeeded,
        kidsWinterwearNeeded,
        woolensNeeded,
        urgencyLevel,
      });
      await loadShelter(true);
      if (res.splitDropTriggered && res.rerouteSuggestion) {
        setBroadcastFeedback({
          type: 'split',
          message: fmt(t.broadcastSplitFeedback, {
            need: res.jacketsNeeded,
            surplus: res.surplusQty,
            name: res.rerouteSuggestion.name,
            id: res.rerouteSuggestion.shelterId,
          }),
        });
      } else {
        setBroadcastFeedback({
          type: 'ok',
          message: fmt(t.broadcastOkFeedback, {
            jackets: res.jacketsNeeded,
            blankets: res.blanketsNeeded ?? blanketsNeeded,
            kids: res.kidsWinterwearNeeded ?? kidsWinterwearNeeded,
            woolens: res.woolensNeeded ?? woolensNeeded,
          }),
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDropoffPin = async (pin) => {
    if (!activeDropoffClaim?.claimId) return;
    await verifyDropoffPin(activeDropoffClaim.claimId, pin);
    await loadShelter(false);
  };

  return (
    <div className="space-y-5">
      {/* Frosted Shelter Header & Stock Snapshot */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl p-4 sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-sky-300/35 bg-sky-400/15 px-2.5 py-0.5 text-xs font-bold text-sky-200">
              {t.shelter} · {shelter?.shelterId || activeShelterId}
            </span>
            <span className="text-xs font-semibold text-amber-200">
              {t.nightSanctuaryOps}
            </span>
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            {user?.shelterName || shelter?.name || 'Shelter A - Northside'}
          </h1>
          <p className="text-xs text-slate-300/80 sm:text-sm">
            {user?.shelterAddress || shelter?.area || 'AWS Live Shelter'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="glass-subcard rounded-2xl px-4 py-2.5 text-center">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">
              {shelter?.currentStock?.jackets ?? 0}
            </div>
            <div className="text-[11px] font-semibold text-slate-300">{t.jackets}</div>
          </div>
          <div className="glass-subcard rounded-2xl px-4 py-2.5 text-center">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">
              {shelter?.currentStock?.blankets ?? 0}
            </div>
            <div className="text-[11px] font-semibold text-slate-300">{t.blankets}</div>
          </div>
          <div className="rounded-2xl border border-sky-300/35 bg-sky-400/15 px-4 py-2.5 text-center backdrop-blur-sm">
            <div className="font-mono text-xl font-extrabold tabular-nums text-sky-200">
              {matchedInboundSupply}
            </div>
            <div className="text-[11px] font-semibold text-sky-100">{t.inbound}</div>
          </div>
        </div>
      </div>

      {/* Need vs. Inbound Demand Control Panel */}
      <section
        aria-label={t.liveDemandTitle}
        className="glass-panel space-y-5 rounded-3xl p-4 sm:p-5"
      >
        <div>
          <h2 className="text-lg font-extrabold text-white sm:text-xl">
            {t.liveDemandTitle}
          </h2>
          <p className="text-xs text-slate-300/85 sm:text-sm">
            {t.liveDemandSubtitle}
          </p>
        </div>

        {/* Visual Comparison: All Demand Categories vs. All Inbound Supply Categories */}
        <div className="space-y-4">
          {/* 1. Target Demand Breakdown */}
          <div className="glass-subcard space-y-3.5 rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-200">
                  {t.currentlyNeededTarget}
                </span>
              </div>
              <span className="rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-0.5 font-mono text-xs font-extrabold text-emerald-100">
                {t.totalRequestedLabel}: {totalClothingNeeded}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {clothingAdjusters.map(
                ({ key, labelKey, icon: Icon, accent, barClass, value }) => {
                  const pct =
                    value === 0
                      ? 0
                      : Math.min(100, Math.max(4, Math.round((value / categoryScale) * 100)));
                  return (
                    <div
                      key={`demand-${key}`}
                      className="rounded-xl border border-white/10 bg-slate-950/35 p-3"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
                          <Icon className={`h-4 w-4 shrink-0 ${accent}`} />
                          <span>{t[labelKey]}</span>
                        </span>
                        <span className="font-mono text-sm font-extrabold tabular-nums text-white">
                          {value}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full border border-white/10 bg-white/5">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${barClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>

          {/* 2. Inbound In-Transit Supply Breakdown (Strictly Matched to Requested Types) */}
          <div className="glass-subcard space-y-3.5 rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.7)]" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-sky-200">
                  {t.inboundInTransit}
                </span>
              </div>
              <span className="rounded-full border border-sky-300/30 bg-sky-400/15 px-3 py-0.5 font-mono text-xs font-extrabold text-sky-100">
                {t.totalInboundLabel}: {matchedInboundSupply} / {totalClothingNeeded}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {clothingAdjusters.map(
                ({ key, labelKey, icon: Icon, accent, value, inbound }) => {
                  const isRequested = value > 0;
                  const countedInbound = isRequested ? inbound : 0;
                  const isSurplus = isRequested && countedInbound > value;
                  const isCovered = isRequested && countedInbound === value;
                  const pct =
                    !isRequested || countedInbound === 0
                      ? 0
                      : Math.min(
                          100,
                          Math.max(4, Math.round((countedInbound / categoryScale) * 100))
                        );
                  const fillClass = isSurplus
                    ? 'bg-gradient-to-r from-amber-300 to-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.5)]'
                    : isCovered
                    ? 'bg-gradient-to-r from-emerald-300 to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.45)]'
                    : 'bg-gradient-to-r from-sky-300 to-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.45)]';
                  const statusText = !isRequested
                    ? inbound > 0
                      ? fmt(t.legacyMismatchNote, { count: inbound })
                      : t.blockedNotRequestedLabel
                    : isSurplus
                    ? fmt(t.surplusLabel, { count: countedInbound - value })
                    : isCovered
                    ? t.coveredLabel
                    : countedInbound === 0
                    ? `${fmt(t.allowedInTransitCap, { max: value })} · ${t.noneEnRouteLabel}`
                    : `${fmt(t.stillNeededLabel, { count: value - countedInbound })} (${fmt(t.allowedInTransitCap, { max: value })})`;
                  const statusColor = !isRequested
                    ? inbound > 0
                      ? 'text-amber-200/85'
                      : 'text-slate-500'
                    : isSurplus
                    ? 'text-amber-200'
                    : isCovered
                    ? 'text-emerald-200'
                    : 'text-slate-300';

                  return (
                    <div
                      key={`inbound-${key}`}
                      className={`rounded-xl border p-3 ${
                        !isRequested
                          ? 'border-white/5 bg-slate-950/25 opacity-65'
                          : isSurplus
                          ? 'border-amber-300/35 bg-amber-400/10'
                          : isCovered
                          ? 'border-emerald-300/30 bg-emerald-400/5'
                          : 'border-white/10 bg-slate-950/35'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
                          <Icon className={`h-4 w-4 shrink-0 ${accent}`} />
                          <span>{t[labelKey]}</span>
                        </span>
                        <span className="font-mono text-sm font-extrabold tabular-nums text-sky-100">
                          {isRequested ? (
                            <>
                              {countedInbound}
                              <span className="text-xs font-semibold text-slate-400">
                                {' '}
                                / ≤{value}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs font-semibold text-slate-500">
                              0 / 0
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full border border-white/10 bg-white/5">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${fillClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className={`mt-1.5 text-[11px] font-semibold ${statusColor}`}>
                        {statusText}
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>

          {/* 3. Strict Delivery Pickup Rule */}
          {(() => {
            const allowedItems = clothingAdjusters
              .map((c) => ({
                key: c.key,
                label: t[c.labelKey],
                icon: c.icon,
                accent: c.accent,
                remaining: Math.max(0, c.value - c.inbound),
              }))
              .filter((c) => c.remaining > 0);
            const excludedLabels = clothingAdjusters
              .filter((c) => Math.max(0, c.value - c.inbound) === 0)
              .map((c) => t[c.labelKey]);

            return (
              <div
                className={`rounded-2xl border p-4 backdrop-blur-md ${
                  allowedItems.length > 0
                    ? 'border-amber-300/40 bg-amber-400/10'
                    : 'border-emerald-300/35 bg-emerald-400/10'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Truck
                    className={`h-4 w-4 shrink-0 ${
                      allowedItems.length > 0 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  />
                  <span
                    className={`text-xs font-extrabold uppercase tracking-wider ${
                      allowedItems.length > 0 ? 'text-amber-200' : 'text-emerald-200'
                    }`}
                  >
                    {t.pickupRuleTitle}
                  </span>
                </div>

                {allowedItems.length > 0 ? (
                  <div className="mt-2.5 space-y-2">
                    <p className="text-xs font-semibold text-white">
                      {t.pickupRuleOnly}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {allowedItems.map(({ key, label, icon: Icon, accent, remaining }) => (
                        <span
                          key={`allow-${key}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200/35 bg-slate-950/60 px-3 py-1.5 text-xs font-extrabold text-white"
                        >
                          <Icon className={`h-3.5 w-3.5 ${accent}`} />
                          <span>
                            {remaining} × {label}
                          </span>
                        </span>
                      ))}
                    </div>
                    {excludedLabels.length > 0 && (
                      <p className="text-[11px] font-semibold text-amber-100/85">
                        {t.pickupRuleDoNotSend} {excludedLabels.join(', ')}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-xs font-semibold text-emerald-100">
                    {t.pickupRuleNoneNeeded}
                  </p>
                )}
              </div>
            );
          })()}
        </div>

        {/* Winter Clothing Requirements Grid (Matches Hub Coordinator Categories) */}
        <div className="glass-subcard space-y-3 rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-white">
                {t.clothingRequirementsTitle}
              </h3>
                <p className="text-[11px] text-slate-400">
                  {t.clothingRequirementsSubtitle}
                </p>
              </div>
              <span className="glass-btn rounded-xl px-3 py-1 font-mono text-xs font-bold text-amber-200">
                {t.totalRequestedLabel}: {totalClothingNeeded}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {clothingAdjusters.map(
                ({ key, labelKey, subKey, icon: Icon, accent, borderClass, value, onAdjust }) => (
                  <div
                    key={key}
                    className={`rounded-2xl border p-3.5 backdrop-blur-sm ${borderClass}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-950/50 ${accent}`}
                        >
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        <div>
                          <div className="text-sm font-bold leading-tight text-white">
                            {t[labelKey]}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {t[subKey]}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-2xl font-extrabold tabular-nums text-white">
                        {value}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAdjust(-5)}
                        disabled={value === 0}
                        aria-label={`Decrease ${t[labelKey]} by 5`}
                        className="glass-btn min-h-[44px] rounded-xl font-mono text-xs font-bold text-slate-200 transition active:scale-95 disabled:opacity-35"
                      >
                        -5
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjust(-1)}
                        disabled={value === 0}
                        aria-label={`Decrease ${t[labelKey]} by 1`}
                        className="glass-btn min-h-[44px] rounded-xl font-mono text-xs font-bold text-slate-200 transition active:scale-95 disabled:opacity-35"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjust(1)}
                        disabled={value >= 60}
                        aria-label={`Increase ${t[labelKey]} by 1`}
                        className="glass-btn min-h-[44px] rounded-xl font-mono text-xs font-bold text-white transition active:scale-95 disabled:opacity-35"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjust(5)}
                        disabled={value >= 60}
                        aria-label={`Increase ${t[labelKey]} by 5`}
                        className="glass-btn min-h-[44px] rounded-xl font-mono text-xs font-bold text-white transition active:scale-95 disabled:opacity-35"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
        </div>

        {/* Pre-Submit Split-Drop Impact Banner */}
        <SurplusImpactBanner
          inboundInTransitQty={inboundInTransitQty}
          newNeededQty={jacketsNeeded}
          inTransitCount={inTransitClaims.length}
          fallbackShelter={shelter?.fallbackShelter}
        />

        {/* 3-State Cold-Snap Urgency Toggle (>=56px) */}
        <div>
          <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-300">
            {t.urgencyLevelLabel}
          </span>
          <div
            role="radiogroup"
            aria-label={t.urgencyLevelLabel}
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            {URGENCY_OPTIONS.map(({ level, labelKey, subKey, icon: Icon, activeClass }) => {
              const selected = urgencyLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setBroadcastFeedback(null);
                    setUrgencyLevel(level);
                  }}
                  className={`flex min-h-[60px] items-center gap-3 rounded-2xl border px-4 py-3 text-left backdrop-blur-md transition ${
                    selected
                      ? activeClass
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-sm font-extrabold leading-tight">{t[labelKey]}</div>
                    <div className="text-[11px] opacity-80">{t[subKey]}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Broadcast Feedback */}
        {broadcastFeedback && (
          <div
            className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold backdrop-blur-md ${
              broadcastFeedback.type === 'split'
                ? 'border-amber-300/45 bg-amber-400/15 text-amber-100'
                : 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{broadcastFeedback.message}</span>
          </div>
        )}

        {/* Primary Broadcast CTA */}
        <button
          type="button"
          onClick={handleBroadcast}
          disabled={saving}
          className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-300 to-amber-200 px-5 text-base font-extrabold text-slate-950 shadow-[0_0_28px_rgba(125,211,252,0.28)] transition active:scale-[0.99] hover:from-sky-200 hover:to-amber-100 disabled:opacity-50"
        >
          <Radio className="h-5 w-5" />
          <span>{saving ? t.broadcastingNeed : t.broadcastUpdatedNeed}</span>
        </button>
      </section>

      {/* Inbound Deliveries & 4-Digit Drop-Off PIN */}
      <section aria-label={t.inboundDeliveriesTitle} className="space-y-3">
        <div className="glass-subcard inline-flex flex-col rounded-2xl px-4 py-2.5">
          <h2 className="text-base font-extrabold text-white sm:text-lg">
            {t.inboundDeliveriesTitle}
          </h2>
          <p className="text-xs text-slate-300/80">
            {t.inboundDeliveriesSubtitle}
          </p>
        </div>

        {inboundClaims.length === 0 ? (
          <div className="glass-panel rounded-3xl p-6 text-center text-sm text-slate-300">
            {t.noInboundShipments}
          </div>
        ) : (
          <div className="space-y-3">
            {inboundClaims.map((claim) => {
              const isDelivered = claim.status === 'DELIVERED';
              const destLat = claim.destinationLat ?? shelter?.lat;
              const destLng = claim.destinationLng ?? shelter?.lng;
              const hasRoute =
                !isDelivered &&
                hasCoords(claim.volunteerLat, claim.volunteerLng) &&
                hasCoords(destLat, destLng);
              const routeKm = hasRoute
                ? haversineKm(claim.volunteerLat, claim.volunteerLng, destLat, destLng)
                : null;
              const routeEta = hasRoute
                ? formatEta(
                    estimateTravelMinutes(
                      routeKm,
                      claim.volunteerVehicleType || claim.vehicleSize
                    ),
                    t
                  )
                : null;
              return (
                <article
                  key={claim.claimId}
                  className={`rounded-3xl p-4 ${
                    isDelivered ? 'glass-panel' : 'glass-panel-warm'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-200">
                          {claim.claimId}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${
                            isDelivered
                              ? 'border-emerald-300/40 bg-emerald-400/20 text-emerald-100'
                              : 'border-sky-300/40 bg-sky-400/20 text-sky-100'
                          }`}
                        >
                          {translateStatus(t, claim.status)}
                        </span>
                        <span className="flex items-center gap-1 text-xs font-semibold text-slate-200">
                          <Truck className="h-3.5 w-3.5 text-sky-300" />
                          {translateVehicleSize(t, claim.vehicleSize)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-sm font-bold text-white">
                        <span>{claim.jacketsQty} {t.thermalJacketsLabel}</span>
                        <span className="flex items-center gap-1 text-xs font-semibold text-slate-200">
                          <User className="h-3.5 w-3.5 text-amber-300" />
                          {claim.volunteerName}
                        </span>
                        {hasRoute && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-100">
                            <Clock className="h-3 w-3 text-amber-300" />
                            {fmt(t.arrivingIn, { eta: routeEta, dist: routeKm })}
                          </span>
                        )}
                      </div>

                      {claim.splitDropQty > 0 && claim.reroutedTo && (
                        <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/15 px-2.5 py-1 text-xs font-semibold text-amber-100">
                          <span>
                            {fmt(t.splitDropActiveBanner, {
                              qty: claim.splitDropQty,
                              name: claim.reroutedTo.name,
                              id: claim.reroutedTo.shelterId,
                            })}
                          </span>
                        </div>
                      )}
                    </div>

                    {isDelivered ? (
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-300/35 bg-emerald-400/15 px-4 py-3 text-sm font-bold text-emerald-200">
                        <CheckCircle2 className="h-5 w-5" />
                        <span>{t.delivered}</span>
                      </div>
                    ) : (
                      <div className="flex w-full flex-col items-stretch gap-1.5 sm:w-auto sm:items-end">
                        {IS_MOCK_MODE && claim.demoPinHint && (
                          <span className="rounded-md border border-amber-300/35 bg-amber-300/15 px-2 py-0.5 text-center font-mono text-[11px] font-bold text-amber-200">
                            {t.pinDemoLabel}: {claim.demoPinHint}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveDropoffClaim(claim)}
                          className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-300 to-sky-300 px-5 text-sm font-extrabold text-slate-950 shadow-[0_0_22px_rgba(52,211,153,0.3)] transition active:scale-[0.99] hover:from-emerald-200 hover:to-sky-200"
                        >
                          <KeyRound className="h-5 w-5" />
                          <span>{t.confirmDropoffPin}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {!isDelivered && claim.status === 'IN_TRANSIT' && (
                    <div className="mt-3">
                      <LiveRouteMap
                        compact
                        from={{
                          lat: claim.volunteerLat,
                          lng: claim.volunteerLng,
                          label: claim.volunteerName || t.volunteerShort,
                          role: 'volunteer',
                        }}
                        to={{
                          lat: destLat,
                          lng: destLng,
                          label: shelter?.name || activeShelterId,
                          role: 'shelter',
                        }}
                        vehicleType={claim.volunteerVehicleType || claim.vehicleSize}
                        title={t.volunteerToShelterTitle}
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Drop-Off Handoff PIN Modal */}
      <PinVerifyModal
        isOpen={Boolean(activeDropoffClaim)}
        title={t.confirmDropoffPinTitle}
        subtitle={
          activeDropoffClaim
            ? `${activeDropoffClaim.volunteerName} · ${activeDropoffClaim.jacketsQty} ${t.jackets} (${activeDropoffClaim.claimId})`
            : ''
        }
        demoPinHint={activeDropoffClaim?.demoPinHint}
        onClose={() => setActiveDropoffClaim(null)}
        onConfirm={handleConfirmDropoffPin}
      />
    </div>
  );
}
