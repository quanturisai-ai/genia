import { consultarAprovacoes } from '../../../lib/teamsAprovacao/consultar.mjs';
import { normalizarMatriculaCanonica } from '../../../lib/teamsAprovacao/ids.mjs';
import { getAttrValue } from '../../../lib/sso.mjs';
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';

export default {
  name: 'consultar_resultado_aprovacao',
  domain: 'aprovacao',
  title: 'Consultar aprovação Teams',
  description:
    'Consulta status de solicitações (pendente, aprovado, rejeitado). Sem parâmetros: pedidos do usuário logado.',
  inputSchema: {
    type: 'object',
    properties: {
      id_solicitacao: { type: 'string' },
      listar_todas: { type: 'boolean' },
    },
  },
  mutating: false,
  requiresValidation: false,
  idempotencyKeyFields: [],

  async handler({ args, session, userInfo }) {
    const { id_solicitacao, listar_todas } = args || {};

    if (id_solicitacao) {
      const r = await consultarAprovacoes({ id_solicitacao });
      if (!r.ok) return businessErrorEnvelope(r.erro || 'Consulta falhou.', r);
      return successEnvelope(r, `Consulta: ${r.total} registro(s).`, { total: r.total });
    }

    if (listar_todas === true) {
      const allowAll = process.env.TEAMS_ALLOW_LISTAR_TODAS === '1';
      if (!allowAll) {
        return businessErrorEnvelope(
          'listar_todas desabilitado no servidor. Informe id_solicitacao ou consulte seus pedidos.',
        );
      }
      const r = await consultarAprovacoes({ listar_todas: true });
      if (!r.ok) return businessErrorEnvelope(r.erro || 'Consulta falhou.', r);
      return successEnvelope(r, `Histórico: ${r.total} registro(s).`, { total: r.total });
    }

    const matricula = normalizarMatriculaCanonica(userInfo?.matricula);
    const email = getAttrValue(session?.attrs, 'mail', 'email') || '';
    if (!matricula && !email) {
      return businessErrorEnvelope(
        'Não foi possível identificar matrícula/e-mail na sessão para consulta.',
      );
    }
    const r = await consultarAprovacoes({ matricula, email });
    if (!r.ok) return businessErrorEnvelope(r.erro || 'Consulta falhou.', r);
    return successEnvelope(r, `Seus pedidos: ${r.total} registro(s).`, { total: r.total });
  },
};
