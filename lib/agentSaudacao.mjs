/**
 * Saudação inicial do chat gerada pelo Gemini (não fixa).
 */
import { getAttrValue } from './sso.mjs';
import {
  geminiGenerateContent,
  extractGeminiText,
  clearProxyEnv,
} from './geminiClient.mjs';

function primeiroNome(nomeCompleto) {
  const s = String(nomeCompleto || '').trim();
  if (!s) return 'colaborador';
  const part = s.split(/\s+/)[0];
  return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
}

/**
 * @param {{ attrs: array }} session
 * @param {object | null | undefined} agentCfg - config do agente (modelo Gemini)
 * @returns {Promise<{ text: string, fallback: boolean }>}
 */
export async function generateChatGreeting(session, agentCfg) {
  const nome =
    getAttrValue(session.attrs, 'displayname', 'nomeFuncionario') ||
    getAttrValue(session.attrs, 'nomeFuncionario') ||
    getAttrValue(session.attrs, 'sn') ||
    '';
  const pn = primeiroNome(nome);

  clearProxyEnv();
  const prompt = `O colaborador "${pn}" (use só o primeiro nome nas saudações) acabou de abrir o assistente de planejamento de férias.
Escreva UMA saudação curta e natural (no máximo 3 frases), em português do Brasil, tom cordial e profissional.
Não use listas numeradas nem markdown complexo. Não mencione "LLM" nem "inteligência artificial". Varie o texto — não use saudações genéricas de modelo.`;

  const body = {
    systemInstruction: {
      parts: [
        {
          text: 'Você é o assistente de férias do Banco do Brasil. Responda apenas com a saudação solicitada, sem título.',
        },
      ],
    },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.95,
      maxOutputTokens: 512,
    },
  };

  try {
    const res = await geminiGenerateContent(body, agentCfg);
    if (!res.ok || !res.json) {
      return {
        text: fallbackGreeting(pn),
        fallback: true,
      };
    }
    const t = extractGeminiText(res.json).trim();
    if (!t) {
      return { text: fallbackGreeting(pn), fallback: true };
    }
    return { text: t, fallback: false };
  } catch {
    return { text: fallbackGreeting(pn), fallback: true };
  }
}

function fallbackGreeting(primeiroNome) {
  return `Olá, ${primeiroNome}! Sou o assistente de férias. Em que posso ajudar hoje?`;
}
