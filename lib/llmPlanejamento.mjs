/**
 * Fachada: validação e registro roteados por codigoTipoEstadoFuncional (415 = férias, demais = jornada).
 */
import { validarPlanejamentoFerias } from './llmValidar.mjs';
import { validarPlanejamentoAusenciaJornada } from './llmValidarAusencia.mjs';
import { incluirPeriodoFerias } from './llmRegistrar.mjs';
import { incluirPlanejamentoAusenciaJornada } from './llmRegistrarAusencia.mjs';
import {
  resolveCodigoTipoEstadoFuncional,
  isFluxoLicencaFerias,
} from './tipoAusenciaRouting.mjs';

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {object} input
 */
export async function validarPlanejamento(session, input) {
  const cod = resolveCodigoTipoEstadoFuncional(input);
  if (cod != null && !isFluxoLicencaFerias(cod)) {
    return validarPlanejamentoAusenciaJornada(session, input);
  }
  if (cod == null) {
    const ano =
      input?.anoInicioAquisicao ?? input?.anoPeriodoAquisitivo ?? input?.anoAquisicao;
    if (ano === undefined || ano === null || ano === '') {
      return validarPlanejamentoAusenciaJornada(session, input);
    }
  }
  return validarPlanejamentoFerias(session, input);
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {object} input
 */
export async function registrarPlanejamento(session, input) {
  const cod = resolveCodigoTipoEstadoFuncional(input);
  if (cod != null && !isFluxoLicencaFerias(cod)) {
    return incluirPlanejamentoAusenciaJornada(session, input);
  }
  if (cod == null) {
    const ano =
      input?.anoInicioAquisicao ?? input?.anoPeriodoAquisitivo ?? input?.anoAquisicao;
    if (ano === undefined || ano === null || ano === '') {
      return incluirPlanejamentoAusenciaJornada(session, input);
    }
  }
  return incluirPeriodoFerias(session, input);
}
