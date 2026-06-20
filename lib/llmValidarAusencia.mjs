/**
 * Validação pré-gravação para ausências da jornada (abono, folga, etc.).
 * O HAR da plataforma não chama licencaFerias/validarPlanejamento — validação estrutural antes da inclusão.
 */
import { createHash } from 'crypto';
import { digitsMatricula } from './sessionMatricula.mjs';
import {
  resolveCodigoTipoEstadoFuncional,
  isFluxoLicencaFerias,
  describeTipoAusencia,
} from './tipoAusenciaRouting.mjs';
import { buildIncluirPlanejamentoJornadaPayload } from './ausenciaPayload.mjs';

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {object} input
 */
export async function validarPlanejamentoAusenciaJornada(session, input) {
  const matNum = digitsMatricula(session.attrs);
  if (!matNum) {
    return {
      ok: false,
      errors: [{ step: 'sso', message: 'Matrícula não encontrada nos atributos SSO' }],
      data: null,
    };
  }

  const cod = resolveCodigoTipoEstadoFuncional(input);
  if (cod == null) {
    return {
      ok: false,
      errors: [
        {
          step: 'payload',
          message:
            'Informe codigoTipoEstadoFuncional (ex.: 400 para abono). Não use regras de férias (ano aquisitivo) para abono.',
        },
      ],
      data: null,
    };
  }
  if (isFluxoLicencaFerias(cod)) {
    return {
      ok: false,
      errors: [
        {
          step: 'payload',
          message:
            'Para FERIAS (415) use anoInicioAquisicao; a validação chamará licencaFerias/validarPlanejamento.',
        },
      ],
      data: null,
    };
  }

  const built = buildIncluirPlanejamentoJornadaPayload(matNum, input);
  if (built.error) {
    return {
      ok: false,
      errors: [{ step: 'payload', message: built.error }],
      data: null,
    };
  }

  const validationId = createHash('sha256')
    .update(
      JSON.stringify({
        fluxo: 'intencaoAusencia',
        ...built.payload,
        v: 1,
      })
    )
    .digest('hex')
    .slice(0, 40);

  const nomeTipo = describeTipoAusencia(cod);

  return {
    ok: true,
    errors: [],
    data: {
      validationId,
      fluxo: 'intencaoAusencia',
      codigoTipoEstadoFuncional: cod,
      validarPlanejamento: {
        ok: true,
        body: {
          status: 'OK',
          messages: [
            {
              type: 'INFO',
              text: `Validação estrutural para ${nomeTipo} (${cod}). Abono/folga não passam por licencaFerias/validarPlanejamento nem exigem período aquisitivo. A plataforma valida na inclusão via intencaoAusencia/incluirPlanejamentoFuncionario.`,
            },
          ],
        },
      },
    },
  };
}
