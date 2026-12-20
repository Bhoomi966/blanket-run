import {
  formatTimeHHMMSS,
  loadMockState,
  resetMockState,
  saveMockState,
} from '../mocks/portalMockData.js';
import {
  enqueueBundleRequest,
  flushOfflineQueue,
  generateClientRequestId,
  isEffectivelyOffline,
} from './offlineQueue.js';

const ENV = import.meta.env || {};
const API_BASE_URL = (ENV.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');
export const IS_MOCK_MODE =
  ENV.VITE_USE_MOCKS !== 'false' || API_BASE_URL.length === 0;

export const DEFAULT_HUB_ID = IS_MOCK_MODE ? 'hub-01' : 'hub-1';
export const DEFAULT_SHELTER_ID = IS_MOCK_MODE ? 'shelter-01' : 'shelter-a';

let mockState = loadMockState();
const stateListeners = new Set();

function emitMockUpdate() {
  saveMockState(mockState);
  stateListeners.forEach((fn) => fn(mockState));
}

function appendOpsEvent(type, title, detail) {
  const evt = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: formatTimeHHMMSS(new Date()),
    type,
    title,
    detail,
  };
  mockState = {
    ...mockState,
    opsEvents: [evt, ...mockState.opsEvents].slice(0, 60),
  };
  emitMockUpdate();
  return evt;
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || data.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = data.code || data.error || 'API_ERROR';
    throw err;
  }
  return data;
}

function toApiVehicleSize(vehicleSize) {
  if (IS_MOCK_MODE) return vehicleSize;
  if (vehicleSize === 'Bike Bundle' || vehicleSize === 'BIKE') return 'BIKE';
  return 'CAR_TRUNK';
}

function formatVehicleSizeLabel(vehicleSize) {
  if (vehicleSize === 'BIKE') return 'Bike Bundle';
  if (vehicleSize === 'CAR_TRUNK') return 'Car Trunk';
  return vehicleSize || 'Car Trunk';
}

function normalizeBundle(raw) {
  return {
    ...raw,
    volunteerId: raw.volunteerId || raw.claimedBy || undefined,
    vehicleSize: formatVehicleSizeLabel(raw.vehicleSize),
    rawVehicleSize: raw.vehicleSize,
    sourceType:
      raw.sourceType ||
      (String(raw.hubId || '').startsWith('donor-') ? 'DONOR' : 'HUB'),
  };
}

