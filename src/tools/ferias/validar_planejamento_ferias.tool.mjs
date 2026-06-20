import { validarPlanejamento } from '../../../lib/llmPlanejamento.mjs';
import { normalizeValidacaoParaIA } from '../../../lib/normalizeToolResponses.mjs';
import { saveValidation } from '../../core/validationStore.mjs';
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';

export default {
  name: 'validar_planejamento_ferias',
  domain: 'ferias',
  title: 'Validar planejamento',
  description:
    'Valida planejamento antes de registrar. Férias (415): licencaFerias/validarPlanejamento. Abono/folga: validação estrutural. Retorna validationId para uso em registrar_ferias.',
  inputSchema: {
    type: 'object',
    properties: {
      codigoTipoEstadoFuncional: { type: 'integer' },
      dataInicioAusencia: { type: 'string' },
      dataFimAusencia: { type: 'string' },
      anoInicioAquisicao: { type: 'integer' },
      adiantarDecimoTerceiro: { type: 'boolean' },
      adiantarSalario: { type: 'boolean' },
      conversaoEmEspecieDias: { type: 'string' },
      codigoEstadoPlanejamento: { type: 'integer' },
    },
    required: ['dataInicioAusencia', 'dataFimAusencia', 'codigoTipoEstadoFuncional'],
  },
  mutating: false,
  requiresValidation: false,
  idempotencyKeyFields: [],

  async handler({ args, session }) {
    const r = await validarPlanejamento(session, args);
    const norm = normalizeValidacaoParaIA(r);
    const vid = norm.validacaoPlanejamento?.validationId;
    if (vid && norm.validacaoPlanejamento?.podeIncluir) {
      saveValidation(session.cookie, vid, args);
    }
    if (!norm.validacaoPlanejamento?.podeIncluir) {
      return businessErrorEnvelope(
        norm.validacaoPlanejamento?.mensagens?.[0]?.text ||
          'Validação não aprovada.',
        norm,
        { validationId: vid },
      );
    }
    return successEnvelope(
      norm,
      'Validação aprovada. Use o validationId em registrar_ferias.',
      { validationId: vid },
      { validationId: vid },
    );
  },
};
