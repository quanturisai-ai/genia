/**
 * Consulta solicitações de aprovação no banco JSON.
 */
import { initDb, readAprovacoes } from './db.mjs';
import { normalizarMatriculaCanonica } from './ids.mjs';
import { logInfo, logWarn, logError } from './logger.mjs';

function formatarSolicitacao(row) {
  return {
    id_solicitacao: row.id_solicitacao,
    assunto: row.assunto,
    tipo: row.tipo,
    status: row.status,
    despacho: row.despacho || null,
    mensagem: row.mensagem,
    matricula_funcionario: row.matricula_funcionario,
    nome_funcionario: row.nome_funcionario || '',
    email_funcionario: row.email_funcionario || '',
    aprovador_email: row.aprovador_email || '',
    aprovador_nome: row.aprovador_nome || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * @param {object} params
 * @param {string} [params.id_solicitacao]
 * @param {string} [params.matricula]
 * @param {string} [params.email]
 * @param {boolean} [params.listar_todas]
 */
export function consultarAprovacoes({ id_solicitacao, matricula, email, listar_todas } = {}) {
  try {
    initDb();
  } catch (e) {
    logError('Falha ao abrir banco JSON', { tool: 'consultar_resultado_aprovacao', erro: String(e) });
    return { ok: false, erro: 'Falha ao acessar banco de dados de aprovações.' };
  }

  try {
    let rows;
    const data = readAprovacoes();
    const sorted = [...data].sort((a, b) => {
      const timeA = a.created_at || '';
      const timeB = b.created_at || '';
      return timeB.localeCompare(timeA);
    });

    if (id_solicitacao) {
      rows = sorted.filter((r) => r.id_solicitacao === id_solicitacao);
    } else if (listar_todas) {
      rows = sorted;
    } else if (matricula) {
      const canonica = normalizarMatriculaCanonica(matricula);
      const digitosOnly = canonica.replace(/\D/g, '');
      rows = sorted.filter(
        (r) =>
          r.matricula_funcionario === canonica ||
          r.matricula_funcionario === digitosOnly
      );
    } else if (email) {
      rows = sorted.filter(
        (r) =>
          (r.email_funcionario || '').toLowerCase() === email.toLowerCase()
      );
    } else {
      rows = [];
    }

    const solicitacoes = (rows || []).map(formatarSolicitacao);
    logInfo('Agente consultar_resultado_aprovacao', {
      args: { id_solicitacao, listar_todas, matricula, email },
      ok: true,
      total: solicitacoes.length,
    });

    return {
      ok: true,
      total: solicitacoes.length,
      solicitacoes,
    };
  } catch (e) {
    logError('Erro ao consultar aprovações', { erro: String(e) });
    return { ok: false, erro: `Erro ao consultar: ${e.message || e}` };
  }
}
