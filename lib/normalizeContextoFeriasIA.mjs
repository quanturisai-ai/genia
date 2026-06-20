/**
 * Normaliza o resultado de buildFeriasContext para o contrato contextoFeriasIA
 * (sem PII ampliada, sem ruído de API — apenas o necessário para o modelo).
 */

export const VERSAO_NORMALIZACAO = '1.0';

const FONTES_VERDADE = {
  saldos: 'consultarAusenciasSaldosFuncionario',
  periodosAquisitivos: 'recuperaPeriodoAquisicaoFerias',
  planejamentos: 'listarAusenciasFuncionarioEmPeriodo',
  pendencias: 'listarPendenciasAvisoFeriasFuncionario',
  feriados: 'listarFeriadosEmPeriodoUnidadeOrganizacional',
  validacaoPlanejamento: 'validarPlanejamento',
  inclusaoPlanejamento: 'incluirPeriodoFerias',
  tiposAusenciaRegistraveis: 'op2137611v2-4.7.0',
};

const REGRAS_PARA_IA = [
  'Não calcular saldos.',
  'Não somar férias, abono e folga.',
  'Usar consultarAusenciasSaldosFuncionario como fonte da verdade para saldos.',
  'Usar recuperaPeriodoAquisicaoFerias como fonte da verdade para períodos aquisitivos.',
  'Não tratar período futuro/em aquisição como saldo de férias disponível atual.',
  'Tratar período futuro apenas como candidato à antecipação, se aplicável.',
  'Validar qualquer planejamento antes de incluir.',
  'Não considerar planejamentos vazios, excluídos, cancelados ou não autorizados como ativos.',
  'Não confirmar registro sem sucesso de incluirPeriodoFerias (ferramenta registrar_ferias).',
  'Tipos de ausência passiveis de registro na jornada vêm da operação IIB op2137611v2-4.7.0 (tiposPlanejamentoAusenciaRegistraveis).',
  'Pendências são alertas operacionais, não saldos.',
];

/** @param {unknown} v */
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * @param {unknown} json
 * @returns {Record<string, unknown>|null}
 */
function unwrapBlock(json) {
  if (!json || typeof json !== 'object') return null;
  const d = /** @type {any} */ (json).data;
  if (d != null && typeof d === 'object' && !Array.isArray(d)) return d;
  return /** @type {Record<string, unknown>} */ (json);
}

/**
 * @param {string|number|undefined|null} s
 * @returns {string}
 */
