/**
 * Gravação efetiva na plataforma (incluir período de férias).
 */
import { bbPost } from './bbClient.mjs';
import { digitsMatricula } from './sessionMatricula.mjs';
import { buildPeriodoFeriasPayload, withGravacaoConfirmado } from './feriasPayload.mjs';
import { deleteCachedFeriasContext } from './feriasContextCache.mjs';
import { montarAtualizacaoPosOperacaoAusencias } from './posOperacaoAusencias.mjs';

function respostaIncluirPeriodoSucesso(r) {
  if (!r.ok || r.json == null || typeof r.json !== 'object') return false;
  const j = /** @type {Record<string, unknown>} */ (r.json);
  const payload =
    j.data != null && typeof j.data === 'object'
      ? /** @type {Record<string, unknown>} */ (j.data)
      : j;
  const inner =
    payload.body != null && typeof payload.body === 'object'
      ? /** @type {Record<string, unknown>} */ (payload.body)
      : payload;
  const st = inner.status ?? payload.status ?? j.status;
  if (String(st || '').toUpperCase() !== 'OK') return false;
  const msgs =
    (Array.isArray(inner.messages) && inner.messages) ||
    (Array.isArray(payload.messages) && payload.messages) ||
    (Array.isArray(j.messages) && j.messages) ||
    [];
  for (const m of msgs) {
    if (!m || typeof m !== 'object') continue;
    const x = /** @type {Record<string, unknown>} */ (m);
    const t = String(x.tipo ?? x.tipoMensagem ?? x.type ?? '').toUpperCase();
    if (t.includes('ERRO') || t.includes('ERROR')) return false;
  }
  return true;
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {object} input - mesmo formato do validar + opcional numeroDocumentoSolicitacaoFerias
 */
export async function incluirPeriodoFerias(session, input) {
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

  const payloadInclusao = { ...built.payload };
  delete payloadInclusao.indicadorDocumentoAnexado;
  const body = {
    ...withGravacaoConfirmado(payloadInclusao, 'N'),
    numeroDocumentoSolicitacaoFerias:
      input.numeroDocumentoSolicitacaoFerias !== undefined
        ? input.numeroDocumentoSolicitacaoFerias
        : null,
  };

  const sess = { cookie, authorization };
  try {
    const r = await bbPost('/licencaFerias/incluirPeriodoFerias', body, sess);
    const platOk = respostaIncluirPeriodoSucesso(r);
    let atualizacaoPosOperacao = null;
    if (platOk) {
      deleteCachedFeriasContext(cookie);
      atualizacaoPosOperacao = await montarAtualizacaoPosOperacaoAusencias(session, {
        dataInicioAusencia: input.dataInicioAusencia ?? input.dataInicio,
        dataFimAusencia: input.dataFimAusencia ?? input.dataFim,
      });
    }
    return {
      ok: platOk,
      errors: platOk
        ? []
        : [{ step: 'incluirPeriodoFerias', httpStatus: r.statusCode }],
      data: {
        fonteEndpoint: 'incluirPeriodoFerias',
        httpStatus: r.statusCode,
        body: r.json ?? r.raw,
        platOk,
        atualizacaoPosOperacao,
        evidence: platOk
          ? {
              numeroSequencialPlanejamentoFuncionario:
                r.json?.numeroSequencialPlanejamentoFuncionario ??
                r.json?.data?.numeroSequencialPlanejamentoFuncionario,
            }
          : null,
      },
    };
  } catch (e) {
    return {
      ok: false,
      errors: [{ step: 'incluirPeriodoFerias', message: String(e.message || e) }],
      data: null,
    };
  }
}
