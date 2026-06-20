/**
 * Monta o payload BB para validar/incluir período de férias (sem matrícula vinda do cliente).
 * Datas no formato dd/mm/aaaa conforme contrato da plataforma.
 */
import { toBbDate } from './dateBr.mjs';

function boolToIndicador(v) {
  if (v === true || v === 'S' || v === 's' || v === 'Y' || v === 'y') return 'S';
  return 'N';
}

/**
 * @param {string} matNum - só dígitos
 * @param {object} input - corpo JSON do gateway (aliases aceitos)
 */
export function buildPeriodoFeriasPayload(matNum, input) {
  if (!input || typeof input !== 'object') {
    return { error: 'Body JSON inválido ou vazio' };
  }

  const dataInicioAusencia =
    input.dataInicioAusencia ||
    input.dataInicio ||
    input.dtInicio;
  const dataFimAusencia =
    input.dataFimAusencia || input.dataFim || input.dtTermino || input.dtFim;
  const anoRaw =
    input.anoInicioAquisicao ??
    input.anoPeriodoAquisitivo ??
    input.anoAquisicao;

  if (!dataInicioAusencia || !dataFimAusencia) {
    return {
      error:
        'Informe dataInicioAusencia (ou dataInicio) e dataFimAusencia (ou dataFim), formato dd/mm/aaaa',
    };
  }
  if (anoRaw === undefined || anoRaw === null || anoRaw === '') {
    return { error: 'Informe anoInicioAquisicao (ou anoPeriodoAquisitivo)' };
  }

  const anoInicioAquisicao = Number(anoRaw);
  if (!Number.isFinite(anoInicioAquisicao)) {
    return { error: 'anoInicioAquisicao inválido' };
  }

  const qConvRaw = input.quantidadeDiaConversaoEspecie ?? input.conversaoEmEspecieDias ?? 0;
  const quantidadeDiaConversaoEspecie = Number(qConvRaw);
  if (!Number.isFinite(quantidadeDiaConversaoEspecie)) {
    return { error: 'quantidadeDiaConversaoEspecie inválida' };
  }

  const indicadorAdiantamentoDecimoTerceiroSalario = boolToIndicador(
    input.indicadorAdiantamentoDecimoTerceiroSalario ??
      input.adiantarDecimoTerceiro ??
      false
  );
  const indicadorAdiantamentoReposicaoSalario = boolToIndicador(
    input.indicadorAdiantamentoReposicaoSalario ??
      input.adiantarSalario ??
      input.adiantarReposicaoSalario ??
      false
  );

  const codigoOrigemSolicitacao = Number(
    input.codigoOrigemSolicitacao != null ? input.codigoOrigemSolicitacao : 1
  );
  const indicadorDocumentoAnexado = boolToIndicador(
    input.indicadorDocumentoAnexado ?? input.documentoAnexado ?? false
  );

  const base = {
    codigoMatriculaFuncionario: String(matNum),
    dataInicioAusencia: toBbDate(dataInicioAusencia),
    dataFimAusencia: toBbDate(dataFimAusencia),
    anoInicioAquisicao,
    quantidadeDiaConversaoEspecie,
    indicadorAdiantamentoDecimoTerceiroSalario,
    indicadorAdiantamentoReposicaoSalario,
    codigoOrigemSolicitacao: Number.isFinite(codigoOrigemSolicitacao)
      ? codigoOrigemSolicitacao
      : 1,
    indicadorDocumentoAnexado,
  };

  return { payload: base };
}

export function withGravacaoConfirmado(payload, indicador) {
  return {
    ...payload,
    indicadorGravacaoConfirmado: indicador,
  };
}
