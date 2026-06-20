/**
 * Geração de IDs de solicitação: SOL-YYYYMMDD-MATRICULA-XXXX
 * e normalização canônica de matrícula.
 */
import { readAprovacoes } from './db.mjs';

/** Normaliza matrícula para formato canônico com prefixo F maiúsculo. */
export function normalizarMatriculaCanonica(raw) {
  if (!raw) return '';
  const s = String(raw).trim().toUpperCase();
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  return `F${digits}`;
}

/**
 * Gera ID no formato SOL-YYYYMMDD-MATRICULA-XXXX.
 * @param {object} _db - desconsiderado (mantido por compatibilidade de assinatura)
 * @param {string} matriculaCanonica - ex.: F2419627
 */
export function gerarIdSolicitacao(_db, matriculaCanonica) {
  const hoje = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const datePart = `${hoje.getFullYear()}${pad(hoje.getMonth() + 1)}${pad(hoje.getDate())}`;
  const prefix = `SOL-${datePart}-${matriculaCanonica}-`;

  const rows = readAprovacoes();
  const matched = rows
    .filter((r) => r.id_solicitacao && r.id_solicitacao.startsWith(prefix))
    .sort((a, b) => b.id_solicitacao.localeCompare(a.id_solicitacao));

  let seq = 1;
  if (matched.length > 0) {
    const lastId = matched[0].id_solicitacao;
    const parts = lastId.split('-');
    const last = Number(parts[parts.length - 1]);
    if (!isNaN(last)) seq = last + 1;
  }

  return `${prefix}${String(seq).padStart(4, '0')}`;
}
