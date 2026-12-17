import { Link } from 'react-router-dom';
import { ArrowRight, Code2, FileText, Truck } from 'lucide-react';

export default function VolunteerPlaceholder() {
  return (
    <div className="mx-auto max-w-2xl py-6">
      <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30">
            <Truck className="h-6 w-6" />
          </span>
          <div>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-slate-300">
              Member 2 Integration Slot
            </span>
            <h1 className="mt-1 text-2xl font-extrabold text-white">
              Volunteer Delivery Console
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          This route (<code className="rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">/volunteer</code>) is reserved for{' '}
          <strong className="text-white">Member 2&apos;s Volunteer App</strong> (bundle discovery, conditional-write claiming, 4-digit PIN display, and Split-Drop navigation).
        </p>

        <div className="mt-5 space-y-2.5 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-300">
          <div className="flex items-start gap-2.5">
            <Code2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <strong className="text-white">Single file to replace:</strong>{' '}
              <code className="text-amber-300">client/src/pages/VolunteerPlaceholder.jsx</code>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <strong className="text-white">Shared REST contract:</strong>{' '}
              <code className="text-emerald-300">docs/API.md</code> &amp;{' '}
              <code className="text-emerald-300">client/src/services/portalApi.js</code>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/hub"
            className="flex min-h-[52px] items-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-extrabold text-slate-950 transition hover:bg-amber-300"
          >
            <span>Open Hub Coordinator</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/shelter"
            className="flex min-h-[52px] items-center gap-2 rounded-xl bg-slate-800 px-4 text-sm font-bold text-white ring-1 ring-slate-700 transition hover:bg-slate-700"
          >
            <span>Open Shelter Staff</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
