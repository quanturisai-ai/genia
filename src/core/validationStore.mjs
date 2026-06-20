/**
 * Store em memória: validationId por sessão (cookie hash).
 */
import { createHash } from 'crypto';
import { toBbDate } from '../../lib/dateBr.mjs';

const store = new Map();
const TTL_MS = Number(process.env.VALIDATION_STORE_TTL_MS || 30 * 60 * 1000);

/** Campos de negócio que validar e registrar devem coincidir (sem validationId). */
export const VALIDATION_MATCH_FIELDS = [
  'codigoTipoEstadoFuncional',
  'dataInicioAusencia',
  'dataFimAusencia',
  'anoInicioAquisicao',
];

function sessionKey(cookie) {
  return createHash('sha256').update(String(cookie || '')).digest('hex').slice(0, 16);
}

/**
 * Hash estável só dos dados de planejamento — ignora validationId e campos extras.
 * Datas são normalizadas para dd/mm/aaaa (mesmo contrato dos payloads BB).
 * @param {object | null | undefined} input
 */
export function validationPayloadHash(input) {
  const slice = {};
  for (const f of VALIDATION_MATCH_FIELDS) {
    if (input == null || input[f] === undefined) continue;
    if (f === 'dataInicioAusencia' || f === 'dataFimAusencia') {
      slice[f] = toBbDate(input[f]);
    } else {
      slice[f] = input[f];
    }
  }
  const norm = JSON.stringify(slice, Object.keys(slice).sort());
  return createHash('sha256').update(norm).digest('hex').slice(0, 40);
}

/**
 * @param {string} cookie
 * @param {string} validationId
 * @param {object} payload - argumentos da validação (tool validar_planejamento_ferias)
 */
export function saveValidation(cookie, validationId, payload) {
  const key = sessionKey(cookie);
  const entries = store.get(key) || [];
  entries.push({
    validationId,
    payloadHash: validationPayloadHash(payload),
    payload,
    savedAt: Date.now(),
  });
  const fresh = entries.filter((e) => Date.now() - e.savedAt < TTL_MS);
  store.set(key, fresh);
}

/**
 * @param {string} cookie
 * @param {string} validationId
 * @param {object} registrarPayload - argumentos de registrar_ferias (inclui validationId)
 * @returns {{ valid: boolean, reason?: string }}
 */
export function checkValidation(cookie, validationId, registrarPayload) {
  if (!validationId) {
    return {
      valid: false,
      reason: 'validationId obrigatório. Chame validar_planejamento_ferias antes.',
    };
  }
  const key = sessionKey(cookie);
  const entries = store.get(key) || [];
  const hash = validationPayloadHash(registrarPayload);
  const match = entries.find(
    (e) =>
      e.validationId === validationId &&
      e.payloadHash === hash &&
      Date.now() - e.savedAt < TTL_MS,
  );
  if (!match) {
    return {
      valid: false,
      reason:
        'validationId inválido, expirado ou não corresponde aos dados de registro. Valide novamente com os mesmos parâmetros.',
    };
  }
  return { valid: true };
}

/** Remove validações pendentes da sessão (ex.: nova conversa). */
export function clearValidationsForSession(cookie) {
  store.delete(sessionKey(cookie));
}

export function extractValidationId(data) {
  if (!data || typeof data !== 'object') return null;
  const vp = data.validacaoPlanejamento || data;
  return vp.validationId || data.validationId || null;
}
