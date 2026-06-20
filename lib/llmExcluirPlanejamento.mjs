/**
 * Exclui planejamento ainda não despachado.
 * Férias (licença): GET licencaFerias/consultarFerias → POST licencaFerias/excluirPlanejamentoFerias
 * Abono/folga/outros: consultarFerias pode retornar "inexistente"; nesse caso busca-se o item em
 * listarAusenciasFuncionarioEmPeriodo e usa POST jornadaTrabalhoAusencias/excluirPlanejamentoAusencias
 * (HAR sucesso 204) ou, se codigoSituacao=415, mantém excluirPlanejamentoFerias sem a consulta prévia.
 */
import { bbGet, bbPost } from './bbClient.mjs';
import { deleteCachedFeriasContext } from './feriasContextCache.mjs';
import { digitsMatricula } from './sessionMatricula.mjs';
import { montarAtualizacaoPosOperacaoAusencias } from './posOperacaoAusencias.mjs';
import { fetchListarAusenciasPorMeses } from './llmContext.mjs';
import { findPlanejamentoPorSequencialEmListarMeses } from './normalizeContextoFeriasIA.mjs';

function pickConsultaData(json) {
  const d = json?.data ?? json;
  if (!d || typeof d !== 'object') return null;
  return d;
}

function permiteExclusaoPlanejado(data) {
  const nome = String(data.nomeTipoEstadoFerias || '').trim().toUpperCase();
  const cod = Number(data.codigoTipoEstadoFerias);
  if (nome === 'PLANEJADO' || cod === 1) return { ok: true };
  return {
    ok: false,
    motivo: `Exclusão permitida apenas com planejamento em estado "Planejado" (não despachado). Estado atual: ${data.nomeTipoEstadoFerias ?? cod}`,
  };
}

/** @param {unknown} v */
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function anoReferenciaSaoPaulo() {
  const y = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).format(new Date());
  return Number(y) || new Date().getFullYear();
}

function mesesTresAnosParaBuscaSequencial() {
  const y = anoReferenciaSaoPaulo();
  /** @type {Array<{ ano: number, mes: number }>} */
  const meses = [];
  for (const ano of [y - 1, y, y + 1]) {
    for (let mes = 1; mes <= 12; mes++) meses.push({ ano, mes });
  }
  return meses;
}

/**
 * Quando consultarFerias não trata o sequencial (abono etc.), seguimos pela intenção de ausência.
 * @param {{ ok: boolean, statusCode?: number, json?: unknown, raw?: string }} consulta
 */
function consultarFeriasIndicaAusenciaForaDeLicenca(consulta) {
  if (consulta.ok) {
    const dados = pickConsultaData(consulta.json);
    if (!dados || typeof dados !== 'object') return true;
    return Object.keys(dados).length === 0;
  }
  const st = Number(consulta.statusCode || 0);
  if (st === 400 || st === 404) return true;
  const blob = JSON.stringify(consulta.json ?? consulta.raw ?? '');
  if (/M011-001|Planejamento de Férias inexistente/i.test(blob)) return true;
  return false;
}

/**
 * @param {{ raw: Record<string, unknown>, mapped: { indicadorDespachoEfetivado: boolean, codigoEstadoPlanejamento: number, nomeSituacao: string } }} hit
 */
