import { Clock, ExternalLink, MapPin, Navigation } from 'lucide-react';
import {
  buildDirectionsUrl,
  estimateTravelMinutes,
  formatEta,
  hasCoords,
  haversineKm,
  parseCoord,
} from '../../utils/geo';
import { useLanguage } from '../../context/LanguageContext';

const ROLE_COLORS = {
  volunteer: { fill: '#38bdf8', ring: 'rgba(56,189,248,0.35)', text: 'text-sky-200' },
  pickup: { fill: '#fbbf24', ring: 'rgba(251,191,36,0.35)', text: 'text-amber-200' },
  shelter: { fill: '#34d399', ring: 'rgba(52,211,153,0.35)', text: 'text-emerald-200' },
  hub: { fill: '#a78bfa', ring: 'rgba(167,139,250,0.35)', text: 'text-violet-200' },
};

function projectPoints(points, width = 320, height = 144, pad = 28) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  const latSpan = Math.max(maxLat - minLat, 0.008);
  const lngSpan = Math.max(maxLng - minLng, 0.008);

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  const usableW = width - pad * 2;
  const usableH = height - pad * 2;

  return points.map((p, idx) => {
    // If coordinates are identical, spread nicely so both pins stay visible.
    if (maxLat - minLat < 0.0001 && maxLng - minLng < 0.0001) {
      const frac = points.length === 1 ? 0.5 : idx / (points.length - 1);
      return {
        ...p,
        x: pad + usableW * (0.2 + 0.6 * frac),
        y: height / 2,
      };
    }
    const nx = (p.lng - (centerLng - lngSpan / 2)) / lngSpan;
    const ny = 1 - (p.lat - (centerLat - latSpan / 2)) / latSpan;
    return {
      ...p,
      x: pad + Math.min(1, Math.max(0, nx)) * usableW,
      y: pad + Math.min(1, Math.max(0, ny)) * usableH,
    };
  });
}

