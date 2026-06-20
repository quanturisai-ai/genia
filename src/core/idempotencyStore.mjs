/**
 * Evita execução duplicada de tools mutadoras na mesma sessão.
 */
import { createHash } from 'crypto';

const executed = new Map();
const TTL_MS = Number(process.env.IDEMPOTENCY_TTL_MS || 10 * 60 * 1000);

function sessionKey(cookie) {
  return createHash('sha256').update(String(cookie || '')).digest('hex').slice(0, 16);
}

export function buildIdempotencyKey(toolName, args, fields = []) {
  const slice = {};
  for (const f of fields) {
    if (args[f] !== undefined) slice[f] = args[f];
  }
  const raw = `${toolName}:${JSON.stringify(slice)}`;
  return createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

/**
 * @returns {{ duplicate: boolean, prior?: object }}
 */
export function checkIdempotency(cookie, key) {
  const sk = sessionKey(cookie);
  const map = executed.get(sk) || new Map();
  const entry = map.get(key);
  if (entry && Date.now() - entry.at < TTL_MS) {
    return { duplicate: true, prior: entry.result };
  }
  return { duplicate: false };
}

/** Remove replay de tools mutadoras da sessão (ex.: nova conversa). */
export function clearIdempotencyForSession(cookie) {
  executed.delete(sessionKey(cookie));
}

export function recordIdempotency(cookie, key, result) {
  const sk = sessionKey(cookie);
  let map = executed.get(sk);
  if (!map) {
    map = new Map();
    executed.set(sk, map);
  }
  map.set(key, { at: Date.now(), result });
}
