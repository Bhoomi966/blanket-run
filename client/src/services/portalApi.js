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
    err.code = data.error || 'API_ERROR';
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
    vehicleSize: formatVehicleSizeLabel(raw.vehicleSize),
    rawVehicleSize: raw.vehicleSize,
  };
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
    title: ev.label || ev.title || ev.type || 'Operational Event',
    detail: ev.detail || detailParts.join(' · ') || 'Live AWS DynamoDB event',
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
  const newBundle = {
    bundleId: `bundle-${nextNum}`,
    hubId: payload.hubId || DEFAULT_HUB_ID,
    items: payload.items || [],
    totalItems: payload.totalItems || 0,
    vehicleSize: formatVehicleSizeLabel(payload.vehicleSize),
    status: 'AVAILABLE',
    clientRequestId: payload.clientRequestId || generateClientRequestId(),
    createdAt: new Date().toISOString(),
  };

  mockState = {
    ...mockState,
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
      hub: mockState.hubs[hubId] || mockState.hubs['hub-01'],
      bundles: mockState.bundles.filter((b) => b.hubId === hubId),
    };
  }

  const data = await apiRequest(`/hubs/${encodeURIComponent(hubId)}/bundles`, {
    method: 'GET',
  });
  const rawList = Array.isArray(data) ? data : data.value || data.bundles || [];
  const bundles = rawList.map(normalizeBundle);
  const hubName = bundles[0]?.hubName || 'City Hall Hub';

  return {
    hub: {
      hubId,
      name: hubName,
      area: 'AWS Live Hub · ap-southeast-2',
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
  const jacketItem = bundle.items?.find(
    (it) =>
      it.type === 'Thermal Jacket' ||
      String(it.type).toLowerCase().includes('jacket')
  );
  return jacketItem ? jacketItem.qty : bundle.totalItems || 0;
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
        totalItems: b.totalItems,
        status: b.status,
        splitDropQty: b.splitDropQty || 0,
        reroutedTo: b.reroutedTo || null,
        demoPinHint: b.demoPinHint,
        deliveredAt: b.deliveredAt || null,
      }));

    const inboundInTransitQty = inboundClaims
      .filter((c) => c.status === 'IN_TRANSIT')
      .reduce((sum, c) => sum + c.jacketsQty, 0);

    return {
      ...shelter,
      inboundInTransitQty,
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
      totalItems: b.totalItems,
      status: b.status,
      splitDropQty: b.splitDropQty || 0,
      reroutedTo: b.reroutedTo || null,
      deliveredAt: b.deliveredAt || null,
    }));

  const calculatedInbound = inboundClaims
    .filter((c) => c.status === 'IN_TRANSIT')
    .reduce((sum, c) => sum + c.jacketsQty, 0);

  return {
    ...shelter,
    area: 'AWS Live Shelter · ap-southeast-2',
    blanketsNeeded: shelter.blanketsNeeded ?? 15,
    currentStock:
      typeof shelter.currentStock === 'number'
        ? { jackets: shelter.currentStock, blankets: 0 }
        : shelter.currentStock || { jackets: 0, blankets: 0 },
    inboundInTransitQty: shelter.inboundQty ?? calculatedInbound,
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

export async function updateShelterNeeds(shelterId, { jacketsNeeded, blanketsNeeded, urgencyLevel }) {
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
        blanketsNeeded: blanketsNeeded ?? current.blanketsNeeded,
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
        `${current.name}: ${jacketsNeeded} jackets needed · Urgency set to ${urgencyLabel}.`
      );
    }

    return {
      shelterId,
      jacketsNeeded,
      blanketsNeeded: blanketsNeeded ?? current.blanketsNeeded,
      urgencyLevel,
      splitDropTriggered,
      surplusQty,
      rerouteSuggestion,
    };
  }

  return apiRequest(`/shelters/${encodeURIComponent(shelterId)}/needs`, {
    method: 'PATCH',
    body: JSON.stringify({ jacketsNeeded, urgencyLevel }),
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
    return Object.values(mockState.shelters).map((s) => ({
      ...s,
      deficit: s.jacketsNeeded,
      inboundQty: mockState.bundles
        .filter((b) => b.shelterId === s.shelterId && b.status === 'IN_TRANSIT')
        .reduce((sum, b) => sum + extractJacketsQty(b), 0),
      currentStockQty:
        typeof s.currentStock === 'number'
          ? s.currentStock
          : s.currentStock?.jackets ?? 0,
    }));
  }

  const data = await apiRequest('/shelters', { method: 'GET' });
  const rawShelters = Array.isArray(data) ? data : data.shelters || data.value || [];
  return rawShelters
    .filter((s) => s.shelterId !== 's-1')
    .map((s) => ({
      ...s,
      deficit: s.deficit ?? s.jacketsNeeded ?? 0,
      inboundQty: s.inboundQty ?? 0,
      currentStockQty:
        typeof s.currentStock === 'number'
          ? s.currentStock
          : s.currentStock?.jackets ?? 0,
    }))
    .sort((a, b) => (b.urgencyLevel || 0) - (a.urgencyLevel || 0) || (b.deficit || 0) - (a.deficit || 0));
}

export async function claimBundle(bundleId, { volunteerId, volunteerName, shelterId }) {
  if (IS_MOCK_MODE) {
    const idx = mockState.bundles.findIndex((b) => b.bundleId === bundleId);
    if (idx === -1) {
      throw new Error('Bundle not found.');
    }
    const target = mockState.bundles[idx];
    if (target.status !== 'AVAILABLE') {
      const conflictErr = new Error(
        `Bundle ${bundleId} was already claimed (${target.status}). Conditional Write prevented a double-booking.`
      );
      conflictErr.status = 409;
      throw conflictErr;
    }

    const shelter = mockState.shelters[shelterId];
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
      shelterName: shelter?.name || shelterId,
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
    body: JSON.stringify({ volunteerId, volunteerName, shelterId }),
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
