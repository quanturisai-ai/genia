/**
 * Persistência de conversa em arquivo (continuidade entre refresh).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', '..', 'data', 'sessions');

function sessionFile(cookie) {
  const id = createHash('sha256').update(String(cookie || '')).digest('hex').slice(0, 24);
  return join(DATA_DIR, `${id}.json`);
}

export function loadConversation(cookie) {
  mkdirSync(DATA_DIR, { recursive: true });
  const f = sessionFile(cookie);
  if (!existsSync(f)) return { messages: [], summary: '', geminiContents: [] };
  try {
    const parsed = JSON.parse(readFileSync(f, 'utf8'));
    if (!Array.isArray(parsed.geminiContents)) parsed.geminiContents = [];
    return parsed;
  } catch {
    return { messages: [], summary: '', geminiContents: [] };
  }
}

/** Zera histórico textual e estruturado (geminiContents) da sessão. */
export function clearConversation(cookie) {
  mkdirSync(DATA_DIR, { recursive: true });
  const f = sessionFile(cookie);
  if (existsSync(f)) {
    try {
      unlinkSync(f);
    } catch {
      /* ignore */
    }
  }
}

export function saveConversation(cookie, data) {
  mkdirSync(DATA_DIR, { recursive: true });
  const maxMessages = Number(process.env.CHAT_MAX_STORED_MESSAGES || 80);
  const messages = (data.messages || []).slice(-maxMessages);
  const geminiContents = compactGeminiContents(data.geminiContents);
  writeFileSync(
    sessionFile(cookie),
    JSON.stringify(
      {
        messages,
        summary: data.summary || '',
        geminiContents,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    'utf8',
  );
}

const STRUCT_MAX_ENTRIES = Number(process.env.CHAT_MAX_STORED_TURNS || 40);
const STRUCT_DATA_MAX = Number(process.env.CHAT_STRUCT_DATA_MAX || 1200);

function isFunctionResponseTurn(c) {
  return (
    c &&
    c.role === 'user' &&
    Array.isArray(c.parts) &&
    c.parts.some((p) => p && p.functionResponse)
  );
}

/** Reduz envelopes pesados mantendo o essencial (ok/status/message/evidence/meta). */
function slimEnvelope(resp) {
  if (!resp || typeof resp !== 'object') return resp;
  try {
    if (resp.data != null && JSON.stringify(resp.data).length > STRUCT_DATA_MAX) {
      return {
        ...resp,
        data: {
          _omitido: true,
          _nota:
            'Dados completos não retidos no histórico para economia de contexto. Reconsulte a ferramenta se precisar dos detalhes atuais.',
        },
      };
    }
  } catch {
    /* ignore */
  }
  return resp;
}

function slimContent(content) {
  if (!content || !Array.isArray(content.parts)) return content;
  const parts = content.parts.map((p) => {
    if (p && p.functionResponse && p.functionResponse.response) {
      return {
        functionResponse: {
          name: p.functionResponse.name,
          response: slimEnvelope(p.functionResponse.response),
        },
      };
    }
    return p;
  });
  return { role: content.role, parts };
}

/**
 * Compacta o histórico estruturado (functionCall/functionResponse) para persistência:
 * - mantém os últimos N turnos;
 * - garante início em turno de usuário válido (Gemini exige par call→response e início user);
 * - enxuga payloads grandes preservando o resultado/evidência das execuções.
 * @param {Array<object> | undefined} contents
 */
export function compactGeminiContents(contents) {
  if (!Array.isArray(contents) || contents.length === 0) return [];
  let trimmed = contents.slice(-STRUCT_MAX_ENTRIES);
  while (
    trimmed.length &&
    (trimmed[0].role === 'model' || isFunctionResponseTurn(trimmed[0]))
  ) {
    trimmed = trimmed.slice(1);
  }
  return trimmed.map(slimContent);
}

/**
 * Compacta histórico longo mantendo últimas N mensagens + resumo.
 * @param {Array<{role:string,content:string}>} messages
 */
export function compactMessages(messages) {
  const threshold = Number(process.env.CHAT_COMPACT_THRESHOLD || 24);
  if (messages.length <= threshold) return { messages, summary: '' };
  const keep = messages.slice(-12);
  const dropped = messages.slice(0, -12);
  const summary = dropped
    .filter((m) => m.content)
    .map((m) => `${m.role}: ${String(m.content).slice(0, 120)}`)
    .join('\n')
    .slice(0, 2000);
  const prefix =
    summary.trim().length > 0
      ? [{ role: 'user', content: `[Resumo da conversa anterior]\n${summary}` }]
      : [];
  return { messages: [...prefix, ...keep], summary };
}
