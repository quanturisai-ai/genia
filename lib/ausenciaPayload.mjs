/**
 * Payload para intencaoAusencia/incluirPlanejamentoFuncionario (abono, folga, etc.).
 * Não usa regras de período aquisitivo nem licencaFerias.
 */
import { toBbDate } from './dateBr.mjs';

/**
 * @param {string} matNum
 * @param {object} input
 */
export function buildIncluirPlanejamentoJornadaPayload(matNum, input) {
  if (!input || typeof input !== 'object') {
    return { error: 'Body JSON inválido ou vazio' };
  }

  const codigoTipoEstadoFuncional = Number(
    input.codigoTipoEstadoFuncional ??
      input.codigoSituacao ??
      input.codigoAusencia
  );
  if (!Number.isFinite(codigoTipoEstadoFuncional) || codigoTipoEstadoFuncional <= 0) {
    return {
      error:
        'Informe codigoTipoEstadoFuncional (ex.: 400 abono, 420 folga). Consulte tiposPlanejamentoAusenciaRegistraveis no contexto.',
    };
  }

  const dataInicioAusencia =
    input.dataInicioAusencia || input.dataInicio || input.dtInicio;
  const dataFimAusencia =
    input.dataFimAusencia || input.dataFim || input.dtTermino || input.dtFim;
  if (!dataInicioAusencia || !dataFimAusencia) {
    return {
      error:
        'Informe dataInicioAusencia e dataFimAusencia (dd/mm/aaaa) para o planejamento de ausência.',
    };
  }

  const codEst = Number(
    input.codigoEstadoPlanejamento != null ? input.codigoEstadoPlanejamento : 1
  );
  const seqRaw = input.numeroSequencialPlanejamentoFuncionario;
  let numeroSequencialPlanejamentoFuncionario = null;
  if (seqRaw !== undefined && seqRaw !== null && String(seqRaw).trim() !== '') {
    const seq = Number(seqRaw);
    if (!Number.isFinite(seq)) {
      return { error: 'numeroSequencialPlanejamentoFuncionario inválido' };
    }
    numeroSequencialPlanejamentoFuncionario = seq;
  }

  return {
    payload: {
      codigoMatriculaFuncionario: String(matNum),
      dataInicioAusencia: toBbDate(dataInicioAusencia),
      dataFimAusencia: toBbDate(dataFimAusencia),
      codigoTipoEstadoFuncional,
      numeroSequencialPlanejamentoFuncionario,
      codigoEstadoPlanejamento: Number.isFinite(codEst) ? codEst : 1,
    },
  };
}
