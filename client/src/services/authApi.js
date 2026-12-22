const ENV = import.meta.env || {};
const RAW_BASE_URL = ENV.VITE_API_BASE_URL || '';
const BASE_URL = RAW_BASE_URL.trim().replace(/\/+$/, '');

// Enable mock auth when explicitly configured, or when running without a custom backend API URL.
export const USE_MOCK_AUTH =
  ENV.VITE_USE_MOCK_AUTH === 'true' ||
  ENV.VITE_USE_MOCKS !== 'false' ||
  BASE_URL.length === 0;

const MOCK_USERS_KEY = 'blanketrun_mock_users';

const AUTH_PATHS = {
  signup: '/auth/signup',
  login: '/auth/login',
};

export const ROLE_API_MAP = {
  shelter: 'shelter',
  volunteer: 'volunteer',
  hub: 'hub',
  donor: 'donor',
};

const DEFAULT_MOCK_USERS = [
  {
    id: 'demo-shelter-1',
    email: 'shelter@example.com',
    password: 'password123',
    name: 'Downtown Haven Shelter',
    role: 'shelter',
    phone: '+1 555-0192',
    shelterId: 'shelter-a',
    shelterName: 'Downtown Haven Shelter',
    shelterCapacity: 50,
    shelterAddress: '123 Main St, Metro City',
  },
  {
    id: 'demo-volunteer-1',
    email: 'volunteer@example.com',
    password: 'password123',
    name: 'Alex Rider',
    role: 'volunteer',
    phone: '+1 555-0143',
    vehicleType: 'bike',
    vehicleNumber: 'BK-902',
  },
  {
    id: 'demo-hub-1',
    email: 'hub@example.com',
    password: 'password123',
    name: 'Central Metro Hub',
    role: 'hub',
    phone: '+1 555-0177',
    hubId: 'hub-1',
    hubName: 'Central Metro Hub',
    hubLocation: 'Central Station',
    stationCode: 'HUB01',
  },
  {
    id: 'demo-donor-1',
    email: 'donor@example.com',
    password: 'password123',
    name: 'Sarah Jenkins',
    role: 'donor',
    phone: '+1 555-0188',
    hubId: 'donor-sarah-jenkins',
    hubName: 'Sarah Jenkins',
    hubLocation: 'North District',
  },
];

function normalizeRole(role) {
  const r = String(role || '').toLowerCase();
  if (r.includes('shelter')) return 'shelter';
  if (r.includes('hub')) return 'hub';
  if (r.includes('donor')) return 'donor';
  return 'volunteer';
}

function slugifyId(prefix, value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug ? `${prefix}-${slug}` : undefined;
}

function slugifyHubId(value) {
  return slugifyId('hub', value);
}

