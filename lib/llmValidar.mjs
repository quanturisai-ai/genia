/**
 * Validação pré-gravação: calculaDifDatas + validarPlanejamento (BB).
 */
import { createHash } from 'crypto';
import { bbGet, bbPost } from './bbClient.mjs';
import { digitsMatricula } from './sessionMatricula.mjs';
import { buildPeriodoFeriasPayload, withGravacaoConfirmado } from './feriasPayload.mjs';

function encodeQueryDate(s) {
  return encodeURIComponent(String(s).trim());
}

function bbLooksSuccessful(httpOk, json) {
  if (!httpOk) return false;
  if (!json || typeof json !== 'object') return httpOk;
  const st = json.status ?? json.data?.status;
  if (st && String(st).toUpperCase() !== 'OK') return false;
  const msgs = json.messages ?? json.data?.messages;
  if (Array.isArray(msgs)) {
    const fatal = msgs.some((m) => {
      const t = String(m?.tipo || m?.tipoMensagem || m?.severity || '').toUpperCase();
      if (t.includes('ERRO') || t.includes('ERROR')) return true;
      const c = m?.codigoMensagem ?? m?.codigo;
      if (c != null && String(c).match(/^M\d{3}-\d{3}/)) return true;
      return false;
    });
    if (fatal) return false;
  }
  return true;
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {object} input - JSON do POST (sem matrícula)
 */
export async function validarPlanejamentoFerias(session, input) {
  const { cookie, authorization = '', attrs } = session;
  const matNum = digitsMatricula(attrs);
  if (!matNum) {
    return {
      ok: false,
      errors: [{ step: 'sso', message: 'Matrícula não encontrada nos atributos SSO' }],
      data: null,
    };
  }

  const built = buildPeriodoFeriasPayload(matNum, input);
  if (built.error) {
    return {
      ok: false,
      errors: [{ step: 'payload', message: built.error }],
      data: null,
    };
  }

  const basePayload = built.payload;
  const validarBody = withGravacaoConfirmado(basePayload, 'N');

  const sess = { cookie, authorization };
  const errors = [];

  const q = `/licencaFerias/calculaDifDatas?dtInicio=${encodeQueryDate(
    validarBody.dataInicioAusencia
  )}&dtTermino=${encodeQueryDate(validarBody.dataFimAusencia)}`;
  let calculaDif = null;
  try {
    const r0 = await bbGet(q, sess);
    calculaDif = { ok: r0.ok, httpStatus: r0.statusCode, body: r0.json ?? r0.raw };
    if (!r0.ok) {
      errors.push({
        step: 'calculaDifDatas',
        httpStatus: r0.statusCode,
        warning: true,
      });
    }
  } catch (e) {
    calculaDif = { ok: false, error: String(e.message || e) };
    errors.push({
      step: 'calculaDifDatas',
      message: String(e.message || e),
      warning: true,
    });
  }

  let validar = null;
  try {
    const r1 = await bbPost(
      '/licencaFerias/validarPlanejamento',
      validarBody,
      sess
    );
    validar = { ok: r1.ok, httpStatus: r1.statusCode, body: r1.json ?? r1.raw };
    const businessOk = bbLooksSuccessful(r1.ok, r1.json);
    if (!r1.ok) {
      errors.push({ step: 'validarPlanejamento', httpStatus: r1.statusCode });
    } else if (!businessOk) {
      errors.push({
        step: 'validarPlanejamento',
        message: 'Resposta da plataforma indica impedimento ou mensagem de negócio',
      });
    }
  } catch (e) {
    validar = { ok: false, error: String(e.message || e) };
    errors.push({ step: 'validarPlanejamento', message: String(e.message || e) });
  }

  const validationId = createHash('sha256')
    .update(
      JSON.stringify({
        ...validarBody,
        v: 1,
      })
    )
    .digest('hex')
    .slice(0, 40);

  const critical = errors.filter((e) => !e.skipped && !e.warning);
  const validarJson =
    validar && validar.body && typeof validar.body === 'object'
      ? validar.body
      : null;
  const businessOk =
    validar &&
    validar.ok &&
    validarJson &&
    bbLooksSuccessful(true, validarJson);

  return {
    ok: critical.length === 0 && businessOk === true,
    errors,
    data: {
      validationId,
      calculaDifDatas: calculaDif,
      validarPlanejamento: validar,
    },
  };
}
