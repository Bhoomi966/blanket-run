export function parseCoord(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function hasCoords(lat, lng) {
  return parseCoord(lat) !== null && parseCoord(lng) !== null;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const aLat = parseCoord(lat1);
  const aLng = parseCoord(lng1);
  const bLat = parseCoord(lat2);
  const bLng = parseCoord(lng2);
  if (aLat === null || aLng === null || bLat === null || bLng === null) return null;

  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.asin(Math.sqrt(a))).toFixed(1));
}

// Estimate urban travel time using realistic winter night speeds + 1.25x road factor.
export function estimateTravelMinutes(distanceKm, vehicleType = 'bike') {
  if (distanceKm === null || distanceKm === undefined || !Number.isFinite(distanceKm)) {
    return null;
  }
  const roadKm = distanceKm * 1.25;
  const speedKmh = String(vehicleType || '').toLowerCase().includes('car') ? 28 : 22;
  return Math.max(1, Math.round((roadKm / speedKmh) * 60));
}

export function formatEta(minutes, t = {}) {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
  const minUnit = t.minUnit || 'min';
  const hrUnit = t.hrUnit || 'hr';
  if (minutes < 60) return `${minutes} ${minUnit}`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hrs} ${hrUnit} ${rem} ${minUnit}` : `${hrs} ${hrUnit}`;
}

export function buildDirectionsUrl(from, to) {
  if (!hasCoords(from?.lat, from?.lng) || !hasCoords(to?.lat, to?.lng)) return null;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    `${from.lat},${from.lng}`
  )}&destination=${encodeURIComponent(`${to.lat},${to.lng}`)}`;
}
