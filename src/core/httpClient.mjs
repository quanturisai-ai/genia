/**
 * Retries com backoff para chamadas idempotentes (GET) e erros de transporte.
 */

const DEFAULT_RETRIES = Number(process.env.HTTP_RETRY_COUNT || 2);
const DEFAULT_BASE_MS = Number(process.env.HTTP_RETRY_BASE_MS || 400);

function isRetryableTransportError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('socket') ||
    msg.includes('network')
  );
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * @param {() => Promise<T>} fn
 * @param {{ retries?: number, method?: string }} opts
 * @returns {Promise<T>}
 */
export async function withRetry(fn, opts = {}) {
  const retries = opts.retries ?? DEFAULT_RETRIES;
  const method = (opts.method || 'GET').toUpperCase();
  const allowRetry = method === 'GET' || method === 'HEAD';
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (!allowRetry || !isRetryableTransportError(e) || attempt >= retries) {
        throw e;
      }
      await sleep(DEFAULT_BASE_MS * Math.pow(2, attempt));
    }
  }
  throw lastErr;
}

/** Circuit breaker leve por host. */
const circuits = new Map();

export function checkCircuit(host) {
  const c = circuits.get(host);
  if (!c) return true;
  if (Date.now() < c.openUntil) return false;
  return true;
}

export function recordCircuitFailure(host) {
  const fails = (circuits.get(host)?.fails || 0) + 1;
  if (fails >= 5) {
    circuits.set(host, { fails, openUntil: Date.now() + 30_000 });
  } else {
    circuits.set(host, { fails, openUntil: 0 });
  }
}

export function recordCircuitSuccess(host) {
  circuits.delete(host);
}
