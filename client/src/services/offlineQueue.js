const QUEUE_STORAGE_KEY = 'blanket_run_offline_queue_v1';

let simulatedOffline = false;
const listeners = new Set();

function notifyListeners() {
  const snapshot = getConnectivitySnapshot();
  listeners.forEach((fn) => fn(snapshot));
}

export function generateClientRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `req-${crypto.randomUUID()}`;
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getQueuedRequests() {
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQueuedRequests(queue) {
  try {
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore localStorage quota errors.
  }
}

export function isSimulatedOffline() {
  return simulatedOffline;
}

export function isEffectivelyOffline() {
  const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return browserOffline || simulatedOffline;
}

export function getConnectivitySnapshot() {
  const queue = getQueuedRequests();
  const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  return {
    browserOnline,
    simulatedOffline,
    isOffline: isEffectivelyOffline(),
    queuedCount: queue.length,
    queue,
  };
}

export function setSimulatedOffline(nextValue) {
  simulatedOffline = Boolean(nextValue);
  notifyListeners();
}

export function enqueueBundleRequest(payload) {
  const queue = getQueuedRequests();
  const clientRequestId = payload.clientRequestId || generateClientRequestId();
  const entry = {
    clientRequestId,
    endpoint: 'POST /bundles',
    payload: { ...payload, clientRequestId },
    queuedAt: new Date().toISOString(),
  };
  queue.push(entry);
  saveQueuedRequests(queue);
  notifyListeners();
  return {
    entry,
    queuedCount: queue.length,
  };
}

export async function flushOfflineQueue(executor) {
  if (isEffectivelyOffline()) {
    return { flushed: [], remaining: getQueuedRequests().length };
  }

  const queue = getQueuedRequests();
  if (queue.length === 0) {
    return { flushed: [], remaining: 0 };
  }

  const flushed = [];
  const remaining = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    if (isEffectivelyOffline()) {
      remaining.push(...queue.slice(i));
      break;
    }
    try {
      const result = await executor(item.payload, item);
      flushed.push({ item, result });
    } catch {
      // Stop FIFO flush on network failure to preserve ordering.
      remaining.push(...queue.slice(i));
      break;
    }
  }

  saveQueuedRequests(remaining);
  notifyListeners();

  return {
    flushed,
    remaining: remaining.length,
  };
}

export function clearOfflineQueue() {
  saveQueuedRequests([]);
  notifyListeners();
}

export function subscribeConnectivity(listener) {
  listeners.add(listener);

  const handleOnline = () => notifyListeners();
  const handleOffline = () => notifyListeners();

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  listener(getConnectivitySnapshot());

  return () => {
    listeners.delete(listener);
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
