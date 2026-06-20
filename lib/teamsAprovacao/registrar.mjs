/**
 * Registra um pedido de aprovação: grava no banco JSON e gera JSON em teams/entrada/.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { initDb, readAprovacoes, writeAprovacoes } from './db.mjs';
import { normalizarMatriculaCanonica, gerarIdSolicitacao } from './ids.mjs';
import { logInfo, logError } from './logger.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const ENTRADA_DIR = join(ROOT, 'teams', 'entrada');

const ASSUNTOS_VALIDOS = ['Ferias', 'Lic Saude', 'Abonos', 'Folgas', 'Outros'];

/**
 * @param {object} args - parâmetros enviados pelo Gemini
 * @param {{ nome: string, matricula: string }} userInfo - da sessão SSO
 * @param {{ attrs: array, cookie: string }} session - sessão SSO
 */
export async function registrarPedidoAprovacao(args, userInfo, session) {
  const {
    assunto,
    mensagem,
    tipo = 'aprovacao',
    aprovador_email,
    aprovador_nome,
  } = args || {};

  if (!assunto || !ASSUNTOS_VALIDOS.includes(assunto)) {
    return {
      ok: false,
      erro: `Assunto inválido. Use um dos: ${ASSUNTOS_VALIDOS.join(', ')}.`,
    };
  }

  if (!mensagem || !String(mensagem).trim()) {
    return { ok: false, erro: 'Mensagem é obrigatória.' };
  }

  const matriculaCanonica = normalizarMatriculaCanonica(userInfo?.matricula);
  if (!matriculaCanonica) {
    return { ok: false, erro: 'Matrícula do funcionário não encontrada na sessão.' };
  }

  try {
    initDb();
  } catch (e) {
    logError('Falha ao abrir banco JSON', { tool: 'registrar_pedido_aprovacao', erro: String(e) });
    return { ok: false, erro: 'Falha ao acessar banco de dados de aprovações.' };
  }

  const agora = new Date().toISOString();
  const id_solicitacao = gerarIdSolicitacao(null, matriculaCanonica);

  try {
    mkdirSync(ENTRADA_DIR, { recursive: true });
    const nomeArquivo = `${id_solicitacao}.json`;
    const caminhoJson = join(ENTRADA_DIR, nomeArquivo);

    const payload = {
      id_solicitacao,
      tipo,
      assunto,
      matricula_funcionario: matriculaCanonica,
      nome_funcionario: userInfo?.nome || '',
      email_funcionario: getEmail(session),
      aprovador_email: aprovador_email || '',
      aprovador_nome: aprovador_nome || '',
      mensagem: String(mensagem).trim(),
      status: 'pendente',
      created_at: agora,
    };

    const data = readAprovacoes();
    data.push({
      ...payload,
      updated_at: agora,
      json_entrada_path: caminhoJson,
    });
    writeAprovacoes(data);
    writeFileSync(caminhoJson, JSON.stringify(payload, null, 2), 'utf8');

    logInfo('Solicitação registrada', { id_solicitacao, assunto, arquivo: caminhoJson });

    return {
      ok: true,
      id_solicitacao,
      assunto,
      status: 'pendente',
      mensagem: `Pedido registrado com sucesso. ID: ${id_solicitacao}. O gestor receberá a notificação via Teams.`,
    };
  } catch (e) {
    logError('Erro ao registrar solicitação', { id_solicitacao, erro: String(e) });
    return { ok: false, erro: `Erro ao registrar pedido: ${e.message || e}` };
  }
}

function getEmail(session) {
  if (!session?.attrs || !Array.isArray(session.attrs)) return '';
  const mailAttr = session.attrs.find(
    (a) => a?.name === 'mail' || a?.name === 'email'
  );
  return mailAttr?.values?.[0] || '';
}
