import { AlertTriangle, ArrowRight, MapPin } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { fmt } from '../../i18n/translations';

export default function SurplusImpactBanner({
  inboundInTransitQty,
  newNeededQty,
  inTransitCount,
  fallbackShelter,
}) {
  const { t } = useLanguage();
  const surplus = inboundInTransitQty - newNeededQty;

  if (inTransitCount <= 0 || surplus <= 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="glass-panel-warm rounded-2xl p-4 text-amber-100"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300/40 bg-amber-300/20 text-amber-200">
          <AlertTriangle className="h-5 w-5" />
        </span>

        <div className="flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-950">
              {t.splitDropPreviewBadge}
            </span>
            <span className="text-xs font-semibold text-amber-200">
              {t.streamRerouteReady}
            </span>
          </div>

          <p className="text-sm font-semibold leading-snug text-white">
            {fmt(t.surplusSummary, {
              count: inTransitCount,
              verb: inTransitCount === 1 ? t.surplusVolSingle : t.surplusVolPlural,
              inbound: inboundInTransitQty,
              target: newNeededQty,
              surplus,
            })}
          </p>

          {fallbackShelter && (
            <div className="glass-subcard flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-rose-300" />
                <div>
                  <div className="font-bold text-white">
                    {t.nearestFallback}: {fallbackShelter.name}{' '}
                    <span className="text-slate-300">({fallbackShelter.shelterId})</span>
                  </div>
                  <div className="text-slate-300">
                    {t.openDeficit}: <strong>{fallbackShelter.deficitQty} {t.jacketsUnit}</strong> ·{' '}
                    {fallbackShelter.distanceKm} {t.kmAway}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-200">
                  {t.urgency3Label}
                </span>
                <ArrowRight className="h-4 w-4 text-amber-200" />
                <span className="rounded-lg border border-amber-300/35 bg-amber-300/20 px-2 py-1 font-mono font-bold text-amber-100">
                  +{surplus} {t.reroutedLabel}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
