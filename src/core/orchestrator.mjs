/**
 * Orquestrador de turno — Gemini + Tool Registry + trace + anti-loop.
 */
import { createHash } from 'crypto';
import { buildAgentSystemInstruction } from '../../lib/agentConfig.mjs';
import {
  geminiGenerateContent,
  extractGeminiText,
  getAgentGenerationConfig,
} from '../../lib/geminiClient.mjs';
import * as registry from './registry.mjs';
import { envelopeToGeminiResponse, createEnvelope } from './envelope.mjs';
import { createTrace } from '../obs/trace.mjs';
import { setMcpContext, clearMcpContext } from './mcpContext.mjs';

const MAX_TOOL_ROUNDS = Number(process.env.GEMINI_AGENT_MAX_TOOL_ROUNDS || 8);
/** Tempo máximo de espera por uma única ferramenta antes de devolver decisão ao modelo. */
const TOOL_TIMEOUT_MS = Number(process.env.GEMINI_AGENT_TOOL_TIMEOUT_MS || 30_000);
/** Intervalo de "ainda processando" enviado à UI durante uma ferramenta lenta. */
const TOOL_HEARTBEAT_MS = Number(process.env.GEMINI_AGENT_TOOL_HEARTBEAT_MS || 4_000);
/** Quantas vezes podemos forçar uma chamada real quando o modelo só narra a intenção. */
const MAX_FORCED_CALLS = Number(process.env.GEMINI_AGENT_MAX_FORCED_CALLS || 2);

const TIMEOUT_SENTINEL = Symbol('tool_timeout');

/**
 * Detecta quando o modelo apenas ANUNCIOU que vai usar uma ferramenta, em vez de
 * emitir a function call (causa do "vou chamar... um momento" que nunca volta).
 */
const INTENT_TO_CALL_RE =
  /(chamando\s+(a\s+)?ferramenta|acionando\s+(a\s+)?ferramenta|ferramenta\s+de\s+\w+\.\.\.|vou\s+(chamar|acionar|consultar|validar|registrar|verificar|buscar|atualizar|executar|realizar)\b|farei\s+(a|o|uma|um)\b|realizando\s+(a\s+)?(nova\s+)?(consulta|valida|chamada|verifica)|estou\s+(consultando|validando|verificando|chamando|buscando|registrando)|um\s+momento[,.\s]|aguarde[,.\s]|s[oó]\s+um\s+(instante|momento))/i;

function looksLikeToolNarration(text) {
  if (!text || !text.trim()) return false;
  return INTENT_TO_CALL_RE.test(text);
}

function parseFunctionArgs(args) {
  if (args == null) return {};
  if (typeof args === 'string') {
    try {
      return JSON.parse(args);
    } catch {
      return {};
    }
  }
  return args;
}

