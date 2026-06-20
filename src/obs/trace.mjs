/**
 * Trace por turno — jsonl em logs/
 */
import { appendFileSync, mkdirSync, readdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOG_DIR = join(__dirname, '..', '..', 'logs');

function todayFile() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return join(LOG_DIR, `agent-trace-${y}${m}${day}.jsonl`);
}

function redactArgs(args) {
  if (!args || typeof args !== 'object') return args;
  const copy = { ...args };
  for (const k of Object.keys(copy)) {
    if (/senha|password|token|cookie/i.test(k)) copy[k] = '[redacted]';
  }
  return copy;
}

export function createTrace(meta = {}) {
  mkdirSync(LOG_DIR, { recursive: true });
  const traceId = randomUUID();
  const trace = {
    traceId,
    startedAt: new Date().toISOString(),
    meta,
    rounds: [],
    tools: [],
    events: [],
  };

  function append(event) {
    trace.events.push({ ...event, at: new Date().toISOString() });
    try {
      appendFileSync(
        todayFile(),
        JSON.stringify({ traceId, ...event, at: new Date().toISOString() }) + '\n',
        'utf8',
      );
    } catch {
      /* ignore */
    }
  }

  return {
    traceId,
    onRoundStart(round) {
      trace.rounds.push({ round, at: new Date().toISOString() });
      append({ type: 'round_start', round });
    },
    onToolComplete({ name, args, envelope, latencyMs }) {
      trace.tools.push({
        name,
        args: redactArgs(args),
        ok: envelope?.ok,
        status: envelope?.status,
        latencyMs,
        message: envelope?.message?.slice?.(0, 200),
      });
      append({
        type: 'tool',
        name,
        ok: envelope?.ok,
        status: envelope?.status,
        latencyMs,
      });
    },
    onModelResponse({ finishReason, hasText, toolCount }) {
      append({ type: 'model', finishReason, hasText, toolCount });
    },
    onComplete(result) {
      trace.completedAt = new Date().toISOString();
      trace.result = {
        ok: !result?.error,
        finishReason: result?.finishReason,
        textLength: result?.text?.length || 0,
      };
      append({ type: 'complete', ...trace.result });
      return trace;
    },
    getSnapshot() {
      return { ...trace };
    },
  };
}

export function getTraceById(traceId, maxLines = 500) {
  if (!existsSync(LOG_DIR)) return null;
  const files = readdirSync(LOG_DIR)
    .filter((f) => f.startsWith('agent-trace-') && f.endsWith('.jsonl'))
    .sort()
    .reverse();
  const events = [];
  for (const f of files) {
    const lines = readFileSync(join(LOG_DIR, f), 'utf8').split('\n').filter(Boolean);
    for (const line of lines) {
      try {
        const o = JSON.parse(line);
        if (o.traceId === traceId) events.push(o);
      } catch {
        /* skip */
      }
    }
    if (events.length >= maxLines) break;
  }
  if (!events.length) return null;
  return { traceId, events };
}

export function listRecentTraces(limit = 30) {
  if (!existsSync(LOG_DIR)) return [];
  const files = readdirSync(LOG_DIR)
    .filter((f) => f.startsWith('agent-trace-') && f.endsWith('.jsonl'))
    .sort()
    .reverse()
    .slice(0, 3);
  const seen = new Set();
  const out = [];
  for (const f of files) {
    const lines = readFileSync(join(LOG_DIR, f), 'utf8').split('\n').filter(Boolean);
    for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
      try {
        const o = JSON.parse(lines[i]);
        if (!o.traceId || seen.has(o.traceId)) continue;
        if (o.type === 'complete') {
          seen.add(o.traceId);
          out.push({
            traceId: o.traceId,
            at: o.at,
            ok: o.ok,
          });
        }
      } catch {
        /* skip */
      }
    }
  }
  return out;
}