function truncateLabel(text, maxLen = 14) {
  const clean = String(text || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export default function LiveRouteMap({
  from,
  to,
  vehicleType = 'bike',
  title,
  compact = false,
}) {
  const { t } = useLanguage();

  const fromValid = hasCoords(from?.lat, from?.lng);
  const toValid = hasCoords(to?.lat, to?.lng);
  const canPlot = fromValid && toValid;

  const distanceKm = canPlot ? haversineKm(from.lat, from.lng, to.lat, to.lng) : null;
  const etaMinutes = canPlot ? estimateTravelMinutes(distanceKm, vehicleType) : null;
  const mapsUrl = canPlot ? buildDirectionsUrl(from, to) : null;

  if (!canPlot) {
    return (
      <div className="glass-subcard flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-[11px] text-slate-300">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
          <span>{t.mapWaitingGps}</span>
        </div>
        {title && <span className="font-semibold text-slate-400">{title}</span>}
      </div>
    );
  }

  const width = 320;
  const height = compact ? 116 : 144;
  const projected = projectPoints(
    [
      {
        key: 'from',
        lat: parseCoord(from.lat),
        lng: parseCoord(from.lng),
        label: from.label || t.volunteerShort,
        role: from.role || 'volunteer',
      },
      {
        key: 'to',
        lat: parseCoord(to.lat),
        lng: parseCoord(to.lng),
        label: to.label || t.assignedShelter,
        role: to.role || 'shelter',
      },
    ],
    width,
    height,
    26
  );

  const p1 = projected[0];
  const p2 = projected[1];
  const midX = (p1.x + p2.x) / 2;
  const midY = (p1.y + p2.y) / 2;
  const ctrlX = midX;
  const ctrlY = Math.max(16, Math.min(height - 16, midY - 22));
  const pathD = `M ${p1.x} ${p1.y} Q ${ctrlX} ${ctrlY} ${p2.x} ${p2.y}`;

  const fromColor = ROLE_COLORS[p1.role] || ROLE_COLORS.volunteer;
  const toColor = ROLE_COLORS[p2.role] || ROLE_COLORS.shelter;

  return (
    <div className="overflow-hidden rounded-2xl border border-white/15 bg-slate-950/75 backdrop-blur-md">
      {/* Header summary row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-white">
          <Navigation className="h-3.5 w-3.5 text-sky-300" />
          <span>{title || t.liveRouteMapTitle}</span>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono font-bold">
          <span className="rounded-md border border-sky-300/35 bg-sky-500/15 px-2 py-0.5 text-sky-100">
            {distanceKm} {t.kmUnit}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/35 bg-amber-400/15 px-2 py-0.5 text-amber-100">
            <Clock className="h-3 w-3" />
            {formatEta(etaMinutes, t)}
          </span>
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              title={t.openInMaps}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-slate-200 transition hover:bg-white/20 hover:text-white"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden sm:inline">{t.openInMaps}</span>
            </a>
          )}
        </div>
      </div>

      {/* SVG Midnight Radar Route Map */}
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className={`w-full ${compact ? 'h-[116px]' : 'h-[144px]'} block`}
          role="img"
          aria-label={`${p1.label} to ${p2.label}: ${distanceKm} km, ${etaMinutes} min`}
        >
          <defs>
            <pattern id="mapGrid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke="rgba(148,163,184,0.12)"
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="mapGlow" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor="rgba(56,189,248,0.14)" />
              <stop offset="100%" stopColor="rgba(15,23,42,0)" />
            </radialGradient>
            <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={fromColor.fill} />
              <stop offset="100%" stopColor={toColor.fill} />
            </linearGradient>
          </defs>

          <rect width={width} height={height} fill="url(#mapGrid)" />
          <rect width={width} height={height} fill="url(#mapGlow)" />

          {/* Subtle Compass */}
          <text
            x={width - 14}
            y={14}
            textAnchor="middle"
            fill="rgba(148,163,184,0.55)"
            fontSize="9"
            fontWeight="700"
            fontFamily="monospace"
          >
            N
          </text>

          {/* Subtle curved street backdrop lines */}
          <path
            d={`M 0 ${height * 0.72} Q ${width * 0.45} ${height * 0.55} ${width} ${height * 0.8}`}
            fill="none"
            stroke="rgba(148,163,184,0.14)"
            strokeWidth="2"
          />
          <path
            d={`M ${width * 0.12} 0 Q ${width * 0.3} ${height * 0.5} ${width * 0.22} ${height}`}
            fill="none"
            stroke="rgba(148,163,184,0.1)"
            strokeWidth="1.5"
          />

          {/* Route glow + animated dash */}
          <path
            d={pathD}
            fill="none"
            stroke="url(#routeGrad)"
            strokeWidth="6"
            strokeLinecap="round"
            opacity="0.18"
          />
          <path
            d={pathD}
            fill="none"
            stroke="url(#routeGrad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />

          {/* Start Pin (Volunteer) */}
          <circle cx={p1.x} cy={p1.y} r="13" fill={fromColor.ring}>
            <animate
              attributeName="r"
              values="9;16;9"
              dur="2.2s"
              repeatCount="indefinite"
            />
            <animate
              attributeName="opacity"
              values="0.8;0.2;0.8"
              dur="2.2s"
              repeatCount="indefinite"
            />
          </circle>
          <circle
            cx={p1.x}
            cy={p1.y}
            r="6"
            fill={fromColor.fill}
            stroke="#0f172a"
            strokeWidth="2"
          />

          {/* End Pin (Pickup / Shelter / Hub) */}
          <circle cx={p2.x} cy={p2.y} r="11" fill={toColor.ring} />
          <circle
            cx={p2.x}
            cy={p2.y}
            r="6"
            fill={toColor.fill}
            stroke="#0f172a"
            strokeWidth="2"
          />

          {/* Midpoint ETA chip */}
          <g transform={`translate(${midX}, ${(midY + ctrlY) / 2})`}>
            <rect
              x="-34"
              y="-10"
              width="68"
              height="20"
              rx="10"
              fill="rgba(15,23,42,0.9)"
              stroke="rgba(255,255,255,0.2)"
            />
            <text
              x="0"
              y="3.5"
              textAnchor="middle"
              fill="#fef3c7"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              {distanceKm}km · {etaMinutes}m
            </text>
          </g>

          {/* Pin Labels */}
          <text
            x={p1.x}
            y={p1.y > height - 24 ? p1.y - 12 : p1.y + 18}
            textAnchor={p1.x < 60 ? 'start' : p1.x > width - 60 ? 'end' : 'middle'}
            fill="#e2e8f0"
            fontSize="10"
            fontWeight="700"
          >
            {truncateLabel(p1.label)}
          </text>
          <text
            x={p2.x}
            y={p2.y > height - 24 ? p2.y - 12 : p2.y + 18}
            textAnchor={p2.x < 60 ? 'start' : p2.x > width - 60 ? 'end' : 'middle'}
            fill="#e2e8f0"
            fontSize="10"
            fontWeight="700"
          >
            {truncateLabel(p2.label)}
          </text>
        </svg>
      </div>

      {/* Bottom Legend */}
      <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-1.5 text-[10px] text-slate-300">
        <span className="flex items-center gap-1.5 truncate">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: fromColor.fill }}
          />
          <span className="truncate">{p1.label}</span>
        </span>
        <span className="shrink-0 text-slate-500">→</span>
        <span className="flex items-center gap-1.5 truncate">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: toColor.fill }}
          />
          <span className="truncate">{p2.label}</span>
        </span>
      </div>
    </div>
  );
}
