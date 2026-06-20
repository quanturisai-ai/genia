/**
 * Lista tipos de situação/ausência passiveis de registro na jornada (IIB Cyborg).
 * Corpo conforme captura HAR: op2137611v2-4.7.0.
 */
import { iibCyborgPost } from './bbClient.mjs';

const BODY_LISTAGEM_TIPOS = {
  codigoTemaRecursoHumanoRequisicao: 1,
  codigoTipoEstadoFuncionalInicioRequisicao: 0,
};

/**
 * @param {{ cookie: string, authorization?: string }} session
 */
export async function listarTiposPlanejamentoAusenciaRegistravel(session) {
  const { cookie, authorization = '' } = session;
  const sess = { cookie, authorization };
  try {
    const r = await iibCyborgPost(
      '/op2137611v2-4.7.0',
      BODY_LISTAGEM_TIPOS,
      sess
    );
    return {
      ok: r.ok,
      httpStatus: r.statusCode,
      body: r.json ?? (r.raw ? { _rawTexto: String(r.raw).slice(0, 2000) } : null),
    };
  } catch (e) {
    return {
      ok: false,
      httpStatus: 0,
      body: null,
      thrown: String(e.message || e),
    };
  }
}
