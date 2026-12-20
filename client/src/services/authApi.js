const RAW_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';
const BASE_URL = RAW_BASE_URL.replace(/\/+$/, '');

// Local demo mode for testing until backend auth Lambdas are deployed.
// Change to false once /auth/signup and /auth/login exist on AWS.
const USE_MOCK_AUTH = false;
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
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

function saveMockUsers(users) {
  localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(users));
}

function toPublicUser(record) {
  const { password: _password, ...safeUser } = record;
  return safeUser;
}

function delay(ms = 250) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function loginRequest({ email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedRole = normalizeRole(role);

  if (USE_MOCK_AUTH) {
    await delay();
    const users = readMockUsers();
    const found = users.find((u) => u.email === normalizedEmail);

    if (!found) {
      throw new Error('No account found with this email. Please sign up first.');
    }
    if (found.password !== password) {
      throw new Error('Incorrect password. Please try again.');
    }
    if (found.role !== normalizedRole) {
      throw new Error(
        `This email is registered as "${found.role}". Please select "${found.role}" to log in.`
      );
    }

    return {
      token: `demo-token-${found.id}`,
      user: toPublicUser(found),
    };
  }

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
}

export async function signupRequest(payload) {
  const normalizedEmail = payload.email.trim().toLowerCase();
  const normalizedRole = normalizeRole(payload.role);

  if (USE_MOCK_AUTH) {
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
    };

    users.push(newUser);
    saveMockUsers(users);

    return {
      token: `demo-token-${newUser.id}`,
      user: toPublicUser(newUser),
    };
  }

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
}
export function getAuthHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}
