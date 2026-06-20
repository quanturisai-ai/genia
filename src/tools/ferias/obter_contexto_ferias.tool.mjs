import { buildFeriasContext } from '../../../lib/llmContext.mjs';
import {
  getCachedFeriasContext,
  setCachedFeriasContext,
} from '../../../lib/feriasContextCache.mjs';
import { normalizeBuildResultForIA } from '../../../lib/normalizeContextoFeriasIA.mjs';
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';

export default {
  name: 'obter_contexto_ferias',
  domain: 'ferias',
  title: 'Contexto de férias',
  description:
    'Carrega contextoFeriasIA do usuário logado: saldos, períodos aquisitivos, planejamentos, tipos registráveis, pendências, feriados e calendário da equipe. Matrícula vem da sessão.',
  inputSchema: { type: 'object', properties: {} },
  mutating: false,
  requiresValidation: false,
  idempotencyKeyFields: [],

  async handler({ session }) {
    let raw = getCachedFeriasContext(session.cookie);
    let fromCache = true;
    if (!raw) {
      fromCache = false;
      raw = await buildFeriasContext(session);
      setCachedFeriasContext(session.cookie, raw);
    }
    const pack = normalizeBuildResultForIA(raw);
    const data = {
      contextoFeriasIA: pack.contextoFeriasIA,
      errosColeta: pack.errosColeta,
      ok: pack.ok,
      fonteContexto: fromCache ? 'cache_servidor' : 'consulta',
    };
    if (!pack.ok && pack.errosColeta?.length) {
      return businessErrorEnvelope(
        'Contexto parcial: algumas consultas falharam. Use errosColeta.',
        data,
        { fonteContexto: data.fonteContexto },
      );
    }
    return successEnvelope(
      data,
      'Contexto de férias carregado.',
      { fonteContexto: data.fonteContexto },
      { fonteContexto: data.fonteContexto },
    );
  },
};
