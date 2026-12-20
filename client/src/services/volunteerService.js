
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL

async function apiRequest(endpoint, options = {}) {
  if (!API_BASE_URL) {
    throw new Error('API base URL is not configured. Check client/.env')
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  const text = await response.text()

  let data = null

  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }

  if (!response.ok) {
    const error = new Error(
      data?.error || data?.message || `Request failed: ${response.status}`
    )

    error.status = response.status
    error.data = data

    throw error
  }

  return data
}

// Fetch bundles for the volunteer dashboard
export async function getHubBundles(hubId = 'hub-1') {
  return apiRequest(`/hubs/${encodeURIComponent(hubId)}/bundles`)
}

// Fetch all available bundles
export async function getAvailableBundles() {
  return apiRequest('/bundles?status=AVAILABLE')
}

// Claim a bundle
export async function claimBundle(bundleId, {
  volunteerId,
  volunteerName,
  shelterId,
  vehicleSize,
  lat,
  lng,
}) {
  return apiRequest(
    `/bundles/${encodeURIComponent(bundleId)}/claim`,
    {
      method: 'POST',
      body: JSON.stringify({
        volunteerId,
        volunteerName,
        shelterId,
        vehicleSize,
        lat,
        lng,
      }),
    }
  )
}

// Verify pickup using the claim PIN
export async function verifyPickup(claimId, pin) {
  return apiRequest(
    `/claims/${encodeURIComponent(claimId)}/verify-pickup`,
    {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }
  )
}

// Verify delivery using the same PIN
export async function verifyDropoff(claimId, pin) {
  return apiRequest(
    `/claims/${encodeURIComponent(claimId)}/verify-dropoff`,
    {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }
  )
}

// Fetch available shelters
export async function getShelters() {
  return apiRequest('/shelters')
}

// Fetch Split-Drop alerts
export async function getSplitDropAlerts() {
  return apiRequest('/alerts?type=SPLIT-DROP&limit=50')
}