function formatDataBRSlash(s) {
  if (s == null || s === '') return '';
  const t = String(s).trim();
  if (t.includes('/')) {
    const p = t.split('/');
    if (p.length === 3) {
      const [d, m, y] = p;
      return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    }
    return t;
  }
  const p = t.replace(/\//g, '.').split('.');
  if (p.length !== 3) return t;
  const [d, m, y] = p;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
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

function parseDataBRFlexible(s) {
  const p = String(s || '')
    .trim()
    .replace(/\//g, '.')
    .split('.');
  if (p.length !== 3) return null;
  const day = Number(p[0]);
  const month = Number(p[1]);
  const year = Number(p[2]);
  if (!day || !month || !year) return null;
  return new Date(year, month - 1, day);
}

/** Remove chaves sensíveis/ruído recursivamente (foto, etc.). */
function stripForCalendar(value) {
  if (value == null) return value;
  if (Array.isArray(value)) return value.map(stripForCalendar);
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (
        k === 'textoFotoParticipante' ||
        k === 'avatarUrl' ||
        k === 'textoFoto' ||
        k === 'fotoBase64'
      )
        continue;
      out[k] = stripForCalendar(v);
    }
    return out;
  }
  return value;
}

/**
 * @param {Array<{ step?: string, httpStatus?: number, message?: string, skipped?: boolean, warning?: boolean, reason?: string }>} errors
 */
export function buildErrosColeta(errors) {
  if (!Array.isArray(errors)) return [];
  return errors
    .filter((e) => e && !e.skipped && !e.warning)
    .map((e) => ({
      step: e.step || 'desconhecido',
      httpStatus: e.httpStatus,
      message: e.message,
      reason: e.reason,
    }));
}

/**
 * @param {Record<string, unknown>|null} block
 * @param {{ sso?: Record<string, unknown> }} ctx
 */
function normalizeFuncionario(block, ctx) {
  const sso = ctx.sso || {};
  const pick = (keys) => {
    for (const k of keys) {
      if (block && block[k] != null && String(block[k]).trim() !== '') {
        return block[k];
      }
    }
    return undefined;
  };

  const nome =
    pick(['nomeFuncionario', 'nome', 'nomeCompleto']) ?? sso.nome ?? '';
  const matricula =
    pick(['matricula', 'codigoMatriculaFuncionario', 'codMatricula']) ??
    sso.matriculaNumerica ??
    '';
  const matriculaFormatada =
    pick(['matriculaFormatada', 'matriculaComDv', 'matriculaDV']) ?? '';

  const out = {
    nome: String(nome || ''),
    matricula: String(matricula || ''),
    matriculaFormatada: matriculaFormatada
      ? String(matriculaFormatada)
      : undefined,
    cargo: pick(['nomeCargo', 'cargo', 'funcao']) ?? undefined,
    situacao:
      pick(['nomeSituacaoFuncional', 'situacao', 'descricaoSituacao']) ??
      undefined,
    dataPosse: formatDataBRSlash(
      /** @type {string} */ (pick(['dataPosse', 'dataDePosse']) ?? '')
    ),
    dependenciaLocalizacao:
      pick([
        'dependenciaLocalizacao',
        'nomeDependencia',
        'nomeUnidade',
        'dependencia',
      ]) ?? undefined,
    codDependenciaLocalizacao: num(
      pick(['codDependenciaLocalizacao', 'codigoDependencia'])
    ),
    codUor: num(pick(['codUor', 'codigoUor', 'codigoUnidadeOrganizacional'])),
    uf: pick(['uf', 'siglaUf']) ?? undefined,
    funcaoLocalizacao:
      pick(['funcaoLocalizacao', 'nomeFuncao', 'funcao']) ?? undefined,
  };

  for (const k of Object.keys(out)) {
    if (out[k] === undefined || out[k] === '' || out[k] === 0) {
      if (
        k !== 'codUor' &&
        k !== 'codDependenciaLocalizacao' &&
        k !== 'matricula'
      ) {
        delete out[k];
      }
    }
  }
  return out;
}

/**
 * @param {Record<string, unknown>|null} block
 */
function normalizeSaldos(block) {
  const b = block || {};
  const pick = (keys) => {
    for (const k of keys) {
      if (b[k] != null && b[k] !== '') return b[k];
    }
    return undefined;
  };

  const dataBase =
    pick([
      'dataBaseAtualizacao',
      'dataAtualizacaoSaldo',
      'dataReferenciaSaldo',
      'dataBase',
    ]) ?? '';

  const feriasDias = num(
    pick([
      'quantidadeSaldoTotalFerias',
      'quantidadeSaldoFerias',
      'saldoTotalFerias',
    ])
  );
  const feriasPlan = num(
    pick([
      'quantidadeDiaFeriasPlanejado',
      'quantidadeDiasFeriasPlanejado',
      'diasFeriasPlanejados',
    ])
  );

  return {
    fonteVerdade: FONTES_VERDADE.saldos,
    dataBaseAtualizacao: dataBase ? String(dataBase) : undefined,
    ferias: {
      diasDisponiveis: feriasDias,
      diasPlanejados: feriasPlan,
      explicacaoIA:
        'Saldo de férias já calculado pelo sistema. Não recalcular.',
    },
    abono: {
      diasDisponiveis: num(
        pick(['quantidadeSaldoTotalAbono', 'saldoTotalAbono'])
      ),
      abonoAnterior: num(pick(['quantidadeAbonoAnterior'])),
      abonoAtual: num(pick(['quantidadeAbonoAtual'])),
      abonoVencido: num(pick(['quantidadeAbonoVencido'])),
      abonoPlanejado: num(
        pick([
          'quantidadeAbonoTotalPlanejado',
          'quantidadeAbonoPlanejado',
        ])
      ),
      explicacaoIA: 'Abono não é férias. Não somar com férias.',
    },
    folga: {
      diasDisponiveis: num(
        pick(['quantidadeSaldoTotalFolga', 'saldoTotalFolga'])
      ),
      folgaComum: num(pick(['quantidadeFolgaComum'])),
      folgaJusticaEleitoral: num(
        pick(['quantidadeFolgaJusticaEleitoral'])
      ),
      folgaPlantao: num(pick(['quantidadeFolgaPlantao'])),
      folgaPlanejada: num(
        pick([
          'quantidadeFolgaTotalPlanejado',
          'quantidadeFolgaPlanejada',
        ])
      ),
      explicacaoIA: 'Folga não é férias. Não somar com férias.',
    },
    licencaPremio: {
      diasDisponiveis: num(
        pick([
          'quantidadeSaldoTotalLicencaPremio',
          'quantidadeSaldoLicencaPremio',
        ])
      ),
    },
  };
}

/**
 * @param {Record<string, unknown>} item
 * @param {number} prioridadeUso
 */
function mapPeriodoItem(item, prioridadeUso) {
  const anoIni = num(item.anoInicioAquisicao);
  const anoFim = num(item.anoFimAquisicao);
  const rotulo =
    anoIni && anoFim ? `${anoIni}/${anoFim}` : String(item.codigoPeriodo ?? '');

  const dataAquis = formatDataBRSlash(
    /** @type {string} */ (
      item.dataAquisicaoFerias ??
      item.dataAquisicao ??
      ''
    )
  );
  const dataLim = formatDataBRSlash(
    /** @type {string} */ (item.dataLimiteFerias ?? item.dataLimiteUso ?? '')
  );

  let direitoFlag;
  if (
    item._direitoAquisitivoAdquirido === true ||
    item._direitoAquisitivoAdquirido === false
  ) {
    direitoFlag = item._direitoAquisitivoAdquirido;
  } else {
    const da = item.dataAquisicaoFerias ?? item.dataAquisicao;
    const d = parseDataBRFlexible(String(da || ''));
    direitoFlag = !d || hojeCalendarEmSaoPaulo() >= d;
  }

  const saldoDias = num(
    item.quantidadeSaldoDiaFerias ??
      item.quantidadeSaldoDiaFeriasFerias ??
      item.saldoDiaFerias
  );
  const diasAdq = num(
    item.quantidadeDiaAquisicaoFerias ??
      item.quantidadeDiasAdquiridos ??
      item.quantidadeDiaAquisicao
  );
  const saldoConv = num(
    item.quantidadeSaldoConversaoEspecie ?? item.saldoConversaoEspecie
  );

  const podeUsarAgora = direitoFlag === true && saldoDias > 0;

  let estadoIA = 'INDEFINIDO';
  if (!direitoFlag) estadoIA = 'FUTURO_EM_AQUISICAO';
  else if (saldoDias > 0) estadoIA = 'DISPONIVEL';
  else estadoIA = 'ADQUIRIDO_SEM_SALDO_RESTANTE';

  const base = {
    rotulo,
    anoInicioAquisicao: anoIni || undefined,
    anoFimAquisicao: anoFim || undefined,
    dataAquisicao: dataAquis || undefined,
    dataLimiteUso: dataLim || undefined,
    saldoConversaoEspecie: saldoConv || undefined,
    direitoAdquirido: direitoFlag,
    podeUsarAgora,
    estadoIA,
    prioridadeUso,
    explicacaoIA:
      estadoIA === 'FUTURO_EM_AQUISICAO'
        ? 'Período futuro/em aquisição. Não tratar como saldo de férias disponível agora.'
        : estadoIA === 'DISPONIVEL'
          ? 'Período adquirido, com saldo disponível para planejamento.'
          : 'Período adquirido sem saldo de férias restante neste período (conferir sistema).',
  };

  if (!direitoFlag) {
    const saldoPrev = num(
      item.quantidadeSaldoFeriasProximo ??
        item.quantidadeSaldoDiaFerias ??
        diasAdq
    );
    const diasPrev = diasAdq || num(item.quantidadeDiaAdquiridoProximo ?? 30);
    return {
      ...base,
      diasPrevistos: diasPrev,
      saldoPrevisto: saldoPrev,
      saldoDisponivelComoFeriasAdquiridas: 0,
    };
  }

  return {
    ...base,
    diasAdquiridos: diasAdq || undefined,
    saldoDiasFerias: saldoDias,
  };
}

/**
 * @param {unknown} raw
 */
function normalizePeriodosAquisitivos(raw) {
  const block = unwrapBlock(raw);
  const listaRaw = block?.listaOcorrencia ?? block?.listaPeriodo;
  const lista = Array.isArray(listaRaw)
    ? listaRaw
        .filter((x) => x && typeof x === 'object')
        .map((item, i) =>
          mapPeriodoItem(/** @type {Record<string, unknown>} */ (item), i + 1)
        )
    : [];

  const dataRef = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  const candidatoPadrao = lista.find(
    (p) => p.direitoAdquirido === true && p.podeUsarAgora === true
  );
  const padraoRotulo =
    candidatoPadrao?.rotulo ||
    lista.find((p) => p.estadoIA === 'DISPONIVEL')?.rotulo ||
    lista[0]?.rotulo;

  return {
    fonteVerdade: FONTES_VERDADE.periodosAquisitivos,
    dataReferencia: dataRef,
    periodoPadraoParaPlanejamento: padraoRotulo || undefined,
    lista,
  };
}

/** Célula de calendário diário (recuperarInformacoesPlanejamentoAusencia), não é período de intenção. */
function looksLikeCalendarioDiaCell(obj) {
  if (!obj || typeof obj !== 'object') return false;
  const r = /** @type {Record<string, unknown>} */ (obj);
  if (typeof r.data !== 'string') return false;
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(String(r.data).trim())) return false;
  return 'dia' in r || 'feriado' in r || 'tipoSinalizador' in r;
}

