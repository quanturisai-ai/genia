/**
 * Formas enxutas para o modelo (ferramentas de ação). Payloads enviados ao BB não são alterados.
 * Com FERIAS_IA_TOOL_DEBUG=1 inclui _detalheBruto na resposta da ferramenta.
 */

function toolDebugEnabled() {
  return String(process.env.FERIAS_IA_TOOL_DEBUG || '').trim() === '1';
}

/**
 * @param {unknown} value
 */
function hasMensagemShape(value) {
  if (!value || typeof value !== 'object') return false;
  const x = /** @type {Record<string, unknown>} */ (value);
  return (
    x.text != null ||
    x.texto != null ||
    x.mensagem != null ||
    x.descricao != null ||
    x.message != null ||
    x.type != null ||
    x.tipo != null ||
    x.tipoMensagem != null ||
    x.severity != null
  );
}

function normalizeMensagemItem(value) {
  if (!value || typeof value !== 'object') return null;
  const x = /** @type {Record<string, unknown>} */ (value);
  const tipo = String(
    x.tipo ?? x.tipoMensagem ?? x.type ?? x.severity ?? ''
  ).toUpperCase();
  const text = String(
    x.texto ??
      x.text ??
      x.mensagem ??
      x.descricao ??
      x.message ??
      ''
  );
  return {
    type: tipo.includes('ERROR') || tipo.includes('ERRO') ? 'ERROR' : tipo || 'INFO',
    text: text || JSON.stringify(x).slice(0, 500),
  };
}

/**
 * @param  {...unknown} candidates
 */
