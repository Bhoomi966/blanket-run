import { useRef, useState } from 'react'
import { Bot, Send, Sparkles, X } from 'lucide-react'
import { getSplitDropAlerts } from '../services/volunteerService'
import {
  askVolunteerAssistant,
  isAssistantConfigured,
} from '../services/assistantService'

const QUICK_PROMPTS = [
  'Recommend a bundle',
  'Track my delivery',
  'How do I verify pickup?',
  'Explain a Split-Drop alert',
]

function makeMessage(role, text) {
  return { id: `${Date.now()}-${Math.random()}`, role, text }
}

function getLocalAnswer(message, context) {
  const question = message.toLowerCase()

  if (/\b(split.?drop|rerout|alert)\b/.test(question)) {
    const alerts = context.alerts?.alerts || context.alerts?.events || []
    if (alerts.length > 0) {
      const latest = alerts[0]
      const reason = latest.rerouteSuggestion?.reason
        || latest.rerouteSuggestion?.message
        || latest.label
        || 'The shelter need changed while a delivery was in transit.'
      const destination = latest.rerouteSuggestion?.name
        || latest.rerouteSuggestion?.shelterName
      return `${reason}${destination ? ` The suggested receiving shelter is ${destination}.` : ''} Check the alert details with your hub before changing your route.`
    }

    return context.alertsUnavailable
      ? 'I could not load Split-Drop alerts just now. Refresh the dashboard and try again. A Split-Drop alert is generated when a shelter need changes while donations are in transit; check its details for the suggested shelter before changing your route.'
      : 'A Split-Drop alert is generated when a shelter need changes while donations are in transit. I do not have a current alert to explain yet; check the Alerts view or ask me again after refreshing.'
  }

  if (/\b(recommend|which bundle|choose a bundle|find a bundle|bike|bicycle|car)\b/.test(question)) {
    const requestedVehicle = /\b(bike|bicycle)\b/.test(question)
      ? 'Bike'
      : /\bcar\b/.test(question)
        ? 'Car'
        : context.vehicle
    const capacity = requestedVehicle === 'Bike' ? 6 : requestedVehicle === 'Car' ? 15 : null
    const candidate = context.bundles.find(bundle =>
      (!requestedVehicle || requestedVehicle === 'All' || bundle.vehicle === requestedVehicle)
      && (!capacity || Number(bundle.items) <= capacity)
    )

    if (!candidate) {
      return `I couldn't find an available bundle matching ${requestedVehicle && requestedVehicle !== 'All' ? `your ${requestedVehicle.toLowerCase()} filter` : 'the current filters'}. Try changing your vehicle filter or refreshing inventory.`
    }

    const shelter = context.shelters.find(item => item.shelterId === context.selectedShelter)
    const shelterNote = shelter
      ? ` Your selected destination, ${shelter.name}, currently reports a deficit of ${shelter.deficit ?? shelter.jacketsNeeded ?? 0} jackets.`
      : ''
    const capacityNote = capacity
      ? ` It fits the ${capacity}-item ${requestedVehicle.toLowerCase()} capacity.`
      : ''

    return `A suitable available option is ${candidate.id} from ${candidate.hub} (${candidate.items} items: ${candidate.type}).${capacityNote}${shelterNote} Distance data isn't available in the dashboard, so this isn't a closest-route recommendation. Review the bundle card and claim it there if it works for you.`
  }

  if (/\b(claim id|claim reference|reference id)\b/.test(question)) {
    return context.claimId
      ? `Your current Claim ID is ${context.claimId}. It is the reference that identifies this delivery when you need support.`
      : 'A Claim ID is the unique reference created when a bundle is successfully reserved. You can find it in the Active Delivery card after claiming a bundle.'
  }

  if (/\b(claim|reserve)\b/.test(question)) {
    return 'To claim a bundle, choose a destination shelter and select Claim Bundle on an available bundle card. The dashboard will request your location and reserve the bundle if it is still available. I can help you choose, but I cannot claim it for you.'
  }

  if (/\b(pick.?up|verify|pin)\b/.test(question)) {
    if (/\b(drop.?off|shelter)\b/.test(question)) {
      return 'At the receiving shelter, enter the four-digit PIN confirmed by shelter staff in Step 2: Verify Drop-off. The delivery moves to DELIVERED only after the backend verifies it. I can explain the steps, but I cannot verify a PIN.'
    }
    return 'At the hub, confirm the pickup PIN with hub staff, enter it in Step 1: Verify Pickup, and select Verify Pickup. The backend checks the PIN and moves your delivery to IN_TRANSIT. Never share your PIN in this chat.'
  }

  if (/\b(status|delivery|countdown|reservation|expires?)\b/.test(question)) {
    if (!context.delivery) {
      return 'You do not have an active delivery in this dashboard yet. Claim an available bundle to start one.'
    }
    const countdown = context.delivery.status === 'CLAIMED'
      ? ` The reservation countdown shows ${context.delivery.remainingTime}; complete pickup before it expires.`
      : ''
    return `Your delivery ${context.delivery.bundleId} is ${context.delivery.status}.${countdown} ${context.delivery.status === 'CLAIMED' ? 'Next, verify pickup at the hub.' : context.delivery.status === 'IN_TRANSIT' ? 'Next, verify drop-off with the receiving shelter.' : 'The delivery is complete.'}`
  }

  return 'I can help with choosing a bundle, claiming steps, Claim IDs, pickup and drop-off verification, Split-Drop alerts, and your current delivery status. What would you like to know?'
}

