import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  KeyRound,
  Minus,
  Plus,
  Radio,
  ShieldAlert,
  Snowflake,
  Truck,
  User,
} from 'lucide-react';
import PinVerifyModal from '../components/portal/PinVerifyModal';
import SurplusImpactBanner from '../components/portal/SurplusImpactBanner';
import {
  IS_MOCK_MODE,
  getShelterState,
  subscribePortalState,
  updateShelterNeeds,
  verifyDropoffPin,
} from '../services/portalApi';

const URGENCY_OPTIONS = [
  {
    level: 1,
    label: 'Standard',
    sub: 'Normal winter flow',
    icon: Snowflake,
    activeClass: 'bg-slate-700 text-white ring-slate-400',
  },
  {
    level: 2,
    label: 'Cold Snap Tonight',
    sub: 'Priority routing',
    icon: Flame,
    activeClass: 'bg-amber-500/25 text-amber-200 ring-amber-400',
  },
  {
    level: 3,
    label: 'Critical — Zero Stock',
    sub: 'Emergency alert',
    icon: ShieldAlert,
    activeClass: 'bg-rose-500/25 text-rose-200 ring-rose-400',
  },
];

export default function ShelterPortalPage() {
  const [shelter, setShelter] = useState(null);
  const [jacketsNeeded, setJacketsNeeded] = useState(30);
  const [blanketsNeeded, setBlanketsNeeded] = useState(15);
  const [urgencyLevel, setUrgencyLevel] = useState(2);
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState(null);
  const [activeDropoffClaim, setActiveDropoffClaim] = useState(null);

  const loadShelter = useCallback(
    async (syncInputs = false) => {
      const data = await getShelterState('shelter-01');
      setShelter(data);
      if (syncInputs || !initialized) {
        setJacketsNeeded(data.jacketsNeeded);
        setBlanketsNeeded(data.blanketsNeeded ?? 15);
        setUrgencyLevel(data.urgencyLevel);
        setInitialized(true);
      }
    },
    [initialized]
  );

  useEffect(() => {
    let active = true;
    const initialLoad = async () => {
      const data = await getShelterState('shelter-01');
      if (!active) return;
      setShelter(data);
      setJacketsNeeded(data.jacketsNeeded);
      setBlanketsNeeded(data.blanketsNeeded ?? 15);
      setUrgencyLevel(data.urgencyLevel);
      setInitialized(true);
    };
    initialLoad();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribePortalState(() => {
      loadShelter(false);
    });
    return unsubscribe;
  }, [loadShelter]);

  const inboundClaims = shelter?.inboundClaims || [];
  const inTransitClaims = inboundClaims.filter((c) => c.status === 'IN_TRANSIT');
  const inboundInTransitQty = shelter?.inboundInTransitQty ?? 0;

  const maxScale = Math.max(60, jacketsNeeded, inboundInTransitQty, 1);
  const neededPct = Math.min(100, Math.round((jacketsNeeded / maxScale) * 100));
  const inboundPct = Math.min(100, Math.round((inboundInTransitQty / maxScale) * 100));

  const adjustJackets = (delta) => {
    setBroadcastFeedback(null);
    setJacketsNeeded((prev) => Math.max(0, Math.min(60, prev + delta)));
  };

  const adjustBlankets = (delta) => {
    setBroadcastFeedback(null);
    setBlanketsNeeded((prev) => Math.max(0, Math.min(60, prev + delta)));
  };

  const handleBroadcast = async () => {
    if (saving) return;
    setSaving(true);
    setBroadcastFeedback(null);
    try {
      const res = await updateShelterNeeds('shelter-01', {
        jacketsNeeded,
        blanketsNeeded,
        urgencyLevel,
      });
      await loadShelter(true);
      if (res.splitDropTriggered && res.rerouteSuggestion) {
        setBroadcastFeedback({
          type: 'split',
          message: `Need updated to ${res.jacketsNeeded} jackets. Split-Drop triggered: ${res.surplusQty} surplus jackets rerouted to ${res.rerouteSuggestion.name} (${res.rerouteSuggestion.shelterId}).`,
        });
      } else {
        setBroadcastFeedback({
          type: 'ok',
          message: `Broadcasted live shelter need: ${res.jacketsNeeded} jackets, ${res.blanketsNeeded} blankets.`,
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
    <div className="space-y-6">
      {/* Shelter Header & Stock Snapshot */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-bold text-sky-300 ring-1 ring-sky-400/30">
              Shelter Staff Portal · shelter-01
            </span>
            <span className="text-xs font-semibold text-amber-300">
              Rain Basera Night Operations
            </span>
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            {shelter?.name || 'Kashmere Gate Rain Basera #4'}
          </h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            {shelter?.area || 'North Delhi · Near ISBT'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-center">
            <div className="text-lg font-extrabold tabular-nums text-white">
              {shelter?.currentStock?.jackets ?? 4}
            </div>
            <div className="text-[11px] font-semibold text-slate-400">Jackets On Hand</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-center">
            <div className="text-lg font-extrabold tabular-nums text-white">
              {shelter?.currentStock?.blankets ?? 12}
            </div>
            <div className="text-[11px] font-semibold text-slate-400">Blankets On Hand</div>
          </div>
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-center">
            <div className="text-lg font-extrabold tabular-nums text-sky-300">
              {inboundInTransitQty}
            </div>
            <div className="text-[11px] font-semibold text-sky-200">Inbound Jackets</div>
          </div>
        </div>
      </div>

      {/* Need vs. Inbound Demand Control Panel */}
      <section
        aria-label="Shelter Need and Urgency Controls"
        className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
      >
        <div>
          <h2 className="text-lg font-bold text-white sm:text-xl">
            Live Demand vs. Inbound Supply
          </h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            Adjust needed jackets in real time. Reducing below inbound supply triggers a DynamoDB Streams Split-Drop.
          </p>
        </div>

        {/* Visual Stacked Comparison Bar */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/90 p-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
              <span className="text-emerald-300">Currently Needed (Target)</span>
              <span className="font-mono text-sm tabular-nums text-white">
                {jacketsNeeded} jackets
              </span>
            </div>
            <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-200"
                style={{ width: `${neededPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
              <span className="text-sky-300">Inbound In-Transit (En Route)</span>
              <span className="font-mono text-sm tabular-nums text-sky-200">
                {inboundInTransitQty} jackets
              </span>
            </div>
            <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  inboundInTransitQty > jacketsNeeded ? 'bg-amber-400' : 'bg-sky-400'
                }`}
                style={{ width: `${inboundPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Jackets Needed Slider + Tap Buttons */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="jackets-needed-slider"
              className="text-sm font-bold text-white"
            >
              Thermal Jackets Needed
            </label>
            <span className="rounded-xl bg-slate-900 px-3.5 py-1 text-2xl font-extrabold tabular-nums text-amber-300 ring-1 ring-slate-700">
              {jacketsNeeded}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => adjustJackets(-5)}
              disabled={jacketsNeeded === 0}
              aria-label="Decrease jackets needed by 5"
              className="flex min-h-[56px] min-w-[68px] items-center justify-center gap-1 rounded-xl bg-slate-800 text-base font-bold text-white ring-1 ring-slate-700 transition active:scale-95 hover:bg-slate-700 disabled:opacity-35"
            >
              <Minus className="h-4 w-4" />5
            </button>

            <input
              id="jackets-needed-slider"
              type="range"
              min={0}
              max={60}
              step={1}
              value={jacketsNeeded}
              onChange={(e) => {
                setBroadcastFeedback(null);
                setJacketsNeeded(Number(e.target.value));
              }}
              className="h-3 flex-1 cursor-pointer accent-amber-400"
            />

            <button
              type="button"
              onClick={() => adjustJackets(5)}
              disabled={jacketsNeeded >= 60}
              aria-label="Increase jackets needed by 5"
              className="flex min-h-[56px] min-w-[68px] items-center justify-center gap-1 rounded-xl bg-slate-800 text-base font-bold text-white ring-1 ring-slate-700 transition active:scale-95 hover:bg-slate-700 disabled:opacity-35"
            >
              <Plus className="h-4 w-4" />5
            </button>
          </div>

          <div className="mt-2 flex justify-between text-[11px] font-mono text-slate-500">
            <span>0</span>
            <span>15</span>
            <span>30</span>
            <span>45</span>
            <span>60</span>
          </div>

          {/* Optional Blankets Stepper */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3.5">
            <div>
              <span className="text-xs font-bold text-slate-300">
                Heavy Blankets Needed (Optional)
              </span>
              <p className="text-[11px] text-slate-500">Included in shelter broadcast</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => adjustBlankets(-5)}
                disabled={blanketsNeeded === 0}
                className="min-h-[44px] rounded-xl bg-slate-800 px-3.5 text-sm font-bold text-slate-200 ring-1 ring-slate-700 hover:bg-slate-700 disabled:opacity-35"
              >
                -5
              </button>
              <span className="min-w-[48px] text-center font-mono text-lg font-extrabold tabular-nums text-white">
                {blanketsNeeded}
              </span>
              <button
                type="button"
                onClick={() => adjustBlankets(5)}
                disabled={blanketsNeeded >= 60}
                className="min-h-[44px] rounded-xl bg-slate-800 px-3.5 text-sm font-bold text-slate-200 ring-1 ring-slate-700 hover:bg-slate-700 disabled:opacity-35"
              >
                +5
              </button>
            </div>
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
          <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-400">
            Cold-Snap Urgency Level
          </span>
          <div
            role="radiogroup"
            aria-label="Cold-Snap Urgency Level"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            {URGENCY_OPTIONS.map(({ level, label, sub, icon: Icon, activeClass }) => {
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
                  className={`flex min-h-[60px] items-center gap-3 rounded-2xl px-4 py-3 text-left transition ring-2 ${
                    selected
                      ? activeClass
                      : 'bg-slate-950/70 text-slate-400 ring-slate-800 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-sm font-extrabold leading-tight">{label}</div>
                    <div className="text-[11px] opacity-80">{sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Broadcast Feedback */}
        {broadcastFeedback && (
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold ${
              broadcastFeedback.type === 'split'
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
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
          className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-sky-400 px-5 text-base font-extrabold text-slate-950 transition active:scale-[0.99] hover:bg-sky-300 disabled:opacity-50"
        >
          <Radio className="h-5 w-5" />
          <span>{saving ? 'Broadcasting Need…' : 'Broadcast Updated Need'}</span>
        </button>
      </section>

      {/* Inbound Deliveries & 4-Digit Drop-Off PIN */}
      <section aria-label="Inbound Deliveries" className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-white">
            Inbound Deliveries & Drop-Off Handoff PIN
          </h2>
          <p className="text-xs text-slate-400">
            Verify the volunteer&apos;s 4-digit PIN on arrival to close the delivery atomically.
          </p>
        </div>

        {inboundClaims.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-sm text-slate-400">
            No active inbound shipments for this shelter.
          </div>
        ) : (
          <div className="space-y-3">
            {inboundClaims.map((claim) => {
              const isDelivered = claim.status === 'DELIVERED';
              return (
                <article
                  key={claim.claimId}
                  className={`rounded-2xl border p-4 ${
                    isDelivered
                      ? 'border-emerald-500/30 bg-slate-900/70'
                      : 'border-sky-500/40 bg-slate-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-300">
                          {claim.claimId}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ring-1 ${
                            isDelivered
                              ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/40'
                              : 'bg-sky-500/20 text-sky-200 ring-sky-400/40'
                          }`}
                        >
                          {claim.status}
                        </span>
                        <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                          <Truck className="h-3.5 w-3.5 text-sky-400" />
                          {claim.vehicleSize}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-sm font-bold text-white">
                        <span>{claim.jacketsQty} Thermal Jackets</span>
                        <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                          <User className="h-3.5 w-3.5 text-amber-300" />
                          {claim.volunteerName}
                        </span>
                      </div>

                      {claim.splitDropQty > 0 && claim.reroutedTo && (
                        <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/30">
                          <span>
                            Split-Drop Active: {claim.splitDropQty} surplus jackets rerouted to{' '}
                            <strong>{claim.reroutedTo.name}</strong> ({claim.reroutedTo.shelterId})
                          </span>
                        </div>
                      )}
                    </div>

                    {isDelivered ? (
                      <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-300 ring-1 ring-emerald-400/30">
                        <CheckCircle2 className="h-5 w-5" />
                        <span>Delivered</span>
                      </div>
                    ) : (
                      <div className="flex w-full flex-col items-stretch gap-1.5 sm:w-auto sm:items-end">
                        {IS_MOCK_MODE && claim.demoPinHint && (
                          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-center font-mono text-[11px] font-bold text-amber-300">
                            Demo PIN: {claim.demoPinHint}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveDropoffClaim(claim)}
                          className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 text-sm font-extrabold text-slate-950 transition active:scale-[0.99] hover:bg-emerald-300"
                        >
                          <KeyRound className="h-5 w-5" />
                          <span>Confirm Drop-Off PIN</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Drop-Off Handoff PIN Modal */}
      <PinVerifyModal
        isOpen={Boolean(activeDropoffClaim)}
        title="Confirm Drop-Off Handoff PIN"
        subtitle={
          activeDropoffClaim
            ? `${activeDropoffClaim.volunteerName} · ${activeDropoffClaim.jacketsQty} Jackets (${activeDropoffClaim.claimId})`
            : ''
        }
        demoPinHint={activeDropoffClaim?.demoPinHint}
        onClose={() => setActiveDropoffClaim(null)}
        onConfirm={handleConfirmDropoffPin}
      />
    </div>
  );
}