/** Bloco de colaborador na visão de equipe (listaFuncionario + listaAusencias por dia). */
function looksLikeFuncionarioEquipeBlock(obj) {
  if (!obj || typeof obj !== 'object') return false;
  const r = /** @type {Record<string, unknown>} */ (obj);
  return (
    Array.isArray(r.listaAusencias) &&
    (typeof r.matriculaFuncionario === 'string' ||
      typeof r.matriculaFuncionario === 'number')
  );
}

/**
 * Linha de intenção/planejamento retornada por listarAusenciasFuncionarioEmPeriodo (formatos variados).
 * @param {unknown} obj
 */
function looksLikePlanejamentoRow(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (looksLikeCalendarioDiaCell(obj)) return false;
  if (looksLikeFuncionarioEquipeBlock(obj)) return false;
  const r = /** @type {Record<string, unknown>} */ (obj);
  if (Array.isArray(r.listaAusencias) && 'nomeFuncionario' in r) return false;
  const codSit = num(
    r.codigoSituacao ?? r.codigoTipoEstadoFuncional ?? r.codigoEstadoFuncional
  );
  const hasPeriodo =
    (r.dataInicio != null && String(r.dataInicio).trim() !== '') ||
    (r.dataInicioAusencia != null && String(r.dataInicioAusencia).trim() !== '');
  const hasNome =
    String(r.nomeSituacao ?? r.nomeEstadoFuncional ?? r.descricaoSituacao ?? '').trim() !==
    '';
  return (
    'numeroSequencial' in r ||
    'numeroSequencialPlanejamento' in r ||
    'numeroSequencialIntencao' in r ||
    'codigoEstadoPlanejamento' in r ||
    codSit > 0 ||
    hasPeriodo ||
    hasNome
  );
}

