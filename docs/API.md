# Blanket Run — Shared REST API Contract (Members 1–4)

This document defines the HTTP/JSON contract between the React frontend (`client/`), Member 1's AWS API Gateway + Lambda + DynamoDB backend (`backend/`), Member 2's Volunteer flows, and Member 4's Amplify/Cognito deployment.

## Environment Switching

Configure in `client/.env.local` (see `client/.env.example`):

```env
VITE_USE_MOCKS=true
VITE_API_BASE_URL=
```

- When `VITE_USE_MOCKS=true` **or** `VITE_API_BASE_URL` is blank, `client/src/services/portalApi.js` runs against the reactive `localStorage`-backed mock store (`client/src/mocks/portalMockData.js`).
- When `VITE_USE_MOCKS=false` **and** `VITE_API_BASE_URL` is set (e.g., `https://<api-id>.execute-api.ap-south-1.amazonaws.com/prod`), `portalApi.js` calls the live AWS REST endpoints below.

---

## Core Endpoints

### 1. Create Bundle (Hub Coordinator)
`POST /bundles`

Supports idempotent offline retries via `clientRequestId` (DynamoDB Conditional Write on `clientRequestId` or `bundleId`).

**Request Body**
```json
{
  "hubId": "hub-01",
  "items": [
    { "type": "Thermal Jacket", "qty": 15 }
  ],
  "totalItems": 15,
  "vehicleSize": "Car Trunk",
  "status": "AVAILABLE",
  "clientRequestId": "req-1734431200000-a1b2c3"
}
```

**Response (`201 Created`)**
```json
{
  "bundleId": "bundle-104",
  "hubId": "hub-01",
  "items": [
    { "type": "Thermal Jacket", "qty": 15 }
  ],
  "totalItems": 15,
  "vehicleSize": "Car Trunk",
  "status": "AVAILABLE",
  "clientRequestId": "req-1734431200000-a1b2c3",
  "createdAt": "2026-12-17T15:30:00.000Z"
}
```

---

### 2. List Hub Bundles (Hub Coordinator)
`GET /hubs/{hubId}/bundles`

Returns all bundles for a hub, including active TTL soft-locks (`reservedUntil` as ISO-8601 timestamp or epoch ms) and claim metadata.

**Response (`200 OK`)**
```json
[
  {
    "bundleId": "bundle-102",
    "hubId": "hub-01",
    "claimId": "claim-201",
    "items": [
      { "type": "Thermal Jacket", "qty": 8 },
      { "type": "Heavy Blanket", "qty": 4 },
      { "type": "Kids Winterwear", "qty": 3 }
    ],
    "totalItems": 15,
    "vehicleSize": "Car Trunk",
    "status": "CLAIMED",
    "reservedUntil": "2026-12-17T16:15:00.000Z",
    "volunteerName": "Aarav M.",
    "shelterId": "shelter-02",
    "shelterName": "Yamuna Pushta Night Shelter #2",
    "demoPinHint": "4821"
  }
]
```

> **Note:** `demoPinHint` is omitted in production AWS responses and only populated in mock mode (`VITE_USE_MOCKS=true`).

---

### 3. Verify Pickup Handoff PIN (Hub Coordinator)
`POST /claims/{claimId}/verify-pickup`

Verifies the volunteer's 4-digit pickup PIN and transitions the claim/bundle from `CLAIMED` to `IN_TRANSIT` (clearing the TTL soft-lock).

**Request Body**
```json
{
  "pin": "4821"
}
```

**Response (`200 OK`)**
```json
{
  "claimId": "claim-201",
  "bundleId": "bundle-102",
  "status": "IN_TRANSIT",
  "updatedAt": "2026-12-17T15:48:10.000Z"
}
```

**Error Responses**
- `400 Bad Request`: `{ "error": "INVALID_PIN", "message": "Incorrect 4-digit pickup PIN." }`
- `409 Conflict`: `{ "error": "INVALID_STATE", "message": "Claim is no longer in CLAIMED state." }`
- `410 Gone`: `{ "error": "TTL_EXPIRED", "message": "Soft-lock expired; bundle was auto-released." }`

