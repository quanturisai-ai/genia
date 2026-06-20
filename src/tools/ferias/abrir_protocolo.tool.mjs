import { abrirProtocolo } from '../../../lib/llmAbrirProtocolo.mjs';
import { validateProtocoloPair } from '../../rag/catalogoGsv.mjs';
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';

export default {
  name: 'abrir_protocolo',
  domain: 'ferias',
  title: 'Abrir protocolo GSV',
  description:
    'Abre protocolo GSV GEPES para assuntos fora de férias. Use buscar_protocolo_gsv para encontrar cdAtividade/cdDetalhe válidos (mesma linha).',
  inputSchema: {
    type: 'object',
    properties: {
      cdAtividade: { type: 'integer' },
      cdDetalhe: { type: 'integer' },
      assunto: { type: 'string' },
    },
    required: ['cdAtividade', 'cdDetalhe', 'assunto'],
  },
  mutating: true,
  requiresValidation: false,
  idempotencyKeyFields: ['cdAtividade', 'cdDetalhe', 'assunto'],

  async handler({ args, session }) {
    const cdAtividade = Number(args.cdAtividade);
    const cdDetalhe = Number(args.cdDetalhe);
    const pairCheck = validateProtocoloPair(cdAtividade, cdDetalhe);
    if (!pairCheck.valid) {
      return businessErrorEnvelope(
        pairCheck.reason ||
          'Par cdAtividade/cdDetalhe inválido. Use buscar_protocolo_gsv.',
        { cdAtividade, cdDetalhe },
      );
    }
    const r = await abrirProtocolo(session, args);
    if (!r.sucesso || r.numeroProtocolo == null) {
      return businessErrorEnvelope(
        r.mensagem || 'Falha ao abrir protocolo.',
        r,
      );
    }
    return successEnvelope(
      {
        sucesso: true,
        numeroProtocolo: r.numeroProtocolo,
        mensagem: r.mensagem,
        atividade: pairCheck.entry?.atividade,
        detalhe: pairCheck.entry?.detalhe,
      },
      r.mensagem,
      { numeroProtocolo: r.numeroProtocolo },
    );
  },
};
