/**
 * Planejamento de ausências da equipe via API DB2 do Atendimento (id_api do HAR).
 * Parâmetros: ANO, UOR_EQUIPE, MATRICULA (strings).
 * UOR padrão: codUor de recuperarInformacoesPlanejamentoAusencia (plataforma BB).
 */
import { bbGet } from './bbClient.mjs';
import { digitsMatricula } from './sessionMatricula.mjs';
import { postAtendimentoDb2 } from './atendimentoDb2Client.mjs';

const DEFAULT_ID_API =
  process.env.BB_PLANEJAMENTO_EQUIPE_ID_API ||
  '75432e94-38ba-4998-9990-a9f16b736a2b';

function pickCodUor(json) {
  const d = json?.data ?? json;
  if (!d || typeof d !== 'object') return null;
  const v =
    d.codUor ??
    d.codigoUor ??
    d.codigoUnidadeOrganizacional ??
    d.uor?.codigo;
  return v != null ? String(v).trim() : null;
}

/**
 * @param {{ cookie: string, authorization?: string, attrs: array }} session
 * @param {{ ano?: number|string, uorEquipe?: string, matricula?: string }} [options]
 * - ano: padrão ano civil atual
 * - uorEquipe: se omitido, obtém codUor do planejamento BB
 * - matricula: só dígitos; padrão matrícula do SSO
 */
export async function fetchPlanejamentoAusenciaEquipe(session, options = {}) {
  const { cookie, authorization = '', attrs } = session;
  const sess = { cookie, authorization };

  const matNum = digitsMatricula(attrs);
  if (!matNum) {
    return {
      ok: false,
      errors: [{ step: 'sso', message: 'Matrícula não encontrada nos atributos SSO' }],
      data: null,
    };
  }

  const ano =
    options.ano != null && options.ano !== ''
      ? String(options.ano).trim()
      : String(new Date().getFullYear());

  let matriculaParam =
    options.matricula != null && String(options.matricula).trim() !== ''
      ? String(options.matricula).replace(/\D/g, '')
      : matNum;

  let uorEquipe =
    options.uorEquipe != null && String(options.uorEquipe).trim() !== ''
      ? String(options.uorEquipe).trim()
      : null;

  const resolved = { fromPlanejamentoBb: false };

  if (!uorEquipe) {
    const r = await bbGet(
      '/jornadaTrabalhoAusencias/recuperarInformacoesPlanejamentoAusencia',
      sess
    );
    if (!r.ok) {
      return {
        ok: false,
        errors: [
          {
            step: 'recuperarInformacoesPlanejamentoAusencia',
            httpStatus: r.statusCode,
            message:
              'Não foi possível obter UOR (codUor). Informe uorEquipe na query ou verifique a sessão na plataforma.',
          },
        ],
        data: null,
      };
    }
    uorEquipe = pickCodUor(r.json);
    resolved.fromPlanejamentoBb = true;
    resolved.uorEquipeResolvido = uorEquipe;
    if (!uorEquipe) {
      return {
        ok: false,
        errors: [
          {
            step: 'codUor',
            message:
              'codUor ausente em recuperarInformacoesPlanejamentoAusencia. Passe o parâmetro uorEquipe manualmente.',
          },
        ],
        data: { matriculaUsada: matriculaParam, ano },
      };
    }
  }

  const body = {
    id_api: DEFAULT_ID_API,
    params: {
      ANO: ano,
      UOR_EQUIPE: uorEquipe,
      MATRICULA: matriculaParam,
    },
  };

  try {
    const http = await postAtendimentoDb2(body, sess);
    const j = http.json;
    const businessOk = http.ok && j && j.ok !== false;

    return {
      ok: businessOk,
      errors: businessOk
        ? []
        : [
            {
              step: 'atendimentoDb2',
              httpStatus: http.statusCode,
              message: j?.message || 'Consulta DB2 não retornou ok',
            },
          ],
      data: {
        request: body,
        resolved,
        httpStatus: http.statusCode,
        atendimento: j ?? { raw: http.raw?.slice?.(0, 2000) },
      },
    };
  } catch (e) {
    return {
      ok: false,
      errors: [{ step: 'atendimentoDb2', message: String(e.message || e) }],
      data: { request: body, resolved },
    };
  }
}