/**
 * @param {unknown} arr
 */
function isPlanejamentoApiArray(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return false;
  let hits = 0;
  let cells = 0;
  for (const el of arr) {
    if (!el || typeof el !== 'object') continue;
    if (looksLikeCalendarioDiaCell(el)) {
      cells++;
      continue;
    }
    if (looksLikeFuncionarioEquipeBlock(el)) return false;
    if (looksLikePlanejamentoRow(el)) hits++;
  }
  if (cells > 0 && hits === 0) return false;
  return hits > 0;
}

/**
 * @param {Record<string, unknown>} r
 */
function planejamentoRowDedupeKey(r) {
  const seq = num(
    r.numeroSequencial ??
      r.numeroSequencialPlanejamento ??
      r.numeroSequencialIntencao
  );
  const di = String(
    r.dataInicio ?? r.dataInicioAusencia ?? r.dtInicio ?? ''
  ).trim();
  const df = String(
    r.dataFim ?? r.dataFimAusencia ?? r.dtFim ?? r.dtTermino ?? ''
  ).trim();
  const cod = num(
    r.codigoSituacao ?? r.codigoTipoEstadoFuncional ?? r.codigoEstadoFuncional
  );
  return `${seq}|${di}|${df}|${cod}`;
}

/**
 * @param {unknown} body
 * @returns {unknown[]}
 */
function extractAusenciasRows(body) {
  /** @type {unknown[]} */
  const collected = [];

  function dedupeRows(rows) {
    const map = new Map();
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = /** @type {Record<string, unknown>} */ (row);
      const key = planejamentoRowDedupeKey(r);
      if (!map.has(key)) map.set(key, row);
    }
    return [...map.values()];
  }

  function visit(node, depth) {
    if (depth > 12 || node == null) return;
    if (Array.isArray(node)) {
      if (isPlanejamentoApiArray(node)) {
        for (const row of node) {
          if (row && typeof row === 'object') collected.push(row);
        }
        return;
      }
      for (const el of node) visit(el, depth + 1);
      return;
    }
    if (typeof node === 'object') {
      for (const v of Object.values(
        /** @type {Record<string, unknown>} */ (node)
      )) {
        visit(v, depth + 1);
      }
    }
  }

  if (Array.isArray(body)) {
    if (isPlanejamentoApiArray(body)) {
      for (const row of body) {
        if (row && typeof row === 'object') collected.push(row);
      }
    } else {
      for (const el of body) visit(el, 0);
    }
    return dedupeRows(collected);
  }

  visit(body, 0);
  return dedupeRows(collected);
}

/**
 * @param {unknown} row
 */
function isPlanejamentoVazioTecnico(row) {
  if (!row || typeof row !== 'object') return true;
  const r = /** @type {Record<string, unknown>} */ (row);
  const seq = num(
    r.numeroSequencial ??
      r.numeroSequencialPlanejamento ??
      r.numeroSequencialIntencao
  );
  const di = String(
    r.dataInicio ?? r.dataInicioAusencia ?? r.dtInicio ?? ''
  ).trim();
  const df = String(
    r.dataFim ?? r.dataFimAusencia ?? r.dtFim ?? r.dtTermino ?? ''
  ).trim();
  const qd = num(r.quantidadeDias);
  const cod = num(
    r.codigoSituacao ?? r.codigoTipoEstadoFuncional ?? r.codigoEstadoFuncional
  );
  const nome = String(
    r.nomeSituacao ?? r.nomeEstadoFuncional ?? r.descricaoSituacao ?? ''
  ).trim();
  return seq === 0 && di === '' && df === '' && qd === 0 && cod === 0 && nome === '';
}

function parseIndicadorDespacho(v) {
  if (v === true) return true;
  const s = String(v ?? '').trim().toUpperCase();
  return s === 'S' || s === 'SIM' || s === 'Y' || s === '1';
}

/**
 * @param {Record<string, unknown>} row
 */
