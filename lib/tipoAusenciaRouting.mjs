/**
 * Roteamento entre fluxo licença de férias (415) e jornada/intenção de ausência (abono, folga, etc.).
 */

export const CODIGO_TIPO_FERIAS = 415;
export const CODIGO_TIPO_ABONO_ASSIDUIDADE = 400;
export const CODIGO_TIPO_FOLGA = 420;

/**
 * @param {number} cod
 */
export function isFluxoLicencaFerias(cod) {
  return Number(cod) === CODIGO_TIPO_FERIAS;
}

/**
 * @param {object} input
 */
export function resolveCodigoTipoEstadoFuncional(input) {
  const raw =
    input?.codigoTipoEstadoFuncional ??
    input?.codigoSituacao ??
    input?.codigoAusencia;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

/**
 * @param {object} input
 */
export function describeTipoAusencia(cod) {
  if (cod === CODIGO_TIPO_FERIAS) return 'FERIAS';
  if (cod === CODIGO_TIPO_ABONO_ASSIDUIDADE) return 'ABONO ASSIDUIDADE';
  if (cod === CODIGO_TIPO_FOLGA) return 'FOLGA';
  return `TIPO_${cod}`;
}