---

### 4. Update Shelter Need & Split-Drop Trigger (Shelter Staff)
`PATCH /shelters/{shelterId}/needs`

Updates a shelter's needed counts and urgency level (`1` = Standard, `2` = Cold Snap Tonight, `3` = Critical — Zero Stock). When `jacketsNeeded` drops below active `inboundInTransitQty`, DynamoDB Streams evaluates nearby deficit shelters and triggers a **Split-Drop** reroute.

**Request Body**
```json
{
  "jacketsNeeded": 10,
  "blanketsNeeded": 15,
  "urgencyLevel": 2
}
```

**Response (`200 OK`)**
```json
{
  "shelterId": "shelter-01",
  "jacketsNeeded": 10,
  "blanketsNeeded": 15,
  "urgencyLevel": 2,
  "splitDropTriggered": true,
  "surplusQty": 20,
  "rerouteSuggestion": {
    "shelterId": "shelter-02",
    "name": "Yamuna Pushta Night Shelter #2",
    "deficitQty": 25,
    "urgencyLevel": 3,
    "distanceKm": 1.8
  }
}
```

---

### 5. Verify Drop-Off Handoff PIN (Shelter Staff)
`POST /claims/{claimId}/verify-dropoff`

Verifies the volunteer's 4-digit drop-off PIN and transitions the claim from `IN_TRANSIT` to `DELIVERED`.

**Request Body**
```json
{
  "pin": "4821"
}
```

**Response (`200 OK`)**
```json
{
  "claimId": "claim-202",
  "status": "DELIVERED",
  "deliveredAt": "2026-12-17T15:52:40.000Z"
}
```

---

## Endpoints Pending Confirmation (`TBD: confirm with Member 1`)

### A. Get Shelter State (`getShelterState(shelterId)`)
`GET /shelters/{shelterId}` — *TBD: confirm exact path and embedded `inboundClaims` / `fallbackShelter` fields with Member 1.*

Expected shape used by `ShelterPortalPage.jsx`:
```json
{
  "shelterId": "shelter-01",
  "name": "Kashmere Gate Rain Basera #4",
  "area": "North Delhi",
  "jacketsNeeded": 30,
  "blanketsNeeded": 15,
  "currentStock": { "jackets": 4, "blankets": 12 },
  "inboundInTransitQty": 30,
  "urgencyLevel": 2,
  "inboundClaims": [
    {
      "claimId": "claim-202",
      "bundleId": "bundle-103",
      "volunteerName": "Priya S.",
      "vehicleSize": "Car Trunk",
      "jacketsQty": 30,
      "totalItems": 30,
      "status": "IN_TRANSIT",
      "splitDropQty": 0,
      "reroutedTo": null,
      "demoPinHint": "4821"
    }
  ],
  "fallbackShelter": {
    "shelterId": "shelter-02",
    "name": "Yamuna Pushta Night Shelter #2",
    "deficitQty": 25,
    "urgencyLevel": 3,
    "distanceKm": 1.8
  }
}
```

### B. Live Ops Pulse Feed (`subscribeOpsEvents()`)
`GET /ops/events?limit=30` — *TBD: confirm with Member 1.*
- In live mode (`VITE_USE_MOCKS=false`), `portalApi.js` uses a 5-second polling interval with cleanup on unmount.
- Can be swapped seamlessly for **AWS AppSync Subscriptions** (or API Gateway WebSockets) without changing any UI components.

Event item shape:
```json
{
  "id": "evt-101",
  "timestamp": "21:04:12",
  "type": "SPLIT-DROP",
  "title": "Split-Drop Reroute Triggered",
  "detail": "20 surplus jackets from shelter-01 rerouted to Yamuna Pushta Night Shelter #2 (shelter-02)."
}
```
