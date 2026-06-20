/**
 * Inclusão de planejamento na jornada (abono, folga, etc.) — intencaoAusencia/incluirPlanejamentoFuncionario.
 */
import { bbPost } from './bbClient.mjs';
import { digitsMatricula } from './sessionMatricula.mjs';
import { buildIncluirPlanejamentoJornadaPayload } from './ausenciaPayload.mjs';
import { deleteCachedFeriasContext } from './feriasContextCache.mjs';
import { montarAtualizacaoPosOperacaoAusencias } from './posOperacaoAusencias.mjs';
import {
  resolveCodigoTipoEstadoFuncional,
  isFluxoLicencaFerias,
} from './tipoAusenciaRouting.mjs';

function respostaIncluirPlanejamentoJornadaSucesso(r) {
  if (!r.ok || r.json == null || typeof r.json !== 'object') return false;
  const j = /** @type {Record<string, unknown>} */ (r.json);
  if (String(j.status || '').toUpperCase() !== 'OK') return false;
  const msgs = j.messages;
  if (Array.isArray(msgs)) {
    for (const m of msgs) {
      if (!m || typeof m !== 'object') continue;
      const x = /** @type {Record<string, unknown>} */ (m);
      const t = String(x.tipo ?? x.tipoMensagem ?? x.type ?? '').toUpperCase();
      if (t.includes('ERRO') || t.includes('ERROR')) return false;
    }
  }
  return true;
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {object} input
 */
export async function incluirPlanejamentoAusenciaJornada(session, input) {
  const matNum = digitsMatricula(session.attrs);
  if (!matNum) {
    return {
      ok: false,
      errors: [{ step: 'sso', message: 'Matrícula não encontrada nos atributos SSO' }],
      data: null,
    };
  }

  const cod = resolveCodigoTipoEstadoFuncional(input);
  if (cod != null && isFluxoLicencaFerias(cod)) {
    return {
      ok: false,
      errors: [
        {
          step: 'payload',
          message:
            'Para FERIAS (415) use incluirPeriodoFerias (licencaFerias), não incluirPlanejamentoFuncionario.',
        },
      ],
      data: null,
    };
  }

  const built = buildIncluirPlanejamentoJornadaPayload(matNum, input);
  if (built.error) {
    return {
      ok: false,
      errors: [{ step: 'payload', message: built.error }],
      data: null,
    };
  }

  const sess = { cookie: session.cookie, authorization: session.authorization || '' };
  try {
    const r = await bbPost(
      '/intencaoAusencia/incluirPlanejamentoFuncionario',
      built.payload,
      sess
    );
    const platOk = respostaIncluirPlanejamentoJornadaSucesso(r);
    let atualizacaoPosOperacao = null;
    if (platOk) {
      deleteCachedFeriasContext(session.cookie);
      atualizacaoPosOperacao = await montarAtualizacaoPosOperacaoAusencias(session, {
        dataInicioAusencia: built.payload.dataInicioAusencia,
        dataFimAusencia: built.payload.dataFimAusencia,
      });
    }
    return {
      ok: platOk,
      errors: platOk
        ? []
        : [
            {
              step: 'incluirPlanejamentoFuncionario',
              httpStatus: r.statusCode,
              message: 'A plataforma não confirmou a inclusão do planejamento de ausência.',
            },
          ],
      data: {
        fonteEndpoint: 'incluirPlanejamentoFuncionario',
        codigoTipoEstadoFuncional: built.payload.codigoTipoEstadoFuncional,
        httpStatus: r.statusCode,
        body: r.json ?? r.raw,
        atualizacaoPosOperacao,
      },
    };
  } catch (e) {
    return {
      ok: false,
      errors: [
        {
          step: 'incluirPlanejamentoFuncionario',
          message: String(e.message || e),
        },
      ],
      data: null,
    };
  }
}
