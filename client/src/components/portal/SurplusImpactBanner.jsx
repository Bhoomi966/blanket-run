import { AlertTriangle, ArrowRight, MapPin } from 'lucide-react';

export default function SurplusImpactBanner({
  inboundInTransitQty,
  newNeededQty,
  inTransitCount,
  fallbackShelter,
}) {
  const surplus = inboundInTransitQty - newNeededQty;

  if (inTransitCount <= 0 || surplus <= 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="rounded-2xl border border-amber-400/50 bg-amber-500/15 p-4 text-amber-100 shadow-md"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40">
          <AlertTriangle className="h-5 w-5" />
        </span>

        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-950">
              Split-Drop Impact Preview
            </span>
            <span className="text-xs font-semibold text-amber-300">
              DynamoDB Stream Reroute Ready
            </span>
          </div>

          <p className="text-sm font-semibold leading-snug text-white">
            {inTransitCount} {inTransitCount === 1 ? 'volunteer is' : 'volunteers are'} en
            route with <strong className="text-amber-300">{inboundInTransitQty} jackets</strong>{' '}
            — reducing to <strong className="text-amber-300">{newNeededQty}</strong> will
            trigger a <strong className="text-amber-300">{surplus}-jacket Split-Drop</strong>{' '}
            reroute.
          </p>

          {fallbackShelter && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-slate-950/80 px-3 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-rose-400" />
                <div>
                  <div className="font-bold text-white">
                    Nearest Deficit Fallback: {fallbackShelter.name}{' '}
                    <span className="text-slate-400">({fallbackShelter.shelterId})</span>
                  </div>
                  <div className="text-slate-300">
                    Open deficit: <strong>{fallbackShelter.deficitQty} jackets</strong> ·{' '}
                    {fallbackShelter.distanceKm} km away
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-300 ring-1 ring-rose-400/40">
                  Critical — Zero Stock
                </span>
                <ArrowRight className="h-4 w-4 text-amber-300" />
                <span className="rounded-lg bg-amber-400/20 px-2 py-1 font-bold text-amber-200">
                  +{surplus} rerouted
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
