/**
 * Ferramentas de aprovação Teams para o agente Gemini.
 * Segue o mesmo padrão de geminiClient.mjs (feriasFunctionDeclarations).
 *
 * Exporta:
 *   - aprovacaoFunctionDeclarations  → mesclado em agentFunctionDeclarations
 *   - dispatchAprovacaoTool()        → chamado em dispatchTool() de agentChat.mjs
 */
import { registrarPedidoAprovacao } from './registrar.mjs';
import { consultarAprovacoes } from './consultar.mjs';
import { normalizarMatriculaCanonica } from './ids.mjs';
import { logWarn } from './logger.mjs';

/** Declarações no formato Gemini function calling. */
export const aprovacaoFunctionDeclarations = [
  {
    name: 'registrar_pedido_aprovacao',
    description:
      'Registra um pedido de aprovação/despacho do gestor via Teams. Use quando o funcionário precisar de autorização do gestor (ex.: após planejar férias). Grava no banco e gera JSON em teams/entrada/ para o Power Automate. Retorna id_solicitacao (SOL-YYYYMMDD-MATRICULA-XXXX) — guarde para consulta posterior.',
    parameters: {
      type: 'object',
      properties: {
        assunto: {
          type: 'string',
          description: 'Assunto resumido. Valores aceitos: Ferias, Lic Saude, Abonos, Folgas, Outros.',
          enum: ['Ferias', 'Lic Saude', 'Abonos', 'Folgas', 'Outros'],
        },
        mensagem: {
          type: 'string',
          description: 'Mensagem descritiva para o gestor (datas, motivo, contexto). Máx. 1000 caracteres.',
        },
        tipo: {
          type: 'string',
          description: 'Tipo do pedido. Use "aprovacao" para despacho do gestor (obrigatório para Power Automate).',
          enum: ['aprovacao', 'informacao'],
        },
        aprovador_email: {
          type: 'string',
          description: 'E-mail do gestor aprovador (opcional — se disponível).',
        },
        aprovador_nome: {
          type: 'string',
          description: 'Nome do gestor aprovador (opcional).',
        },
      },
      required: ['assunto', 'mensagem', 'tipo'],
    },
  },
  {
    name: 'consultar_resultado_aprovacao',
    description:
      'Consulta o status de solicitações de aprovação no banco (pendente, aprovado, rejeitado). Sem parâmetros lista pedidos do usuário logado (via matrícula/e-mail da sessão). Use listar_todas=true para listar todo o histórico. Ou informe id_solicitacao específico.',
    parameters: {
      type: 'object',
      properties: {
        id_solicitacao: {
          type: 'string',
          description: 'ID específico (ex.: SOL-20260601-F2419627-0001). Opcional.',
        },
        listar_todas: {
          type: 'boolean',
          description: 'Se true, retorna todas as solicitações independente do usuário.',
        },
      },
    },
  },
];

/**
 * Despacha tools de aprovação. Retorna null se o nome não for uma tool de aprovação
 * (permitindo que agentChat.mjs continue para o switch de férias).
 *
 * @param {string} name
 * @param {object} args
 * @param {{ attrs: array, cookie: string }} session
 * @param {{ nome: string, matricula: string }} userInfo
 * @returns {Promise<object> | null}
 */
export function dispatchAprovacaoTool(name, args, session, userInfo) {
  if (name === 'registrar_pedido_aprovacao') {
    return registrarPedidoAprovacao(args, userInfo, session);
  }

  if (name === 'consultar_resultado_aprovacao') {
    return handleConsultar(args, session, userInfo);
  }

  return null;
}

async function handleConsultar(args, session, userInfo) {
  const { id_solicitacao, listar_todas } = args || {};

  if (id_solicitacao) {
    return consultarAprovacoes({ id_solicitacao });
  }

  if (listar_todas) {
    return consultarAprovacoes({ listar_todas: true });
  }

  const matricula = normalizarMatriculaCanonica(userInfo?.matricula);
  const email = getEmail(session);

  if (!matricula && !email) {
    return {
      ok: false,
      erro: 'Não foi possível identificar matrícula/e-mail na sessão para consulta.',
    };
  }

  return consultarAprovacoes({ matricula, email });
}

function getEmail(session) {
  if (!session?.attrs || !Array.isArray(session.attrs)) return '';
  const mailAttr = session.attrs.find(
    (a) => a?.name === 'mail' || a?.name === 'email'
  );
  return mailAttr?.values?.[0] || '';
}
