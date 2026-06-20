/**
 * Após inclusão ou exclusão na plataforma: reconsulta saldos e intenções de ausência
 * (mesmos contratos de buildFeriasContext) e devolve fatia normalizada para a IA.
 */
import { digitsMatricula } from './sessionMatricula.mjs';
import { getAttrValue } from './sso.mjs';
import { normalizeBuildResultForIA } from './normalizeContextoFeriasIA.mjs';
import {
  fetchConsultarAusenciasSaldosFuncionario,
  fetchListarAusenciasPorMeses,
  resolverMesesIntencaoAusenciaParaRefresh,
} from './llmContext.mjs';

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {Record<string, unknown>} [periodoExtraOpcional] - datas dd/mm/aaaa ou dd.mm.aaaa (início/fim da ausência tratada)
 */
export async function montarAtualizacaoPosOperacaoAusencias(
  session,
  periodoExtraOpcional = {}
) {
  const matNum = digitsMatricula(session.attrs);
  if (!matNum) {
    return {
      ok: false,
      errosColeta: [{ step: 'sso', message: 'Matrícula não encontrada nos atributos SSO' }],
      contextoFeriasIA: null,
    };
  }

  const meses = await resolverMesesIntencaoAusenciaParaRefresh(
    session,
    matNum,
    periodoExtraOpcional
  );
  const saldo = await fetchConsultarAusenciasSaldosFuncionario(session, matNum);
  const lista = await fetchListarAusenciasPorMeses(session, matNum, meses);

  const errors = [];
  if (!saldo.ok) {
    errors.push({
      step: 'consultarAusenciasSaldosFuncionario',
      httpStatus: saldo.httpStatus,
      message: saldo.thrown || 'Falha ao reconsultar saldos após operação.',
    });
  }
  for (const e of lista.errors) {
    errors.push(e);
  }

  const attrs = session.attrs;
  const ssoNome =
    getAttrValue(attrs, 'displayname', 'nomeFuncionario') ||
    getAttrValue(attrs, 'nomeFuncionario') ||
    getAttrValue(attrs, 'sn') ||
    '';
  const chave = getAttrValue(attrs, 'chaveFuncionario', 'ibm-nativeid');
  const uid = getAttrValue(attrs, 'uid');

  const buildResult = {
    ok: errors.length === 0,
    errors,
    data: {
      sso: {
        nome: ssoNome,
        chaveFuncionario: chave,
        uid,
        matriculaNumerica: matNum,
      },
      buscarFuncionario: null,
      recuperarInformacoesPlanejamentoAusencia: null,
      consultarAusenciasSaldosFuncionario: saldo.json,
      recuperaPeriodoAquisicaoFerias: null,
      listarFeriadosEmPeriodoUnidadeOrganizacional: null,
      listarAusenciasFuncionarioEmPeriodo: lista.listarAusenciasFuncionarioEmPeriodo,
      listarPendenciasAvisoFeriasFuncionario: null,
      _planejamentoMeta: null,
    },
  };

  const normalized = normalizeBuildResultForIA(buildResult);
  return {
    ok: errors.length === 0,
    errosColeta: normalized.errosColeta,
    contextoFeriasIA: normalized.contextoFeriasIA,
  };
}