function mapPlanejamentoRow(row) {
  const seq = num(
    row.numeroSequencial ??
      row.numeroSequencialPlanejamento ??
      row.numeroSequencialIntencao
  );
  const codEst = num(
    row.codigoEstadoPlanejamento ?? row.codigoEstadoIntencao
  );
  const nomeSit = String(
    row.nomeSituacao ?? row.nomeEstadoFuncional ?? row.descricaoSituacao ?? ''
  ).toUpperCase();
  const desp = parseIndicadorDespacho(row.indicadorDespachoEfetivado);
  let estadoIA = 'REGISTRADO';
  if (!desp && (codEst === 1 || nomeSit.includes('PLANEJ'))) {
    estadoIA = 'PENDENTE_AUTORIZACAO';
  }
  if (
    nomeSit.includes('CANCEL') ||
    nomeSit.includes('EXCLU') ||
    nomeSit.includes('INDEFER')
  ) {
    estadoIA = 'NAO_ATIVO';
  }

  const dataInicio = String(
    row.dataInicio ?? row.dataInicioAusencia ?? row.dtInicio ?? ''
  );
  const dataFim = String(
    row.dataFim ?? row.dataFimAusencia ?? row.dtFim ?? row.dtTermino ?? ''
  );

  return {
    numeroSequencial: seq,
    dataInicio: formatDataBRSlash(dataInicio),
    dataFim: formatDataBRSlash(dataFim),
    quantidadeDias: num(row.quantidadeDias),
    codigoSituacao: num(
      row.codigoSituacao ??
        row.codigoTipoEstadoFuncional ??
        row.codigoEstadoFuncional
    ),
    nomeSituacao: String(
      row.nomeSituacao ?? row.nomeEstadoFuncional ?? row.descricaoSituacao ?? ''
    ),
    codigoEstadoPlanejamento: codEst,
    indicadorDespachoEfetivado: desp,
    estadoIA,
    considerarComoPlanejamentoAtivo: estadoIA !== 'NAO_ATIVO' && seq > 0,
  };
}

/**
 * Localiza um planejamento pelo número sequencial em vários retornos mensais de
 * listarAusenciasFuncionarioEmPeriodo (abono/folga não respondem em licencaFerias/consultarFerias).
 *
 * @param {Array<{ ano?: unknown, mes?: unknown, body?: unknown }>} packs
 * @param {number} seqNum
 */
export function findPlanejamentoPorSequencialEmListarMeses(packs, seqNum) {
  if (!Array.isArray(packs) || !Number.isFinite(seqNum) || seqNum <= 0) return null;
  for (const pack of packs) {
    const rows = extractAusenciasRows(pack?.body);
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = /** @type {Record<string, unknown>} */ (row);
      const seq = num(
        r.numeroSequencial ??
          r.numeroSequencialPlanejamento ??
          r.numeroSequencialIntencao
      );
      if (seq !== seqNum) continue;
      return {
        ano: num(pack.ano),
        mes: num(pack.mes),
        raw: r,
        mapped: mapPlanejamentoRow(r),
      };
    }
  }
  return null;
}

/**
 * @param {unknown} listarArr
 */
function normalizePlanejamentos(listarArr) {
  const ativos = [];
  const pendentes = [];
  const historicosNaoAtivos = [];
  const itensIgnorados = [];

  if (!Array.isArray(listarArr)) {
    return { ativos, pendentes, historicosNaoAtivos, itensIgnorados };
  }

  for (const pack of listarArr) {
    const ano = pack?.ano;
    const mes = pack?.mes;
    const rows = extractAusenciasRows(pack?.body);
    for (const row of rows) {
      if (isPlanejamentoVazioTecnico(row)) {
        itensIgnorados.push({
          motivo: 'VAZIO_TECNICO',
          ano,
          mes,
          descricao:
            'Retorno técnico vazio descartado. Não há planejamento ativo neste recorte.',
        });
        continue;
      }
      const m = mapPlanejamentoRow(
        /** @type {Record<string, unknown>} */ (row)
      );
      if (m.estadoIA === 'NAO_ATIVO') {
        historicosNaoAtivos.push(m);
      } else if (m.estadoIA === 'PENDENTE_AUTORIZACAO') {
        pendentes.push(m);
      } else if (m.considerarComoPlanejamentoAtivo) {
        ativos.push(m);
      } else {
        historicosNaoAtivos.push(m);
      }
    }
  }

  return { ativos, pendentes, historicosNaoAtivos, itensIgnorados };
}

/**
 * @param {unknown} raw
 */
