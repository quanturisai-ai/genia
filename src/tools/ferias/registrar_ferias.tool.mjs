import { executarRegistroConformeModo } from '../../../lib/feriasRegistroModo.mjs';
import { normalizeRegistroParaIA } from '../../../lib/normalizeToolResponses.mjs';
import { getRegistroModo } from '../../../lib/feriasRegistroModo.mjs';
import {
  successEnvelope,
  businessErrorEnvelope,
  createEnvelope,
} from '../../core/envelope.mjs';

export default {
  name: 'registrar_ferias',
  domain: 'ferias',
  title: 'Registrar férias/ausência',
  description:
    'Registra após validação ok com validationId. Férias → incluirPeriodoFerias; abono/folga → incluirPlanejamentoFuncionario. Respeite FERIAS_REGISTRO_MODO.',
  inputSchema: {
    type: 'object',
    properties: {
      validationId: {
        type: 'string',
        description:
          'Obrigatório. Copie exatamente de meta.validationId ou evidence.validationId da última validar_planejamento_ferias com ok:true. Use os mesmos codigoTipoEstadoFuncional, datas e anoInicioAquisicao da validação.',
      },
      codigoTipoEstadoFuncional: { type: 'integer' },
      dataInicioAusencia: { type: 'string' },
      dataFimAusencia: { type: 'string' },
      anoInicioAquisicao: { type: 'integer' },
      adiantarDecimoTerceiro: { type: 'boolean' },
      adiantarSalario: { type: 'boolean' },
      conversaoEmEspecieDias: { type: 'string' },
      codigoEstadoPlanejamento: { type: 'integer' },
    },
    required: [
      'validationId',
      'dataInicioAusencia',
      'dataFimAusencia',
      'codigoTipoEstadoFuncional',
    ],
  },
  mutating: true,
  requiresValidation: true,
  idempotencyKeyFields: [
    'validationId',
    'codigoTipoEstadoFuncional',
    'dataInicioAusencia',
    'dataFimAusencia',
    'anoInicioAquisicao',
  ],

  async handler({ args, session }) {
    const body = { ...args };
    const r = await executarRegistroConformeModo(session, body);
    const httpOk = r.httpStatus >= 200 && r.httpStatus < 300;
    const modo = getRegistroModo();
    const simulated = r.headers?.['X-Ferias-Dry-Run'] || modo === 'mock';
    const norm = normalizeRegistroParaIA(r.httpStatus, r.json, httpOk);
    const reg = norm.registroFerias || {};
    const sucesso = reg.sucesso === true;

    if (r.httpStatus === 503) {
      return createEnvelope({
        ok: false,
        status: 'business_error',
        message: r.json?.mensagemUsuario || 'Registro indisponível.',
        data: norm,
        error: 'registro_off',
        meta: { modoRegistro: modo },
      });
    }

    if (!sucesso) {
      return businessErrorEnvelope(
        reg.mensagemIA || 'Registro não confirmado pela plataforma.',
        norm,
        { modoRegistro: simulated ? 'SIMULADO' : modo.toUpperCase() },
      );
    }

    return successEnvelope(
      {
        modoRegistro: simulated ? 'SIMULADO' : modo.toUpperCase(),
        ...norm,
      },
      reg.mensagemIA || 'Registro concluído.',
      {
        numeroSequencial: reg.numeroSequencialPlanejamentoFuncionario,
        modo: simulated ? 'simulated' : 'real',
      },
      { modoRegistro: simulated ? 'SIMULADO' : modo.toUpperCase(), simulated },
    );
  },
};
