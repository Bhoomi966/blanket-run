# Blanket Run

A real-time winter relief logistics platform connecting **Donors**, **Hub Coordinators**, **Night Shelter Staff**, and **Volunteer Drivers** on a serverless **AWS** backend.

Blanket Run eliminates double-bookings, mismatched deliveries, and wasted winter runs by enforcing strict category-level demand matching, conflict-free TTL claims, atomic 4-digit PIN handoffs, and live **Split-Drop** rerouting.

---

## Key Features

- **4-Category Winter Clothing Requirements** — Track and adjust exact needs for **Thermal Jacket**, **Heavy Blanket**, **Kids Winterwear**, and **Woolens** across Shelter Staff, Hub Coordinator, and Volunteer portals.
- **Strict Item-Type Matching & Capped Inbound Supply** — Volunteers can only claim bundles whose item types and quantities fit a shelter's remaining open demand (e.g., if a shelter requests `5` Thermal Jackets, inbound supply caps at `≤ 5` Thermal Jackets and unrelated items are blocked or routed to a fallback hub).
- **Cold-Hands Tap-to-Bundle Pad** — Glove-friendly quantity steppers on Donor and Hub portals that auto-size loads into **Bike Bundle** (max 6 items) or **Car Trunk** (max 15 items).
- **Conflict-Free TTL Claims** — DynamoDB Conditional Writes prevent double-booking when multiple volunteers claim the same bundle simultaneously, backed by a **30-minute TTL soft-lock** that auto-releases abandoned claims.
- **Live Split-Drop Rerouting** — If a shelter lowers its need while a delivery is already in transit, DynamoDB Streams detects the surplus and suggests rerouting extra items to the nearest high-urgency shelter.
- **Atomic 4-Digit PIN Handoffs** — Both pickup and drop-off transitions (`CLAIMED → IN_TRANSIT → DELIVERED`) require PIN verification and are recorded in the live **Ops Pulse** feed.
- **Offline FIFO Queue** — Hubs and donors can keep logging bundles offline; requests queue locally with idempotent `clientRequestId` keys and sync automatically when connectivity returns.
- **Multilingual UI** — Instant language switching across **English (`EN`)**, **Hindi (`हि`)**, and **Bengali (`बा`)**.

---

## Role Portals

| Portal | Route | Capabilities |
| :--- | :--- | :--- |
| **Landing** | `/` | Clean entry screen with **Log In / Sign Up** and role overview cards (no role tabs or logout shown until authenticated in a portal). |
| **Auth** | `/auth` | Login and signup for **Donor**, **Shelter Staff**, **Volunteer Driver**, and **Hub Coordinator**. |
| **Shelter Staff** | `/shelter` | Set 4-category winter clothing needs & urgency level, view live Demand vs. Inbound Supply with strict `≤ required` caps, review the Delivery Pickup Rule, preview Split-Drop impact, and verify drop-off PINs. |
| **Hub Coordinator** | `/hub` | Inspect live per-shelter clothing requirements, pack bundles with the Cold-Hands Stepper (with offline queue support), monitor active TTL locks, and verify pickup / inbound donor drop-off PINs. |
| **Donor** | `/donor` | Log doorstep winter clothing donations with optional GPS pickup location, track pickup status, and verify volunteer pickup PINs. |
| **Volunteer Driver** | `/volunteer` | Browse available bundles by station and vehicle type, check live vehicle capacity, claim only strictly matching bundles with GPS-sorted routes, view live Split-Drop alerts, and track delivered runs. |

---

## Tech Stack

- **Frontend:** React 19, Vite 8, React Router 7, Tailwind CSS 4, Lucide Icons, Oxlint
- **Backend:** AWS API Gateway, AWS Lambda (Node.js ESM `.mjs`), Amazon DynamoDB (Conditional Writes, Transactions, TTL, Streams)

---

## Project Structure

