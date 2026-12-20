import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  BedDouble,
  Bike,
  Car,
  CheckCircle2,
  PackagePlus,
  RotateCcw,
  Scissors,
  Shirt,
  Snowflake,
} from 'lucide-react';

import { useLanguage } from '../../context/LanguageContext';
import { translateVehicleSize } from '../../i18n/translations';

const ITEM_TYPES = [
  {
    key: 'Heavy Blanket',
    labelKey: 'itemHeavyBlanket',
    subKey: 'itemHeavyBlanketSub',
    icon: BedDouble,
    accent: 'text-sky-300',
  },
  {
    key: 'Thermal Jacket',
    labelKey: 'itemThermalJacket',
    subKey: 'itemThermalJacketSub',
    icon: Shirt,
    accent: 'text-amber-300',
  },
  {
    key: 'Kids Winterwear',
    labelKey: 'itemKidsWinterwear',
    subKey: 'itemKidsWinterwearSub',
    icon: Baby,
    accent: 'text-emerald-300',
  },
  {
    key: 'Woolens',
    labelKey: 'itemWoolens',
    subKey: 'itemWoolensSub',
    icon: Snowflake,
    accent: 'text-violet-300',
  },
];

const VEHICLE_PRESETS = {
  'Bike Bundle': { name: 'Bike Bundle', max: 6, icon: Bike },
  'Car Trunk': { name: 'Car Trunk', max: 15, icon: Car },
};

const EMPTY_COUNTS = {
  'Heavy Blanket': 0,
  'Thermal Jacket': 0,
  'Kids Winterwear': 0,
  Woolens: 0,
};

