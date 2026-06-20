/**
 * Inicialização e acesso ao banco JSON de aprovações.
 * Banco: data/aprovacoes.json
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const DATA_DIR = join(ROOT, 'data');
export const JSON_PATH = join(DATA_DIR, 'aprovacoes.json');

/**
 * Lê o array de solicitações do arquivo JSON.
 * Retorna um array vazio se o arquivo não existir ou for inválido.
 */
export function readAprovacoes() {
  if (!existsSync(JSON_PATH)) return [];
  try {
    const raw = readFileSync(JSON_PATH, 'utf8');
    return JSON.parse(raw || '[]');
  } catch (e) {
    return [];
  }
}

/**
 * Grava o array de solicitações no arquivo JSON.
 */
export function writeAprovacoes(data) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(JSON_PATH, JSON.stringify(data || [], null, 2), 'utf8');
  } catch (e) {
    console.error('Falha ao gravar arquivo JSON de aprovações:', e);
  }
}

/**
 * Mantido por retrocompatibilidade com chamadas legado do initDb().
 */
export function initDb() {
  mkdirSync(DATA_DIR, { recursive: true });
  // Se o arquivo JSON não existir, inicializa com array vazio
  if (!existsSync(JSON_PATH)) {
    writeAprovacoes([]);
  }
  return { isJsonDb: true };
}
