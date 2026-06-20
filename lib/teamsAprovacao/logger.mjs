/**
 * Logger dedicado ao fluxo de aprovações Teams.
 * Grava em logs/teams-aprovacao.log no diretório raiz do projeto.
 */
import { mkdirSync, appendFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOG_DIR = join(__dirname, '..', '..', 'logs');
const LOG_PATH = join(LOG_DIR, 'teams-aprovacao.log');

function ts() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function ensureLogDir() {
  try {
    mkdirSync(LOG_DIR, { recursive: true });
  } catch {
    // silêncio
  }
}

function writeLine(level, msg, data) {
  ensureLogDir();
  const dataStr = data != null ? ' ' + JSON.stringify(data) : '';
  const line = `${ts()} [${level}] ${msg}${dataStr}\n`;
  try {
    appendFileSync(LOG_PATH, line, 'utf8');
  } catch {
    // silêncio
  }
}

export function logInfo(msg, data) {
  writeLine('INFO', msg, data);
}

export function logWarn(msg, data) {
  writeLine('WARN', msg, data);
}

export function logError(msg, data) {
  writeLine('ERROR', msg, data);
}
