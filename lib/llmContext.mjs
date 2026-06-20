/**
 * Orquestra apenas APIs de consulta da plataforma BB (somente leitura).
 * Cada chamada externa é isolada: falha em uma etapa não impede as demais.
 */
import { bbGet, bbPost } from './bbClient.mjs';
import { getAttrValue } from './sso.mjs';
import { digitsMatricula } from './sessionMatricula.mjs';
import { listarTiposPlanejamentoAusenciaRegistravel } from './llmTiposAusencia.mjs';

export function pickPlanejamentoMeta(json) {
  const d = json?.data ?? json;
  if (!d || typeof d !== 'object') return {};
  const codUor =
    d.codUor ??
    d.codigoUor ??
    d.codigoUnidadeOrganizacional ??
    d.uor?.codigo;
  const dataInicial =
    d.dataInicial ?? d.dataInicio ?? d.dataInicioJanela ?? d.dtInicial;
  const dataFinal =
    d.dataFinal ?? d.dataFim ?? d.dataTerminoJanela ?? d.dtFinal;
  return { codUor, dataInicial, dataFinal, raw: d };
}

export function monthsInRangeDots(startStr, endStr) {
  const parse = (s) => {
    const p = String(s).trim().replace(/\//g, '.').split('.');
    if (p.length !== 3) return null;
    const day = Number(p[0]);
    const month = Number(p[1]);
    const year = Number(p[2]);
    if (!day || !month || !year) return null;
    return { day, month, year };
  };
  const a = parse(startStr);
  const b = parse(endStr);
  if (!a || !b) return [];
  let y = a.year;
  let m = a.month;
  const out = [];
  const endKey = b.year * 12 + b.month;
  while (y * 12 + m <= endKey) {
    out.push({ ano: y, mes: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Remove foto em base64 do payload enviado ao modelo (reduz tokens). */
function stripTextoFotoParticipante(value) {
  if (value == null) return value;
  if (Array.isArray(value)) return value.map(stripTextoFotoParticipante);
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'textoFotoParticipante') continue;
      out[k] = stripTextoFotoParticipante(v);
    }
    return out;
  }
  return value;
}

function hojeCalendarEmSaoPaulo() {
  const s = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function parseDataBRDots(s) {
  const p = String(s).trim().replace(/\//g, '.').split('.');
  if (p.length !== 3) return null;
  const day = Number(p[0]);
  const month = Number(p[1]);
  const year = Number(p[2]);
  if (!day || !month || !year) return null;
  return new Date(year, month - 1, day);
}

/** Anexa interpretação de direito aquisitivo (hoje vs dataAquisicaoFerias) em cada ocorrência. */
function enrichRecuperaPeriodoAquisicaoFerias(json) {
  if (json == null) return json;
  let clone;
  try {
    clone = JSON.parse(JSON.stringify(json));
  } catch {
    return json;
  }
  const block = clone?.data ?? clone;
  const lista = block?.listaOcorrencia;
  if (!Array.isArray(lista)) return clone;

  const hoje = hojeCalendarEmSaoPaulo();
  const hojeLegivel = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const da = item.dataAquisicaoFerias;
    const dAquis = parseDataBRDots(da);
    if (!dAquis) continue;
    if (hoje < dAquis) {
      item._direitoAquisitivoAdquirido = false;
      item._interpretacaoDireitoAquisitivo =
        `Data de referência (hoje, America/Sao_Paulo): ${hojeLegivel}. Esta data é anterior a dataAquisicaoFerias (${da}); o colaborador ainda não adquiriu o direito aos dias de férias deste período aquisitivo.`;
    } else {
      item._direitoAquisitivoAdquirido = true;
      item._interpretacaoDireitoAquisitivo =
        `Data de referência (hoje, America/Sao_Paulo): ${hojeLegivel}. O colaborador já adquiriu o direito aos dias de férias em relação a dataAquisicaoFerias (${da}).`;
    }
  }
  return clone;
}

function mesesCorrenteSaoPauloFallback() {
  const s = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
  const [y, m] = s.split('-').map(Number);
  if (!y || !m) return [];
  return [{ ano: y, mes: m }];
}

function addMesesToMap(map, mesesArr) {
  for (const x of mesesArr) {
    map.set(`${x.ano}-${x.mes}`, x);
  }
}

/**
 * @param {{ cookie: string, authorization?: string }} session
 * @param {string} matNum
 */
export async function fetchConsultarAusenciasSaldosFuncionario(session, matNum) {
  const sess = { cookie: session.cookie, authorization: session.authorization || '' };
  try {
    const r = await bbGet(
      `/intencaoAusencia/consultarAusenciasSaldosFuncionario?matricula=${encodeURIComponent(matNum)}`,
      sess
    );
    return {
      ok: r.ok,
      httpStatus: r.statusCode,
      json: stripTextoFotoParticipante(r.json),
      thrown: null,
    };
  } catch (e) {
    return {
      ok: false,
      httpStatus: 0,
      json: null,
      thrown: String(e.message || e),
    };
  }
}

/**
 * @param {{ cookie: string, authorization?: string }} session
 * @param {string} matNum
 * @param {Array<{ ano: number, mes: number }>} meses
 */
export async function fetchListarAusenciasPorMeses(session, matNum, meses) {
  const sess = { cookie: session.cookie, authorization: session.authorization || '' };
  const listarAusenciasFuncionarioEmPeriodo = [];
  const errors = [];
  for (const { ano, mes } of meses) {
    let r6;
    try {
      r6 = await bbGet(
        `/intencaoAusencia/listarAusenciasFuncionarioEmPeriodo?ano=${ano}&matricula=${encodeURIComponent(matNum)}&mes=${mes}`,
        sess
      );
    } catch (e) {
      errors.push({
        step: 'listarAusenciasFuncionarioEmPeriodo',
        ano,
        mes,
        thrown: true,
        message: String(e.message || e),
      });
      listarAusenciasFuncionarioEmPeriodo.push({
        ano,
        mes,
        ok: false,
        httpStatus: 0,
        body: null,
      });
      continue;
    }
    listarAusenciasFuncionarioEmPeriodo.push({
      ano,
      mes,
      ok: r6.ok,
      httpStatus: r6.statusCode,
      body: r6.json,
    });
    if (!r6.ok) {
      errors.push({
        step: 'listarAusenciasFuncionarioEmPeriodo',
        ano,
        mes,
        httpStatus: r6.statusCode,
      });
    }
  }
  return { listarAusenciasFuncionarioEmPeriodo, errors };
}

/**
 * Meses a consultar em listarAusenciasFuncionarioEmPeriodo após mutação ou refresh parcial:
 * união da janela de planejamento com período extra (ex.: datas do registro/exclusão).
 *
 * @param {{ cookie: string, authorization?: string }} session
 * @param {string} matNum
 * @param {Record<string, unknown>} [periodoExtraOpcional]
 */
export async function resolverMesesIntencaoAusenciaParaRefresh(
  session,
  _matNum,
  periodoExtraOpcional = {}
) {
  const mesesMap = new Map();
  const sess = { cookie: session.cookie, authorization: session.authorization || '' };

  let r2;
  try {
    r2 = await bbGet(
      '/jornadaTrabalhoAusencias/recuperarInformacoesPlanejamentoAusencia',
      sess
    );
  } catch {
    r2 = { ok: false, json: null };
  }
  const meta = pickPlanejamentoMeta(r2.json);
  if (meta.dataInicial && meta.dataFinal) {
    addMesesToMap(mesesMap, monthsInRangeDots(meta.dataInicial, meta.dataFinal));
  }

  const diRaw =
    periodoExtraOpcional?.dataInicioAusencia ??
    periodoExtraOpcional?.dataInicio ??
    periodoExtraOpcional?.dataInicioFerias;
  const dfRaw =
    periodoExtraOpcional?.dataFimAusencia ??
    periodoExtraOpcional?.dataFim ??
    periodoExtraOpcional?.dataFimFerias;
  const di = diRaw != null ? String(diRaw).trim() : '';
  const df = dfRaw != null ? String(dfRaw).trim() : '';
  if (di && df) {
    addMesesToMap(mesesMap, monthsInRangeDots(di, df));
  }

  if (mesesMap.size === 0) {
    addMesesToMap(mesesMap, mesesCorrenteSaoPauloFallback());
  }

  return Array.from(mesesMap.values()).sort(
    (a, b) => a.ano * 12 + a.mes - (b.ano * 12 + b.mes)
  );
}

/**
 * Extrai { ano, mes } a partir de datas dd/mm/aaaa ou dd.mm.aaaa.
 * @param {Iterable<string>} dateStrings
 */
export function mesesUnicosFromDatasBR(dateStrings) {
  const map = new Map();
  for (const s of dateStrings) {
    if (!s || typeof s !== 'string') continue;
    const parts = String(s).trim().replace(/\//g, '.').split('.');
    if (parts.length !== 3) continue;
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    const year = Number(parts[2]);
    if (!day || !month || !year) continue;
    map.set(`${year}-${month}`, { ano: year, mes: month });
  }
  return [...map.values()].sort(
    (a, b) => a.ano * 12 + a.mes - (b.ano * 12 + b.mes)
  );
}

/**
 * Meses citados em autorizações pendentes (para também consultar intenções fora da janela do calendário).
 * @param {unknown} json
 */
export function mesesFromPendenciasAutorizacao(json) {
  const block = json?.data ?? json;
  if (!block || typeof block !== 'object') return [];
  const lista = /** @type {Record<string, unknown>} */ (block)
    .listaAutorizacaoPendente;
  if (!Array.isArray(lista)) return [];
  const datas = [];
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const x = /** @type {Record<string, unknown>} */ (item);
    if (x.dataInicioAusencia != null)
      datas.push(String(x.dataInicioAusencia));
    if (x.dataFimAusencia != null) datas.push(String(x.dataFimAusencia));
  }
  return mesesUnicosFromDatasBR(datas);
}

const ORIENTACOES_PARA_MODELO = {
  recuperarInformacoesPlanejamentoAusencia:
    'Inclui listaFuncionario: cada item é um colaborador (você e membros da equipe na mesma janela). Identifique cada pessoa por matriculaFuncionario e nomeFuncionario; listaAusencias traz os dias planejados na janela (dataInicial/dataFinal). Use para alinhar férias com a equipe sem depender de outra fonte.',
  recuperaPeriodoAquisicaoFerias:
    'Cada item de listaOcorrencia tem dataAquisicaoFerias (dd.mm.aaaa). Regra: compare sempre a data de hoje com dataAquisicaoFerias; se hoje for anterior a dataAquisicaoFerias, o colaborador ainda não adquiriu o direito aos dias de férias daquele período. O servidor também envia _direitoAquisitivoAdquirido e _interpretacaoDireitoAquisitivo por item (fuso America/Sao_Paulo).',
  consultarAusenciasSaldosFuncionario:
    'O campo textoFotoParticipante é omitido intencionalmente no contexto enviado ao modelo para reduzir tamanho.',
};

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 */
export async function buildFeriasContext(session) {
  const { cookie, authorization = '', attrs } = session;
  const chave = getAttrValue(attrs, 'chaveFuncionario', 'ibm-nativeid');
  const uid = getAttrValue(attrs, 'uid');
  const matNum = digitsMatricula(attrs);
  if (!matNum) {
    return {
      ok: false,
      errors: [{ step: 'sso', message: 'Matrícula não encontrada nos atributos SSO' }],
      data: null,
    };
  }

  const sess = { cookie, authorization };
  const errors = [];

  const ssoNome =
    getAttrValue(attrs, 'displayname', 'nomeFuncionario') ||
    getAttrValue(attrs, 'nomeFuncionario') ||
    getAttrValue(attrs, 'sn') ||
    '';

  const out = {
    sso: {
      nome: ssoNome,
      chaveFuncionario: chave,
      uid,
      matriculaNumerica: matNum,
    },
    buscarFuncionario: null,
    recuperarInformacoesPlanejamentoAusencia: null,
    consultarAusenciasSaldosFuncionario: null,
    recuperaPeriodoAquisicaoFerias: null,
    listarFeriadosEmPeriodoUnidadeOrganizacional: null,
    listarAusenciasFuncionarioEmPeriodo: [],
    listarPendenciasAvisoFeriasFuncionario: null,
    tiposPlanejamentoAusenciaRegistravel: null,
    _planejamentoMeta: null,
    _orientacoesParaModelo: ORIENTACOES_PARA_MODELO,
  };

  let r1;
  try {
    r1 = await bbGet(
      `/informacoesGerais/buscarFuncionario?chaveFuncionario=${encodeURIComponent(matNum)}`,
      sess
    );
    if (!r1.ok && chave && String(chave).trim().toUpperCase() !== matNum) {
      r1 = await bbGet(
        `/informacoesGerais/buscarFuncionario?chaveFuncionario=${encodeURIComponent(String(chave).trim())}`,
        sess
      );
    }
  } catch (e) {
    errors.push({
      step: 'buscarFuncionario',
      thrown: true,
      message: String(e.message || e),
    });
    r1 = { ok: false, statusCode: 0, json: null };
  }
  out.buscarFuncionario = r1.json;
  if (!r1.ok) {
    errors.push({ step: 'buscarFuncionario', httpStatus: r1.statusCode });
  }

  let r2;
  try {
    r2 = await bbGet(
      '/jornadaTrabalhoAusencias/recuperarInformacoesPlanejamentoAusencia',
      sess
    );
  } catch (e) {
    errors.push({
      step: 'recuperarInformacoesPlanejamentoAusencia',
      thrown: true,
      message: String(e.message || e),
    });
    r2 = { ok: false, statusCode: 0, json: null };
  }
  out.recuperarInformacoesPlanejamentoAusencia = r2.json;
  if (!r2.ok) {
    errors.push({
      step: 'recuperarInformacoesPlanejamentoAusencia',
      httpStatus: r2.statusCode,
    });
  }

  const meta = pickPlanejamentoMeta(r2.json);
  out._planejamentoMeta = meta;

  let rPending;
  try {
    rPending = await bbPost(
      '/jornadaTrabalhoAusencias/listarPendenciasAvisoFeriasFuncionario',
      JSON.stringify(Number(matNum)),
      sess
    );
  } catch (e) {
    errors.push({
      step: 'listarPendenciasAvisoFeriasFuncionario',
      thrown: true,
      message: String(e.message || e),
    });
    rPending = { ok: false, statusCode: 0, json: null };
  }
  out.listarPendenciasAvisoFeriasFuncionario = rPending.json;
  if (!rPending.ok) {
    errors.push({
      step: 'listarPendenciasAvisoFeriasFuncionario',
      httpStatus: rPending.statusCode,
    });
  }

  let r3;
  r3 = await fetchConsultarAusenciasSaldosFuncionario(session, matNum);
  out.consultarAusenciasSaldosFuncionario = r3.json;
  if (!r3.ok) {
    errors.push({
      step: 'consultarAusenciasSaldosFuncionario',
      httpStatus: r3.httpStatus,
      ...(r3.thrown ? { message: r3.thrown } : {}),
    });
  }

  let r4;
  try {
    r4 = await bbGet(
      `/licencaFerias/recuperaPeriodoAquisicaoFerias?codigoMatriculaFuncionario=${encodeURIComponent(matNum)}&indicadorGestor=N`,
      sess
    );
  } catch (e) {
    errors.push({
      step: 'recuperaPeriodoAquisicaoFerias',
      thrown: true,
      message: String(e.message || e),
    });
    r4 = { ok: false, statusCode: 0, json: null };
  }
  out.recuperaPeriodoAquisicaoFerias = enrichRecuperaPeriodoAquisicaoFerias(
    r4.json
  );
  if (!r4.ok) {
    errors.push({
      step: 'recuperaPeriodoAquisicaoFerias',
      httpStatus: r4.statusCode,
    });
  }

  if (meta.codUor && meta.dataInicial && meta.dataFinal) {
    let r5;
    try {
      r5 = await bbGet(
        `/jornadaTrabalhoAusencias/listarFeriadosEmPeriodoUnidadeOrganizacional?codUor=${encodeURIComponent(String(meta.codUor))}&dataInicial=${encodeURIComponent(String(meta.dataInicial))}&dataFinal=${encodeURIComponent(String(meta.dataFinal))}`,
        sess
      );
    } catch (e) {
      errors.push({
        step: 'listarFeriadosEmPeriodoUnidadeOrganizacional',
        thrown: true,
        message: String(e.message || e),
      });
      r5 = { ok: false, statusCode: 0, json: null };
    }
    out.listarFeriadosEmPeriodoUnidadeOrganizacional = r5.json;
    if (!r5.ok) {
      errors.push({
        step: 'listarFeriadosEmPeriodoUnidadeOrganizacional',
        httpStatus: r5.statusCode,
      });
    }
  } else {
    errors.push({
      step: 'listarFeriadosEmPeriodoUnidadeOrganizacional',
      skipped: true,
      reason:
        'codUor ou datas da janela ausentes em recuperarInformacoesPlanejamentoAusencia',
    });
  }

  if (meta.dataInicial && meta.dataFinal) {
    const mesesMap = new Map();
    for (const m of monthsInRangeDots(meta.dataInicial, meta.dataFinal)) {
      mesesMap.set(`${m.ano}-${m.mes}`, m);
    }
    for (const m of mesesFromPendenciasAutorizacao(rPending.json)) {
      mesesMap.set(`${m.ano}-${m.mes}`, m);
    }
    const months = Array.from(mesesMap.values()).sort(
      (a, b) => a.ano * 12 + a.mes - (b.ano * 12 + b.mes)
    );
    const pack = await fetchListarAusenciasPorMeses(session, matNum, months);
    out.listarAusenciasFuncionarioEmPeriodo = pack.listarAusenciasFuncionarioEmPeriodo;
    for (const e of pack.errors) {
      errors.push(e);
    }
  } else {
    const months = mesesFromPendenciasAutorizacao(rPending.json);
    if (months.length > 0) {
      const pack = await fetchListarAusenciasPorMeses(session, matNum, months);
      out.listarAusenciasFuncionarioEmPeriodo = pack.listarAusenciasFuncionarioEmPeriodo;
      for (const e of pack.errors) {
        errors.push(e);
      }
    }
  }

  let tiposRes;
  try {
    tiposRes = await listarTiposPlanejamentoAusenciaRegistravel(sess);
    if (tiposRes.ok && tiposRes.body && typeof tiposRes.body === 'object') {
      out.tiposPlanejamentoAusenciaRegistravel = tiposRes.body;
    } else {
      errors.push({
        step: 'op2137611v2-4.7.0',
        httpStatus: tiposRes?.httpStatus ?? 0,
        message:
          tiposRes?.thrown ||
          (tiposRes?.ok === false
            ? 'Falha ao listar tipos de ausência passiveis de registro (IIB).'
            : undefined),
        warning: true,
      });
    }
  } catch (e) {
    errors.push({
      step: 'op2137611v2-4.7.0',
      thrown: true,
      message: String(e.message || e),
      warning: true,
    });
  }

  const critical = errors.filter((e) => !e.skipped && !e.warning);
  return {
    ok: critical.length === 0,
    errors,
    data: out,
  };
}