function readMockUsers() {
  try {
    const saved = localStorage.getItem(MOCK_USERS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    saveMockUsers(DEFAULT_MOCK_USERS);
    return DEFAULT_MOCK_USERS;
  } catch {
    return DEFAULT_MOCK_USERS;
  }
}

function saveMockUsers(users) {
  try {
    localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota error in privacy mode
  }
}

function toPublicUser(record) {
  const { password: _password, ...safeUser } = record;
  return safeUser;
}

function delay(ms = 250) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMissingAuthEndpointError(err) {
  if (!err) return false;
  if (err.status === 404) return true;
  const msg = String(err.message || '').toLowerCase();
  return msg.includes('404') || msg.includes('not found') || msg.includes('failed to fetch');
}

async function requestJson(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function doMockLogin({ email, password, role }) {
  await delay();
  const users = readMockUsers();
  let found = users.find((u) => u.email === email);

  if (!found) {
    // Automatically create a demo user profile on this device if not found in local browser storage
    const emailPrefix = email.split('@')[0] || 'user';
    found = {
      id: `demo-${Date.now()}`,
      email,
      password,
      name: emailPrefix,
      role,
      createdAt: new Date().toISOString(),
      ...(role === 'shelter'
        ? { shelterId: 'shelter-a', shelterName: 'Downtown Haven Shelter', shelterCapacity: 50, shelterAddress: '123 Main St' }
        : {}),
      ...(role === 'volunteer'
        ? { vehicleType: 'bike', vehicleNumber: 'BK-100' }
        : {}),
      ...(role === 'donor'
        ? { hubId: slugifyId('donor', emailPrefix), hubName: emailPrefix, sourceType: 'DONOR' }
        : {}),
      ...(role === 'hub'
        ? { hubId: 'hub-1', hubName: 'Central Metro Hub', hubLocation: 'Central Station' }
        : {}),
    };
    users.push(found);
    saveMockUsers(users);
  } else {
    if (found.password && found.password !== password) {
      throw new Error('Incorrect password. Please try again.');
    }
    if (found.role !== role) {
      found = { ...found, role };
      const index = users.findIndex((u) => u.email === email);
      if (index !== -1) {
        users[index] = found;
        saveMockUsers(users);
      }
    }
  }

  return {
    token: `demo-token-${found.id}`,
    user: toPublicUser(found),
  };
}

async function doMockSignup(payload, normalizedEmail, normalizedRole) {
  await delay();
  const users = readMockUsers();
  const exists = users.some((u) => u.email === normalizedEmail);
  if (exists) {
    throw new Error('An account with this email already exists. Please log in.');
  }

  const newUser = {
    ...payload,
    id: `demo-${Date.now()}`,
    email: normalizedEmail,
    role: normalizedRole,
    createdAt: new Date().toISOString(),
    ...(normalizedRole === 'volunteer'
      ? {
          vehicleType: payload.vehicleType || 'bike',
          vehicleNumber: payload.vehicleNumber ?? '',
        }
      : {}),
    ...(normalizedRole === 'shelter'
      ? {
          shelterId: payload.shelterId || (payload.shelterName ? slugifyId('shelter', payload.shelterName) : 'shelter-a'),
          shelterName: payload.shelterName || 'Shelter A',
          shelterCapacity: payload.shelterCapacity || 50,
          shelterAddress: payload.shelterAddress || '',
        }
      : {}),
    ...(normalizedRole === 'donor'
      ? (() => {
          const loc = String(payload.hubLocation || '').trim();
          const name = String(payload.hubName || payload.name || '').trim();
          const emailPrefix = normalizedEmail.split('@')[0] || 'donor';
          const resolvedHubId =
            payload.hubId ||
            slugifyId('donor', `${name || emailPrefix}-${loc || emailPrefix}`);
          return {
            hubId: resolvedHubId,
            hubName: name || loc || 'Donor',
            hubLocation: loc,
            sourceType: 'DONOR',
            ...(Number.isFinite(Number(payload.lat)) ? { lat: Number(payload.lat) } : {}),
            ...(Number.isFinite(Number(payload.lng)) ? { lng: Number(payload.lng) } : {}),
          };
        })()
      : {}),
    ...(normalizedRole === 'hub'
      ? (() => {
          const loc = String(payload.hubLocation || '').trim();
          const name = String(payload.hubName || '').trim();
          const resolvedHubId =
            payload.hubId || slugifyHubId(name || loc) || 'hub-1';
          return {
            hubId: resolvedHubId,
            hubName: name || loc || 'Central Hub',
            hubLocation: loc,
            stationCode: payload.stationCode || '',
          };
        })()
      : {}),
  };

  users.push(newUser);
  saveMockUsers(users);

  return {
    token: `demo-token-${newUser.id}`,
    user: toPublicUser(newUser),
  };
}

export async function loginRequest({ email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedRole = normalizeRole(role);

  if (USE_MOCK_AUTH) {
    return doMockLogin({ email: normalizedEmail, password, role: normalizedRole });
  }

  try {
    const data = await requestJson(AUTH_PATHS.login, {
      method: 'POST',
      body: JSON.stringify({
        email: normalizedEmail,
        password,
        role: ROLE_API_MAP[normalizedRole],
      }),
    });

    const rawUser = data.user || data.profile || data;
    const resolvedRole = normalizeRole(rawUser.role || role);
    return {
      token: data.token || data.accessToken || data.idToken || '',
      user: {
        ...rawUser,
        role: resolvedRole,
        ...(resolvedRole === 'donor' && !rawUser.hubId
          ? {
              hubId: slugifyId(
                'donor',
                `${rawUser.name || normalizedEmail.split('@')[0]}-${rawUser.hubLocation || ''}`
              ),
            }
          : {}),
      },
    };
  } catch (err) {
    if (isMissingAuthEndpointError(err)) {
      console.warn('Backend auth endpoint /auth/login not found (404). Falling back to local demo auth.');
      return doMockLogin({ email: normalizedEmail, password, role: normalizedRole });
    }
    throw err;
  }
}

export async function signupRequest(payload) {
  const normalizedEmail = payload.email.trim().toLowerCase();
  const normalizedRole = normalizeRole(payload.role);

  if (USE_MOCK_AUTH) {
    return doMockSignup(payload, normalizedEmail, normalizedRole);
  }

  try {
    const data = await requestJson(AUTH_PATHS.signup, {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        email: normalizedEmail,
        role: ROLE_API_MAP[normalizedRole],
      }),
    });

    const rawUser = data.user || data.profile || data;
    return {
      token: data.token || data.accessToken || data.idToken || '',
      user: {
        ...rawUser,
        role: normalizeRole(rawUser.role || payload.role),
        ...(normalizedRole === 'volunteer'
          ? {
              vehicleType: rawUser.vehicleType || payload.vehicleType || 'bike',
              vehicleNumber: rawUser.vehicleNumber ?? payload.vehicleNumber ?? '',
            }
          : {}),
        ...(normalizedRole === 'shelter'
          ? {
              shelterId: rawUser.shelterId ?? payload.shelterId ?? undefined,
              shelterName: rawUser.shelterName ?? payload.shelterName ?? '',
              shelterCapacity: rawUser.shelterCapacity ?? payload.shelterCapacity ?? undefined,
              shelterAddress: rawUser.shelterAddress ?? payload.shelterAddress ?? '',
            }
          : {}),
        ...(normalizedRole === 'donor'
          ? (() => {
              const loc = String(rawUser.hubLocation ?? payload.hubLocation ?? '').trim();
              const name = String(rawUser.hubName ?? payload.hubName ?? rawUser.name ?? payload.name ?? '').trim();
              const emailPrefix = normalizedEmail.split('@')[0] || 'donor';
              const resolvedHubId =
                rawUser.hubId ||
                payload.hubId ||
                slugifyId('donor', `${name || emailPrefix}-${loc || emailPrefix}`);
              return {
                hubId: resolvedHubId,
                hubName: name || loc || 'Donor',
                hubLocation: loc,
                sourceType: 'DONOR',
                ...(Number.isFinite(Number(rawUser.lat ?? payload.lat))
                  ? { lat: Number(rawUser.lat ?? payload.lat) }
                  : {}),
                ...(Number.isFinite(Number(rawUser.lng ?? payload.lng))
                  ? { lng: Number(rawUser.lng ?? payload.lng) }
                  : {}),
              };
            })()
          : {}),
        ...(normalizedRole === 'hub'
          ? (() => {
              const loc = String(rawUser.hubLocation ?? payload.hubLocation ?? '').trim();
              const name = String(rawUser.hubName ?? payload.hubName ?? '').trim();
              const resolvedHubId =
                (loc && !String(name || loc).toLowerCase().includes('city hall')
                  ? slugifyHubId(name || loc)
                  : '') ||
                rawUser.hubId ||
                payload.hubId ||
                slugifyHubId(name || loc);
              return {
                hubId: resolvedHubId,
                hubName: name || loc || '',
                hubLocation: loc,
              };
            })()
          : {}),
      },
    };
  } catch (err) {
    if (isMissingAuthEndpointError(err)) {
      console.warn('Backend auth endpoint /auth/signup not found (404). Falling back to local demo auth.');
      return doMockSignup(payload, normalizedEmail, normalizedRole);
    }
    throw err;
  }
}

export function getAuthHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}