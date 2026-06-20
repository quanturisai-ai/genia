import { searchProtocolos } from '../../rag/catalogoGsv.mjs';
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';

export default {
  name: 'buscar_protocolo_gsv',
  domain: 'ferias',
  title: 'Buscar protocolo GSV',
  description:
    'Busca híbrida local (BM25) no catálogo GSV. Retorna pares cdAtividade+cdDetalhe válidos para abrir_protocolo.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Assunto em linguagem natural (ex.: folha de pagamento, licença saúde).',
      },
      limite: { type: 'integer', description: 'Máximo de resultados (padrão 5).' },
    },
    required: ['query'],
  },
  mutating: false,
  requiresValidation: false,
  idempotencyKeyFields: [],

  async handler({ args, cfg }) {
    const q = String(args.query || '').trim();
    if (!q) {
      return businessErrorEnvelope('Informe query com o assunto.');
    }
    const k = Math.min(Number(args.limite) || 5, 10);
    const rel = cfg?.gsvProtocolosMarkdownPath || 'knowledge/gsv-protocolos-ativos.md';
    const hits = searchProtocolos(q, k, rel);
    if (!hits.length) {
      return businessErrorEnvelope(
        'Nenhum protocolo encontrado para essa busca. Reformule ou consulte RH.',
        { resultados: [] },
      );
    }
    return successEnvelope(
      { resultados: hits },
      `${hits.length} opção(ões) encontrada(s). Use cdAtividade e cdDetalhe da mesma linha em abrir_protocolo.`,
      { count: hits.length },
    );
  },
};
