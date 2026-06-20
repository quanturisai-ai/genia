/**
 * Matrícula numérica a partir dos atributos SSO (mesma regra do contexto LLM).
 */
import { getAttrValue } from './sso.mjs';

export function digitsMatricula(attrs) {
  const chave = getAttrValue(attrs, 'chaveFuncionario', 'ibm-nativeid');
  const uid = getAttrValue(attrs, 'uid');
  const raw = chave || uid || '';
  return String(raw).replace(/\D/g, '');
}
