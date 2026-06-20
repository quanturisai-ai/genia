/**
 * Cliente REST Gemini (generateContent), alinhado a test_gemini3_api_key.py.
 * Chave: GEMINI_API_KEY (nunca commitar).
 */
import { resolveGeminiModelId } from './agentConfig.mjs';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export function clearProxyEnv() {
  for (const k of [
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'ALL_PROXY',
    'http_proxy',
    'https_proxy',
    'all_proxy',
    'GIT_HTTP_PROXY',
    'GIT_HTTPS_PROXY',
  ]) {
    delete process.env[k];
  }
}

/**
 * @param {object | null | undefined} agentCfg - config do agente (geminiModel); opcional
 */
export function getGeminiEnv(agentCfg) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  const model = resolveGeminiModelId(agentCfg);
  const maxOutputTokens = Number(
    process.env.GEMINI_MAX_OUTPUT_TOKENS || 512
  );
  return { apiKey, model, maxOutputTokens };
}

/** Geração do agente de chat (temperatura mais baixa, limite maior). */
export function getAgentGenerationConfig() {
  return {
    temperature: Number(process.env.GEMINI_AGENT_TEMPERATURE || 0.35),
    maxOutputTokens: Number(
      process.env.GEMINI_AGENT_MAX_OUTPUT_TOKENS || 8192
    ),
  };
}

/** Declarações para function calling (ferias gateway). */
export const feriasFunctionDeclarations = [
  {
    name: 'obter_contexto_ferias',
    description:
      'Carrega contextoFeriasIA do usuário logado: saldos (férias/abono/folga separados), períodos aquisitivos (estadoIA), planejamentos filtrados, tiposPlanejamentoAusenciaRegistraveis (IIB op2137611), pendências, feriados e calendário da equipe. Inclui errosColeta se alguma consulta falhar. Matrícula vem da sessão.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'validar_planejamento_ferias',
    description:
      'Valida planejamento antes de registrar. FÉRIAS (codigoTipoEstadoFuncional 415): licencaFerias/validarPlanejamento — exige anoInicioAquisicao e opções de férias. ABONO (400), FOLGA (420) e demais tipos da jornada: validação estrutural (sem período aquisitivo nem licencaFerias). Retorno: validacaoPlanejamento (aprovada, fluxo, mensagens, podeIncluir, validationId).',
    parameters: {
      type: 'object',
      properties: {
        codigoTipoEstadoFuncional: {
          type: 'integer',
          description:
            'Código do tipo (tiposPlanejamentoAusenciaRegistraveis). Ex.: 415 férias, 400 abono, 420 folga.',
        },
        dataInicioAusencia: {
          type: 'string',
          description: 'Data inicial dd/mm/aaaa',
        },
        dataFimAusencia: {
          type: 'string',
          description: 'Data final dd/mm/aaaa',
        },
        anoInicioAquisicao: {
          type: 'integer',
          description: 'Obrigatório apenas para FÉRIAS (415)',
        },
        adiantarDecimoTerceiro: {
          type: 'boolean',
          description: 'Somente férias (415)',
        },
        adiantarSalario: {
          type: 'boolean',
          description: 'Somente férias (415)',
        },
        conversaoEmEspecieDias: {
          type: 'string',
          description: 'Somente férias (415); dias de conversão em espécie',
        },
        codigoEstadoPlanejamento: {
          type: 'integer',
          description: 'Para abono/folga: normalmente 1 (planejado). Padrão 1.',
        },
      },
      required: ['dataInicioAusencia', 'dataFimAusencia', 'codigoTipoEstadoFuncional'],
    },
  },
  {
    name: 'registrar_ferias',
    description:
      'Registra após validação ok. FÉRIAS (415): incluirPeriodoFerias. ABONO/FOLGA/outros: intencaoAusencia/incluirPlanejamentoFuncionario (sem ano aquisitivo). Retorno: registroFerias (sucesso, fonte, mensagemIA) e atualizacaoPosOperacao após sucesso real.',
    parameters: {
      type: 'object',
      properties: {
        codigoTipoEstadoFuncional: {
          type: 'integer',
          description: '415 férias, 400 abono, 420 folga, etc.',
        },
        dataInicioAusencia: { type: 'string' },
        dataFimAusencia: { type: 'string' },
        anoInicioAquisicao: {
          type: 'integer',
          description: 'Obrigatório apenas para FÉRIAS (415)',
        },
        adiantarDecimoTerceiro: { type: 'boolean' },
        adiantarSalario: { type: 'boolean' },
        conversaoEmEspecieDias: { type: 'string' },
        codigoEstadoPlanejamento: { type: 'integer' },
      },
      required: ['dataInicioAusencia', 'dataFimAusencia', 'codigoTipoEstadoFuncional'],
    },
  },
  {
    name: 'excluir_planejamento_ferias',
    description:
      'Exclui planejamento não despachado (estado Planejado). Retorno: exclusaoPlanejamento (sucesso, mensagem). Após sucesso, traz atualizacaoPosOperacao com saldos e intenções de ausência recarregados. Requer numeroSequencialPlanejamentoFuncionario correto. Matrícula vem da sessão.',
    parameters: {
      type: 'object',
      properties: {
        numeroSequencialPlanejamentoFuncionario: {
          type: 'integer',
          description:
            'Número sequencial do planejamento a excluir (ex.: campo NR em lista de pendências).',
        },
      },
      required: ['numeroSequencialPlanejamentoFuncionario'],
    },
  },
  {
    name: 'abrir_protocolo',
    description:
      'Abre um protocolo GSV GEPES para assuntos fora do escopo de férias/ausências (ex.: folha de pagamento, FGTS, licença saúde, remoção, cartão alimentação, etc.). Use quando o funcionário solicitar algo que não seja planejamento/registro/exclusão de férias ou ausências, mas que esteja listado na base de conhecimento gsv-protocolos-ativos.md. Selecione cdAtividade e cdDetalhe da combinação que melhor descreve o assunto — apenas pares da mesma linha são válidos. Informe o assunto resumido em linguagem natural em "assunto". Retorna: sucesso (boolean), numeroProtocolo (número do protocolo criado) e mensagem. Informe ao funcionário apenas o número do protocolo e se foi aberto com sucesso ou não.',
    parameters: {
      type: 'object',
      properties: {
        cdAtividade: {
          type: 'integer',
          description: 'Código da atividade GSV conforme tabela gsv-protocolos-ativos.md. Ex.: 35021 para FOLHA DE PAGAMENTO.',
        },
        cdDetalhe: {
          type: 'integer',
          description: 'Código do detalhe GSV da mesma linha que cdAtividade. Ex.: 30115 para PROVENTOS NÃO CREDITADOS.',
        },
        assunto: {
          type: 'string',
          description: 'Descrição breve do assunto informado pelo funcionário, usada como observação no protocolo. Máx. 500 caracteres.',
        },
      },
      required: ['cdAtividade', 'cdDetalhe', 'assunto'],
    },
  },
];

