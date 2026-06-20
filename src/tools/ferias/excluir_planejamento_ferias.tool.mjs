import { excluirPlanejamentoFeriasNaoDespachado } from '../../../lib/llmExcluirPlanejamento.mjs';
import { normalizeExclusaoParaIA } from '../../../lib/normalizeToolResponses.mjs';
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';

export default {
  name: 'excluir_planejamento_ferias',
  domain: 'ferias',
  title: 'Excluir planejamento',
  description:
    'Exclui planejamento não despachado (estado Planejado). Requer numeroSequencialPlanejamentoFuncionario e confirmação do usuário.',
  inputSchema: {
    type: 'object',
    properties: {
      numeroSequencialPlanejamentoFuncionario: { type: 'integer' },
    },
    required: ['numeroSequencialPlanejamentoFuncionario'],
  },
  mutating: true,
  requiresValidation: false,
  idempotencyKeyFields: ['numeroSequencialPlanejamentoFuncionario'],

  async handler({ args, session }) {
    const r = await excluirPlanejamentoFeriasNaoDespachado(session, args);
    const norm = normalizeExclusaoParaIA(r);
    if (!norm.exclusaoPlanejamento?.sucesso) {
      return businessErrorEnvelope(
        norm.exclusaoPlanejamento?.mensagem || 'Exclusão não confirmada.',
        norm,
      );
    }
    return successEnvelope(
      norm,
      norm.exclusaoPlanejamento.mensagem,
      { sucesso: true },
    );
  },
};
