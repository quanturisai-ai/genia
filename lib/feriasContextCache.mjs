/**
 * Cache em memória do último resultado de buildFeriasContext por sessão (cookie).
 * Usado para acelerar obter_contexto_ferias no agente após GET /llm/v1/ferias/contexto.
 */
import { createHash } from 'crypto';

const TTL_MS = Number(process.env.FERIAS_CONTEXT_CACHE_TTL_MS || 10 * 60 * 1000);

/** @type {Map<string, { at: number, payload: object }>} */
const store = new Map();

export function cacheKeyFromCookie(cookie) {
  const raw = String(cookie || '');
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function getCachedFeriasContext(cookie) {
  const k = cacheKeyFromCookie(cookie);
  const e = store.get(k);
  if (!e) return null;
  if (Date.now() - e.at > TTL_MS) {
    store.delete(k);
    return null;
  }
  return e.payload;
}

export function setCachedFeriasContext(cookie, payload) {
  const k = cacheKeyFromCookie(cookie);
  try {
    store.set(k, {
      at: Date.now(),
      payload: JSON.parse(JSON.stringify(payload)),
    });
  } catch {
    store.set(k, { at: Date.now(), payload });
  }
}

/** Remove o cache (ex.: após exclusão de planejamento na plataforma). */
export function deleteCachedFeriasContext(cookie) {
  store.delete(cacheKeyFromCookie(cookie));
}