export default function VolunteerAssistant({
  bundles,
  vehicle,
  shelters,
  selectedShelter,
  claimedBundle,
  claimInfo,
  deliveryStatus,
  remainingTime,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [messages, setMessages] = useState([
    makeMessage(
      'assistant',
      "Hi! I'm your Blanket Run volunteer assistant. I can help you choose a bundle, understand delivery steps, and check your current delivery. I won't claim bundles or verify PINs."
    ),
  ])
  const [error, setError] = useState('')
  const messageEndRef = useRef(null)

  async function sendMessage(text = input) {
    const content = text.trim()
    if (!content || isSending) return

    const userMessage = makeMessage('user', content)
    const priorMessages = messages
      .slice(1)
      .filter(message => message.role !== 'system')
      .slice(-8)
      .map(({ role, text: messageText }) => ({ role, text: messageText }))

    setMessages(current => [...current, userMessage])
    setInput('')
    setError('')
    setIsSending(true)

    let alerts = null
    let alertsUnavailable = false
    if (/\b(split.?drop|rerout|alert)\b/i.test(content)) {
      try {
        alerts = await getSplitDropAlerts()
      } catch {
        alertsUnavailable = true
      }
    }

    const shelter = shelters.find(item => item.shelterId === selectedShelter)
    const context = {
      vehicle,
      bundles: bundles.map(({ id, hub, items: count, type, vehicle: bundleVehicle }) => ({
        id,
        hub,
        items: count,
        type,
        vehicle: bundleVehicle,
      })),
      shelters: shelters.map(({ shelterId, name, deficit, jacketsNeeded, urgencyLevel }) => ({
        shelterId,
        name,
        deficit,
        jacketsNeeded,
        urgencyLevel,
      })),
      selectedShelter,
      selectedShelterName: shelter?.name,
      delivery: claimedBundle && claimInfo
        ? {
          bundleId: claimedBundle.id,
          status: deliveryStatus,
          remainingTime: deliveryStatus === 'CLAIMED' ? remainingTime : undefined,
          claimId: claimInfo.claimId,
        }
        : null,
      alerts,
      alertsUnavailable,
    }

    try {
      const answer = isAssistantConfigured()
        ? await askVolunteerAssistant({
          message: content,
          history: priorMessages,
          context,
        })
        : getLocalAnswer(content, {
          ...context,
          claimId: context.delivery?.claimId,
        })
      setMessages(current => [...current, makeMessage('assistant', answer)])
    } catch (requestError) {
      setError(requestError.message || 'Unable to reach the assistant. Please try again.')
    } finally {
      setIsSending(false)
      requestAnimationFrame(() => messageEndRef.current?.scrollIntoView({ behavior: 'smooth' }))
    }
  }

  return (
    <>
      {isOpen && (
        <section
          aria-label="Blanket Run volunteer assistant"
          className="fixed bottom-24 right-4 z-50 flex h-[min(620px,calc(100vh-8rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0c1424] shadow-2xl shadow-black/50 sm:bottom-24 sm:right-6"
        >
          <header className="flex items-center justify-between border-b border-slate-700 bg-[#101a2c] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300">
                <Bot size={21} aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-bold text-white">Blanket Run Assistant</h2>
                <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {isAssistantConfigured() ? 'AI assistant online' : 'Volunteer help'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close assistant"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X size={19} aria-hidden="true" />
            </button>
          </header>

          <div
            className="flex-1 space-y-4 overflow-y-auto p-4"
            role="log"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map(message => (
              <div
                key={message.id}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <p
                  className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-3 text-sm leading-6 ${
                    message.role === 'user'
                      ? 'rounded-br-sm bg-cyan-400 text-slate-950'
                      : 'rounded-bl-sm border border-slate-700 bg-slate-900 text-slate-200'
                  }`}
                >
                  {message.text}
                </p>
              </div>
            ))}
            {isSending && (
              <p className="text-sm text-slate-400" role="status">Thinking...</p>
            )}
            {error && (
              <p className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-300" role="alert">
                {error}
              </p>
            )}
            <div ref={messageEndRef} />
          </div>

          {messages.length === 1 && (
            <div className="flex flex-wrap gap-2 px-4 pb-3">
              {QUICK_PROMPTS.map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  disabled={isSending}
                  className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          <form
            className="flex items-center gap-2 border-t border-slate-700 p-3"
            onSubmit={event => {
              event.preventDefault()
              sendMessage()
            }}
          >
            <label className="sr-only" htmlFor="volunteer-assistant-input">Ask the assistant</label>
            <input
              id="volunteer-assistant-input"
              value={input}
              onChange={event => setInput(event.target.value)}
              maxLength={1000}
              placeholder="Ask about your delivery..."
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-400"
              disabled={isSending}
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={isSending || !input.trim()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-400 text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
          <p className="px-4 pb-3 text-center text-[11px] text-slate-500">
            Guidance only. Claims and PIN verification stay in your dashboard.
          </p>
        </section>
      )}

      <button
        type="button"
        onClick={() => setIsOpen(current => !current)}
        aria-label={isOpen ? 'Close volunteer assistant' : 'Open volunteer assistant'}
        aria-expanded={isOpen}
        className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-cyan-400 px-5 py-3.5 font-bold text-slate-950 shadow-lg shadow-cyan-950/40 transition hover:-translate-y-0.5 hover:bg-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-200 focus:ring-offset-2 focus:ring-offset-slate-950 sm:bottom-6 sm:right-6"
      >
        {isOpen ? <X size={19} aria-hidden="true" /> : <Sparkles size={19} aria-hidden="true" />}
        <span>{isOpen ? 'Close' : 'Ask Assistant'}</span>
      </button>
    </>
  )
}
