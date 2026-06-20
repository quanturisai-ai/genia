/**
 * Parse da tabela markdown gsv-protocolos-ativos.md
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

/**
 * @param {string} relPath
 * @returns {Array<{ cdAtividade: number, atividade: string, cdDetalhe: number, detalhe: string, textoBusca: string }>}
 */
export function parseCatalogoMarkdown(content) {
  const rows = [];
  const lines = String(content || '').split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    if (line.includes('cdAtividade') || line.includes('---')) continue;
    const cells = line
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean);
    if (cells.length < 4) continue;
    const cdAtividade = Number(cells[0]);
    const cdDetalhe = Number(cells[2]);
    if (!cdAtividade || !cdDetalhe) continue;
    const atividade = cells[1];
    const detalhe = cells[3];
    rows.push({
      cdAtividade,
      atividade,
      cdDetalhe,
      detalhe,
      textoBusca: `${cdAtividade} ${atividade} ${cdDetalhe} ${detalhe}`.toLowerCase(),
    });
  }
  return rows;
}

let cached = null;
let cachedPath = null;

/**
 * @param {string} [relPath]
 */
export function loadCatalogo(relPath = 'knowledge/gsv-protocolos-ativos.md') {
  const p = resolve(ROOT, relPath);
  if (cached && cachedPath === p) return cached;
  if (!existsSync(p)) {
    cached = [];
    cachedPath = p;
    return cached;
  }
  const raw = readFileSync(p, 'utf8');
  cached = parseCatalogoMarkdown(raw);
  cachedPath = p;
  return cached;
}

export function reloadCatalogo(relPath) {
  cached = null;
  return loadCatalogo(relPath);
}
