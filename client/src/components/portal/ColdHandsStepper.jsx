import { useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Car,
  CheckCircle2,
  PackagePlus,
  RotateCcw,
  Scissors,
} from 'lucide-react';

const ITEM_TYPES = [
  { key: 'Heavy Blanket', label: 'Heavy Blanket', accent: 'text-sky-300' },
  { key: 'Thermal Jacket', label: 'Thermal Jacket', accent: 'text-amber-300' },
  { key: 'Kids Winterwear', label: 'Kids Winterwear', accent: 'text-emerald-300' },
  { key: 'Woolens', label: 'Woolens', accent: 'text-violet-300' },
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

export default function ColdHandsStepper({ onPublish, isPublishing, isOffline }) {
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [manualPreset, setManualPreset] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const totalItems = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const autoPreset = totalItems <= 6 ? 'Bike Bundle' : 'Car Trunk';
  const activePresetKey = manualPreset || autoPreset;
  const activePreset = VEHICLE_PRESETS[activePresetKey];
  const isOverCapacity = totalItems > activePreset.max;
  const fillPct = Math.min(100, Math.round((totalItems / activePreset.max) * 100));

  const adjustItem = (key, delta) => {
    setFeedback(null);
    setCounts((prev) => {
      const nextVal = Math.max(0, prev[key] + delta);
      const next = { ...prev, [key]: nextVal };
      const nextTotal = Object.values(next).reduce((s, n) => s + n, 0);
      // Clear manual override if user resets to 0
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
  };

  const handleTrimToFit = () => {
    let excess = totalItems - activePreset.max;
    if (excess <= 0) return;
    const next = { ...counts };
    // Trim from items with highest counts first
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
    const items = ITEM_TYPES.filter((it) => counts[it.key] > 0).map((it) => ({
      type: it.key,
      qty: counts[it.key],
    }));

    const result = await onPublish({
      items,
      totalItems,
      vehicleSize: activePreset.name,
    });

    if (result) {
      setCounts(EMPTY_COUNTS);
      setManualPreset(null);
      setFeedback(
        result.queued
          ? `Saved offline (${totalItems} items · ${activePreset.name}) — will auto-sync when online.`
          : `Published ${activePreset.name} (${totalItems} items) as AVAILABLE.`
      );
    }
  };

  return (
    <section
      aria-label="Cold-Hands Tap-to-Bundle Pad"
      className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white sm:text-xl">
            Cold-Hands Tap-to-Bundle Pad
          </h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            Zero typing required — tap oversized counters to auto-size a vehicle bundle.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          disabled={totalItems === 0}
          className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" />
          Reset
        </button>
      </div>

      {/* 4 Tactile Stepper Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {ITEM_TYPES.map(({ key, label, accent }) => {
          const val = counts[key];
          return (
            <div
              key={key}
              className={`rounded-2xl border p-3.5 transition ${
                val > 0
                  ? 'border-sky-500/40 bg-slate-950/90'
                  : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="mb-3 flex items-center justify-between">
                <span className={`text-sm font-bold ${accent}`}>{label}</span>
                <span
                  data-testid={`count-${key}`}
                  className="rounded-lg bg-slate-900 px-3 py-1 text-xl font-extrabold tabular-nums text-white ring-1 ring-slate-700"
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
                  className="min-h-[56px] rounded-xl bg-slate-800 text-base font-bold text-slate-200 ring-1 ring-slate-700 transition active:scale-95 hover:bg-slate-700 disabled:opacity-35"
                >
                  -1
                </button>
                <button
                  type="button"
                  onClick={() => adjustItem(key, 1)}
                  aria-label={`Add 1 ${label}`}
                  className="min-h-[56px] rounded-xl bg-slate-800 text-base font-bold text-white ring-1 ring-slate-600 transition active:scale-95 hover:bg-slate-700"
                >
                  +1
                </button>
                <button
                  type="button"
                  onClick={() => adjustItem(key, 5)}
                  aria-label={`Add 5 ${label}`}
                  className="min-h-[56px] rounded-xl bg-sky-500/20 text-base font-bold text-sky-200 ring-1 ring-sky-400/40 transition active:scale-95 hover:bg-sky-500/30"
                >
                  +5
                </button>
                <button
                  type="button"
                  onClick={() => adjustItem(key, 10)}
                  aria-label={`Add 10 ${label}`}
                  className="min-h-[56px] rounded-xl bg-amber-500/20 text-base font-bold text-amber-200 ring-1 ring-amber-400/40 transition active:scale-95 hover:bg-amber-500/30"
                >
                  +10
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Auto-Vehicle Bundler Panel */}
      <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/90 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Auto-Vehicle Bundler
            </span>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-white">
              Total: {totalItems} {totalItems === 1 ? 'item' : 'items'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {Object.values(VEHICLE_PRESETS).map(({ name, max, icon: Icon }) => {
              const selected = activePresetKey === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setManualPreset(name)}
                  className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ring-1 ${
                    selected
                      ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/50'
                      : 'bg-slate-900 text-slate-400 ring-slate-700 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{name}</span>
                  <span className="text-[11px] opacity-80">({max})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Capacity bar */}
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">
              Selected: <strong className="text-white">{activePreset.name}</strong>
            </span>
            <span
              className={`font-bold tabular-nums ${
                isOverCapacity ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {totalItems} / {activePreset.max} capacity
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isOverCapacity
                  ? 'bg-amber-400'
                  : totalItems > 0
                  ? 'bg-emerald-400'
                  : 'bg-slate-700'
              }`}
              style={{ width: `${fillPct}%` }}
            />
          </div>
        </div>

        {/* Over-capacity warning + 1-tap fix */}
        {isOverCapacity && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2.5 text-xs text-amber-200">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                Exceeds {activePreset.name} limit ({activePreset.max}) by{' '}
                <strong>{totalItems - activePreset.max}</strong>{' '}
                {totalItems - activePreset.max === 1 ? 'item' : 'items'}.
              </span>
            </div>
            <div className="flex items-center gap-2">
              {activePresetKey === 'Bike Bundle' && totalItems <= 15 && (
                <button
                  type="button"
                  onClick={() => setManualPreset('Car Trunk')}
                  className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                >
                  Switch to Car Trunk (15)
                </button>
              )}
              <button
                type="button"
                onClick={handleTrimToFit}
                className="flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-slate-800"
              >
                <Scissors className="h-3.5 w-3.5" />
                Trim to {activePreset.max}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Feedback toast */}
      {feedback && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Primary CTA */}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={totalItems === 0 || isPublishing}
        className={`mt-4 flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-extrabold tracking-wide transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 ${
          isOffline
            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            : 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
        }`}
      >
        <PackagePlus className="h-5 w-5" />
        <span>
          {isPublishing
            ? 'Logging Bundle…'
            : isOffline
            ? `Queue Offline (${totalItems} · ${activePreset.name})`
            : `Log & Publish Bundle (${totalItems} · ${activePreset.name})`}
        </span>
      </button>
    </section>
  );
}
