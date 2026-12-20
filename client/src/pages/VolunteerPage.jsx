
import { useEffect, useMemo, useState } from 'react'
import {
  getHubBundles,
  getShelters,
  claimBundle,
  verifyPickup,
  verifyDropoff,
} from '../services/volunteerService'
import VolunteerAssistant from '../components/VolunteerAssistant'

// Convert AWS bundle data into the format used by the dashboard
function formatBundle(bundle) {
  const vehicle = bundle.vehicleSize === 'BIKE' ? 'Bike' : 'Car'

  return {
    id: bundle.bundleId,
    hub: bundle.hubName,
    location: bundle.hubName,
    items: bundle.totalItems,
    type: bundle.items?.map(item => item.type).join(', ') || 'Donations',
    vehicle,
    vehicleSize: bundle.vehicleSize,
    priority: 'Medium',
    distance: '—',
    status: bundle.status,
  }
}

function getBrowserLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        })
      },
      () => reject(
        new Error('Please allow location access to claim a bundle.')
      ),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  })
}

function formatCountdown(reservedUntil, now) {
  if (!reservedUntil) return '--:--'

  const remaining = Math.max(
    0,
    new Date(reservedUntil).getTime() - now
  )

  const minutes = Math.floor(remaining / 60000)
  const seconds = Math.floor((remaining % 60000) / 1000)

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export default function VolunteerPage() {
  const [vehicle, setVehicle] = useState('All')
  const [bundles, setBundles] = useState([])
  const [shelters, setShelters] = useState([])
  const [selectedShelter, setSelectedShelter] = useState('')
  const [claimedBundle, setClaimedBundle] = useState(null)
  const [claimInfo, setClaimInfo] = useState(null)
  const [isRestoring, setIsRestoring] = useState(true)
  const [activeTab, setActiveTab] = useState('Available')

  const [loading, setLoading] = useState(true)
  const [claiming, setClaiming] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())

  const [pickupPin, setPickupPin] = useState('')
const [dropoffPin, setDropoffPin] = useState('')
const [deliveryStatus, setDeliveryStatus] = useState('CLAIMED')
const [verifying, setVerifying] = useState(false)

  // Load AWS inventory and shelters
  async function loadDashboard() {
    setLoading(true)
    setError('')

    try {
      const [bundleData, shelterData] = await Promise.all([
        getHubBundles('hub-1'),
        getShelters(),
      ])

      setBundles(
        (Array.isArray(bundleData) ? bundleData : [])
          .filter(bundle => bundle.status === 'AVAILABLE')
          .map(formatBundle)
      )

      const shelterList = shelterData.shelters || []
      const usableShelters = shelterList.filter(
        shelter => shelter.shelterId !== 's-1'
      )

      setShelters(usableShelters)

      if (usableShelters.length > 0) {
        setSelectedShelter(current =>
          current || usableShelters[0].shelterId
        )
      }
    } catch (err) {
      setError(err.message || 'Unable to load AWS data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
  const savedDelivery = sessionStorage.getItem('volunteerActiveDelivery')

  if (savedDelivery) {
    try {
      const parsed = JSON.parse(savedDelivery)

      setClaimedBundle(parsed.claimedBundle)
      setClaimInfo(parsed.claimInfo)
      setDeliveryStatus(parsed.deliveryStatus)
      setActiveTab('My Delivery')
    } catch (error) {
      console.error('Unable to restore delivery:', error)
      sessionStorage.removeItem('volunteerActiveDelivery')
    }
  }

  setIsRestoring(false)
  loadDashboard()
}, [])

  // Update reservation countdown every second
  useEffect(() => {
    if (!claimInfo?.reservedUntil) return

    const interval = setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => clearInterval(interval)
  }, [claimInfo])

  const filteredBundles = useMemo(() => {
    return bundles.filter(bundle =>
      vehicle === 'All' || bundle.vehicle === vehicle
    )
  }, [bundles, vehicle])

  // Claim a real AWS bundle
  const handleClaim = async bundle => {
    if (claiming || claimInfo) return

    if (!selectedShelter) {
      setError('Please select a destination shelter first.')
      return
    }

    setClaiming(true)
    setError('')

    try {
      const location = await getBrowserLocation()

      const result = await claimBundle(bundle.id, {
        volunteerId: 'rahul-1',
        volunteerName: 'Rahul',
        shelterId: selectedShelter,
        vehicleSize: bundle.vehicleSize,
        lat: location.lat,
        lng: location.lng,
      })

      setClaimedBundle(bundle)
      setClaimInfo(result)
      setDeliveryStatus(result.status)
      sessionStorage.setItem(
  'volunteerActiveDelivery',
  JSON.stringify({
    claimedBundle: bundle,
    claimInfo: result,
    deliveryStatus: result.status,
  })
)

      // Remove the successfully claimed bundle from available inventory
      setBundles(current =>
        current.filter(item => item.id !== bundle.id)
      )

      setActiveTab('My Delivery')
      setNow(Date.now())
    } catch (err) {
      if (err.status === 409) {
        setError(
          'This bundle has already been claimed by another volunteer. Refreshing inventory...'
        )
        await loadDashboard()
      } else {
        setError(err.message || 'Unable to claim this bundle.')
      }
    } finally {
      setClaiming(false)
    }
  }

  async function handleVerifyPickup() {
  if (!claimInfo?.claimId || !pickupPin.trim()) {
    setError('Please enter the pickup PIN.')
    return
  }

  setVerifying(true)
  setError('')

  try {
    const result = await verifyPickup(
      claimInfo.claimId,
      pickupPin.trim()
    )

    setDeliveryStatus(result.status)
setPickupPin('')

const savedDelivery = JSON.parse(
  sessionStorage.getItem('volunteerActiveDelivery') || '{}'
)

sessionStorage.setItem(
  'volunteerActiveDelivery',
  JSON.stringify({
    ...savedDelivery,
    deliveryStatus: result.status,
  })
)
  } catch (err) {
    setError(
      err.status === 400
        ? 'Incorrect PIN. Please try again.'
        : err.status === 409
          ? 'Pickup verification failed. The claim may have expired or be in the wrong state.'
          : err.message || 'Pickup verification failed.'
    )
  } finally {
    setVerifying(false)
  }
}

async function handleVerifyDropoff() {
  if (!claimInfo?.claimId || !dropoffPin.trim()) {
    setError('Please enter the drop-off PIN.')
    return
  }

  setVerifying(true)
  setError('')

  try {
    const result = await verifyDropoff(
      claimInfo.claimId,
      dropoffPin.trim()
    )

    setDeliveryStatus(result.status)
setDropoffPin('')

const savedDelivery = JSON.parse(
  sessionStorage.getItem('volunteerActiveDelivery') || '{}'
)

sessionStorage.setItem(
  'volunteerActiveDelivery',
  JSON.stringify({
    ...savedDelivery,
    deliveryStatus: result.status,
  })
)
  } catch (err) {
    setError(
      err.status === 400
        ? 'Incorrect PIN. Please try again.'
        : err.status === 409
          ? 'Drop-off verification failed. Check the claim status.'
          : err.message || 'Drop-off verification failed.'
    )
  } finally {
    setVerifying(false)
  }
}

  const activeBundle = claimedBundle

  const remainingTime = claimInfo
    ? formatCountdown(claimInfo.reservedUntil, now)
    : '--:--'

  const reservationExpired =
    claimInfo &&
    new Date(claimInfo.reservedUntil).getTime() <= now

  return (
    <div className="min-h-screen bg-[#080d19] text-slate-100">

      {/* Sidebar */}
      <aside className="fixed left-0 top-0 z-20 hidden h-screen w-64 border-r border-slate-800 bg-[#0c1424] p-6 lg:flex lg:flex-col">

        <div className="mb-12 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-400 text-xl font-black text-slate-950">
            B
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-wide">BLANKET RUN</h1>
            <p className="text-xs text-slate-400">Winter Relief Network</p>
          </div>
        </div>

        <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-slate-500">
          Workspace
        </p>

        <nav className="space-y-2">
          <button
            onClick={() => setActiveTab('Available')}
            className="w-full rounded-xl px-4 py-3 text-left font-semibold text-cyan-300 hover:bg-cyan-400/10"
          >
            ◈ Volunteer Dashboard
          </button>

          <button
            onClick={() => setActiveTab('Available')}
            className="w-full rounded-xl px-4 py-3 text-left text-slate-400 hover:bg-slate-800"
          >
            ▣ Available Bundles
          </button>

          <button
            onClick={() => setActiveTab('My Delivery')}
            className="w-full rounded-xl px-4 py-3 text-left text-slate-400 hover:bg-slate-800"
          >
            ↗ My Deliveries
          </button>
        </nav>

        <div className="mt-auto rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-4">
          <p className="font-semibold text-cyan-300">Winter Mission</p>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Every delivery brings warmth to someone who needs it.
          </p>
          <p className="mt-4 text-xs text-slate-500">
            BLANKET RUN • 2026
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-h-screen lg:ml-64">

        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-5 py-5 md:px-9">
          <div>
            <p className="text-sm text-slate-400">
              Volunteer Workspace / Dashboard
            </p>
            <h2 className="mt-1 text-2xl font-bold">
              Good evening, Rahul 👋
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-300">
              ● Available for delivery
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-400 font-bold text-slate-950">
              R
            </div>
          </div>
        </header>

        <div className="space-y-8 p-5 md:p-9">

          {/* Welcome Banner */}
          <section className="relative overflow-hidden rounded-3xl border border-cyan-400/20 bg-gradient-to-r from-[#102d43] via-[#123348] to-[#102039] p-7 md:p-10">
            <div className="relative z-10 max-w-xl">
              <p className="text-sm font-semibold uppercase tracking-widest text-cyan-300">
                Make a difference today
              </p>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight md:text-4xl">
                Deliver warmth.<br />
                Change lives.
              </h2>
              <p className="mt-4 max-w-md text-sm leading-6 text-slate-300">
                Find nearby donation bundles, claim a delivery
                and help families stay warm this winter.
              </p>
              <button
                onClick={() => {
                  setActiveTab('Available')
                  document.getElementById('bundles')?.scrollIntoView({
                    behavior: 'smooth',
                  })
                }}
                className="mt-6 rounded-xl bg-cyan-400 px-6 py-3 font-bold text-slate-950 transition hover:bg-cyan-300"
              >
                Explore Bundles →
              </button>
            </div>
            <div className="absolute -right-8 -top-12 hidden text-[190px] opacity-10 md:block">
              ❄
            </div>
          </section>

          {/* Statistics */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard
              label="Available Bundles"
              value={bundles.length}
              icon="▣"
              color="text-cyan-300"
            />
            <StatCard
              label="My Active Delivery"
              value={claimedBundle ? 1 : 0}
              icon="↗"
              color="text-emerald-300"
            />
            <StatCard
              label="Vehicle Capacity"
              value={
                vehicle === 'Bike'
                  ? '6 Items'
                  : vehicle === 'Car'
                    ? '15 Items'
                    : 'Flexible'
              }
              icon="◈"
              color="text-purple-300"
            />
          </section>

          {/* Error Message */}
          {error && (
            <div className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-300">
              {error}
            </div>
          )}

          
{/* Active Delivery */}
{!isRestoring && activeBundle && claimInfo && (
  <section className="rounded-2xl border border-emerald-400/30 bg-emerald-400/5 p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
          Active Delivery
        </p>
        <h3 className="mt-2 text-xl font-bold">
          {activeBundle.id}
        </h3>
      </div>

      <span className="rounded-full bg-emerald-400/10 px-3 py-2 text-xs font-bold text-emerald-300">
        {deliveryStatus}
      </span>
    </div>

    <div className="mt-5 grid gap-4 sm:grid-cols-3">
      <div>
        <p className="text-xs text-slate-500">Pickup Hub</p>
        <p className="mt-1 font-semibold">{activeBundle.hub}</p>
      </div>
      <div>
        <p className="text-xs text-slate-500">Items</p>
        <p className="mt-1 font-semibold">{activeBundle.items}</p>
      </div>
      <div>
        <p className="text-xs text-slate-500">Vehicle</p>
        <p className="mt-1 font-semibold">{activeBundle.vehicle}</p>
      </div>
    </div>

{/* Claim ID */}
<div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/20 bg-slate-950/50 p-4">
  <div>
    <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
      Claim Reference ID
    </p>
    <p className="mt-2 font-bold text-cyan-300">
      {claimInfo.claimId}
    </p>
  </div>

  <button
    onClick={() =>
      navigator.clipboard.writeText(claimInfo.claimId)
    }
    className="rounded-lg border border-cyan-400/30 px-4 py-2 text-sm font-semibold text-cyan-300 hover:bg-cyan-400/10"
  >
    Copy ID
  </button>
</div>


    {/* PIN Display */}
    <div className="mt-6 rounded-xl border border-cyan-400/20 bg-slate-950/50 p-5">
      <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">
        Your Verification PIN
      </p>
      <p className="mt-2 text-4xl font-black tracking-[0.3em] text-white">
        {claimInfo.pin}
      </p>
      <p className="mt-2 text-xs text-slate-400">
        Use the same PIN for pickup and drop-off verification.
      </p>
    </div>

    {/* Reservation Countdown */}
    {deliveryStatus === 'CLAIMED' && (
      <div className="mt-4 rounded-xl border border-amber-400/20 bg-slate-950/50 p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">
          Reservation Countdown
        </p>
        <p className="mt-2 text-3xl font-black tabular-nums">
          {remainingTime}
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Complete pickup before the reservation expires.
        </p>
      </div>
    )}

    {/* Pickup Verification */}
    {deliveryStatus === 'CLAIMED' && (
      <div className="mt-6 rounded-xl border border-slate-700 bg-slate-950/50 p-5">
        <h4 className="font-bold text-white">Step 1: Verify Pickup</h4>
        <p className="mt-2 text-sm text-slate-400">
          Enter the PIN confirmed by the hub to verify collection.
        </p>

        <input
          type="text"
          inputMode="numeric"
          maxLength={4}
          value={pickupPin}
          onChange={e =>
            setPickupPin(e.target.value.replace(/\D/g, '').slice(0, 4))
          }
          placeholder="Enter 4-digit PIN"
          className="mt-4 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-white outline-none focus:border-cyan-400"
        />

        <button
          onClick={handleVerifyPickup}
          disabled={verifying || pickupPin.length !== 4}
          className="mt-4 w-full rounded-xl bg-cyan-400 py-3 font-bold text-slate-950 disabled:opacity-50"
        >
          {verifying ? 'Verifying...' : 'Verify Pickup →'}
        </button>
      </div>
    )}

    {/* Drop-off Verification */}
    {deliveryStatus === 'IN_TRANSIT' && (
      <div className="mt-6 rounded-xl border border-purple-400/30 bg-purple-400/5 p-5">
        <h4 className="font-bold text-purple-300">
          Step 2: Verify Drop-off
        </h4>
        <p className="mt-2 text-sm text-slate-400">
          Enter the same PIN confirmed by the receiving shelter.
        </p>

        <input
          type="text"
          inputMode="numeric"
          maxLength={4}
          value={dropoffPin}
          onChange={e =>
            setDropoffPin(e.target.value.replace(/\D/g, '').slice(0, 4))
          }
          placeholder="Enter 4-digit PIN"
          className="mt-4 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-white outline-none focus:border-purple-400"
        />

        <button
          onClick={handleVerifyDropoff}
          disabled={verifying || dropoffPin.length !== 4}
          className="mt-4 w-full rounded-xl bg-purple-400 py-3 font-bold text-slate-950 disabled:opacity-50"
        >
          {verifying ? 'Verifying...' : 'Verify Drop-off →'}
        </button>
      </div>
    )}

    {/* Delivery Completed */}
    {deliveryStatus === 'DELIVERED' && (
      <div className="mt-6 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-5 text-center">
        <p className="text-4xl">🎉</p>
        <h4 className="mt-3 text-xl font-bold text-emerald-300">
          Delivery Successfully Completed!
        </h4>
        <p className="mt-2 text-sm text-slate-300">
          Your donation bundle has been delivered and verified.
        </p>
      </div>
    )}
  </section>
)}

          {/* Bundle Section */}
          <section id="bundles">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">
                  Mission Control
                </p>
                <h2 className="mt-2 text-2xl font-bold">
                  Donation Bundles
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Find and claim a bundle that fits your vehicle.
                </p>
              </div>

              <button
                onClick={loadDashboard}
                disabled={loading}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:border-cyan-400 disabled:opacity-50"
              >
                {loading ? 'Refreshing...' : '↻ Refresh'}
              </button>
            </div>

            {/* Tabs */}
            <div className="mt-6 flex gap-2 border-b border-slate-800">
              {['Available', 'My Delivery'].map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                    activeTab === tab
                      ? 'border-cyan-400 text-cyan-300'
                      : 'border-transparent text-slate-500 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* Vehicle Filter */}
            {activeTab === 'Available' && (
              <>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">Select your vehicle</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Filter bundles according to your capacity.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    {['All', 'Bike', 'Car'].map(option => (
                      <button
                        key={option}
                        onClick={() => setVehicle(option)}
                        className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                          vehicle === option
                            ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400'
                        }`}
                      >
                        {option === 'Bike' ? '🏍 ' : option === 'Car' ? '🚗 ' : ''}
                        {option}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Destination Shelter */}
                <div className="mt-6 max-w-md">
                  <label className="mb-2 block text-sm font-semibold">
                    Select destination shelter
                  </label>
                  <select
                    value={selectedShelter}
                    onChange={event => setSelectedShelter(event.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#101a2c] px-4 py-3 text-sm text-white outline-none focus:border-cyan-400"
                  >
                    {shelters.map(shelter => (
                      <option
                        key={shelter.shelterId}
                        value={shelter.shelterId}
                      >
                        {shelter.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Bundle Cards */}
                {loading ? (
                  <p className="mt-8 text-center text-slate-400">
                    Loading live AWS bundles...
                  </p>
                ) : (
                  <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-2">
                    {filteredBundles.map(bundle => (
                      <BundleCard
                        key={bundle.id}
                        bundle={bundle}
                        onClaim={handleClaim}
                        claiming={claiming}
                        disabled={Boolean(claimInfo) || !selectedShelter}
                      />
                    ))}
                  </div>
                )}

                {!loading && filteredBundles.length === 0 && (
                  <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center">
                    <p className="text-3xl">📦</p>
                    <h3 className="mt-3 font-bold">
                      No bundles found
                    </h3>
                    <p className="mt-2 text-sm text-slate-400">
                      Try another vehicle filter or refresh the inventory.
                    </p>
                  </div>
                )}
              </>
            )}

            {!isRestoring && activeTab === 'My Delivery' && !activeBundle && (
              <p className="mt-8 text-center text-slate-400">
                You have not claimed a delivery yet.
              </p>
            )}
          </section>

          {/* Footer */}
          <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-500">
            BLANKET RUN • Powered by AWS • Delivering warmth, one bundle at a time.
          </footer>
        </div>
      </main>
      <VolunteerAssistant
        bundles={bundles}
        vehicle={vehicle}
        shelters={shelters}
        selectedShelter={selectedShelter}
        claimedBundle={claimedBundle}
        claimInfo={claimInfo}
        deliveryStatus={deliveryStatus}
        remainingTime={remainingTime}
      />
    </div>
  )
}

function StatCard({ label, value, icon, color }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-[#101a2c] p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">{label}</p>
        <span className={`text-2xl ${color}`}>{icon}</span>
      </div>
      <h3 className="mt-4 text-3xl font-extrabold">{value}</h3>
    </div>
  )
}

function BundleCard({ bundle, onClaim, claiming, disabled }) {
  const priorityColor = {
    Urgent: 'text-rose-300 bg-rose-400/10',
    High: 'text-amber-300 bg-amber-400/10',
    Medium: 'text-cyan-300 bg-cyan-400/10',
  }

  return (
    <article className="rounded-2xl border border-slate-800 bg-[#101a2c] p-5 transition hover:-translate-y-1 hover:border-cyan-400/50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wider text-slate-500">
            {bundle.id}
          </p>
          <h3 className="mt-2 text-lg font-bold">
            {bundle.hub}
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            {bundle.location}
          </p>
        </div>

        <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${priorityColor[bundle.priority] || priorityColor.Medium}`}>
          {bundle.priority}
        </span>
      </div>

      <div className="my-5 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-slate-900 p-3">
          <p className="text-xs text-slate-500">Donation</p>
          <p className="mt-1 font-semibold">{bundle.type}</p>
        </div>
        <div className="rounded-xl bg-slate-900 p-3">
          <p className="text-xs text-slate-500">Quantity</p>
          <p className="mt-1 font-semibold">{bundle.items} Items</p>
        </div>
        <div className="rounded-xl bg-slate-900 p-3">
          <p className="text-xs text-slate-500">Vehicle</p>
          <p className="mt-1 font-semibold">{bundle.vehicle}</p>
        </div>
        <div className="rounded-xl bg-slate-900 p-3">
          <p className="text-xs text-slate-500">Distance</p>
          <p className="mt-1 font-semibold">{bundle.distance}</p>
        </div>
      </div>

      <button
        onClick={() => onClaim(bundle)}
        disabled={disabled || claiming}
        className="w-full rounded-xl bg-cyan-400 py-3 font-bold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {claiming ? 'Claiming...' : 'Claim Bundle →'}
      </button>
    </article>
  )
}