function redactPinText(text) {
  if (!text) return '';
  return String(text)
    .replace(/\s*\(\s*(?:(?:pin|otp)\s*[:#-]?\s*)?\d{4}\s*\)/gi, '')
    .replace(/\b(pin|otp)\s*[:#-]?\s*\d{4}\b/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeAlertEvent(ev) {
  const typeMap = {
    CLAIMED: 'LOCKED (TTL)',
    IN_TRANSIT: 'IN_TRANSIT (PIN)',
  };
  const parsedDate = ev.timestamp ? new Date(ev.timestamp) : new Date();
  const hhmmss = Number.isNaN(parsedDate.getTime())
    ? formatTimeHHMMSS(new Date())
    : formatTimeHHMMSS(parsedDate);

  const detailParts = [];
  if (ev.volunteerName) detailParts.push(`Volunteer: ${ev.volunteerName}`);
  if (ev.shelterName || ev.shelterId) detailParts.push(`Shelter: ${ev.shelterName || ev.shelterId}`);
  if (ev.bundleId) detailParts.push(`Bundle: ${ev.bundleId}`);

  return {
    id: ev.eventId || ev.id || `evt-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: hhmmss,
    type: typeMap[ev.type] || ev.type || 'AVAILABLE',
    title: redactPinText(ev.label || ev.title || ev.type || 'Operational Event'),
    detail: redactPinText(ev.detail || detailParts.join(' · ') || 'Live AWS DynamoDB event'),
  };
}

function buildBundleSummary(items = []) {
  return items.map((i) => `${i.qty} ${i.type}`).join(', ');
}

function commitMockBundle(payload, { syncedFromQueue = false } = {}) {
  const existing = payload.clientRequestId
    ? mockState.bundles.find((b) => b.clientRequestId === payload.clientRequestId)
    : null;
  if (existing) {
    return existing;
  }

  const nextNum = 100 + mockState.bundles.length + 1;
  const targetHubId = payload.hubId || DEFAULT_HUB_ID;
  const newBundle = {
    bundleId: `bundle-${nextNum}`,
    hubId: targetHubId,
    hubName: payload.hubName || mockState.hubs[targetHubId]?.name || targetHubId,
    hubLocation: payload.hubLocation || mockState.hubs[targetHubId]?.area || undefined,
    sourceType: payload.sourceType || (String(targetHubId).startsWith('donor-') ? 'DONOR' : 'HUB'),
    ...(Number.isFinite(Number(payload.lat)) ? { lat: Number(payload.lat) } : {}),
    ...(Number.isFinite(Number(payload.lng)) ? { lng: Number(payload.lng) } : {}),
    items: payload.items || [],
    totalItems: payload.totalItems || 0,
    vehicleSize: formatVehicleSizeLabel(payload.vehicleSize),
    status: 'AVAILABLE',
    clientRequestId: payload.clientRequestId || generateClientRequestId(),
    createdAt: new Date().toISOString(),
  };

  const nextHubs = mockState.hubs[targetHubId]
    ? mockState.hubs
    : {
        ...mockState.hubs,
        [targetHubId]: {
          hubId: targetHubId,
          name: newBundle.hubName,
          area: newBundle.hubLocation || 'Sub-Station Hub',
          ambientTempC: 6,
        },
      };

  mockState = {
    ...mockState,
    hubs: nextHubs,
    bundles: [newBundle, ...mockState.bundles],
  };

  if (syncedFromQueue) {
    appendOpsEvent(
      'SYNCED',
      `Offline Bundle Synced (${newBundle.bundleId})`,
      `${newBundle.vehicleSize} (${newBundle.totalItems} items: ${buildBundleSummary(newBundle.items)}) flushed FIFO to ${newBundle.hubId}.`
    );
  } else {
    appendOpsEvent(
      'AVAILABLE',
      `${newBundle.vehicleSize} Logged (${newBundle.bundleId})`,
      `${newBundle.totalItems} items (${buildBundleSummary(newBundle.items)}) published at ${newBundle.hubId}.`
    );
  }

  return newBundle;
}

export async function createBundle(payload) {
  const enrichedPayload = {
    hubId: payload.hubId || DEFAULT_HUB_ID,
    ...(payload.hubName ? { hubName: payload.hubName } : {}),
    ...(payload.hubLocation ? { hubLocation: payload.hubLocation } : {}),
    ...(payload.sourceType ? { sourceType: payload.sourceType } : {}),
    ...(Number.isFinite(Number(payload.lat)) ? { lat: Number(payload.lat) } : {}),
    ...(Number.isFinite(Number(payload.lng)) ? { lng: Number(payload.lng) } : {}),
    items: payload.items,
    totalItems: payload.totalItems,
    vehicleSize: toApiVehicleSize(payload.vehicleSize),
    status: 'AVAILABLE',
    clientRequestId: payload.clientRequestId || generateClientRequestId(),
  };

  if (isEffectivelyOffline()) {
    const { entry, queuedCount } = enqueueBundleRequest(enrichedPayload);
    if (IS_MOCK_MODE) {
      appendOpsEvent(
        'QUEUED_OFFLINE',
        `Bundle Queued Offline (#${queuedCount})`,
        `${formatVehicleSizeLabel(enrichedPayload.vehicleSize)} (${enrichedPayload.totalItems} items) saved to localStorage with idempotency key ${entry.clientRequestId.slice(0, 14)}…`
      );
    }
    return {
      queued: true,
      queuedCount,
      clientRequestId: entry.clientRequestId,
      bundle: enrichedPayload,
    };
  }

  if (IS_MOCK_MODE) {
    const bundle = commitMockBundle(enrichedPayload);
    return { queued: false, bundle };
  }

  try {
    const bundle = await apiRequest('/bundles', {
      method: 'POST',
      body: JSON.stringify(enrichedPayload),
    });
    return { queued: false, bundle: normalizeBundle(bundle) };
  } catch (err) {
    if (err instanceof TypeError || !navigator.onLine) {
      const { entry, queuedCount } = enqueueBundleRequest(enrichedPayload);
      return {
        queued: true,
        queuedCount,
        clientRequestId: entry.clientRequestId,
        bundle: enrichedPayload,
      };
    }
    throw err;
  }
}

export async function syncPendingBundles() {
  return flushOfflineQueue(async (queuedPayload) => {
    if (IS_MOCK_MODE) {
      return commitMockBundle(queuedPayload, { syncedFromQueue: true });
    }
    return apiRequest('/bundles', {
      method: 'POST',
      body: JSON.stringify(queuedPayload),
    });
  });
}

export async function listHubBundles(hubId = DEFAULT_HUB_ID) {
  if (IS_MOCK_MODE) {
    return {
      hub: mockState.hubs[hubId] || {
        hubId,
        name: hubId,
        area: 'Sub-Station Hub',
        ambientTempC: 6,
      },
      bundles: mockState.bundles.filter((b) => b.hubId === hubId),
    };
  }

  const data = await apiRequest(`/hubs/${encodeURIComponent(hubId)}/bundles`, {
    method: 'GET',
  });
  const rawList = Array.isArray(data) ? data : data.value || data.bundles || [];
  const bundles = rawList
    .map(normalizeBundle)
    .filter((b) => !b.hubId || b.hubId === hubId);
  const hubName =
    bundles[0]?.hubName || (hubId === DEFAULT_HUB_ID ? 'City Hall Hub' : hubId);

  return {
    hub: {
      hubId,
      name: hubName,
      area: bundles[0]?.hubLocation || 'AWS Live Hub · ap-southeast-2',
      ambientTempC: 6,
    },
    bundles,
  };
}

export async function verifyPickupPin(claimId, pin) {
  if (IS_MOCK_MODE) {
    const idx = mockState.bundles.findIndex((b) => b.claimId === claimId);
    if (idx === -1) {
      throw new Error('Claim not found.');
    }
    const target = mockState.bundles[idx];
    if (target.status !== 'CLAIMED') {
      throw new Error('This bundle is no longer awaiting pickup verification.');
    }
    const expectedPin = target.pickupPin || '4821';
    if (String(pin).trim() !== expectedPin) {
      throw new Error('Incorrect 4-digit pickup PIN. Ask the volunteer to confirm their handoff code.');
    }

    const updatedAt = new Date().toISOString();
    const updatedBundle = {
      ...target,
      status: 'IN_TRANSIT',
      reservedUntil: null,
      updatedAt,
    };

    const nextBundles = [...mockState.bundles];
    nextBundles[idx] = updatedBundle;
    mockState = { ...mockState, bundles: nextBundles };

    appendOpsEvent(
      'IN_TRANSIT (PIN)',
      `Pickup Verified (${claimId})`,
      `${target.volunteerName || 'Volunteer'} verified PIN for ${target.bundleId} (${target.totalItems} items) -> ${target.shelterName || target.shelterId}.`
    );

    return {
      claimId,
      bundleId: target.bundleId,
      status: 'IN_TRANSIT',
      updatedAt,
    };
  }

  return apiRequest(`/claims/${encodeURIComponent(claimId)}/verify-pickup`, {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

export function expireClaimIfTimedOut(bundleId) {
  if (!IS_MOCK_MODE) return false;
  const idx = mockState.bundles.findIndex((b) => b.bundleId === bundleId);
  if (idx === -1) return false;

  const target = mockState.bundles[idx];
  if (target.status !== 'CLAIMED') return false;

  const nextBundles = [...mockState.bundles];
  nextBundles[idx] = {
    ...target,
    status: 'AVAILABLE',
    claimId: null,
    volunteerName: null,
    reservedUntil: null,
  };
  mockState = { ...mockState, bundles: nextBundles };

  appendOpsEvent(
    'TTL_EXPIRED',
    `Soft-Lock Expired (${bundleId})`,
    `DynamoDB TTL reached 00:00 for ${target.volunteerName || 'volunteer'}. Bundle auto-released to AVAILABLE.`
  );
  return true;
}

function extractJacketsQty(bundle) {
  if (typeof bundle.jacketsQty === 'number') return bundle.jacketsQty;
  if (Array.isArray(bundle.items) && bundle.items.length > 0) {
    return bundle.items.reduce((sum, it) => {
      const type = String(it.type || '').trim().toLowerCase();
      if (type.includes('jacket')) {
        const qty = Number(it.qty ?? it.quantity ?? 0);
        return sum + (Number.isFinite(qty) && qty > 0 ? qty : 0);
      }
      return sum;
    }, 0);
  }
  return bundle.totalItems || 0;
}

export const CLOTHING_CATEGORY_META = [
  { key: 'jackets', needKey: 'jacketsNeeded', itemType: 'Thermal Jacket' },
  { key: 'blankets', needKey: 'blanketsNeeded', itemType: 'Heavy Blanket' },
  { key: 'kidsWinterwear', needKey: 'kidsWinterwearNeeded', itemType: 'Kids Winterwear' },
  { key: 'woolens', needKey: 'woolensNeeded', itemType: 'Woolens' },
];

export function extractItemsBreakdown(bundle) {
  const breakdown = {
    jackets: 0,
    blankets: 0,
    kidsWinterwear: 0,
    woolens: 0,
  };
  if (Array.isArray(bundle?.items) && bundle.items.length > 0) {
    bundle.items.forEach((it) => {
      const qty = Number(it.qty ?? it.quantity ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) return;
      const type = String(it.type || '').trim().toLowerCase();
      if (type.includes('jacket')) breakdown.jackets += qty;
      else if (type.includes('blanket')) breakdown.blankets += qty;
      else if (type.includes('kid')) breakdown.kidsWinterwear += qty;
      else if (type.includes('woolen') || type.includes('wool')) breakdown.woolens += qty;
    });
    return breakdown;
  }
  breakdown.jackets = extractJacketsQty(bundle || {});
  return breakdown;
}

function sumInboundByCategory(claims, includeClaimed = false) {
  const nowMs = Date.now();
  return claims
    .filter((c) => {
      if (c.status === 'IN_TRANSIT') return true;
      return includeClaimed && c.status === 'CLAIMED' && !isBundleExpired(c, nowMs);
    })
    .reduce(
      (acc, claim) => {
        const part = extractItemsBreakdown(claim);
        acc.jackets += part.jackets;
        acc.blankets += part.blankets;
        acc.kidsWinterwear += part.kidsWinterwear;
        acc.woolens += part.woolens;
        return acc;
      },
      { jackets: 0, blankets: 0, kidsWinterwear: 0, woolens: 0 }
    );
}

export function getShelterOpenNeedsByCategory(shelter, inboundOverride) {
  const inbound =
    inboundOverride ||
    shelter?.reservedByCategory ||
    shelter?.inboundByCategory || {
      jackets: 0,
      blankets: 0,
      kidsWinterwear: 0,
      woolens: 0,
    };
  return {
    jackets: Math.max(0, Number(shelter?.jacketsNeeded ?? 0) - Number(inbound.jackets ?? 0)),
    blankets: Math.max(0, Number(shelter?.blanketsNeeded ?? 0) - Number(inbound.blankets ?? 0)),
    kidsWinterwear: Math.max(
      0,
      Number(shelter?.kidsWinterwearNeeded ?? 0) - Number(inbound.kidsWinterwear ?? 0)
    ),
    woolens: Math.max(0, Number(shelter?.woolensNeeded ?? 0) - Number(inbound.woolens ?? 0)),
  };
}

export function checkBundleMatchesShelter(bundle, shelter) {
  const openNeeds =
    shelter?.openNeedsByCategory || getShelterOpenNeedsByCategory(shelter);
  const bundleBreakdown = extractItemsBreakdown(bundle);
  const totalOpenNeed =
    openNeeds.jackets +
    openNeeds.blankets +
    openNeeds.kidsWinterwear +
    openNeeds.woolens;
  const totalBundleItems =
    bundleBreakdown.jackets +
    bundleBreakdown.blankets +
    bundleBreakdown.kidsWinterwear +
    bundleBreakdown.woolens;

  const reasons = [];
  if (totalBundleItems === 0) {
    return { matches: false, reasons: ['empty'], openNeeds, bundleBreakdown, totalOpenNeed };
  }
  if (totalOpenNeed <= 0) {
    return {
      matches: false,
      reasons: ['Shelter has no open clothing requirements right now.'],
      openNeeds,
      bundleBreakdown,
      totalOpenNeed,
    };
  }

  for (const { key, itemType } of CLOTHING_CATEGORY_META) {
    const qty = bundleBreakdown[key];
    const allowed = openNeeds[key];
    if (qty > 0 && allowed <= 0) {
      reasons.push(`${itemType} is not requested by this shelter`);
    } else if (qty > allowed) {
      reasons.push(
        `Bundle has ${qty} ${itemType}, but shelter only needs ${allowed}`
      );
    }
  }

  return {
    matches: reasons.length === 0,
    reasons,
    openNeeds,
    bundleBreakdown,
    totalOpenNeed,
  };
}

export async function getShelterState(shelterId = DEFAULT_SHELTER_ID) {
  if (IS_MOCK_MODE) {
    const shelter = mockState.shelters[shelterId];
    if (!shelter) {
      throw new Error(`Shelter ${shelterId} not found.`);
    }
    const fallback = shelter.fallbackShelterId
      ? mockState.shelters[shelter.fallbackShelterId]
      : null;

    const inboundClaims = mockState.bundles
      .filter((b) => b.shelterId === shelterId && (b.status === 'IN_TRANSIT' || b.status === 'DELIVERED'))
      .map((b) => ({
        claimId: b.claimId,
        bundleId: b.bundleId,
        volunteerName: b.volunteerName || 'Volunteer',
        vehicleSize: b.vehicleSize,
        jacketsQty: extractJacketsQty(b),
        items: Array.isArray(b.items) ? b.items : [],
        totalItems: b.totalItems,
        status: b.status,
        splitDropQty: b.splitDropQty || 0,
        reroutedTo: b.reroutedTo || null,
        demoPinHint: b.demoPinHint,
        deliveredAt: b.deliveredAt || null,
        volunteerLat: b.volunteerLat,
        volunteerLng: b.volunteerLng,
        volunteerVehicleType: b.volunteerVehicleType,
        destinationLat: b.destinationLat ?? shelter.lat,
        destinationLng: b.destinationLng ?? shelter.lng,
      }));

    const inboundByCategory = sumInboundByCategory(inboundClaims, false);
    const reservedByCategory = sumInboundByCategory(
      mockState.bundles.filter((b) => b.shelterId === shelterId),
      true
    );
    const openNeedsByCategory = getShelterOpenNeedsByCategory(
      shelter,
      reservedByCategory
    );
    const inboundInTransitQty = inboundClaims
      .filter((c) => c.status === 'IN_TRANSIT')
      .reduce((sum, c) => sum + c.jacketsQty, 0);

    return {
      ...shelter,
      blanketsNeeded: shelter.blanketsNeeded ?? 0,
      kidsWinterwearNeeded: shelter.kidsWinterwearNeeded ?? 0,
      woolensNeeded: shelter.woolensNeeded ?? 0,
      inboundInTransitQty,
      inboundByCategory,
      reservedByCategory,
      openNeedsByCategory,
      inboundClaims,
      fallbackShelter: fallback
        ? {
            shelterId: fallback.shelterId,
            name: fallback.name,
            area: fallback.area,
            deficitQty: fallback.jacketsNeeded,
            urgencyLevel: fallback.urgencyLevel,
            distanceKm: fallback.distanceKm || 1.8,
          }
        : null,
    };
  }

  // Live AWS mode: fetch /shelters and /bundles in parallel (ignore legacy test row s-1)
  const [sheltersRes, bundlesRes] = await Promise.all([
    apiRequest('/shelters', { method: 'GET' }),
    apiRequest('/bundles', { method: 'GET' }).catch(() => []),
  ]);

  const rawShelters = Array.isArray(sheltersRes)
    ? sheltersRes
    : sheltersRes.shelters || sheltersRes.value || [];
  const activeShelters = rawShelters.filter((s) => s.shelterId !== 's-1');
  const shelter =
    activeShelters.find((s) => s.shelterId === shelterId) || activeShelters[0];

  if (!shelter) {
    throw new Error(`Shelter ${shelterId} not found.`);
  }

  const fallback = activeShelters.find(
    (s) => s.shelterId !== shelter.shelterId && (s.deficit > 0 || s.jacketsNeeded > 0)
  );

  const rawBundles = Array.isArray(bundlesRes)
    ? bundlesRes
    : bundlesRes.bundles || bundlesRes.value || [];
  const inboundClaims = rawBundles
    .filter(
      (b) =>
        b.shelterId === shelter.shelterId &&
        (b.status === 'IN_TRANSIT' || b.status === 'DELIVERED')
    )
    .map((b) => ({
      claimId: b.claimId,
      bundleId: b.bundleId,
      volunteerName: b.volunteerName || 'Volunteer',
      vehicleSize: formatVehicleSizeLabel(b.vehicleSize),
      jacketsQty: extractJacketsQty(b),
      items: Array.isArray(b.items) ? b.items : [],
      totalItems: b.totalItems,
      status: b.status,
      splitDropQty: b.splitDropQty || 0,
      reroutedTo: b.reroutedTo || null,
      deliveredAt: b.deliveredAt || null,
      volunteerLat: b.volunteerLat,
      volunteerLng: b.volunteerLng,
      volunteerVehicleType: b.volunteerVehicleType,
      destinationLat: b.destinationLat ?? shelter.lat,
      destinationLng: b.destinationLng ?? shelter.lng,
    }));

  const inboundByCategory = sumInboundByCategory(inboundClaims, false);
  const reservedByCategory = sumInboundByCategory(
    rawBundles.filter((b) => b.shelterId === shelter.shelterId),
    true
  );
  const openNeedsByCategory =
    shelter.openNeedsByCategory ||
    getShelterOpenNeedsByCategory(shelter, reservedByCategory);

  return {
    ...shelter,
    area: 'AWS Live Shelter · ap-southeast-2',
    blanketsNeeded: shelter.blanketsNeeded ?? 0,
    kidsWinterwearNeeded: shelter.kidsWinterwearNeeded ?? 0,
    woolensNeeded: shelter.woolensNeeded ?? 0,
    currentStock:
      typeof shelter.currentStock === 'number'
        ? { jackets: shelter.currentStock, blankets: 0, kidsWinterwear: 0, woolens: 0 }
        : {
            jackets: 0,
            blankets: 0,
            kidsWinterwear: 0,
            woolens: 0,
            ...(shelter.currentStock || {}),
          },
    inboundInTransitQty: inboundByCategory.jackets,
    inboundByCategory,
    reservedByCategory,
    openNeedsByCategory,
    inboundClaims,
    fallbackShelter: fallback
      ? {
          shelterId: fallback.shelterId,
          name: fallback.name,
          deficitQty: fallback.deficit ?? fallback.jacketsNeeded ?? 0,
          urgencyLevel: fallback.urgencyLevel ?? 3,
          distanceKm: 1.2,
        }
      : null,
  };
}

export async function updateShelterNeeds(
  shelterId,
  {
    jacketsNeeded,
    blanketsNeeded,
    kidsWinterwearNeeded,
    woolensNeeded,
    urgencyLevel,
  }
) {
  if (IS_MOCK_MODE) {
    const current = mockState.shelters[shelterId];
    if (!current) {
      throw new Error(`Shelter ${shelterId} not found.`);
    }

    const inboundBundles = mockState.bundles.filter(
      (b) => b.shelterId === shelterId && b.status === 'IN_TRANSIT'
    );
    const inboundInTransitQty = inboundBundles.reduce(
      (sum, b) => sum + extractJacketsQty(b),
      0
    );

    const surplusQty = Math.max(0, inboundInTransitQty - jacketsNeeded);
    const splitDropTriggered = surplusQty > 0 && inboundBundles.length > 0;
    const fallback = current.fallbackShelterId
      ? mockState.shelters[current.fallbackShelterId]
      : null;

    const rerouteSuggestion =
      splitDropTriggered && fallback
        ? {
            shelterId: fallback.shelterId,
            name: fallback.name,
            deficitQty: fallback.jacketsNeeded,
            urgencyLevel: fallback.urgencyLevel,
            distanceKm: fallback.distanceKm || 1.8,
          }
        : null;

    const updatedShelters = {
      ...mockState.shelters,
      [shelterId]: {
        ...current,
        jacketsNeeded,
        blanketsNeeded: blanketsNeeded ?? current.blanketsNeeded ?? 0,
        kidsWinterwearNeeded:
          kidsWinterwearNeeded ?? current.kidsWinterwearNeeded ?? 0,
        woolensNeeded: woolensNeeded ?? current.woolensNeeded ?? 0,
        urgencyLevel,
      },
    };

    let updatedBundles = mockState.bundles;
    if (splitDropTriggered && rerouteSuggestion) {
      updatedBundles = mockState.bundles.map((b) =>
        b.shelterId === shelterId && b.status === 'IN_TRANSIT'
          ? {
              ...b,
              splitDropQty: surplusQty,
              reroutedTo: rerouteSuggestion,
            }
          : b
      );
    }

    mockState = {
      ...mockState,
      shelters: updatedShelters,
      bundles: updatedBundles,
    };

    const urgencyLabel =
      urgencyLevel === 3
        ? 'Critical — Zero Stock'
        : urgencyLevel === 2
        ? 'Cold Snap Tonight'
        : 'Standard';

    if (splitDropTriggered && rerouteSuggestion) {
      appendOpsEvent(
        'SPLIT-DROP',
        `Split-Drop Triggered (${surplusQty} Jackets)`,
        `${current.name} reduced need to ${jacketsNeeded}. DynamoDB Stream rerouted ${surplusQty} surplus jackets to ${rerouteSuggestion.name} (${rerouteSuggestion.shelterId}).`
      );
    } else {
      appendOpsEvent(
        'AVAILABLE',
        `Shelter Need Updated (${shelterId})`,
        `${current.name}: ${jacketsNeeded} jackets, ${blanketsNeeded ?? current.blanketsNeeded ?? 0} blankets, ${kidsWinterwearNeeded ?? current.kidsWinterwearNeeded ?? 0} kids, ${woolensNeeded ?? current.woolensNeeded ?? 0} woolens · Urgency set to ${urgencyLabel}.`
      );
    }

    return {
      shelterId,
      jacketsNeeded,
      blanketsNeeded: blanketsNeeded ?? current.blanketsNeeded ?? 0,
      kidsWinterwearNeeded:
        kidsWinterwearNeeded ?? current.kidsWinterwearNeeded ?? 0,
      woolensNeeded: woolensNeeded ?? current.woolensNeeded ?? 0,
      urgencyLevel,
      splitDropTriggered,
      surplusQty,
      rerouteSuggestion,
    };
  }

  return apiRequest(`/shelters/${encodeURIComponent(shelterId)}/needs`, {
    method: 'PATCH',
    body: JSON.stringify({
      jacketsNeeded,
      blanketsNeeded,
      kidsWinterwearNeeded,
      woolensNeeded,
      urgencyLevel,
    }),
  });
}

export async function verifyDropoffPin(claimId, pin) {
  if (IS_MOCK_MODE) {
    const idx = mockState.bundles.findIndex((b) => b.claimId === claimId);
    if (idx === -1) {
      throw new Error('Inbound delivery claim not found.');
    }
    const target = mockState.bundles[idx];
    if (target.status !== 'IN_TRANSIT') {
      throw new Error('Delivery is not currently IN_TRANSIT.');
    }
    const expectedPin = target.dropoffPin || '4821';
    if (String(pin).trim() !== expectedPin) {
      throw new Error('Incorrect 4-digit drop-off PIN. Confirm the code with the arriving volunteer.');
    }

    const deliveredAt = new Date().toISOString();
    const nextBundles = [...mockState.bundles];
    nextBundles[idx] = {
      ...target,
      status: 'DELIVERED',
      deliveredAt,
    };
    mockState = { ...mockState, bundles: nextBundles };

    appendOpsEvent(
      'DELIVERED',
      `Drop-Off Confirmed (${claimId})`,
      `${target.volunteerName || 'Volunteer'} delivered ${target.totalItems} items to ${target.shelterName || target.shelterId} via 4-digit PIN.`
    );

    return {
      claimId,
      status: 'DELIVERED',
      deliveredAt,
    };
  }

  return apiRequest(`/claims/${encodeURIComponent(claimId)}/verify-dropoff`, {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

// Live mode polls GET /alerts?limit=30 every 5s with unmount cleanup (upgradeable to AWS AppSync later).
export function subscribeOpsEvents(onEvents) {
  if (IS_MOCK_MODE) {
    const handleState = (state) => onEvents(state.opsEvents || []);
    stateListeners.add(handleState);
    handleState(mockState);
    return () => {
      stateListeners.delete(handleState);
    };
  }

  let active = true;
  const poll = async () => {
    if (!active) return;
    try {
      const data = await apiRequest('/alerts?limit=30', { method: 'GET' });
      const rawEvents = Array.isArray(data) ? data : data.events || data.alerts || [];
      if (active) {
        onEvents(rawEvents.map(normalizeAlertEvent));
      }
    } catch {
      // Keep last known events on transient polling failure.
    }
  };

  poll();
  const intervalId = window.setInterval(poll, 5000);
  return () => {
    active = false;
    window.clearInterval(intervalId);
  };
}

export function subscribePortalState(onChange) {
  if (!IS_MOCK_MODE) {
    const intervalId = window.setInterval(onChange, 5000);
    return () => window.clearInterval(intervalId);
  }
  stateListeners.add(onChange);
  return () => {
    stateListeners.delete(onChange);
  };
}

export function resetDemoData() {
  if (!IS_MOCK_MODE) return;
  mockState = resetMockState();
  emitMockUpdate();
}

export async function listAllBundles(statusFilter = '') {
  if (IS_MOCK_MODE) {
    const list = statusFilter
      ? mockState.bundles.filter((b) => b.status === statusFilter)
      : mockState.bundles;
    return list.map(normalizeBundle);
  }

  const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
  const data = await apiRequest(`/bundles${query}`, { method: 'GET' });
  const rawList = Array.isArray(data) ? data : data.bundles || data.value || [];
  return rawList.map(normalizeBundle);
}

export async function listActiveShelters() {
  if (IS_MOCK_MODE) {
    return Object.values(mockState.shelters).map((s) => {
      const shelterBundles = mockState.bundles.filter((b) => b.shelterId === s.shelterId);
      const inboundByCategory = sumInboundByCategory(shelterBundles, false);
      const reservedByCategory = sumInboundByCategory(shelterBundles, true);
      const openNeedsByCategory = getShelterOpenNeedsByCategory(s, reservedByCategory);
      const totalOpenNeed =
        openNeedsByCategory.jackets +
        openNeedsByCategory.blankets +
        openNeedsByCategory.kidsWinterwear +
        openNeedsByCategory.woolens;
      return {
        ...s,
        blanketsNeeded: s.blanketsNeeded ?? 0,
        kidsWinterwearNeeded: s.kidsWinterwearNeeded ?? 0,
        woolensNeeded: s.woolensNeeded ?? 0,
        inboundByCategory,
        reservedByCategory,
        openNeedsByCategory,
        totalOpenNeed,
        deficit: s.jacketsNeeded,
        inboundQty: shelterBundles
          .filter((b) => b.status === 'IN_TRANSIT')
          .reduce((sum, b) => sum + extractJacketsQty(b), 0),
        currentStockQty:
          typeof s.currentStock === 'number'
            ? s.currentStock
            : s.currentStock?.jackets ?? 0,
      };
    });
  }

  const [data, bundlesRes] = await Promise.all([
    apiRequest('/shelters', { method: 'GET' }),
    apiRequest('/bundles', { method: 'GET' }).catch(() => []),
  ]);
  const rawShelters = Array.isArray(data) ? data : data.shelters || data.value || [];
  const rawBundles = Array.isArray(bundlesRes)
    ? bundlesRes
    : bundlesRes.bundles || bundlesRes.value || [];

  return rawShelters
    .filter((s) => s.shelterId !== 's-1')
    .map((s) => {
      const shelterBundles = rawBundles.filter((b) => b.shelterId === s.shelterId);
      const inboundByCategory =
        s.inboundByCategory || sumInboundByCategory(shelterBundles, false);
      const reservedByCategory = sumInboundByCategory(shelterBundles, true);
      const openNeedsByCategory =
        s.openNeedsByCategory ||
        getShelterOpenNeedsByCategory(s, reservedByCategory);
      const totalOpenNeed =
        openNeedsByCategory.jackets +
        openNeedsByCategory.blankets +
        openNeedsByCategory.kidsWinterwear +
        openNeedsByCategory.woolens;
      return {
        ...s,
        blanketsNeeded: s.blanketsNeeded ?? 0,
        kidsWinterwearNeeded: s.kidsWinterwearNeeded ?? 0,
        woolensNeeded: s.woolensNeeded ?? 0,
        inboundByCategory,
        reservedByCategory,
        openNeedsByCategory,
        totalOpenNeed,
        deficit: s.deficit ?? s.jacketsNeeded ?? 0,
        inboundQty: s.inboundQty ?? 0,
        currentStockQty:
          typeof s.currentStock === 'number'
            ? s.currentStock
            : s.currentStock?.jackets ?? 0,
      };
    })
    .sort((a, b) => (b.urgencyLevel || 0) - (a.urgencyLevel || 0) || (b.totalOpenNeed || 0) - (a.totalOpenNeed || 0));
}

const VEHICLE_MAX_CAPACITY = {
  bike: 6,
  car: 15,
};

function normalizeVehicleType(value) {
  const v = String(value || '').trim().toLowerCase();
  if (v === 'car' || v === 'car_trunk' || v === 'car trunk') return 'car';
  return 'bike';
}

function isBundleExpired(bundle, nowMs = Date.now()) {
  if (bundle?.status !== 'CLAIMED') return false;
  if (!bundle.reservedUntil) return false;
  const expiresMs = new Date(bundle.reservedUntil).getTime();
  return Number.isFinite(expiresMs) && expiresMs <= nowMs;
}

export async function claimBundle(
  bundleId,
  {
    volunteerId,
    volunteerName,
    shelterId,
    vehicleType,
    destinationType,
    destinationName,
    volunteerLat,
    volunteerLng,
    destinationLat,
    destinationLng,
  }
) {
  const normalizedVehicle = vehicleType ? normalizeVehicleType(vehicleType) : null;
  const resolvedDestType = destinationType === 'HUB' ? 'HUB' : 'SHELTER';
  const hasVolCoords =
    Number.isFinite(Number(volunteerLat)) && Number.isFinite(Number(volunteerLng));
  const hasDestCoords =
    Number.isFinite(Number(destinationLat)) && Number.isFinite(Number(destinationLng));

  if (IS_MOCK_MODE) {
    const idx = mockState.bundles.findIndex((b) => b.bundleId === bundleId);
    if (idx === -1) {
      throw new Error('Bundle not found.');
    }
    const target = mockState.bundles[idx];
    if (target.status !== 'AVAILABLE' && !isBundleExpired(target)) {
      const conflictErr = new Error(
        `Bundle ${bundleId} was already claimed (${target.status}). Conditional Write prevented a double-booking.`
      );
      conflictErr.status = 409;
      throw conflictErr;
    }

    if (normalizedVehicle) {
      const maxCapacity = VEHICLE_MAX_CAPACITY[normalizedVehicle];
      const nowMs = Date.now();
      const targetQty = Number(target.totalItems ?? target.quantity ?? 0);
      const usedCapacity = mockState.bundles
        .filter((b) => {
          if (b.status !== 'IN_TRANSIT' && b.status !== 'CLAIMED') return false;
          if (isBundleExpired(b, nowMs)) return false;
          const bVolId = b.volunteerId || b.claimedBy;
          if (bVolId) return bVolId === volunteerId;
          return (
            b.volunteerName &&
            volunteerName &&
            b.volunteerName.trim().toLowerCase() === volunteerName.trim().toLowerCase()
          );
        })
        .reduce((sum, b) => sum + Number(b.totalItems ?? b.quantity ?? 0), 0);

      if (usedCapacity + targetQty > maxCapacity) {
        const remaining = Math.max(0, maxCapacity - usedCapacity);
        const capErr = new Error(
          remaining === 0
            ? `Your ${normalizedVehicle} is full (${usedCapacity}/${maxCapacity} items). Deliver an active bundle before claiming another.`
            : `Bundle requires ${targetQty} items, but your ${normalizedVehicle} only has ${remaining} item${remaining === 1 ? '' : 's'} of space left (${usedCapacity}/${maxCapacity} used).`
        );
        capErr.status = 400;
        capErr.code = 'CAPACITY_EXCEEDED';
        throw capErr;
      }
    }

    const shelter = resolvedDestType === 'SHELTER' ? mockState.shelters[shelterId] : null;
    if (resolvedDestType === 'SHELTER' && shelter) {
      const reservedByCategory = sumInboundByCategory(
        mockState.bundles.filter(
          (b) => b.shelterId === shelterId && b.bundleId !== bundleId
        ),
        true
      );
      const openNeeds = getShelterOpenNeedsByCategory(shelter, reservedByCategory);
      const match = checkBundleMatchesShelter(target, { ...shelter, openNeedsByCategory: openNeeds });
      if (!match.matches) {
        const allowedList = CLOTHING_CATEGORY_META
          .filter((c) => openNeeds[c.key] > 0)
          .map((c) => `${openNeeds[c.key]} ${c.itemType}`);
        const msg =
          allowedList.length > 0
            ? `${shelter.name} only accepts: ${allowedList.join(', ')}. ${match.reasons.join(' · ')}.`
            : `${shelter.name} has no open clothing requirements right now.`;
        const mismatchErr = new Error(msg);
        mismatchErr.status = 409;
        mismatchErr.code = 'ITEM_MISMATCH';
        throw mismatchErr;
      }
    }
    const hub = resolvedDestType === 'HUB' ? mockState.hubs[shelterId] : null;
    const resolvedDestName =
      destinationName || shelter?.name || hub?.name || shelterId;
    const claimId = `claim-${Date.now().toString(36)}`;
    const pin = '4821';
    const reservedUntil = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const updated = {
      ...target,
      status: 'CLAIMED',
      claimId,
      volunteerId,
      volunteerName,
      shelterId,
      shelterName: resolvedDestName,
      destinationType: resolvedDestType,
      destinationName: resolvedDestName,
      ...(hasVolCoords
        ? {
            volunteerLat: Number(volunteerLat),
            volunteerLng: Number(volunteerLng),
          }
        : {}),
      ...(normalizedVehicle ? { volunteerVehicleType: normalizedVehicle } : {}),
      ...(hasDestCoords
        ? {
            destinationLat: Number(destinationLat),
            destinationLng: Number(destinationLng),
          }
        : shelter?.lat !== undefined && shelter?.lng !== undefined
        ? { destinationLat: shelter.lat, destinationLng: shelter.lng }
        : hub?.lat !== undefined && hub?.lng !== undefined
        ? { destinationLat: hub.lat, destinationLng: hub.lng }
        : {}),
      reservedUntil,
      ttlDurationMs: 30 * 60 * 1000,
      pickupPin: pin,
      dropoffPin: pin,
      demoPinHint: pin,
    };

    const nextBundles = [...mockState.bundles];
    nextBundles[idx] = updated;
    mockState = { ...mockState, bundles: nextBundles };

    appendOpsEvent(
      'LOCKED (TTL)',
      `Bundle Claimed (${bundleId})`,
      `${volunteerName} locked ${bundleId} (${updated.totalItems} items) -> ${updated.shelterName} · 30m TTL active.`
    );

    return {
      claimId,
      bundleId,
      status: 'CLAIMED',
      pin,
      reservedUntil,
      volunteerId,
      volunteerName,
      shelterId,
      shelterName: updated.shelterName,
      bundle: normalizeBundle(updated),
    };
  }

  const res = await apiRequest(`/bundles/${encodeURIComponent(bundleId)}/claim`, {
    method: 'POST',
    body: JSON.stringify({
      volunteerId,
      volunteerName,
      shelterId,
      destinationType: resolvedDestType,
      ...(destinationName ? { destinationName } : {}),
      ...(hasVolCoords
        ? {
            lat: Number(volunteerLat),
            lng: Number(volunteerLng),
            volunteerLat: Number(volunteerLat),
            volunteerLng: Number(volunteerLng),
          }
        : {}),
      ...(hasDestCoords
        ? {
            destinationLat: Number(destinationLat),
            destinationLng: Number(destinationLng),
          }
        : {}),
      ...(normalizedVehicle
        ? {
            vehicleType: normalizedVehicle,
            vehicleSize: normalizedVehicle === 'car' ? 'CAR_TRUNK' : 'BIKE',
          }
        : {}),
    }),
  });
  return res;
}

export async function listSplitDropAlerts(limit = 10) {
  if (IS_MOCK_MODE) {
    return mockState.bundles
      .filter((b) => b.splitDropQty > 0 && b.reroutedTo)
      .map((b) => ({
        eventId: `split-${b.claimId || b.bundleId}`,
        type: 'SPLIT-DROP',
        shelterId: b.shelterId,
        shelterName: b.shelterName,
        surplusQty: b.splitDropQty,
        inboundQty: b.totalItems,
        activeDeliveries: [
          {
            bundleId: b.bundleId,
            claimId: b.claimId,
            qty: b.totalItems,
            volunteerId: b.volunteerId || 'vol-1',
            volunteerName: b.volunteerName || 'Volunteer',
          },
        ],
        rerouteSuggestion: {
          ...b.reroutedTo,
          dropAtOriginal: Math.max(0, b.totalItems - b.splitDropQty),
          redirectQty: b.splitDropQty,
        },
        timestamp: b.updatedAt || new Date().toISOString(),
      }));
  }

  const data = await apiRequest(`/alerts?type=SPLIT-DROP&limit=${limit}`, {
    method: 'GET',
  });
  return Array.isArray(data) ? data : data.alerts || data.events || [];
}
