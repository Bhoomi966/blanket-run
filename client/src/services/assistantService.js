const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
const ASSISTANT_URL = import.meta.env.VITE_AI_ASSISTANT_URL
  || (API_BASE_URL ? `${API_BASE_URL.replace(/\/$/, '')}/assistant` : '')

export function isAssistantConfigured() {
  return Boolean(ASSISTANT_URL)
}

export async function askVolunteerAssistant({ message, history, context }) {
  if (!ASSISTANT_URL) {
    throw new Error('The AI assistant endpoint is not configured.')
  }

  const response = await fetch(ASSISTANT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history, context }),
  })

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(data?.error || `Assistant request failed (${response.status}).`)
  }

  if (typeof data?.answer !== 'string' || !data.answer.trim()) {
    throw new Error('The assistant returned an invalid response.')
  }

  return data.answer.trim()
}
