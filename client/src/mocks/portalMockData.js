const STORAGE_KEY = 'blanket_run_mock_state_v1';

export function formatTimeHHMMSS(date = new Date()) {
  return date.toTimeString().slice(0, 8);
}

export function createInitialMockState() {
  const now = Date.now();
  const twentyEightMinutesFromNow = new Date(now + 28 * 60 * 1000).toISOString();

  return {
    hubs: {
      'hub-01': {
        hubId: 'hub-01',
        name: 'Connaught Place Community Drop-Off Hub',
        area: 'Central Delhi · Sector B',
        ambientTempC: 6,
      },
    },
    bundles: [
      {
        bundleId: 'bundle-101',
        hubId: 'hub-01',
        items: [
          { type: 'Heavy Blanket', qty: 4 },
          { type: 'Woolens', qty: 2 },
        ],
        totalItems: 6,
        vehicleSize: 'Bike Bundle',
        status: 'AVAILABLE',
        createdAt: new Date(now - 14 * 60 * 1000).toISOString(),
      },
      {
        bundleId: 'bundle-102',
        hubId: 'hub-01',
        claimId: 'claim-201',
        items: [
          { type: 'Thermal Jacket', qty: 8 },
          { type: 'Heavy Blanket', qty: 4 },
          { type: 'Kids Winterwear', qty: 3 },
        ],
        totalItems: 15,
        vehicleSize: 'Car Trunk',
        status: 'CLAIMED',
        reservedUntil: twentyEightMinutesFromNow,
        ttlDurationMs: 30 * 60 * 1000,
        volunteerName: 'Aarav M.',
        shelterId: 'shelter-02',
        shelterName: 'Yamuna Pushta Night Shelter #2',
        pickupPin: '4821',
        dropoffPin: '4821',
        demoPinHint: '4821',
        createdAt: new Date(now - 9 * 60 * 1000).toISOString(),
      },
      {
        bundleId: 'bundle-103',
        hubId: 'hub-01',
        claimId: 'claim-202',
        items: [{ type: 'Thermal Jacket', qty: 30 }],
        totalItems: 30,
        jacketsQty: 30,
        vehicleSize: 'Car Trunk',
        status: 'IN_TRANSIT',
        volunteerName: 'Priya S.',
        shelterId: 'shelter-01',
        shelterName: 'Kashmere Gate Rain Basera #4',
        pickupPin: '4821',
        dropoffPin: '4821',
        demoPinHint: '4821',
        splitDropQty: 0,
        reroutedTo: null,
        createdAt: new Date(now - 22 * 60 * 1000).toISOString(),
      },
    ],
    shelters: {
      'shelter-01': {
        shelterId: 'shelter-01',
        name: 'Kashmere Gate Rain Basera #4',
        area: 'North Delhi · Near ISBT',
        jacketsNeeded: 30,
        blanketsNeeded: 15,
        currentStock: {
          jackets: 4,
          blankets: 12,
        },
        urgencyLevel: 2,
        fallbackShelterId: 'shelter-02',
      },
      'shelter-02': {
        shelterId: 'shelter-02',
        name: 'Yamuna Pushta Night Shelter #2',
        area: 'East Riverfront · 1.8 km away',
        jacketsNeeded: 25,
        blanketsNeeded: 20,
        currentStock: {
          jackets: 0,
          blankets: 3,
        },
        urgencyLevel: 3,
        distanceKm: 1.8,
      },
    },
    opsEvents: [
      {
        id: 'evt-seed-3',
        timestamp: formatTimeHHMMSS(new Date(now - 2 * 60 * 1000)),
        type: 'LOCKED (TTL)',
        title: 'Car Trunk Bundle Soft-Locked',
        detail: 'Aarav M. claimed bundle-102 (15 items) · 30m DynamoDB TTL active.',
      },
      {
        id: 'evt-seed-2',
        timestamp: formatTimeHHMMSS(new Date(now - 8 * 60 * 1000)),
        type: 'IN_TRANSIT (PIN)',
        title: 'Pickup PIN Verified (claim-202)',
        detail: 'Priya S. departed hub-01 with 30 Thermal Jackets -> Kashmere Gate Rain Basera #4.',
      },
      {
        id: 'evt-seed-1',
        timestamp: formatTimeHHMMSS(new Date(now - 14 * 60 * 1000)),
        type: 'AVAILABLE',
        title: 'Bike Bundle Logged at hub-01',
        detail: 'bundle-101 (6 items: 4 Heavy Blankets, 2 Woolens) published for pickup.',
      },
    ],
  };
}

export function loadMockState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialMockState();
      saveMockState(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.bundles || !parsed.shelters) {
      const seeded = createInitialMockState();
      saveMockState(seeded);
      return seeded;
    }
    return parsed;
  } catch {
    return createInitialMockState();
  }
}

export function saveMockState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts.
  }
}

export function resetMockState() {
  const seeded = createInitialMockState();
  saveMockState(seeded);
  return seeded;
}