function argsHash(name, args) {
  const raw = JSON.stringify({ name, args });
  return createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

/**
 * Executa a ferramenta de forma assíncrona com:
 * - heartbeat para a UI enquanto demora (liveness);
 * - timeout que NÃO trava o turno: ao estourar, devolve um envelope de timeout
 *   para o modelo decidir o próximo passo (a execução real segue em background e,
 *   se concluir com sucesso, fica registrada na idempotência para um retry barato).
 *
 * @returns {Promise<{ envelope: object, latencyMs: number, timedOut: boolean }>}
 */
async function dispatchWithTimeout(name, args, ctx, { emit }) {
  const startedAt = Date.now();
  const heartbeat = setInterval(() => {
    emit('tool_progress', { name, elapsedMs: Date.now() - startedAt });
  }, TOOL_HEARTBEAT_MS);

  let raced;
  try {
    raced = await Promise.race([
      registry.dispatch(name, args, ctx).then((env) => ({ env })),
      new Promise((resolve) =>
        setTimeout(() => resolve(TIMEOUT_SENTINEL), TOOL_TIMEOUT_MS),
      ),
    ]);
  } catch (e) {
    clearInterval(heartbeat);
    const latencyMs = Date.now() - startedAt;
    return {
      latencyMs,
      timedOut: false,
      envelope: createEnvelope({
        ok: false,
        status: 'transport_error',
        message: `Falha ao executar a ferramenta ${name}: ${String(e?.message || e)}`,
        error: String(e?.message || e),
        meta: { tool: name, latencyMs },
      }),
    };
  } finally {
    clearInterval(heartbeat);
  }

  const latencyMs = Date.now() - startedAt;
  if (raced === TIMEOUT_SENTINEL) {
    emit('tool_timeout', { name, elapsedMs: latencyMs });
    return {
      latencyMs,
      timedOut: true,
      envelope: createEnvelope({
        ok: false,
        status: 'transport_error',
        message: `A ferramenta ${name} não respondeu em ${Math.round(
          TOOL_TIMEOUT_MS / 1000,
        )}s. Decida: tentar novamente uma vez ou informar o usuário objetivamente sobre a demora e o próximo passo.`,
        error: 'tool_timeout',
        meta: { tool: name, latencyMs, timedOut: true },
      }),
    };
  }
  return { envelope: raced.env, latencyMs, timedOut: false };
}

/** Falhas transitórias podem ser repetidas pelo modelo: liberamos o bloqueio de duplicata. */
function isRetryableEnvelope(envelope) {
  if (!envelope) return false;
  if (envelope.meta?.timedOut) return true;
  return envelope.status === 'transport_error';
}

/** Turno de usuário "real" (texto), ignorando os turnos de functionResponse. */
function isRealUserTextTurn(content) {
  if (!content || content.role !== 'user' || !Array.isArray(content.parts)) return false;
  const hasText = content.parts.some((p) => typeof p?.text === 'string' && p.text.trim());
  const hasFnResponse = content.parts.some((p) => p?.functionResponse);
  return hasText && !hasFnResponse;
}

/**
 * Decide se podemos retomar do histórico estruturado (com functionCall/functionResponse).
 * Critério conservador: a conversa em texto tem exatamente UMA mensagem de usuário a mais
 * que o histórico estruturado (continuidade normal de +1 turno). Caso contrário (reset,
 * restauração, divergência de abas), caímos no rebuild por texto — sempre correto.
 */
function structuredMatchesText(priorContents, textTurns) {
  const priorUsers = priorContents.filter(isRealUserTextTurn).length;
  const textUsers = textTurns.filter((t) => t.role === 'user').length;
  return textUsers === priorUsers + 1;
}

/**
 * @param {object} session
 * @param {Array<{ role: string, content: string }>} clientMessages
 * @param {object} cfg
 * @param {{ nome: string, matricula: string }} userInfo
 * @param {{ stream?: function, traceId?: string }} options
 */
export async function runAgentTurn(session, clientMessages, cfg, userInfo, options = {}) {
  const trace = createTrace({
    matricula: userInfo?.matricula,
    nome: userInfo?.nome,
  });
  const emit = (event, data) => {
    if (typeof options.stream === 'function') {
      options.stream({ event, traceId: trace.traceId, ...data });
    }
  };

  setMcpContext({ session, userInfo, cfg, trace });

  try {
    const systemText = buildAgentSystemInstruction(cfg, userInfo);

    const textTurns = [];
    for (const m of clientMessages) {
      if (!m || !m.content || !String(m.content).trim()) continue;
      if (m.role === 'user') {
        textTurns.push({ role: 'user', parts: [{ text: String(m.content) }] });
      } else if (m.role === 'assistant') {
        textTurns.push({ role: 'model', parts: [{ text: String(m.content) }] });
      }
    }
    if (textTurns.length === 0) {
      return { error: 'Envie pelo menos uma mensagem do usuário.', traceId: trace.traceId };
    }

    // Memória fiel das execuções: se houver histórico estruturado contínuo,
    // retomamos a partir dele (functionCall/functionResponse preservados) e anexamos
    // apenas a nova mensagem do usuário. Senão, reconstruímos por texto (sempre correto).
    const prior = Array.isArray(options.priorContents) ? options.priorContents : null;
    let contents;
    if (prior && prior.length && structuredMatchesText(prior, textTurns)) {
      const lastUser = [...textTurns].reverse().find((t) => t.role === 'user');
      contents = [...prior];
      if (lastUser) contents.push(lastUser);
    } else {
      contents = [...textTurns];
    }
    // `durable` é o histórico que será persistido: igual a `contents` porém SEM os
    // turnos efêmeros de auto-correção (narração + nudge SISTEMA do anti-stall).
    const durable = [...contents];

    const declarations = await registry.listForGemini();
    const gen = getAgentGenerationConfig();
    const seenCalls = new Set();
    let lastText = '';
    let lastFinishReason = '';
    let forcedCalls = 0;
    let forceToolThisRound = false;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      trace.onRoundStart(round);
      emit('round_start', { round });

      const callingMode = forceToolThisRound ? 'ANY' : 'AUTO';
      forceToolThisRound = false;
      const body = {
        systemInstruction: { parts: [{ text: systemText }] },
        contents,
        tools: [{ functionDeclarations: declarations }],
        toolConfig: { functionCallingConfig: { mode: callingMode } },
        generationConfig: {
          temperature: gen.temperature,
          maxOutputTokens: gen.maxOutputTokens,
        },
      };

      const res = await geminiGenerateContent(body, cfg);
      if (!res.ok || !res.json) {
        const out = {
          error: 'Falha ao chamar o modelo',
          detail: res.raw?.slice?.(0, 2000) || String(res.status),
          traceId: trace.traceId,
        };
        trace.onComplete(out);
        return out;
      }

      const payload = res.json;
      if (payload.error) {
        const out = {
          error: 'Erro retornado pela API Gemini',
          detail: JSON.stringify(payload.error).slice(0, 2000),
          traceId: trace.traceId,
        };
        trace.onComplete(out);
        return out;
      }

      const cand = payload.candidates?.[0];
      if (!cand) {
        const br = payload.promptFeedback?.blockReason;
        const out = {
          error: 'Resposta do modelo vazia ou bloqueada',
          detail: br || JSON.stringify(payload).slice(0, 1500),
          traceId: trace.traceId,
        };
        trace.onComplete(out);
        return out;
      }

      lastFinishReason = cand?.finishReason || '';
      const parts = cand?.content?.parts || [];
      const functionCalls = [];
      const textChunks = [];
      for (const p of parts) {
        if (p.text) textChunks.push(p.text);
        if (p.functionCall) functionCalls.push(p.functionCall);
      }

      trace.onModelResponse({
        finishReason: lastFinishReason,
        hasText: textChunks.length > 0,
        toolCount: functionCalls.length,
      });

      if (functionCalls.length === 0) {
        const text = textChunks.join('') || extractGeminiText(payload);
        // Anti-stall: o modelo anunciou que usaria uma ferramenta mas não a chamou.
        // Em vez de encerrar com a "promessa", forçamos uma chamada real (mode ANY).
        if (looksLikeToolNarration(text) && forcedCalls < MAX_FORCED_CALLS) {
          forcedCalls += 1;
          forceToolThisRound = true;
          emit('stall_detected', { round, attempt: forcedCalls, preview: text.slice(0, 160) });
          if (parts.length) contents.push({ role: 'model', parts });
          contents.push({
            role: 'user',
            parts: [
              {
                text:
                  'SISTEMA: Você anunciou uma ação mas não executou nenhuma ferramenta. ' +
                  'NÃO descreva intenções. Chame AGORA a ferramenta apropriada (function call) com os ' +
                  'parâmetros corretos. Se não houver nenhuma ferramenta a chamar, responda apenas com ' +
                  'o resultado ou a decisão final ao usuário, sem prometer ações futuras.',
              },
            ],
          });
          continue;
        }
        lastText = text;
        break;
      }

      const modelTurn = { role: 'model', parts };
      contents.push(modelTurn);
      durable.push(modelTurn);

      const responseParts = [];
      for (const fc of functionCalls) {
        const name = fc.name;
        const args = parseFunctionArgs(fc.args);
        const hash = argsHash(name, args);
        if (seenCalls.has(hash)) {
          const dupEnv = {
            ok: false,
            status: 'business_error',
            message: `Chamada duplicada bloqueada: ${name} com os mesmos argumentos.`,
            error: 'duplicate_tool_call',
            meta: { tool: name },
          };
          trace.onToolComplete({ name, args, envelope: dupEnv, latencyMs: 0 });
          emit('tool', { name, args, envelope: dupEnv, latencyMs: 0 });
          responseParts.push({
            functionResponse: { name, response: envelopeToGeminiResponse(dupEnv) },
          });
          continue;
        }
        seenCalls.add(hash);

        emit('tool_start', { name, args });
        const { envelope, latencyMs, timedOut } = await dispatchWithTimeout(
          name,
          args,
          { session, userInfo, cfg, trace },
          { emit },
        );
        // Falha transitória/timeout: libera o modelo para repetir a MESMA chamada.
        if (isRetryableEnvelope(envelope)) {
          seenCalls.delete(hash);
        }
        trace.onToolComplete({
          name,
          args,
          envelope,
          latencyMs: envelope.meta?.latencyMs ?? latencyMs,
        });
        emit('tool', {
          name,
          args,
          envelope,
          latencyMs: envelope.meta?.latencyMs ?? latencyMs,
          timedOut,
        });
        responseParts.push({
          functionResponse: {
            name,
            response: envelopeToGeminiResponse(envelope),
          },
        });
      }

      const toolResponseTurn = { role: 'user', parts: responseParts };
      contents.push(toolResponseTurn);
      durable.push(toolResponseTurn);
    }

    if (lastText === '' && lastFinishReason === 'MAX_TOKENS') {
      const out = {
        error: 'Resposta truncada (max tokens). Aumente GEMINI_AGENT_MAX_OUTPUT_TOKENS.',
        traceId: trace.traceId,
      };
      trace.onComplete(out);
      return out;
    }

    if (!lastText?.trim()) {
      const out = {
        error:
          'Não foi possível obter resposta textual (limite de ferramentas ou resposta vazia).',
        finishReason: lastFinishReason,
        traceId: trace.traceId,
        trace: trace.getSnapshot(),
      };
      trace.onComplete(out);
      return out;
    }

    durable.push({ role: 'model', parts: [{ text: lastText }] });

    const okOut = {
      text: lastText,
      finishReason: lastFinishReason,
      traceId: trace.traceId,
      trace: trace.getSnapshot(),
      contents: durable,
    };
    trace.onComplete(okOut);
    emit('done', { text: lastText, finishReason: lastFinishReason });
    return okOut;
  } finally {
    clearMcpContext();
  }
}