function normalizePendencias(raw) {
  const block = unwrapBlock(raw) || raw;
  if (!block || typeof block !== 'object') {
    return {
      fonte: FONTES_VERDADE.pendencias,
      quantidadeTotal: 0,
      autorizacoesPendentes: [],
      avisosPendentes: [],
      semPlanejamento: [],
    };
  }
  const b = /** @type {Record<string, unknown>} */ (block);

  const pickList = (keys) => {
    for (const k of keys) {
      const v = b[k];
      if (Array.isArray(v)) return v;
    }
    return [];
  };

  const mapAuth = (item) => {
    if (!item || typeof item !== 'object') return null;
    const x = /** @type {Record<string, unknown>} */ (item);
    return {
      numeroSequencialPlanejamentoAutorizacao: num(
        x.numeroSequencialPlanejamentoAutorizacao ??
          x.numeroSequencialPlanejamento ??
          x.numeroSequencial
      ),
      codigoEstadoFuncional: num(x.codigoEstadoFuncional),
      nomeEstadoFuncional: String(
        x.nomeEstadoFuncional ?? x.nomeSituacao ?? ''
      ),
      dataInicioAusencia: formatDataBRSlash(
        String(x.dataInicioAusencia ?? x.dataInicio ?? '')
      ),
      dataFimAusencia: formatDataBRSlash(
        String(x.dataFimAusencia ?? x.dataFim ?? '')
      ),
      dataLimiteAutorizacao: formatDataBRSlash(
        String(x.dataLimiteAutorizacao ?? x.dataLimite ?? '')
      ),
    };
  };

  const autorizacoesPendentes = pickList([
    'listaAutorizacaoPendente',
    'autorizacoesPendentes',
    'pendenciasAutorizacao',
    'listaPendenciaAutorizacao',
  ])
    .map(mapAuth)
    .filter(Boolean);

  const avisosPendentes = pickList([
    'listaAvisoPendente',
    'avisosPendentes',
    'listaPendenciaAviso',
  ]).filter((x) => x && typeof x === 'object');

  const semPlanejamento = pickList([
    'listaSemPlanejamento',
    'semPlanejamento',
    'listaPendenciaPlanejamento',
  ]).filter((x) => x && typeof x === 'object');

  const quantidadeTotal = num(
    b.quantidadeTotal ??
      b.totalPendencias ??
      autorizacoesPendentes.length +
        avisosPendentes.length +
        semPlanejamento.length
  );

  return {
    fonte: FONTES_VERDADE.pendencias,
    quantidadeTotal:
      quantidadeTotal ||
      autorizacoesPendentes.length +
        avisosPendentes.length +
        semPlanejamento.length,
    autorizacoesPendentes,
    avisosPendentes,
    semPlanejamento,
    regraIA: 'Pendência não é saldo. Pendência é alerta operacional.',
  };
}

/**
 * @param {unknown} rawFeriados
 * @param {{ codUor?: unknown, dataInicial?: unknown, dataFinal?: unknown }} meta
 */
function normalizeFeriados(rawFeriados, meta) {
  const block = unwrapBlock(rawFeriados) || rawFeriados;
  const datas = new Set();

  const collect = (v) => {
    if (v == null) return;
    if (typeof v === 'string' && v.trim()) {
      datas.add(formatDataBRSlash(v));
      return;
    }
    if (typeof v === 'object' && !Array.isArray(v)) {
      const o = /** @type {Record<string, unknown>} */ (v);
      const d =
        o.dataFeriado ??
        o.data ??
        o.dataFeriadoFormatada ??
        o.dataReferencia;
      if (d) collect(String(d));
    }
  };

  if (Array.isArray(block)) {
    for (const x of block) collect(x);
  } else if (block && typeof block === 'object') {
    const o = /** @type {Record<string, unknown>} */ (block);
    for (const k of [
      'listaFeriado',
      'listaFeriados',
      'feriados',
      'datas',
      'lista',
    ]) {
      const arr = o[k];
      if (Array.isArray(arr)) {
        for (const x of arr) collect(x);
      }
    }
  }

  return {
    fonte: FONTES_VERDADE.feriados,
    codUor: meta.codUor != null ? num(meta.codUor) : undefined,
    periodoConsultado: {
      inicio: formatDataBRSlash(String(meta.dataInicial ?? '')),
      fim: formatDataBRSlash(String(meta.dataFinal ?? '')),
    },
    datas: [...datas].filter(Boolean),
    usoPelaIA:
      'Apoiar explicação e alertas. A decisão final vem de validarPlanejamento.',
  };
}

/**
 * Filtra dias em listaAusencias mantendo apenas entradas com indício de ausência.
 * @param {unknown} listaAusencias
 */
function slimListaAusenciasDias(listaAusencias) {
  if (!Array.isArray(listaAusencias)) return [];
  const out = [];
  for (const dia of listaAusencias) {
    if (!dia || typeof dia !== 'object') continue;
    const d = /** @type {Record<string, unknown>} */ (dia);
    const tem =
      (Array.isArray(d.listaAusenciaDia) && d.listaAusenciaDia.length > 0) ||
      d.indicadorAusencia === true ||
      num(d.quantidadeAusencia) > 0 ||
      String(d.codigoSituacaoDia ?? '').trim() !== '';
    if (tem) out.push(stripForCalendar(dia));
  }
  return out;
}

/**
 * @param {unknown} rawPlanejamento
 * @param {{ codUor?: unknown, dataInicial?: unknown, dataFinal?: unknown }} meta
 */