function permiteExclusaoPorIntencaoListada(hit) {
  if (hit.mapped.indicadorDespachoEfetivado) {
    return {
      ok: false,
      motivo:
        'Exclusão não permitida: planejamento já consta como despachado/efetivado na plataforma.',
    };
  }
  const r = hit.raw;
  const codEst = num(r.codigoEstadoPlanejamento ?? r.codigoEstadoIntencao);
  const nomeSit = String(
    r.nomeSituacao ?? r.nomeEstadoFuncional ?? r.descricaoSituacao ?? ''
  ).toUpperCase();
  if (codEst === 1 || nomeSit.includes('PLANEJ')) return { ok: true };
  return {
    ok: false,
    motivo: `Exclusão permitida apenas para planejamento não despachado em estado adequado (ex.: planejado). Situação atual: ${hit.mapped.nomeSituacao || codEst}`,
  };
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {string} matNum
 * @param {number} seqNum
 * @param {{ cookie: string, authorization: string }} sess
 */
async function excluirPorIntencaoAusenciaQuandoConsultarFeriasNaoAplica(
  session,
  matNum,
  seqNum,
  sess
) {
  const meses = mesesTresAnosParaBuscaSequencial();
  const lista = await fetchListarAusenciasPorMeses(sess, String(matNum), meses);
  const hit = findPlanejamentoPorSequencialEmListarMeses(
    lista.listarAusenciasFuncionarioEmPeriodo,
    seqNum
  );
  if (!hit) {
    return {
      ok: false,
      errors: [
        {
          step: 'listarAusenciasFuncionarioEmPeriodo',
          message:
            'Não foi possível localizar o planejamento pelo sequencial informado (intenções de ausência consultadas no ano anterior, corrente e seguinte). Confira o número ou atualize o contexto.',
        },
      ],
      data: { errosListar: lista.errors?.length ? lista.errors : undefined },
    };
  }

  const chk = permiteExclusaoPorIntencaoListada(hit);
  if (!chk.ok) {
    return {
      ok: false,
      errors: [{ step: 'regraNegocio', message: chk.motivo }],
      data: { planejamentoEncontrado: hit.mapped },
    };
  }

  const codSit = hit.mapped.codigoSituacao;
  const usarExclusaoLicencaFerias = codSit === 415;

  let ex;
  /** @type {'excluirPlanejamentoFerias'|'excluirPlanejamentoAusencias'} */
  let fonteEndpoint = 'excluirPlanejamentoAusencias';

  try {
    if (usarExclusaoLicencaFerias) {
      fonteEndpoint = 'excluirPlanejamentoFerias';
      const bodyExcluir = {
        codigoMatriculaFuncionario: Number(matNum),
        numeroSequencialPlanejamentoFuncionario: seqNum,
        codigoOrigemSolicitacao: 1,
        numeroDocumentoSolicitacaoFerias: 0,
      };
      ex = await bbPost('/licencaFerias/excluirPlanejamentoFerias', bodyExcluir, sess);
    } else {
      const bodyJornada = {
        matriculaUsuario: Number(matNum),
        numeroSequencialPlanejamentoFuncionario: seqNum,
      };
      ex = await bbPost(
        '/jornadaTrabalhoAusencias/excluirPlanejamentoAusencias',
        bodyJornada,
        sess
      );
    }
  } catch (e) {
    return {
      ok: false,
      errors: [
        {
          step: fonteEndpoint,
          thrown: true,
          message: String(e.message || e),
        },
      ],
      data: { planejamentoEncontrado: hit.mapped },
    };
  }

  const payload = ex.json;
  const okJornada =
    ex.ok &&
    (ex.statusCode === 204 ||
      (payload && typeof payload === 'object' && payload.status === 'OK'));
  const okFerias =
    ex.ok && payload && typeof payload === 'object' && payload.status === 'OK';

  const okEx = usarExclusaoLicencaFerias ? okFerias : okJornada;

  if (!okEx) {
    return {
      ok: false,
      errors: [
        {
          step: fonteEndpoint,
          httpStatus: ex.statusCode,
          message: 'A plataforma não confirmou a exclusão.',
        },
      ],
      data: { planejamentoEncontrado: hit.mapped, resposta: payload ?? ex.raw },
    };
  }

  deleteCachedFeriasContext(session.cookie);

  const atualizacaoPosOperacao = await montarAtualizacaoPosOperacaoAusencias(session, {
    dataInicioAusencia: hit.mapped.dataInicio,
    dataFimAusencia: hit.mapped.dataFim,
  });

  const mensagem = usarExclusaoLicencaFerias
    ? String(payload?.data || 'Planejamento de férias excluído com sucesso.')
    : 'Planejamento de ausência excluído com sucesso.';

  return {
    ok: true,
    errors: [],
    data: {
      mensagem,
      fonteEndpoint,
      consultaResumo: {
        dataInicio: hit.mapped.dataInicio,
        dataFim: hit.mapped.dataFim,
        nomeSituacao: hit.mapped.nomeSituacao,
        codigoSituacao: hit.mapped.codigoSituacao,
        anoMesListagem: { ano: hit.ano, mes: hit.mes },
      },
      atualizacaoPosOperacao,
    },
  };
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {{ numeroSequencialPlanejamentoFuncionario: number }} input
 */
export async function excluirPlanejamentoFeriasNaoDespachado(session, input) {
  const seq = input?.numeroSequencialPlanejamentoFuncionario;
  if (seq === undefined || seq === null || String(seq).trim() === '') {
    return {
      ok: false,
      errors: [
        {
          step: 'payload',
          message:
            'Informe numeroSequencialPlanejamentoFuncionario (número do planejamento, ex.: NR na lista de pendências).',
        },
      ],
      data: null,
    };
  }

  const matNum = digitsMatricula(session.attrs);
  if (!matNum) {
    return {
      ok: false,
      errors: [{ step: 'sso', message: 'Matrícula não encontrada nos atributos SSO' }],
      data: null,
    };
  }

  const sess = { cookie: session.cookie, authorization: session.authorization || '' };
  const seqNum = Number(seq);
  if (!Number.isFinite(seqNum)) {
    return {
      ok: false,
      errors: [{ step: 'payload', message: 'numeroSequencialPlanejamentoFuncionario inválido' }],
      data: null,
    };
  }

  let consulta;
  try {
    consulta = await bbGet(
      `/licencaFerias/consultarFerias?codigoMatriculaFuncionario=${encodeURIComponent(matNum)}&numeroSequencialPlanejamentoFuncionario=${encodeURIComponent(seqNum)}`,
      sess
    );
  } catch (e) {
    return {
      ok: false,
      errors: [
        {
          step: 'consultarFerias',
          thrown: true,
          message: String(e.message || e),
        },
      ],
      data: null,
    };
  }

  const fluxoIntencao = consultarFeriasIndicaAusenciaForaDeLicenca(consulta);
  if (fluxoIntencao) {
    return excluirPorIntencaoAusenciaQuandoConsultarFeriasNaoAplica(
      session,
      matNum,
      seqNum,
      sess
    );
  }

  if (!consulta.ok) {
    return {
      ok: false,
      errors: [
        {
          step: 'consultarFerias',
          httpStatus: consulta.statusCode,
          message: 'Não foi possível consultar o planejamento antes de excluir.',
        },
      ],
      data: { httpStatus: consulta.statusCode, body: consulta.json ?? consulta.raw },
    };
  }

  const dados = pickConsultaData(consulta.json);
  if (!dados || typeof dados !== 'object') {
    return {
      ok: false,
      errors: [
        {
          step: 'consultarFerias',
          message:
            'Não foi possível obter os dados do planejamento (verifique o número sequencial).',
        },
      ],
      data: { body: consulta.json },
    };
  }
  const check = permiteExclusaoPlanejado(dados);
  if (!check.ok) {
    return {
      ok: false,
      errors: [{ step: 'regraNegocio', message: check.motivo }],
      data: { consulta: dados },
    };
  }

  const bodyExcluir = {
    codigoMatriculaFuncionario: Number(matNum),
    numeroSequencialPlanejamentoFuncionario: seqNum,
    codigoOrigemSolicitacao: 1,
    numeroDocumentoSolicitacaoFerias: 0,
  };

  let ex;
  try {
    ex = await bbPost('/licencaFerias/excluirPlanejamentoFerias', bodyExcluir, sess);
  } catch (e) {
    return {
      ok: false,
      errors: [
        {
          step: 'excluirPlanejamentoFerias',
          thrown: true,
          message: String(e.message || e),
        },
      ],
      data: { consulta: dados },
    };
  }

  const payload = ex.json;
  if (!ex.ok || !payload || payload.status !== 'OK') {
    return {
      ok: false,
      errors: [
        {
          step: 'excluirPlanejamentoFerias',
          httpStatus: ex.statusCode,
          message: 'A plataforma não confirmou a exclusão.',
        },
      ],
      data: { consulta: dados, resposta: payload ?? ex.raw },
    };
  }

  deleteCachedFeriasContext(session.cookie);

  const atualizacaoPosOperacao = await montarAtualizacaoPosOperacaoAusencias(session, {
    dataInicioFerias: dados?.dataInicioFerias,
    dataFimFerias: dados?.dataFimFerias,
  });

  return {
    ok: true,
    errors: [],
    data: {
      mensagem: payload?.data || 'Planejamento de Férias excluído com sucesso.',
      fonteEndpoint: 'excluirPlanejamentoFerias',
      consultaResumo: {
        dataInicioFerias: dados?.dataInicioFerias,
        dataFimFerias: dados?.dataFimFerias,
        nomeTipoEstadoFerias: dados?.nomeTipoEstadoFerias,
      },
      atualizacaoPosOperacao,
    },
  };
}
