import { Activity, X } from 'lucide-react';

const BADGE_STYLES = {
  AVAILABLE: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40',
  'LOCKED (TTL)': 'bg-amber-500/15 text-amber-300 ring-amber-400/40',
  'IN_TRANSIT (PIN)': 'bg-sky-500/15 text-sky-300 ring-sky-400/40',
  'SPLIT-DROP': 'bg-amber-500/20 text-amber-200 ring-amber-400/50',
  DELIVERED: 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/50',
  QUEUED_OFFLINE: 'bg-amber-500/15 text-amber-300 ring-amber-400/40',
  SYNCED: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40',
  TTL_EXPIRED: 'bg-rose-500/20 text-rose-300 ring-rose-400/50',
};

function FeedContent({ events, onClose }) {
  return (
    <div className="flex h-full flex-col bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-sky-400" />
          <div>
            <h2 className="text-sm font-bold text-white">Ops Pulse — Live Audit Feed</h2>
            <p className="text-[11px] text-slate-400">
              Conditional Writes · TTL · PINs · Split-Drop
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Ops Pulse drawer"
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-300 transition hover:bg-slate-700 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {events.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
            No operational events recorded yet.
          </div>
        ) : (
          events.map((evt) => {
            const badgeClass =
              BADGE_STYLES[evt.type] || 'bg-slate-800 text-slate-200 ring-slate-700';
            return (
              <article
                key={evt.id}
                className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 transition hover:border-slate-700"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold tracking-wide ring-1 ${badgeClass}`}
                  >
                    {evt.type}
                  </span>
                  <time className="font-mono text-[11px] font-semibold tabular-nums text-slate-400">
                    {evt.timestamp}
                  </time>
                </div>
                <h3 className="text-xs font-bold text-slate-100">{evt.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{evt.detail}</p>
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
      {/* Desktop persistent side panel (>=1280px) */}
      <aside
        aria-label="Ops Pulse Audit Panel"
        className="hidden xl:block xl:w-[360px] xl:shrink-0 xl:border-l xl:border-slate-800"
      >
        <div className="sticky top-[65px] h-[calc(100vh-65px)]">
          <FeedContent events={events} onClose={onClose} />
        </div>
      </aside>

      {/* Mobile / Tablet slide-over drawer (<1280px) */}
      <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/75 backdrop-blur-xs xl:hidden">
        <div
          className="flex-1"
          onClick={onClose}
          aria-hidden="true"
        />
        <aside
          aria-label="Ops Pulse Audit Drawer"
          className="h-full w-full max-w-md border-l border-slate-800 shadow-2xl"
        >
          <FeedContent events={events} onClose={onClose} />
        </aside>
      </div>
    </>
  );
}
