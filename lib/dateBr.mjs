/**
 * Normalização de datas para o contrato da plataforma BB: dd/mm/aaaa.
 *
 * Motivo: o modelo às vezes envia datas em ISO (aaaa-mm-dd). Endpoints como
 * licencaFerias/calculaDifDatas rejeitam ISO ("Unparseable date"). O contrato
 * documentado da plataforma é dd/mm/aaaa, então normalizamos na fronteira dos
 * payloads antes de qualquer chamada ao BB.
 */

/**
 * Converte uma data para o formato dd/mm/aaaa.
 * Aceita: dd/mm/aaaa, aaaa-mm-dd (ISO, com hora opcional), dd-mm-aaaa, dd.mm.aaaa
 * e variações com 1 dígito em dia/mês. Se não reconhecer, devolve a entrada
 * original (apenas trimada) — não quebra valores já válidos ou inesperados.
 * @param {unknown} value
 * @returns {string}
 */
export function toBbDate(value) {
  if (value == null) return value === undefined ? '' : String(value);
  const s = String(value).trim();
  if (!s) return s;

  // ISO: aaaa-mm-dd (com sufixo de hora opcional, ex.: 2026-08-03T00:00:00)
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (iso) {
    const [, y, m, d] = iso;
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }

  // dd/mm/aaaa, dd-mm-aaaa, dd.mm.aaaa (dia primeiro, ano com 4 dígitos)
  const dmy = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }

  return s;
}
