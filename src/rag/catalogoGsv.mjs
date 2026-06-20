/**
 * Catálogo GSV estruturado + busca BM25 + validação de pares.
 */
import { loadCatalogo, reloadCatalogo } from './parseCatalogoGsv.mjs';
import { buildBm25Index } from './bm25.mjs';

let index = null;
let entries = null;

function ensureIndex(relPath) {
  entries = loadCatalogo(relPath);
  index = buildBm25Index(entries);
  return { entries, index };
}

/**
 * @param {string} query
 * @param {number} [k]
 * @param {string} [relPath]
 */
export function searchProtocolos(query, k = 5, relPath) {
  const { index: idx, entries: ent } = ensureIndex(relPath);
  return idx.search(query, k).map((r) => ({
    cdAtividade: r.cdAtividade,
    atividade: r.atividade,
    cdDetalhe: r.cdDetalhe,
    detalhe: r.detalhe,
    score: r.score,
  }));
}

/**
 * @param {number} cdAtividade
 * @param {number} cdDetalhe
 */
export function validateProtocoloPair(cdAtividade, cdDetalhe) {
  const { entries: ent } = ensureIndex();
  const entry = ent.find(
    (e) => e.cdAtividade === cdAtividade && e.cdDetalhe === cdDetalhe,
  );
  if (!entry) {
    return {
      valid: false,
      reason:
        'Combinação cdAtividade/cdDetalhe não encontrada no catálogo. Use buscar_protocolo_gsv.',
    };
  }
  return { valid: true, entry };
}

export function getCatalogoStats(relPath) {
  const ent = loadCatalogo(relPath);
  return { total: ent.length, sample: ent.slice(0, 3) };
}

export function refreshCatalogo(relPath) {
  reloadCatalogo(relPath);
  index = null;
  entries = null;
  return getCatalogoStats(relPath);
}