function normalizeCalendarioPlanejamento(rawPlanejamento, meta) {
  const d = unwrapBlock(rawPlanejamento) || rawPlanejamento;
  if (!d || typeof d !== 'object') return null;
  const o = /** @type {Record<string, unknown>} */ (d);

  const textoPeriodoFatal = String(
    o.textoPeriodoFatal ??
      o.textoPeriodo ??
      o.periodoFatal ??
      ''
  );

  const listaFuncionarioRaw = o.listaFuncionario;
  const listaFuncionario = [];
  if (Array.isArray(listaFuncionarioRaw)) {
    for (const f of listaFuncionarioRaw) {
      if (!f || typeof f !== 'object') continue;
      const fx = /** @type {Record<string, unknown>} */ (f);
      listaFuncionario.push({
        matriculaFuncionario: String(
          fx.matriculaFuncionario ?? fx.codigoMatriculaFuncionario ?? ''
        ),
        nomeFuncionario: String(
          fx.nomeFuncionario ?? fx.nome ?? ''
        ),
        listaAusencias: slimListaAusenciasDias(fx.listaAusencias),
      });
    }
  }

  return {
    fonte: 'recuperarInformacoesPlanejamentoAusencia',
    janelaConsulta: {
      inicio: formatDataBRSlash(
        String(
          meta.dataInicial ??
            o.dataInicial ??
            o.dataInicioJanela ??
            ''
        )
      ),
      fim: formatDataBRSlash(
        String(meta.dataFinal ?? o.dataFinal ?? o.dataTerminoJanela ?? '')
      ),
    },
    textoPeriodoFatal,
    listaFuncionario,
    explicacaoIA:
      'Usar para calendário e contexto visual. Não usar como fonte de saldo.',
  };
}

function buildAntecipacaoFromPeriodos(periodosLista) {
  const candidatos = (periodosLista || []).filter(
    (p) => p && p.direitoAdquirido === false && p.estadoIA === 'FUTURO_EM_AQUISICAO'
  );

  return {
    fonteDadosPeriodo: FONTES_VERDADE.periodosAquisitivos,
    fonteValidacaoObrigatoria: FONTES_VERDADE.validacaoPlanejamento,
    existePossibilidadeNormativa: candidatos.length > 0,
    iaPodeConfirmarAntecipacaoSemValidacao: false,
    regraGeral: {
      descricao:
        'Férias em aquisição podem, em regra, ser tratadas como antecipação mediante validação do sistema e normas aplicáveis — não são saldo disponível comum.',
      limitesNormativos: [
        {
          dias: 5,
          condicao:
            'Antecipação parcial conforme normas internas (até 5 dias) — confirmar sempre via validarPlanejamento.',
        },
        {
          dias: 15,
          condicao:
            'Antecipação adicional pode depender de tempo de exercício no período — confirmar via validarPlanejamento.',
        },
      ],
      limiteOportunidades: 'Uma única oportunidade por período aquisitivo (conferir norma vigente).',
      conversaoEmEspeciePermitida: false,
      observacaoConversao:
        'Não confirmar conversão em espécie em férias antecipadas sem validação explícita do sistema.',
    },
    periodosCandidatosAntecipacao: candidatos.map((p) => ({
      rotulo: p.rotulo,
      anoInicioAquisicao: p.anoInicioAquisicao,
      anoFimAquisicao: p.anoFimAquisicao,
      dataAquisicaoPrevista: p.dataAquisicao,
      dataLimiteUsoPrevista: p.dataLimiteUso,
      direitoAdquirido: false,
      saldoPrevistoDias: p.saldoPrevisto ?? p.diasPrevistos,
      saldoDisponivelComoFeriasAdquiridas: 0,
      podeSerTratadoComoSaldoAtual: false,
      podeSerCandidatoAAntecipacao: true,
      validacaoNecessaria: true,
      motivo:
        'Período em aquisição/futuro. A antecipação depende de norma, necessidade do serviço e validação do sistema.',
    })),
    limitesNormativos: {
      diasAntecipaveisSemTempoMinimo: 5,
      diasAntecipaveisCom180Dias: 15,
      umaVezPorPeriodoAquisitivo: true,
      permiteConversaoEspecie: false,
    },
    regrasParaIA: [
      'Não apresentar período em aquisição como saldo de férias disponível.',
      'Não somar saldo previsto futuro ao saldo atual de férias.',
      'Se o usuário pedir férias antes da aquisição do período futuro, explicar que pode ser antecipação e validar.',
      'Não permitir conversão em espécie em férias antecipadas sem confirmação do sistema.',
      'Não confirmar antecipação sem validarPlanejamento aprovado.',
      'Não registrar antecipação sem validação positiva para o mesmo período, datas e opções.',
    ],
  };
}

/**
 * @param {unknown} raw - corpo JSON da operação IIB op2137611v2-4.7.0
 */