function launchWarmthSparkles(x, y) {
  if (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  const colors = ['#fde68a', '#fbbf24', '#fb923c', '#5eead4', '#ffffff'];
  for (let i = 0; i < 24; i += 1) {
    const dot = document.createElement('div');
    dot.className = 'sparkle-dot';
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.background = colors[i % colors.length];
    dot.style.boxShadow = `0 0 10px ${colors[i % colors.length]}`;
    document.body.appendChild(dot);

    const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.4;
    const velocity = 55 + Math.random() * 110;
    const tx = Math.cos(angle) * velocity;
    const ty = Math.sin(angle) * velocity - 24;

    const anim = dot.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${tx}px, ${ty}px) scale(0)`, opacity: 0 },
      ],
      {
        duration: 680 + Math.random() * 260,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      }
    );
    anim.onfinish = () => dot.remove();
  }
}

export default function ColdHandsStepper({ onPublish, isPublishing, isOffline }) {
  const { t } = useLanguage();
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [manualPreset, setManualPreset] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [poppedKey, setPoppedKey] = useState(null);
  const submitBtnRef = useRef(null);

  const totalItems = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const autoPreset = totalItems <= 6 ? 'Bike Bundle' : 'Car Trunk';
  const activePresetKey = manualPreset || autoPreset;
  const activePreset = VEHICLE_PRESETS[activePresetKey];
  const isOverCapacity = totalItems > activePreset.max;
  const fillPct = totalItems === 0 ? 0 : Math.min(100, Math.max(8, Math.round((totalItems / activePreset.max) * 100)));

  const packedSummary = ITEM_TYPES.filter((it) => counts[it.key] > 0);

  const adjustItem = (key, delta) => {
    setFeedback(null);
    setPoppedKey(null);
    window.requestAnimationFrame(() => setPoppedKey(key));
    setCounts((prev) => {
      const nextVal = Math.max(0, prev[key] + delta);
      const next = { ...prev, [key]: nextVal };
      const nextTotal = Object.values(next).reduce((s, n) => s + n, 0);
      if (nextTotal === 0) {
        setManualPreset(null);
      }
      return next;
    });
  };

  const handleReset = () => {
    setCounts(EMPTY_COUNTS);
    setManualPreset(null);
    setFeedback(null);
    setPoppedKey(null);
  };

  const handleTrimToFit = () => {
    let excess = totalItems - activePreset.max;
    if (excess <= 0) return;
    const next = { ...counts };
    const sortedKeys = Object.keys(next).sort((a, b) => next[b] - next[a]);
    for (const k of sortedKeys) {
      if (excess <= 0) break;
      const take = Math.min(next[k], excess);
      next[k] -= take;
      excess -= take;
    }
    setCounts(next);
  };

  const handleSubmit = async () => {
    if (totalItems === 0 || isPublishing) return;
    const items = packedSummary.map((it) => ({
      type: it.key,
      qty: counts[it.key],
    }));

    if (submitBtnRef.current) {
      const rect = submitBtnRef.current.getBoundingClientRect();
      launchWarmthSparkles(rect.left + rect.width / 2, rect.top + rect.height / 2);
    }

    const result = await onPublish({
      items,
      totalItems,
      vehicleSize: activePreset.name,
    });

    if (result) {
      setCounts(EMPTY_COUNTS);
      setManualPreset(null);
      setPoppedKey(null);
      const presetLabel = translateVehicleSize(t, activePreset.name);
      setFeedback(
        result.queued
          ? `${t.savedOfflinePrefix} (${totalItems} ${t.items} · ${presetLabel}) — ${t.willAutoSync}`
          : `${t.publishedWord} ${presetLabel} (${totalItems} ${t.items}) ${t.asAvailable}`
      );
    }
  };

  return (
    <section
      aria-label="Cold-Hands Tap-to-Bundle Pad"
      className="glass-panel space-y-5 rounded-3xl p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
            {t.stepperTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-300/80 sm:text-sm">
            {t.stepperSubtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          disabled={totalItems === 0}
          className="tap-btn glass-btn flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-200 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <RotateCcw className="h-3.5 w-3.5 text-slate-300" />
          {t.reset}
        </button>
      </div>

      {/* 2x2 Winter Gear Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {ITEM_TYPES.map(({ key, labelKey, subKey, icon: Icon, accent }) => {
          const val = counts[key];
          const isActive = val > 0;
          const label = t[labelKey];
          const sub = t[subKey];
          return (
            <div
              key={key}
              className={`glass-subcard space-y-4 rounded-2xl p-4 sm:p-5 ${isActive ? 'hearth-active' : ''
                }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className={`rounded-xl border border-white/10 bg-white/5 p-2 ${accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="leading-tight">
                    <span
                      className={`block text-sm font-semibold sm:text-base ${isActive ? 'text-amber-100' : 'text-slate-100'
                        }`}
                    >
                      {label}
                    </span>
                    <span className="text-[11px] text-slate-400">{sub}</span>
                  </div>
                </div>
                <span
                  data-testid={`count-${key}`}
                  onAnimationEnd={() => setPoppedKey(null)}
                  className={`font-display flex h-9 min-w-[40px] items-center justify-center rounded-xl border px-2.5 text-lg font-bold tabular-nums ${poppedKey === key ? 'counter-pop' : ''
                    } ${isActive
                      ? 'border-amber-300/40 bg-amber-400/20 text-amber-200'
                      : 'border-white/10 bg-white/5 text-slate-300'
                    }`}
                >
                  {val}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => adjustItem(key, -1)}
                  disabled={val === 0}
                  aria-label={`Remove 1 ${label}`}
                  className="tap-btn min-h-[56px] rounded-xl border border-white/10 bg-white/5 text-sm font-semibold text-slate-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  -1
                </button>
                <button
                  type="button"
                  onClick={() => adjustItem(key, 1)}
                  aria-label={`Add 1 ${label}`}
                  className="tap-btn min-h-[56px] rounded-xl border border-white/15 bg-white/10 text-sm font-semibold text-white hover:bg-white/15"
                >
                  +1
                </button>
                <button
                  type="button"
                  onClick={() => adjustItem(key, 5)}
                  aria-label={`Add 5 ${label}`}
                  className="tap-btn min-h-[56px] rounded-xl border border-sky-300/30 bg-sky-500/20 text-sm font-semibold text-sky-100 hover:bg-sky-500/30"
                >
                  +5
                </button>
                <button
                  type="button"
                  onClick={() => adjustItem(key, 10)}
                  aria-label={`Add 10 ${label}`}
                  className="tap-btn min-h-[56px] rounded-xl border border-amber-300/35 bg-amber-500/20 text-sm font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  +10
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* AUTO-VEHICLE BUNDLER */}
      <div className="glass-subcard space-y-4 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
              {t.autoVehicleBundler}
            </span>
            <span className="rounded-full border border-white/10 bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white">
              {t.totalLabel}: {totalItems}
            </span>
            {packedSummary.map((it) => (
              <span
                key={it.key}
                className="rounded-full border border-amber-300/25 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100"
              >
                {counts[it.key]}× {t[it.labelKey]}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {Object.values(VEHICLE_PRESETS).map(({ name, max, icon: Icon }) => {
              const selected = activePresetKey === name;
              const isBike = name === 'Bike Bundle';
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setManualPreset(name)}
                  className={`tap-btn flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${selected
                    ? isBike
                      ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200 shadow-[0_0_14px_rgba(52,211,153,0.18)]'
                      : 'border-amber-400/40 bg-amber-500/20 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.18)]'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>
                    {translateVehicleSize(t, name)} ({max})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">
              {t.selectedLabel}: <strong className="text-white">{translateVehicleSize(t, activePreset.name)}</strong>
            </span>
            <span
              className={`font-semibold tabular-nums ${isOverCapacity ? 'text-amber-300' : 'text-amber-200'
                }`}
            >
              {totalItems} / {activePreset.max} {t.capacitySuffix}
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full border border-white/10 bg-slate-950/70 p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-300 ${isOverCapacity
                ? 'bg-gradient-to-r from-amber-300 to-rose-400'
                : 'progress-shimmer'
                }`}
              style={{ width: `${fillPct}%` }}
            />
          </div>
        </div>

        {/* Over-capacity warning + 1-tap fix */}
        {isOverCapacity && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/45 bg-amber-400/15 px-3 py-2.5 text-xs text-amber-100 backdrop-blur-sm">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                {t.exceedsPrefix} {translateVehicleSize(t, activePreset.name)} {t.limitWord} ({activePreset.max}) {t.byWord}{' '}
                <strong>{totalItems - activePreset.max}</strong>{' '}
                {totalItems - activePreset.max === 1 ? t.item : t.items}.
              </span>
            </div>
            <div className="flex items-center gap-2">
              {activePresetKey === 'Bike Bundle' && totalItems <= 15 && (
                <button
                  type="button"
                  onClick={() => setManualPreset('Car Trunk')}
                  className="tap-btn rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-200"
                >
                  {t.switchToCarTrunk}
                </button>
              )}
              <button
                type="button"
                onClick={handleTrimToFit}
                className="tap-btn glass-btn flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-amber-100"
              >
                <Scissors className="h-3.5 w-3.5" />
                {t.trimTo} {activePreset.max}
              </button>
            </div>
          </div>
        )}

        {/* Feedback toast */}
        {feedback && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-300/35 bg-emerald-400/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-100">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>{feedback}</span>
          </div>
        )}

        {/* Primary Dispatch CTA */}
        <button
          ref={submitBtnRef}
          type="button"
          onClick={handleSubmit}
          disabled={totalItems === 0 || isPublishing}
          className="tap-btn flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl border border-white/40 bg-gradient-to-r from-teal-300 via-amber-200 to-orange-300 px-5 py-4 text-sm font-semibold text-slate-950 shadow-[0_10px_32px_rgba(251,191,36,0.28)] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 sm:text-base"
        >
          <PackagePlus className="h-5 w-5 text-slate-900" />
          <span>
            {isPublishing
              ? t.loggingBundle
              : totalItems === 0
                ? t.tapToBegin
                : isOffline
                  ? `${t.queueOffline} (${totalItems} · ${translateVehicleSize(t, activePreset.name)})`
                  : `${t.logAndPublish} (${totalItems} · ${translateVehicleSize(t, activePreset.name)})`}
          </span>
        </button>
      </div>
    </section>
  );
}
