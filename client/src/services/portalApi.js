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
    const err = new Error(data.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = data.error || 'API_ERROR';
    throw err;
  }
  return data;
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
    hubId: payload.hubId || 'hub-01',
    items: payload.items || [],
    totalItems: payload.totalItems || 0,
    vehicleSize: payload.vehicleSize || 'Bike Bundle',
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
    hubId: payload.hubId || 'hub-01',
    items: payload.items,
    totalItems: payload.totalItems,
    vehicleSize: payload.vehicleSize,
    status: 'AVAILABLE',
    clientRequestId: payload.clientRequestId || generateClientRequestId(),
  };

  if (isEffectivelyOffline()) {
    const { entry, queuedCount } = enqueueBundleRequest(enrichedPayload);
    if (IS_MOCK_MODE) {
      appendOpsEvent(
        'QUEUED_OFFLINE',
        `Bundle Queued Offline (#${queuedCount})`,
        `${enrichedPayload.vehicleSize} (${enrichedPayload.totalItems} items) saved to localStorage with idempotency key ${entry.clientRequestId.slice(0, 14)}…`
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
    return { queued: false, bundle };
  } catch (err) {
    // Queue automatically on network outage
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

export async function listHubBundles(hubId = 'hub-01') {
  if (IS_MOCK_MODE) {
    return {
      hub: mockState.hubs[hubId] || mockState.hubs['hub-01'],
      bundles: mockState.bundles.filter((b) => b.hubId === hubId),
    };
  }

  const bundles = await apiRequest(`/hubs/${encodeURIComponent(hubId)}/bundles`, {
    method: 'GET',
  });
  return {
    hub: {
      hubId,
      name: 'Community Drop-Off Hub',
      area: 'Live AWS Hub',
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

// TBD: confirm with Member 1 — exact GET /shelters/{shelterId} endpoint & embedded inboundClaims shape
export async function getShelterState(shelterId = 'shelter-01') {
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
      .map((b) => {
        const jacketItem = b.items?.find((it) => it.type === 'Thermal Jacket');
        const jacketsQty = b.jacketsQty ?? (jacketItem ? jacketItem.qty : b.totalItems);
        return {
          claimId: b.claimId,
          bundleId: b.bundleId,
          volunteerName: b.volunteerName || 'Volunteer',
          vehicleSize: b.vehicleSize,
          jacketsQty,
          totalItems: b.totalItems,
          status: b.status,
          splitDropQty: b.splitDropQty || 0,
          reroutedTo: b.reroutedTo || null,
          demoPinHint: b.demoPinHint,
          deliveredAt: b.deliveredAt || null,
        };
      });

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

  return apiRequest(`/shelters/${encodeURIComponent(shelterId)}`, {
    method: 'GET',
  });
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
    const inboundInTransitQty = inboundBundles.reduce((sum, b) => {
      const jacketItem = b.items?.find((it) => it.type === 'Thermal Jacket');
      return sum + (b.jacketsQty ?? (jacketItem ? jacketItem.qty : b.totalItems));
    }, 0);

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
    body: JSON.stringify({ jacketsNeeded, blanketsNeeded, urgencyLevel }),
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

// TBD: confirm with Member 1 — live endpoint for Ops Pulse feed.
// Uses 5-second polling with unmount cleanup in live mode; swap for AWS AppSync Subscriptions later.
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
      const events = await apiRequest('/ops/events?limit=30', { method: 'GET' });
      if (active && Array.isArray(events)) {
        onEvents(events);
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
    return () => {};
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
