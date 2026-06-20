/**
 * Envelope padronizado de resposta de tools.
 * @typedef {'success'|'business_error'|'transport_error'|'simulated'|'needs_validation'} ToolStatus
 */

/**
 * @param {object} opts
 * @returns {object}
 */
export function createEnvelope({
  ok = false,
  status = 'business_error',
  data = null,
  message = '',
  evidence = null,
  error = null,
  meta = {},
}) {
  return {
    ok: Boolean(ok),
    status,
    data,
    message: String(message || ''),
    evidence: evidence ?? null,
    error: error ?? null,
    meta: { ...meta },
  };
}

export function successEnvelope(data, message, evidence, meta = {}) {
  return createEnvelope({
    ok: true,
    status: meta.simulated ? 'simulated' : 'success',
    data,
    message,
    evidence,
    meta,
  });
}

export function businessErrorEnvelope(message, data = null, meta = {}) {
  return createEnvelope({
    ok: false,
    status: 'business_error',
    data,
    message,
    error: message,
    meta,
  });
}

export function transportErrorEnvelope(message, meta = {}) {
  return createEnvelope({
    ok: false,
    status: 'transport_error',
    message,
    error: message,
    meta,
  });
}

export function needsValidationEnvelope(message, meta = {}) {
  return createEnvelope({
    ok: false,
    status: 'needs_validation',
    message,
    error: message,
    meta,
  });
}

/** Converte envelope para functionResponse do Gemini (objeto plano). */
export function envelopeToGeminiResponse(envelope) {
  return { ...envelope };
}
