/**
 * Abertura de protocolo GSV GEPES para assuntos fora do escopo de férias.
 * Usa a tabela de atividade/detalhe do arquivo knowledge/gsv-protocolos-ativos.md.
 */
import { registrarProtocolo } from './gsvProtocolosClient.mjs';
import { getAttrValue } from './sso.mjs';
import { digitsMatricula } from './sessionMatricula.mjs';

const CD_ORIGEM = 495;

/**
 * Abre um protocolo GSV GEPES com base nos parâmetros enviados pela LLM.
 *
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {{ cdAtividade: number, cdDetalhe: number, assunto: string }} args
 * @returns {Promise<{ sucesso: boolean, numeroProtocolo: number|null, mensagem: string }>}
 */
export async function abrirProtocolo(session, args) {
  const { attrs, cookie, authorization = '' } = session;

  const cdAtividade = Number(args.cdAtividade);
  const cdDetalhe   = Number(args.cdDetalhe);
  const assunto     = String(args.assunto || '').trim().slice(0, 500)
    || 'Solicitação encaminhada pelo assistente virtual.';

  if (!cdAtividade || !cdDetalhe) {
    return {
      sucesso: false,
      numeroProtocolo: null,
      mensagem: 'cdAtividade e cdDetalhe são obrigatórios.',
    };
  }

  const cpfCnpj = getAttrValue(attrs, 'nr-cpf') || '';
  const cdCliRaw = getAttrValue(attrs, 'cd-cli') || '0';
  const mciFuncionario = Number(cdCliRaw) || 0;
  const nmCli = getAttrValue(attrs, 'nomeFuncionario')
    || getAttrValue(attrs, 'displayname')
    || getAttrValue(attrs, 'sn')
    || '';
  const matRaw = digitsMatricula(attrs);
  const cdUsuEntd = matRaw ? `F${matRaw}` : (getAttrValue(attrs, 'chaveFuncionario') || '');

  if (!cpfCnpj || !mciFuncionario || !cdUsuEntd) {
    return {
      sucesso: false,
      numeroProtocolo: null,
      mensagem: 'Não foi possível obter dados do funcionário na sessão (CPF, MCI ou matrícula ausentes).',
    };
  }

  const body = {
    cpfCnpj,
    mciFuncionario,
    nmCli,
    cdUsuEntd,
    cdAtividade,
    cdDetalhe,
    cdOrigem: CD_ORIGEM,
    txtObs: assunto,
  };

  let r;
  try {
    r = await registrarProtocolo(body, { cookie, authorization });
  } catch (err) {
    return {
      sucesso: false,
      numeroProtocolo: null,
      mensagem: `Erro de comunicação com o GSV: ${err.message || err}`,
    };
  }

  const resp = r.json;
  // Sucesso HTTP 2xx
  if (r.ok) {
    const num = resp?.numeroProtocoloGSV ?? resp?.nrProtocolo ?? resp?.id ?? null;
    return {
      sucesso: true,
      numeroProtocolo: num,
      mensagem: num
        ? `Protocolo aberto com sucesso. Número: ${num}.`
        : 'Protocolo aberto com sucesso.',
    };
  }

  // Protocolo criado mas distribuição automática falhou (codigo >= 1 e tem número)
  const numParcial = resp?.numeroProtocoloGSV ?? resp?.nrProtocolo ?? null;
  if (numParcial) {
    return {
      sucesso: true,
      numeroProtocolo: numParcial,
      mensagem: `Protocolo registrado. Número: ${numParcial}. A distribuição automática pode estar pendente, mas o protocolo já existe no sistema.`,
    };
  }

  // Erro real
  const detail = resp?.message || resp?.error || r.raw?.slice?.(0, 300) || `HTTP ${r.statusCode}`;
  return {
    sucesso: false,
    numeroProtocolo: null,
    mensagem: `Falha ao abrir protocolo: ${detail}`,
  };
}
