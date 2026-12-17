
import { useMemo, useState } from 'react'

const initialBundles = [
  {
    id: 'BND-101',
    hub: 'Kolkata Central Hub',
    location: 'Park Street, Kolkata',
    items: 5,
    type: 'Blankets',
    vehicle: 'Bike',
    priority: 'High',
    distance: '2.1 km',
  },
  {
    id: 'BND-102',
    hub: 'Salt Lake Donation Hub',
    location: 'Sector V, Kolkata',
    items: 15,
    type: 'Winter Jackets',
    vehicle: 'Car',
    priority: 'Urgent',
    distance: '4.5 km',
  },
  {
    id: 'BND-103',
    hub: 'Howrah Collection Centre',
    location: 'Howrah Maidan',
    items: 6,
    type: 'Blankets',
    vehicle: 'Bike',
    priority: 'Medium',
    distance: '3.2 km',
  },
  {
    id: 'BND-104',
    hub: 'New Town Donation Hub',
    location: 'Action Area I, Kolkata',
    items: 12,
    type: 'Winter Clothing',
    vehicle: 'Car',
    priority: 'High',
    distance: '6.8 km',
  },
]

export default function VolunteerPage() {
  const [vehicle, setVehicle] = useState('All')
  const [bundles, setBundles] = useState(initialBundles)
  const [claimed, setClaimed] = useState(null)
  const [activeTab, setActiveTab] = useState('Available')

  const filteredBundles = useMemo(() => {
    return bundles.filter(bundle => {
      const matchesVehicle =
        vehicle === 'All' || bundle.vehicle === vehicle

      const matchesStatus =
        activeTab === 'Available'
          ? bundle.id !== claimed
          : bundle.id === claimed

      return matchesVehicle && matchesStatus
    })
  }, [bundles, vehicle, activeTab, claimed])

  const handleClaim = (bundle) => {
    if (claimed) return

    setClaimed(bundle.id)
    setActiveTab('My Delivery')
  }

  const activeBundle = bundles.find(
    bundle => bundle.id === claimed
  )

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
          <button className="w-full rounded-xl bg-cyan-400/10 px-4 py-3 text-left font-semibold text-cyan-300">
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
              value={bundles.length - (claimed ? 1 : 0)}
              icon="▣"
              color="text-cyan-300"
            />

            <StatCard
              label="My Active Delivery"
              value={claimed ? 1 : 0}
              icon="↗"
              color="text-emerald-300"
            />

            <StatCard
              label="Vehicle Capacity"
              value={vehicle === 'Bike' ? '6 Items' : vehicle === 'Car' ? '15 Items' : 'Flexible'}
              icon="◈"
              color="text-purple-300"
            />

          </section>

          {/* Active Delivery */}
          {activeBundle && (
            <section className="rounded-2xl border border-emerald-400/30 bg-emerald-400/5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
                    Active delivery
                  </p>
                  <h3 className="mt-2 text-xl font-bold">
                    {activeBundle.id}
                  </h3>
                </div>
                <span className="rounded-full bg-emerald-400/10 px-3 py-2 text-xs font-bold text-emerald-300">
                  CLAIMED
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

              <p className="mt-5 text-sm text-amber-300">
                Pickup PIN and reservation countdown will be connected in the next development stage.
              </p>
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

            {/* Bundle Cards */}
            <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-2">
              {filteredBundles.map(bundle => (
                <BundleCard
                  key={bundle.id}
                  bundle={bundle}
                  onClaim={handleClaim}
                />
              ))}
            </div>

            {filteredBundles.length === 0 && (
              <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center">
                <p className="text-3xl">📦</p>
                <h3 className="mt-3 font-bold">
                  No bundles found
                </h3>
                <p className="mt-2 text-sm text-slate-400">
                  Try another vehicle filter or check available bundles later.
                </p>
              </div>
            )}

          </section>

          {/* Footer */}
          <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-500">
            BLANKET RUN • Powered by AWS • Delivering warmth, one bundle at a time.
          </footer>

        </div>
      </main>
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

function BundleCard({ bundle, onClaim }) {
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

        <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${priorityColor[bundle.priority]}`}>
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
        className="w-full rounded-xl bg-cyan-400 py-3 font-bold text-slate-950 transition hover:bg-cyan-300"
      >
        Claim Bundle →
      </button>

    </article>
  )
}