```text
blanket-run-main/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── components/         # RoleSwitcherBar, ProtectedRoute, WinterAtmosphere, portal widgets
│   │   ├── context/            # AuthContext, LanguageContext
│   │   ├── i18n/               # EN / HI / BN translations
│   │   ├── mocks/              # localStorage-backed mock state
│   │   ├── pages/              # Auth, Donor, Hub, Shelter, Volunteer portals
│   │   ├── services/           # portalApi, authApi, offlineQueue
│   │   └── utils/              # Haversine distance & ETA helpers
│   ├── .env.example
│   └── package.json
├── backend/
│   └── functions/              # AWS Lambda handlers (.mjs)
│       ├── claimBundle/
│       ├── createBundle/
│       ├── getAlerts/
│       ├── listBundles/
│       ├── listHubBundles/
│       ├── listShelters/
│       ├── shelterNeedStream/
│       ├── updateShelterNeed/
│       ├── verifyDropoffPin/
│       └── verifyPickupPin/
└── docs/
    └── API.md                  # REST API contract & payload examples
```

---

## Getting Started

### Prerequisites
- Node.js 18+ and npm

### 1. Install dependencies

```bash
cd client
npm install
```

### 2. Configure environment

Copy `client/.env.example` to `client/.env`:

- **Mock mode (no AWS required):**
  ```env
  VITE_USE_MOCKS=true
  VITE_API_BASE_URL=
  ```
- **Live AWS mode:**
  ```env
  VITE_USE_MOCKS=false
  VITE_API_BASE_URL=https://<api-id>.execute-api.<region>.amazonaws.com
  ```

### 3. Run locally

```bash
npm run dev
```

Open `http://localhost:5173/`.

### Available Scripts (`client/`)

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev server with HMR |
| `npm run build` | Build production bundle into `client/dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run Oxlint checks |

---

## AWS Backend Functions

All Lambda handlers live in `backend/functions/`. See [docs/API.md](docs/API.md) for the full REST API contract.

| Function | Route / Trigger | Purpose |
| :--- | :--- | :--- |
| `createBundle` | `POST /bundles` | Create a new bundle (idempotent via `clientRequestId`). |
| `listBundles` | `GET /bundles` | List all bundles (optional `?status=` filter). |
| `listHubBundles` | `GET /hubs/{hubId}/bundles` | List bundles belonging to a specific hub or donor. |
| `claimBundle` | `POST /bundles/{bundleId}/claim` | Atomically claim a bundle with vehicle capacity checks, 30m TTL soft-lock, and strict `ITEM_MISMATCH` (`409`) enforcement against shelter open needs. |
| `verifyPickupPin` | `POST /claims/{claimId}/verify-pickup` | Verify 4-digit pickup PIN (`CLAIMED → IN_TRANSIT`). |
| `verifyDropoffPin` | `POST /claims/{claimId}/verify-dropoff` | Verify 4-digit drop-off PIN (`IN_TRANSIT → DELIVERED`). |
| `listShelters` | `GET /shelters` | Return shelters with all 4 category needs, `inboundByCategory`, and `openNeedsByCategory`. |
| `updateShelterNeed` | `PATCH /shelters/{shelterId}/needs` | Save `jacketsNeeded`, `blanketsNeeded`, `kidsWinterwearNeeded`, `woolensNeeded`, and `urgencyLevel`, returning Split-Drop reroute details when applicable. |
| `shelterNeedStream` | DynamoDB Streams (`Shelters`) | Detect demand drops below inbound supply and emit `SPLIT-DROP` alerts. |
| `getAlerts` | `GET /alerts` | Fetch recent operational and `SPLIT-DROP` events for Ops Pulse. |

### Deployment Notes
- Ensure the **`claimBundle`** Lambda execution role has **`dynamodb:Scan`** permission on the **`Shelters`** table (and set `SHELTERS_TABLE` if your table uses a custom name).
- Ensure each API Gateway route points to its matching Lambda function (for example, `GET /bundles` → `listBundles` and `GET /shelters` → `listShelters`).
- DynamoDB is schemaless: `blanketsNeeded`, `kidsWinterwearNeeded`, and `woolensNeeded` are persisted automatically when shelters broadcast needs and default to `0` for older rows.
