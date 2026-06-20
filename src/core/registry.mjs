/**
 * Tool Registry — carrega descritores e despacha handlers.
 */
import { readdirSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { buildIdempotencyKey, checkIdempotency, recordIdempotency } from './idempotencyStore.mjs';
import { checkValidation } from './validationStore.mjs';
import { needsValidationEnvelope, createEnvelope } from './envelope.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TOOLS_ROOT = join(__dirname, '..', 'tools');

/** @type {Map<string, object>} */
let toolsByName = null;

function collectToolFiles(dir, acc = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return acc;
  }
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      collectToolFiles(full, acc);
    } else if (name.endsWith('.tool.mjs')) {
      acc.push(full);
    }
  }
  return acc;
}

async function loadTools() {
  if (toolsByName) return toolsByName;
  toolsByName = new Map();
  const files = collectToolFiles(TOOLS_ROOT);
  for (const file of files) {
    const mod = await import(pathToFileURL(file).href);
    const tool = mod.default || mod.tool;
    if (!tool?.name || typeof tool.handler !== 'function') {
      console.warn(`[registry] ignorado: ${file}`);
      continue;
    }
    toolsByName.set(tool.name, tool);
  }
  return toolsByName;
}

export async function reloadTools() {
  toolsByName = null;
  return loadTools();
}

export async function listTools() {
  const map = await loadTools();
  return [...map.values()];
}

export async function getTool(name) {
  const map = await loadTools();
  return map.get(name) || null;
}

export async function listForGemini() {
  const tools = await listTools();
  return tools.map((t) => ({
    name: t.name,
    description: t.description || '',
    parameters: t.inputSchema || { type: 'object', properties: {} },
  }));
}

export async function listForMcp() {
  const tools = await listTools();
  return tools.map((t) => ({
    name: t.name,
    title: t.title || t.name,
    description: t.description || '',
    inputSchema: t.inputSchema || { type: 'object', properties: {} },
  }));
}

/**
 * @param {string} name
 * @param {object} args
 * @param {{ session: object, userInfo: object, cfg?: object, trace?: object }} ctx
 */
export async function dispatch(name, args, ctx) {
  const tool = await getTool(name);
  if (!tool) {
    return createEnvelope({
      ok: false,
      status: 'business_error',
      message: `Ferramenta desconhecida: ${name}`,
      error: `unknown_tool:${name}`,
    });
  }

  const session = ctx.session || {};
  const cookie = session.cookie || '';

  if (tool.requiresValidation) {
    const vid = args?.validationId;
    const check = checkValidation(cookie, vid, args);
    if (!check.valid) {
      return needsValidationEnvelope(check.reason || 'Validação necessária', {
        tool: name,
      });
    }
  }

  if (tool.mutating && tool.idempotencyKeyFields?.length) {
    const idemKey = buildIdempotencyKey(name, args, tool.idempotencyKeyFields);
    const dup = checkIdempotency(cookie, idemKey);
    if (dup.duplicate && dup.prior) {
      return {
        ...dup.prior,
        meta: { ...(dup.prior.meta || {}), idempotentReplay: true },
      };
    }
  }

  const t0 = Date.now();
  let envelope;
  try {
    envelope = await tool.handler({
      args: args || {},
      session,
      userInfo: ctx.userInfo || {},
      cfg: ctx.cfg,
      ctx,
    });
  } catch (e) {
    envelope = createEnvelope({
      ok: false,
      status: 'transport_error',
      message: String(e.message || e),
      error: String(e.message || e),
      meta: { latencyMs: Date.now() - t0, tool: name },
    });
  }

  if (!envelope?.ok && envelope?.status === undefined) {
    envelope = createEnvelope({
      ok: false,
      status: 'business_error',
      message: envelope?.message || envelope?.error || 'Erro na ferramenta',
      data: envelope,
      meta: { latencyMs: Date.now() - t0, tool: name },
    });
  }

  envelope.meta = { ...(envelope.meta || {}), latencyMs: Date.now() - t0, tool: name };

  if (tool.mutating && tool.idempotencyKeyFields?.length && envelope.ok) {
    const idemKey = buildIdempotencyKey(name, args, tool.idempotencyKeyFields);
    recordIdempotency(cookie, idemKey, envelope);
  }

  // Observação: o log de trace (onToolComplete) é feito por quem orquestra a chamada
  // (orchestrator), que também cobre os casos de timeout/duplicata. Evitamos logar aqui
  // para não duplicar entradas no trace.

  return envelope;
}

export function isKnownTool(name) {
  return toolsByName?.has(name) ?? false;
}
