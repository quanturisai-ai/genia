import { registrarPedidoAprovacao } from '../../../lib/teamsAprovacao/registrar.mjs';
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';

export default {
  name: 'registrar_pedido_aprovacao',
  domain: 'aprovacao',
  title: 'Registrar pedido aprovação Teams',
  description:
    'Registra pedido de aprovação do gestor via Teams/Power Automate. Retorna id_solicitacao (SOL-...).',
  inputSchema: {
    type: 'object',
    properties: {
      assunto: {
        type: 'string',
        enum: ['Ferias', 'Lic Saude', 'Abonos', 'Folgas', 'Outros'],
      },
      mensagem: { type: 'string' },
      tipo: { type: 'string', enum: ['aprovacao', 'informacao'] },
      aprovador_email: { type: 'string' },
      aprovador_nome: { type: 'string' },
    },
    required: ['assunto', 'mensagem', 'tipo'],
  },
  mutating: true,
  requiresValidation: false,
  idempotencyKeyFields: ['assunto', 'mensagem', 'tipo'],

  async handler({ args, session, userInfo }) {
    const r = await registrarPedidoAprovacao(args, userInfo, session);
    if (!r.ok) {
      return businessErrorEnvelope(r.erro || r.error || 'Falha ao registrar pedido.', r);
    }
    return successEnvelope(
      r,
      r.mensagem || `Pedido registrado: ${r.id_solicitacao}`,
      { id_solicitacao: r.id_solicitacao },
    );
  },
};
