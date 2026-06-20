/**
 * Comportamento de POST registrar (off | mock | real), usado pelo server e pelo agente.
 */
import { registrarPlanejamento } from './llmPlanejamento.mjs';

export function getRegistroModo() {
  return (process.env.FERIAS_REGISTRO_MODO || 'off').toLowerCase();
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {object} body
 * @returns {Promise<{ httpStatus: number, json: object, headers?: object }>}
 */
export async function executarRegistroConformeModo(session, body) {
  const mode = getRegistroModo();

  if (mode === 'off') {
    return {
      httpStatus: 503,
      json: {
        status: 'INDISPONIVEL',
        mensagemUsuario:
          'O registro de férias via API não está habilitado (FERIAS_REGISTRO_MODO=off).',
      },
    };
  }

  if (mode === 'mock') {
    return {
      httpStatus: 200,
      json: {
        ok: true,
        modo: 'SIMULADO',
        mensagemUsuario:
          'Férias registrada com sucesso (simulação — nenhuma gravação na plataforma).',
        validationId: body?.validationId ?? null,
      },
      headers: { 'X-Ferias-Dry-Run': '1' },
    };
  }

  if (mode === 'real') {
    const result = await registrarPlanejamento(session, body);
    return {
      httpStatus: result.ok ? 200 : 502,
      json: { ...result, modo: 'REAL' },
    };
  }

  return {
    httpStatus: 503,
    json: {
      status: 'CONFIG',
      mensagemUsuario: `FERIAS_REGISTRO_MODO inválido: ${mode}. Use off, mock ou real.`,
    },
  };
}