function extractMensagens(...candidates) {
  const out = [];
  const seen = new Set();
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    const j = /** @type {Record<string, unknown>} */ (candidate);
    const nested =
      j.data && typeof j.data === 'object'
        ? /** @type {Record<string, unknown>} */ (j.data)
        : null;
    const raw =
      j.messages ?? nested?.messages ?? j.mensagens ?? nested?.mensagens;
    const items = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object'
        ? [raw]
        : hasMensagemShape(j)
          ? [j]
          : [];

    for (const item of items) {
      const normalized = normalizeMensagemItem(item);
      if (!normalized) continue;
      const key = `${normalized.type}\n${normalized.text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(normalized);
    }
  }
  return out;
}

/**
 * @param {unknown} errors
 */
function extractMensagensFromErrors(errors) {
  if (!Array.isArray(errors)) return [];
  return errors
    .map((e) => {
      if (!e || typeof e !== 'object') return null;
      const x = /** @type {Record<string, unknown>} */ (e);
      if (!x.message) return null;
      return {
        type: 'ERROR',
        text: String(x.message),
      };
    })
    .filter(Boolean);
}

/**
 * Resultado de validarPlanejamentoFerias (lib/llmValidar.mjs).
 * @param {object} result
 */
export function normalizeValidacaoParaIA(result) {
  const ok = result?.ok === true;
  const data = result?.data;
  const vp = data?.validarPlanejamento;
  const body = vp?.body;
  let validarJson =
    body && typeof body === 'object' ? body : null;

  const mensagens = [
    ...extractMensagens(validarJson),
    ...extractMensagensFromErrors(result?.errors),
  ];
  const podeIncluir = ok;

  const fonteValidacao =
    data?.fluxo === 'intencaoAusencia'
      ? 'validarPlanejamentoAusenciaJornada'
      : 'validarPlanejamentoFerias';
  const validacaoPlanejamento = {
    aprovada: ok,
    fonte: fonteValidacao,
    fluxo: data?.fluxo,
    codigoTipoEstadoFuncional: data?.codigoTipoEstadoFuncional,
    mensagens,
    podeIncluir,
    validationId: data?.validationId,
  };

  const base = { validacaoPlanejamento, ok };
  if (toolDebugEnabled()) {
    return { ...base, _detalheBruto: result };
  }
  return base;
}

/**
 * @param {unknown} json
 */
function unwrapPlat(json) {
  if (!json || typeof json !== 'object') return null;
  const j = /** @type {Record<string, unknown>} */ (json);
  const d = j.data;
  if (d != null && typeof d === 'object' && !Array.isArray(d)) {
    return /** @type {Record<string, unknown>} */ (d);
  }
  return j;
}

/**
 * @param {number} httpStatus
 * @param {object | null | undefined} json
 * @param {boolean} httpOk
 */
export function normalizeRegistroParaIA(httpStatus, json, httpOk) {
  const root =
    json && typeof json === 'object'
      ? /** @type {Record<string, unknown>} */ (json)
      : {};

  const modo = String(root.modo || '');
  const wrap = root.data && typeof root.data === 'object'
    ? /** @type {Record<string, unknown>} */ (root.data)
    : null;
  const atualizacaoPosOperacao =
    wrap && typeof wrap.atualizacaoPosOperacao === 'object'
      ? wrap.atualizacaoPosOperacao
      : undefined;
  const platTop = wrap?.body;
  const plat =
    platTop && typeof platTop === 'object'
      ? unwrapPlat(platTop)
      : unwrapPlat(root);
  const mensagens = [
    ...extractMensagens(root, wrap, platTop, plat),
    ...extractMensagensFromErrors(root.errors),
  ];

  const numero =
    plat?.numeroSequencialPlanejamentoFuncionario ??
    plat?.numeroSequencialPlanejamento;
  const listaAviso = plat?.listaAviso;
  const quantidadeAviso = plat?.quantidadeAviso;

  const fonteEndpoint =
    wrap && typeof wrap.fonteEndpoint === 'string'
      ? wrap.fonteEndpoint
      : 'incluirPeriodoFerias';

  let sucesso = false;
  if (modo.includes('SIMULADO') && root.ok === true && httpOk) {
    sucesso = true;
  } else if (modo === 'REAL' && root.ok === true && httpOk) {
    sucesso = true;
    const rawBody = wrap?.body;
    if (rawBody && typeof rawBody === 'object') {
      const st = /** @type {Record<string, unknown>} */ (rawBody).status;
      if (String(st || '').toUpperCase() !== 'OK') sucesso = false;
    }
  } else if (httpOk && root.ok === true) {
    sucesso = true;
  }

  const registroFerias = {
    sucesso,
    fonte: fonteEndpoint,
    numeroSequencialPlanejamentoFuncionario:
      numero != null ? Number(numero) : undefined,
    quantidadeAviso:
      quantidadeAviso != null ? Number(quantidadeAviso) : undefined,
    listaAviso: Array.isArray(listaAviso) ? listaAviso : [],
    mensagens,
    atualizacaoPosOperacao,
    mensagemIA: sucesso
      ? modo.includes('SIMULADO')
        ? 'Registro simulado com sucesso — nenhuma gravação na plataforma.'
        : fonteEndpoint === 'incluirPlanejamentoFuncionario'
          ? typeof wrap?.body?.data === 'string'
            ? wrap.body.data
            : 'Planejamento de ausência incluído com sucesso.'
          : 'Planejamento de férias incluído com sucesso.'
      : mensagens[0]?.text ||
        'Inclusão não confirmada. Verifique resultado e mensagens da plataforma.',
  };

  const base = { registroFerias, httpStatus };
  if (toolDebugEnabled()) {
    return { ...base, _detalheBruto: json };
  }
  return base;
}

/**
 * @param {object} result - retorno de excluirPlanejamentoFeriasNaoDespachado
 */
export function normalizeExclusaoParaIA(result) {
  const ok = result?.ok === true;
  const atualizacaoPosOperacao =
    result?.data && typeof result.data === 'object'
      ? /** @type {Record<string, unknown>} */ (result.data).atualizacaoPosOperacao
      : undefined;
  const fonte =
    result?.data && typeof result.data === 'object' && result.data.fonteEndpoint
      ? String(result.data.fonteEndpoint)
      : 'excluirPlanejamentoFerias';
  const exclusaoPlanejamento = {
    sucesso: ok,
    fonte,
    mensagem: ok
      ? String(
          result?.data?.mensagem ||
            'Planejamento excluído quando aplicável.'
        )
      : 'Exclusão não confirmada.',
    resumo: result?.data?.consultaResumo ?? undefined,
    atualizacaoPosOperacao,
  };
  const base = { exclusaoPlanejamento, ok };
  if (toolDebugEnabled()) {
    return { ...base, _detalheBruto: result };
  }
  return base;
}
