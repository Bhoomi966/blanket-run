import { Activity, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { translateStatus } from '../../i18n/translations';

const BADGE_STYLES = {
  AVAILABLE: 'border-emerald-300/35 bg-emerald-400/15 text-emerald-200',
  'LOCKED (TTL)': 'border-amber-300/40 bg-amber-400/15 text-amber-200',
  'IN_TRANSIT (PIN)': 'border-sky-300/40 bg-sky-400/15 text-sky-200',
  'SPLIT-DROP': 'border-amber-300/50 bg-amber-400/20 text-amber-100',
  DELIVERED: 'border-emerald-300/45 bg-emerald-400/20 text-emerald-100',
  QUEUED_OFFLINE: 'border-amber-300/40 bg-amber-400/15 text-amber-200',
  SYNCED: 'border-emerald-300/35 bg-emerald-400/15 text-emerald-200',
  TTL_EXPIRED: 'border-rose-400/45 bg-rose-500/20 text-rose-200',
};

function FeedContent({ events, onClose }) {
  const { t } = useLanguage();
  return (
    <div className="glass-panel flex h-full flex-col overflow-hidden rounded-3xl">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-300/30 bg-sky-400/15 text-sky-200">
            <Activity className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-white">{t.opsPulse}</h2>
            <p className="text-[11px] text-slate-300/80">
              {t.opsPulseSubtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.closeOpsPulse}
          className="glass-btn flex h-9 w-9 items-center justify-center rounded-xl text-slate-200 transition hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {events.length === 0 ? (
          <div className="glass-subcard rounded-2xl p-4 text-center text-xs text-slate-300">
            {t.noOpsEvents}
          </div>
        ) : (
          events.map((evt) => {
            const badgeClass =
              BADGE_STYLES[evt.type] || 'border-white/15 bg-white/10 text-slate-200';
            return (
              <article
                key={evt.id}
                className="glass-subcard rounded-2xl p-3 transition hover:border-white/25"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold tracking-wide ${badgeClass}`}
                  >
                    {translateStatus(t, evt.type)}
                  </span>
                  <time className="font-mono text-[11px] font-semibold tabular-nums text-slate-300">
                    {evt.timestamp}
                  </time>
                </div>
                <h3 className="text-xs font-bold leading-snug text-white">{evt.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300/85">{evt.detail}</p>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function OpsPulseDrawer({ isOpen, onClose, events }) {
  if (!isOpen) return null;

  return (
    <>
      {/* Desktop floating glass panel (>=1280px) */}
      <aside
        aria-label="Ops Pulse Audit Panel"
        className="hidden xl:block xl:w-[360px] xl:shrink-0"
      >
        <div className="sticky top-[88px] h-[calc(100vh-108px)]">
          <FeedContent events={events} onClose={onClose} />
        </div>
      </aside>

      {/* Mobile / Tablet slide-over glass drawer (<1280px) */}
      <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60 p-3 backdrop-blur-sm xl:hidden">
        <div className="flex-1" onClick={onClose} aria-hidden="true" />
        <aside
          aria-label="Ops Pulse Audit Drawer"
          className="h-full w-full max-w-md"
        >
          <FeedContent events={events} onClose={onClose} />
        </aside>
      </div>
    </>
  );
}