export const feriasSystemInstructionText = `Você ajuda o colaborador a planejar férias no contexto do Banco do Brasil.
Regras:
1) Use obter_contexto_ferias primeiro; interprete apenas contextoFeriasIA (não invente saldos). Há também tiposPlanejamentoAusenciaRegistraveis (tipos passiveis de registro na jornada).
2) Não some férias, abono e folga. Períodos FUTURO_EM_AQUISICAO não são dias disponíveis hoje.
3) Abono/folga: informe codigoTipoEstadoFuncional (ex. 400 abono) e datas; NÃO use anoInicioAquisicao nem regras de férias. Férias (415): ano aquisitivo + validar licencaFerias.
4) Chame validar_planejamento_ferias e depois registrar_ferias com os mesmos codigoTipoEstadoFuncional e datas; confirme sucesso só se registroFerias.sucesso. Use atualizacaoPosOperacao após sucesso real.
5) excluir_planejamento_ferias: só com sequencial correto, estado planejado (não despachado) e confirmação do usuário; após sucesso use atualizacaoPosOperacao.
6) Nunca peça ou invente matrícula: o servidor obtém pela sessão.`;

/**
 * @param {object} body - corpo generateContent (contents, generationConfig, tools, ...)
 * @param {object | null | undefined} agentCfg - config do agente para escolha do modelo
 */
export async function geminiGenerateContent(body, agentCfg) {
  const { apiKey, model } = getGeminiEnv(agentCfg);
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não definida no ambiente');
  }
  clearProxyEnv();
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  const url = `${GEMINI_BASE}/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 90_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, raw: text };
  } finally {
    clearTimeout(t);
  }
}

/**
 * Junta todo o texto do candidato (vários `parts` com `text` são comuns no Gemini).
 * Antes só o primeiro part era lido, truncando respostas no meio da frase.
 */
export function extractGeminiText(payload) {
  const candidates = payload?.candidates || [];
  for (const candidate of candidates) {
    const parts = candidate?.content?.parts || [];
    const chunks = [];
    for (const part of parts) {
      if (typeof part.text === 'string' && part.text.length) {
        chunks.push(part.text);
      }
    }
    if (chunks.length) return chunks.join('');
  }
  return '';
}
