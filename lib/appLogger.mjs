/**
 * Logger simples para arquivo, focado em chamadas e erros dos endpoints da plataforma.
 * Logs ficam em logs/ no diretório raiz do projeto.
 *
 * Uso:
 *   import { logApiCall, logApiError, logServerError, initLogger } from './appLogger.mjs';
 *   initLogger(); // opcional — roda no startup do server
 */

import { mkdirSync, appendFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOG_DIR = join(__dirname, '..', 'logs');

function logPath(name) {
  return join(LOG_DIR, name);
}

function ts() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

/**
 * Garante que o diretório de logs existe.
 */
export function initLogger() {
  try {
    mkdirSync(LOG_DIR, { recursive: true });
    appendFileSync(logPath('api-calls.log'), '', 'utf8');
    appendFileSync(logPath('api-errors.log'), '', 'utf8');
    appendFileSync(logPath('server-errors.log'), '', 'utf8');
    return { ok: true, dir: LOG_DIR };
  } catch {
    return { ok: false, dir: LOG_DIR };
  }
}

/**
 * Registra detalhes de uma chamada à API (bbRequest).
 * @param {{ method: string, endpoint: string, httpStatus?: number, ok?: boolean, durationMs?: number, error?: string, summary?: string }} info
 */
export function logApiCall(info) {
  initLogger();
  const {
    method = 'GET',
    endpoint = '',
    httpStatus,
    ok,
    durationMs,
    error,
    summary,
  } = info;
  const line = [
    ts(),
    method.padEnd(6),
    `${endpoint} `.padEnd(70),
    httpStatus != null ? `[${httpStatus}]` : '[---]',
    ok === true ? 'OK  ' : ok === false ? 'FAIL' : '----',
    durationMs != null ? `${durationMs}ms` : '',
    summary ? ` // ${summary.slice(0, 300)}` : '',
    error ? ` ERRO: ${error.slice(0, 500)}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  try {
    appendFileSync(logPath('api-calls.log'), line + '\n', 'utf8');
  } catch {
    // sem log para o log
  }

  // Se for erro, grava também no arquivo de erros separado
  if (ok === false || error) {
    try {
      appendFileSync(logPath('api-errors.log'), line + '\n', 'utf8');
    } catch {
      // silêncio
    }
  }
}

/**
 * @param {{ step: string, httpStatus?: number, message?: string, method?: string, endpoint?: string }} info
 */
export function logApiError(info) {
  const { step = '', httpStatus, message = '', method = '', endpoint = '' } = info;
  logApiCall({
    method: method || 'GET',
    endpoint: endpoint || step,
    httpStatus,
    ok: false,
    error: message,
  });
}

/**
 * @param {{ step: string, error: string }} info
 */
export function logServerError(info) {
  initLogger();
  const line = [
    ts(),
    'SERVER',
    `[${info.step}]`,
    info.error ? `ERRO: ${info.error.slice(0, 1000)}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  try {
    appendFileSync(logPath('server-errors.log'), line + '\n', 'utf8');
  } catch {
    // silêncio
  }
  console.error(line);
}

/**
 * Função wrapper para medir duração de chamada bbRequest e logar.
 * @param {Function} fn - bbRequest com (method, pathQuery, session)
 * @param {string} method
 * @param {string} pathQuery
 * @param {object} session
 */
export async function loggableBbRequest(fn, method, pathQuery, session) {
  const start = Date.now();
  let result;
  let thrown = null;
  try {
    result = await fn(method, pathQuery, session);
  } catch (e) {
    thrown = e;
    result = { ok: false, statusCode: 0, raw: null, json: null };
  }
  const durationMs = Date.now() - start;

  logApiCall({
    method,
    endpoint: pathQuery.slice(0, 120),
    httpStatus: result.statusCode,
    ok: result.ok,
    durationMs,
    error: thrown ? String(thrown.message || thrown) : undefined,
    summary: thrown
      ? undefined
      : result.raw
        ? `raw:${String(result.raw).length}b`
        : undefined,
  });

  if (thrown) throw thrown;
  return result;
}