export function normalizeTiposPlanejamentoAusenciaRegistraveis(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const j = /** @type {Record<string, unknown>} */ (raw);
  const lista = j.listaTabelaOcorrenciaResposta;
  if (!Array.isArray(lista)) return [];
  const out = [];
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const o = /** @type {Record<string, unknown>} */ (item);
    const cod = o.codigoTipoEstadoFuncionalResposta;
    const nome = o.nomeTipoEstadoFuncionalResposta;
    if (cod == null && (nome == null || String(nome).trim() === '')) continue;
    out.push({
      codigoTipoEstadoFuncional: num(cod),
      nomeTipo: nome != null ? String(nome) : '',
      indicaExigenciaDespacho:
        String(o.indicadorExigenciaDespachoResposta || '').toUpperCase() === 'S',
      textoOrientacao:
        o.textoMensagemRecursoHumanoResposta != null
          ? String(o.textoMensagemRecursoHumanoResposta)
          : '',
    });
  }
  return out;
}

/**
 * @param {{ ok?: boolean, errors?: Array, data?: object | null }} buildResult - retorno de buildFeriasContext
 * @param {{ now?: Date }} [_opts]
 */
export function toContextoFeriasIA(buildResult, _opts = {}) {
  const data = buildResult?.data;
  const errors = buildResult?.errors;

  if (!data || typeof data !== 'object') {
    return {
      contextoFeriasIA: {
        versaoNormalizacao: VERSAO_NORMALIZACAO,
        dataReferencia: '',
        fontesVerdade: FONTES_VERDADE,
        funcionario: {},
        saldosDisponiveisAgora: null,
        periodosAquisitivos: { lista: [] },
        antecipacaoFerias: buildAntecipacaoFromPeriodos([]),
        planejamentos: {
          ativos: [],
          pendentes: [],
          historicosNaoAtivos: [],
          itensIgnorados: [],
        },
        pendencias: normalizePendencias(null),
        feriados: { datas: [] },
        calendarioPlanejamento: null,
        tiposPlanejamentoAusenciaRegistraveis: {
          fonte: FONTES_VERDADE.tiposAusenciaRegistraveis,
          lista: [],
        },
        regrasParaIA: REGRAS_PARA_IA,
      },
      errosColeta: buildErrosColeta(errors || []),
      ok: false,
    };
  }

  const d = /** @type {Record<string, unknown>} */ (data);
  const buscar = d.buscarFuncionario;
  const sso = /** @type {Record<string, unknown>} */ (d.sso || {});
  const buscarBlock = unwrapBlock(buscar);
  const funcionario = normalizeFuncionario(buscarBlock, { sso });

  const saldosBlock = unwrapBlock(d.consultarAusenciasSaldosFuncionario);
  const saldosDisponiveisAgora = normalizeSaldos(saldosBlock);

  const periodosAquisitivos = normalizePeriodosAquisitivos(
    d.recuperaPeriodoAquisicaoFerias
  );
  const antecipacaoFerias = buildAntecipacaoFromPeriodos(
    periodosAquisitivos.lista
  );

  const planejamentosNorm = normalizePlanejamentos(
    /** @type {unknown} */ (d.listarAusenciasFuncionarioEmPeriodo)
  );
  const planejamentos = {
    fonte: FONTES_VERDADE.planejamentos,
    ...planejamentosNorm,
  };

  const pendencias = normalizePendencias(d.listarPendenciasAvisoFeriasFuncionario);

  const meta =
    /** @type {{ codUor?: unknown, dataInicial?: unknown, dataFinal?: unknown }} */ (
      d._planejamentoMeta?.raw
        ? {
            codUor: d._planejamentoMeta.codUor,
            dataInicial: d._planejamentoMeta.dataInicial,
            dataFinal: d._planejamentoMeta.dataFinal,
          }
        : d._planejamentoMeta || {}
    );

  const feriados = normalizeFeriados(
    d.listarFeriadosEmPeriodoUnidadeOrganizacional,
    meta
  );
  const calendarioPlanejamento = normalizeCalendarioPlanejamento(
    d.recuperarInformacoesPlanejamentoAusencia,
    meta
  );

  const tiposPlanejamentoAusenciaRegistraveis = {
    fonte: FONTES_VERDADE.tiposAusenciaRegistraveis,
    lista: normalizeTiposPlanejamentoAusenciaRegistraveis(
      d.tiposPlanejamentoAusenciaRegistravel
    ),
  };

  const dataReferencia = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  const contextoFeriasIA = {
    versaoNormalizacao: VERSAO_NORMALIZACAO,
    dataReferencia,
    fontesVerdade: FONTES_VERDADE,
    funcionario,
    saldosDisponiveisAgora,
    periodosAquisitivos,
    antecipacaoFerias,
    planejamentos,
    pendencias,
    feriados,
    calendarioPlanejamento,
    tiposPlanejamentoAusenciaRegistraveis,
    regrasParaIA: REGRAS_PARA_IA,
  };

  return {
    contextoFeriasIA,
    errosColeta: buildErrosColeta(errors || []),
    ok: buildResult.ok !== false,
  };
}

/**
 * Pacote para ferramenta HTTP / agente: inclui flag ok do build original.
 * @param {{ ok?: boolean, errors?: Array, data?: object | null }} buildResult
 */
export function normalizeBuildResultForIA(buildResult) {
  return toContextoFeriasIA(buildResult);
}
