/**
 * HTTPS local + /ferias (SSO) + gateway LLM (consultas BB).
 * Uso: node server.mjs
 * Hosts: 127.0.0.1 localhost.intranet.bb.com.br
 */
import { createServer as createHttpsServer } from 'https';
import selfsigned from 'selfsigned';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns/promises';
import dotenv from 'dotenv';

import { fetchSsoAttributes, getAttrValue } from './lib/sso.mjs';
import { buildFeriasContext } from './lib/llmContext.mjs';
import { normalizeBuildResultForIA } from './lib/normalizeContextoFeriasIA.mjs';
import { setCachedFeriasContext } from './lib/feriasContextCache.mjs';
import { validarPlanejamento } from './lib/llmPlanejamento.mjs';
import {
  executarRegistroConformeModo,
  getRegistroModo,
} from './lib/feriasRegistroModo.mjs';
import { loadAgentConfig, saveAgentConfig } from './lib/agentConfig.mjs';
import { runAgentChat } from './lib/agentChat.mjs';
import { handleMcpHttp } from './src/core/mcpServer.mjs';
import * as toolRegistry from './src/core/registry.mjs';
import { getTraceById, listRecentTraces } from './src/obs/trace.mjs';
import { getCatalogoStats, searchProtocolos } from './src/rag/catalogoGsv.mjs';
import {
  loadConversation,
  saveConversation,
  clearConversation,
  compactMessages,
} from './src/core/sessionStore.mjs';
import { clearValidationsForSession } from './src/core/validationStore.mjs';
import { clearIdempotencyForSession } from './src/core/idempotencyStore.mjs';
import { deleteCachedFeriasContext } from './lib/feriasContextCache.mjs';
import { ingestRespostasPendentes } from './lib/teamsAprovacao/ingestRespostas.mjs';
import { generateChatGreeting } from './lib/agentSaudacao.mjs';
import { excluirPlanejamentoFeriasNaoDespachado } from './lib/llmExcluirPlanejamento.mjs';
import { fetchPlanejamentoAusenciaEquipe } from './lib/planejamentoEquipeAtendimento.mjs';
import { initLogger } from './lib/appLogger.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });
const LOGGER = initLogger();

const PORT = Number(process.env.PORT || 8443);
const SKIP_SSO = process.env.SKIP_SSO === '1';
const DEV_MOCK_COOKIE = 'BBSSOToken=dev-skip-sso-local';
const DEV_HOST = 'localhost.intranet.bb.com.br';
const CERT_DIR = join(__dirname, '.dev-certs');
const KEY = join(CERT_DIR, 'localhost.key');
const CRT = join(CERT_DIR, 'localhost.crt');
const TEST_HTML_PATH = join(__dirname, 'web', 'test.html');
const AGENT_CHAT_HTML = join(__dirname, 'web', 'agent-chat.html');
const AGENT_CONFIG_HTML = join(__dirname, 'web', 'agent-config.html');
const ADMIN_HTML = join(__dirname, 'web', 'admin.html');
const AI_HTML = join(__dirname, 'web', 'ai.html');
const AI_ASSETS_DIR = join(__dirname, 'web', 'ai');
const TEAMS_HTML = join(__dirname, 'web', 'teams.html');
const TEAMS_BG_PNG = join(__dirname, 'tela_teams.png');

function isLoopback(addr) {
  return (
    addr === '127.0.0.1' ||
    addr === '::1' ||
    addr === '0:0:0:0:0:0:0:1'
  );
}

async function warnIfDevHostnameNotLocal() {
  if (process.env.SKIP_HOSTS_CHECK === '1') return;
  try {
    const r = await dns.lookup(DEV_HOST);
    const addr = r.address;
    if (!isLoopback(addr)) {
      console.error('');
      console.error('*** Atenção: nome do ambiente local ***');
      console.error(
        `"${DEV_HOST}" está resolvendo para ${addr} (não é 127.0.0.1 / ::1).`
      );
      console.error(
        'Por isso https://127.0.0.1:%s funciona, mas https://%s:%s não abre ESTE app.',
        PORT,
        DEV_HOST,
        PORT
      );
      console.error('Corrija o arquivo hosts:');
      console.error(`  C:\\Windows\\System32\\drivers\\etc\\hosts`);
      console.error(`  127.0.0.1 ${DEV_HOST}`);
      console.error('');
    }
  } catch (e) {
    console.error('');
    console.error('*** Atenção: nome do ambiente local ***');
    console.error(
      `Não foi possível resolver "${DEV_HOST}": ${e.message || e}`
    );
    console.error(`Adicione ao hosts: 127.0.0.1 ${DEV_HOST}`);
    console.error('');
  }
}

async function ensureCerts() {
  mkdirSync(CERT_DIR, { recursive: true });
  if (existsSync(KEY) && existsSync(CRT)) {
    return { key: readFileSync(KEY), cert: readFileSync(CRT) };
  }
  const notBefore = new Date();
  const notAfter = new Date(notBefore);
  notAfter.setDate(notAfter.getDate() + 825);
  const pems = await selfsigned.generate(
    [{ name: 'commonName', value: 'localhost.intranet.bb.com.br' }],
    {
      algorithm: 'sha256',
      keySize: 2048,
      notBeforeDate: notBefore,
      notAfterDate: notAfter,
      extensions: [
        { name: 'basicConstraints', cA: false },
        {
          name: 'subjectAltName',
          altNames: [
            { type: 2, value: 'localhost.intranet.bb.com.br' },
            { type: 2, value: 'localhost' },
            { type: 7, ip: '127.0.0.1' },
          ],
        },
      ],
    }
  );
  writeFileSync(KEY, pems.private, 'utf8');
  writeFileSync(CRT, pems.cert, 'utf8');
  return { key: pems.private, cert: pems.cert };
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCookie(header, name) {
  if (!header) return null;
  const parts = header.split(';');
  for (const p of parts) {
    const [k, ...rest] = p.trim().split('=');
    if (k === name) return rest.join('=') || '';
  }
  return null;
}

/** returnPath: caminho para onde o SSO deve voltar após login (ex.: /ferias/ ou /test). */
function loginUrl(hostHeader, returnPath = '/ferias/') {
  const path = returnPath.startsWith('/') ? returnPath : `/${returnPath}`;
  const base = `https://${hostHeader}${path}`;
  const goto = encodeURIComponent(base);
  return `https://login.intranet.bb.com.br/sso/XUI/?goto=${goto}#login/`;
}

function nomeFromAttrs(attrs) {
  return (
    getAttrValue(attrs, 'displayname', 'nomeFuncionario') ||
    getAttrValue(attrs, 'nomeFuncionario') ||
    getAttrValue(attrs, 'sn') ||
    ''
  );
}

function matriculaFromAttrs(attrs) {
  const uid = getAttrValue(attrs, 'uid');
  const chave = getAttrValue(attrs, 'chaveFuncionario', 'ibm-nativeid');
  if (chave) return chave.toUpperCase();
  if (uid) return 'F' + String(uid).replace(/^[Ff]/, '').toUpperCase();
  return '';
}

function devMockAttrs() {
  return [
    { name: 'displayname', values: ['Dev Local (SKIP_SSO)'] },
    { name: 'uid', values: ['0000001'] },
    { name: 'chaveFuncionario', values: ['F0000001'] },
    { name: 'nomeFuncionario', values: ['Dev Local (SKIP_SSO)'] },
  ];
}

function devMockSession() {
  const attrs = devMockAttrs();
  return {
    attrs,
    rawCookie: DEV_MOCK_COOKIE,
    cookie: DEV_MOCK_COOKIE,
    nome: nomeFromAttrs(attrs),
    matricula: matriculaFromAttrs(attrs),
    devBypass: true,
  };
}

/**
 * Estado de autenticação para o front (não bloqueia com 401).
 */
async function resolveSessionPublic(req, host) {
  if (SKIP_SSO) {
    const m = devMockSession();
    return {
      authenticated: false,
      skipSso: true,
      devBypass: true,
      nome: m.nome,
      matricula: m.matricula,
      message:
        'SSO desativado (SKIP_SSO=1). Sessão simulada — APIs BB reais podem falhar.',
    };
  }
  const rawCookie = req.headers.cookie || '';
  const token = getCookie(rawCookie, 'BBSSOToken');
  if (!token) {
    return {
      authenticated: false,
      skipSso: false,
      message: 'Não autenticado. Faça login no portal BB para usar o assistente.',
      loginUrl: loginUrl(host, '/agent'),
    };
  }
  try {
    const sso = await fetchSsoAttributes(token, rawCookie);
    if (!sso.ok || !sso.json || !Array.isArray(sso.json.attributes)) {
      return {
        authenticated: false,
        skipSso: false,
        message: 'Sessão SSO inválida ou expirada.',
        loginUrl: loginUrl(host, '/agent'),
      };
    }
    const attrs = sso.json.attributes;
    return {
      authenticated: true,
      skipSso: false,
      nome: nomeFromAttrs(attrs),
      matricula: matriculaFromAttrs(attrs),
    };
  } catch {
    return {
      authenticated: false,
      skipSso: false,
      message: 'Falha ao contatar o SSO.',
      loginUrl: loginUrl(host, '/agent'),
    };
  }
}

/**
 * Mesma regra que /ferias: sem BBSSOToken ou SSO inválido → redirect login com goto na página solicitada.
 * @returns {Promise<{ attrs: array, rawCookie: string, nome: string, matricula: string } | null>}
 */
async function requireSsoRedirect(req, res, host, returnPathAfterLogin) {
  if (SKIP_SSO) {
    const m = devMockSession();
    return {
      attrs: m.attrs,
      rawCookie: m.rawCookie,
      nome: m.nome,
      matricula: m.matricula,
    };
  }
  const rawCookie = req.headers.cookie || '';
  const token = getCookie(rawCookie, 'BBSSOToken');
  const reqBase = new URL(req.url || '/', `https://${host}`).pathname.startsWith('/genia') ? '/genia' : '';
  const fullReturnPath = `${reqBase}${returnPathAfterLogin}`;
  if (!token) {
    res.writeHead(302, { Location: loginUrl(host, fullReturnPath) });
    res.end();
    return null;
  }
  let sso;
  try {
    sso = await fetchSsoAttributes(token, rawCookie);
  } catch {
    res.writeHead(302, { Location: loginUrl(host, fullReturnPath) });
    res.end();
    return null;
  }
  if (!sso.ok || !sso.json || !Array.isArray(sso.json.attributes)) {
    res.writeHead(302, { Location: loginUrl(host, fullReturnPath) });
    res.end();
    return null;
  }
  const attrs = sso.json.attributes;
  return {
    attrs,
    rawCookie,
    nome: nomeFromAttrs(attrs),
    matricula: matriculaFromAttrs(attrs),
  };
}

function pageHtml(nome, matricula, baseUrl) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Registro de Férias</title>
<style>
body{font-family:system-ui,sans-serif;margin:40px;color:#111}
h1{font-size:1.25rem;margin:0 0 16px}
dl{margin:0;max-width:420px}
dt{font-weight:600;margin-top:12px}
dd{margin:4px 0 0}
.muted{color:#666;font-size:.9rem;margin-top:24px}
</style>
</head>
<body>
<h1>Sessão autenticada</h1>
<dl>
<dt>Nome</dt>
<dd>${esc(nome)}</dd>
<dt>Matrícula</dt>
<dd>${esc(matricula)}</dd>
</dl>
<p><a href="/ai">Assistente omnichannel (nova UI)</a> · <a href="/agent">Assistente de férias (interface clássica)</a> · <a href="/agent/configuracao">Configuração do agente</a></p>
<p class="muted">URL do aplicativo: ${esc(baseUrl)}</p>
</body>
</html>`;
}

function json(res, status, obj, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  res.end(JSON.stringify(obj));
}

function correlationIdFromReq(req) {
  const h = req.headers['x-correlation-id'] || req.headers['x-request-id'];
  if (h && String(h).trim()) return String(h).trim();
  return null;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) {
          resolve({});
          return;
        }
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

/**
 * @returns {Promise<{ attrs: array, cookie: string, authorization: string } | null>}
 */
async function requireSsoJson(req, res) {
  if (SKIP_SSO) {
    const m = devMockSession();
    return {
      attrs: m.attrs,
      cookie: m.cookie,
      authorization: req.headers.authorization || '',
    };
  }
  const rawCookie = req.headers.cookie || '';
  const token = getCookie(rawCookie, 'BBSSOToken');
  if (!token) {
    json(res, 401, {
      error: 'Não autenticado',
      detail: 'Envie o cookie BBSSOToken da sessão do portal.',
    });
    return null;
  }
  let sso;
  try {
    sso = await fetchSsoAttributes(token, rawCookie);
  } catch {
    json(res, 401, { error: 'Falha ao contatar o SSO' });
    return null;
  }
  if (!sso.ok || !sso.json || !Array.isArray(sso.json.attributes)) {
    json(res, 401, { error: 'Sessão SSO inválida ou expirada' });
    return null;
  }
  return {
    attrs: sso.json.attributes,
    cookie: rawCookie,
    authorization: req.headers.authorization || '',
  };
}

const { key, cert } = await ensureCerts();

let testHtmlTemplate = null;
let agentChatHtmlTemplate = null;
let agentConfigHtmlTemplate = null;

function renderTestPage(nome, matricula) {
  if (testHtmlTemplate == null) {
    testHtmlTemplate = readFileSync(TEST_HTML_PATH, 'utf8');
  }
  return testHtmlTemplate
    .replace(/__USER_NOME__/g, esc(nome))
    .replace(/__USER_MATRICULA__/g, esc(matricula));
}

function renderAgentChatPage(nome, matricula) {
  if (agentChatHtmlTemplate == null) {
    agentChatHtmlTemplate = readFileSync(AGENT_CHAT_HTML, 'utf8');
  }
  return agentChatHtmlTemplate
    .replace(/__USER_NOME__/g, esc(nome))
    .replace(/__USER_MATRICULA__/g, esc(matricula));
}

function renderAgentConfigPage(nome, matricula) {
  if (agentConfigHtmlTemplate == null) {
    agentConfigHtmlTemplate = readFileSync(AGENT_CONFIG_HTML, 'utf8');
  }
  return agentConfigHtmlTemplate
    .replace(/__USER_NOME__/g, esc(nome))
    .replace(/__USER_MATRICULA__/g, esc(matricula));
}

function injectBase(content, reqBase) {
  if (!reqBase) return content;
  return content
    .replace(/(href|src|action)=["']\/ai\//g, `$1="${reqBase}/ai/`)
    .replace(/(href|src|action)=["']\/agent/g, `$1="${reqBase}/agent`)
    .replace(/(href|src|action)=["']\/teams/g, `$1="${reqBase}/teams`)
    .replace(/(href|src|action)=["']\/admin/g, `$1="${reqBase}/admin`)
    .replace(/url\(['"]?\/ai\//g, `url('${reqBase}/ai/`)
    .replace(/fetch\((['"`])\/api\//g, `fetch($1${reqBase}/api/`)
    .replace(/url:\s*(['"])\/api\//g, `url: $1${reqBase}/api/`);
}

createHttpsServer({ key, cert }, async (req, res) => {
  const host = req.headers.host || `localhost.intranet.bb.com.br:${PORT}`;
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', `https://${host}`).pathname;
  } catch (e) {
    console.error(`[HTTP] Erro ao analisar URL "${req.url}":`, e.message || e);
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad Request: Invalid URL');
    return;
  }
  const reqBase = pathname.startsWith('/genia') ? '/genia' : '';

  let pathNorm = pathname.replace(/\/+$/, '') || '/';
  if (reqBase && pathNorm.startsWith(reqBase)) {
    pathNorm = pathNorm.slice(reqBase.length) || '/';
  }

  if (pathNorm === '/test' && req.method === 'GET') {
    const user = await requireSsoRedirect(req, res, host, '/test');
    if (!user) return;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(injectBase(renderTestPage(user.nome, user.matricula), reqBase));
    return;
  }

  if (pathNorm === '/agent' && req.method === 'GET') {
    const user = await requireSsoRedirect(req, res, host, '/agent');
    if (!user) return;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(injectBase(renderAgentChatPage(user.nome, user.matricula), reqBase));
    return;
  }

  if (pathNorm === '/ai' && req.method === 'GET') {
    const user = await requireSsoRedirect(req, res, host, '/ai');
    if (!user) return;
    if (!existsSync(AI_HTML)) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('ai.html não encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(injectBase(readFileSync(AI_HTML, 'utf8'), reqBase));
    return;
  }

  if (pathNorm.startsWith('/ai/') && req.method === 'GET') {
    const rel = pathNorm.slice('/ai/'.length).replace(/\\/g, '/');
    if (!rel || rel.includes('..')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Caminho inválido');
      return;
    }
    const assetPath = join(AI_ASSETS_DIR, rel);
    if (!assetPath.startsWith(AI_ASSETS_DIR) || !existsSync(assetPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Arquivo não encontrado');
      return;
    }
    let ctype = 'application/octet-stream';
    let isText = false;
    if (rel.endsWith('.css')) {
      ctype = 'text/css; charset=utf-8';
      isText = true;
    } else if (rel.endsWith('.mjs') || rel.endsWith('.js')) {
      ctype = 'text/javascript; charset=utf-8';
      isText = true;
    } else if (rel.endsWith('.woff2')) ctype = 'font/woff2';
    else if (rel.endsWith('.woff')) ctype = 'font/woff';
    else if (rel.endsWith('.ttf')) ctype = 'font/ttf';
    else if (rel.endsWith('.otf')) ctype = 'font/otf';
    res.writeHead(200, { 'Content-Type': ctype });
    if (isText) {
      res.end(injectBase(readFileSync(assetPath, 'utf8'), reqBase));
    } else {
      res.end(readFileSync(assetPath));
    }
    return;
  }

  if (pathNorm === '/teams' || pathNorm === '/teams/') {
    if (req.method !== 'GET') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }
    const user = await requireSsoRedirect(req, res, host, '/teams/');
    if (!user) return;
    if (!existsSync(TEAMS_HTML)) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('teams.html não encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(injectBase(readFileSync(TEAMS_HTML, 'utf8'), reqBase));
    return;
  }

  if (pathNorm === '/teams/tela_teams.png' && req.method === 'GET') {
    if (!existsSync(TEAMS_BG_PNG)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('tela_teams.png não encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(readFileSync(TEAMS_BG_PNG));
    return;
  }

  if (pathNorm === '/agent/configuracao' && req.method === 'GET') {
    const user = await requireSsoRedirect(req, res, host, '/agent/configuracao');
    if (!user) return;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(injectBase(renderAgentConfigPage(user.nome, user.matricula), reqBase));
    return;
  }

  if (pathNorm === '/api/agent/v1/session' && req.method === 'GET') {
    const info = await resolveSessionPublic(req, host);
    json(res, 200, info);
    return;
  }

  if (pathNorm === '/api/agent/v1/config' && req.method === 'GET') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    json(res, 200, loadAgentConfig());
    return;
  }

  if (pathNorm === '/api/agent/v1/config' && req.method === 'PUT') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      json(res, 400, { error: 'JSON inválido' });
      return;
    }
    try {
      const saved = saveAgentConfig(body);
      json(res, 200, { ok: true, config: saved });
    } catch (e) {
      json(res, 500, {
        error: 'Falha ao gravar configuração',
        detail: String(e.message || e),
      });
    }
    return;
  }

  if (pathNorm === '/api/agent/v1/saudacao' && req.method === 'POST') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
      json(res, 503, {
        error: 'GEMINI_API_KEY não configurada no servidor',
      });
      return;
    }
    try {
      const out = await generateChatGreeting(session, loadAgentConfig());
      json(res, 200, {
        ok: true,
        text: out.text,
        fallback: out.fallback,
      });
    } catch (e) {
      json(res, 502, {
        error: 'Falha ao gerar saudação',
        detail: String(e.message || e),
      });
    }
    return;
  }

  async function runChatHandler(req, res, body, streamSse = false) {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
      json(res, 503, { error: 'GEMINI_API_KEY não configurada no servidor' });
      return;
    }
    ingestRespostasPendentes();
    let messages = body.messages;
    if (!Array.isArray(messages)) {
      json(res, 400, { error: 'Informe messages: [{ role, content }, ...]' });
      return;
    }
    const stored = loadConversation(session.cookie);
    if (body.useStoredSession !== false && messages.length <= 2) {
      if (stored.messages?.length > messages.length) {
        messages = stored.messages;
      }
    }
    // Histórico estruturado (functionCall/functionResponse) para memória fiel das execuções.
    const priorContents = Array.isArray(stored.geminiContents)
      ? stored.geminiContents
      : null;
    const compacted = compactMessages(messages);
    messages = compacted.messages;
    const cfg = loadAgentConfig();
    const nome =
      getAttrValue(session.attrs, 'displayname', 'nomeFuncionario') ||
      getAttrValue(session.attrs, 'nomeFuncionario') ||
      getAttrValue(session.attrs, 'sn') ||
      '';
    const matricula = matriculaFromAttrs(session.attrs);
    const userInfo = { nome, matricula };

    if (streamSse) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      const send = (obj) => {
        res.write(`data: ${JSON.stringify(obj)}\n\n`);
      };
      try {
        const out = await runAgentChat(session, messages, cfg, userInfo, {
          stream: (ev) => send(ev),
          priorContents,
        });
        const turnContents = out.contents;
        delete out.contents;
        send({ event: 'final', ...out });
        if (out.text) {
          messages.push({ role: 'assistant', content: out.text });
          saveConversation(session.cookie, {
            messages,
            summary: compacted.summary,
            geminiContents: turnContents,
          });
        }
      } catch (e) {
        send({ event: 'error', error: String(e.message || e) });
      }
      res.end();
      return;
    }

    try {
      const out = await runAgentChat(session, messages, cfg, userInfo, {
        priorContents,
      });
      if (out.error) {
        json(res, 502, out);
        return;
      }
      messages.push({ role: 'assistant', content: out.text });
      saveConversation(session.cookie, {
        messages,
        summary: compacted.summary,
        geminiContents: out.contents,
      });
      json(res, 200, {
        ok: true,
        text: out.text,
        finishReason: out.finishReason,
        traceId: out.traceId,
      });
    } catch (e) {
      json(res, 502, {
        error: 'Falha no agente',
        detail: String(e.message || e),
      });
    }
  }

  if (pathNorm === '/api/agent/v1/conversation/reset' && req.method === 'POST') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    clearConversation(session.cookie);
    clearValidationsForSession(session.cookie);
    clearIdempotencyForSession(session.cookie);
    deleteCachedFeriasContext(session.cookie);
    json(res, 200, { ok: true, message: 'Conversa reiniciada.' });
    return;
  }

  if (pathNorm === '/api/agent/v1/chat/stream' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      json(res, 400, { error: 'JSON inválido' });
      return;
    }
    await runChatHandler(req, res, body, true);
    return;
  }

  if (pathNorm === '/api/agent/v1/chat' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      json(res, 400, { error: 'JSON inválido' });
      return;
    }
    await runChatHandler(req, res, body, false);
    return;
  }

  if (pathNorm.startsWith('/api/agent/v1/trace/') && req.method === 'GET') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const id = pathNorm.replace('/api/agent/v1/trace/', '').trim();
    const trace = getTraceById(id);
    if (!trace) {
      json(res, 404, { error: 'Trace não encontrado' });
      return;
    }
    json(res, 200, { ok: true, trace });
    return;
  }

  if (pathNorm === '/api/agent/v1/traces' && req.method === 'GET') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    json(res, 200, { ok: true, traces: listRecentTraces(40) });
    return;
  }

  if (pathNorm === '/api/admin/v1/tools' && req.method === 'GET') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const tools = await toolRegistry.listTools();
    json(res, 200, {
      ok: true,
      tools: tools.map((t) => ({
        name: t.name,
        domain: t.domain,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
        mutating: t.mutating,
      })),
    });
    return;
  }

  if (pathNorm === '/api/admin/v1/tools/run' && req.method === 'POST') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      json(res, 400, { error: 'JSON inválido' });
      return;
    }
    const nome = nomeFromAttrs(session.attrs);
    const matricula = matriculaFromAttrs(session.attrs);
    const cfg = loadAgentConfig();
    const envelope = await toolRegistry.dispatch(body.name, body.args || {}, {
      session,
      userInfo: { nome, matricula },
      cfg,
    });
    json(res, 200, { ok: true, envelope });
    return;
  }

  if (pathNorm === '/api/admin/v1/rag/search' && req.method === 'GET') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const fullUrl = new URL(req.url || '/', `https://${host}`);
    const q = fullUrl.searchParams.get('q') || '';
    const k = Number(fullUrl.searchParams.get('k') || 5);
    json(res, 200, {
      ok: true,
      stats: getCatalogoStats(),
      hits: q ? searchProtocolos(q, k) : [],
    });
    return;
  }

  if (pathNorm === '/mcp' || pathNorm.startsWith('/mcp/')) {
    const remoteAddr = req.socket?.remoteAddress || '';
    if (!isLoopback(remoteAddr)) {
      json(res, 403, { error: 'MCP restrito a loopback' });
      return;
    }
    if (req.method !== 'POST' && req.method !== 'GET' && req.method !== 'DELETE') {
      res.writeHead(405);
      res.end();
      return;
    }
    let parsedBody;
    if (req.method === 'POST') {
      try {
        parsedBody = await readJsonBody(req);
      } catch {
        parsedBody = undefined;
      }
    }
    try {
      await handleMcpHttp(req, res, parsedBody);
    } catch (e) {
      if (!res.headersSent) {
        json(res, 500, { error: String(e.message || e) });
      }
    }
    return;
  }

  if (pathNorm === '/admin' && req.method === 'GET') {
    const user = await requireSsoRedirect(req, res, host, '/admin');
    if (!user) return;
    if (!existsSync(ADMIN_HTML)) {
      res.writeHead(404);
      res.end('admin.html não encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(injectBase(readFileSync(ADMIN_HTML, 'utf8'), reqBase));
    return;
  }

  // Endpoint proxy de testes: recebe {cdAtividade, cdDetalhe, cdOrigem, txtObs?, cpfCnpj?, ...}
  // e encaminha para o GSV GEPES usando a sessão SSO atual.
  if (pathNorm === '/api/test/protocolo-run' && req.method === 'POST') {
    const remoteAddr = req.socket?.remoteAddress || '';
    if (!isLoopback(remoteAddr)) {
      json(res, 403, { error: 'Acesso restrito a loopback' });
      return;
    }
    const session = await requireSsoJson(req, res);
    if (!session) return;
    let body;
    try { body = await readJsonBody(req); } catch {
      json(res, 400, { error: 'JSON inválido' }); return;
    }
    const { getAttrValue: gav } = await import('./lib/sso.mjs');
    const attrs = session.attrs;
    const cpfCnpj  = body.cpfCnpj  || gav(attrs, 'nr-cpf')    || '';
    const mci      = body.mci       || Number(gav(attrs, 'cd-cli') || 0);
    const nmCli    = body.nmCli     || (getAttrValue(attrs, 'nomeFuncionario') || nomeFromAttrs(attrs));
    const cdUsu    = body.cdUsuEntd || matriculaFromAttrs(attrs);
    const { registrarProtocolo } = await import('./lib/gsvProtocolosClient.mjs');
    try {
      const r = await registrarProtocolo({
        cpfCnpj,
        mciFuncionario: mci,
        nmCli,
        cdUsuEntd: cdUsu,
        cdAtividade: Number(body.cdAtividade),
        cdDetalhe:   Number(body.cdDetalhe),
        cdOrigem:    Number(body.cdOrigem),
        txtObs: body.txtObs || 'Teste de abertura de protocolo.',
        ...(body.cdProcesso  != null ? { cdProcesso:  Number(body.cdProcesso)  } : {}),
        ...(body.cdTipCli    != null ? { cdTipCli:    Number(body.cdTipCli)    } : {}),
        ...(body.prfDependencia ? { prfDependencia: body.prfDependencia } : {}),
      }, { cookie: session.cookie, authorization: session.authorization });
      json(res, r.ok ? 200 : r.statusCode, {
        ok: r.ok,
        statusCode: r.statusCode,
        response: r.json ?? r.raw?.slice?.(0, 2000),
      });
    } catch (e) {
      json(res, 502, { ok: false, error: String(e.message || e) });
    }
    return;
  }

  // Endpoint auxiliar de testes: devolve cookie + atributos SSO da sessão atual.
  // Salva automaticamente em .test_session.json para uso pelo script de teste.
  // Somente acessível localmente (loopback) e com sessão SSO válida.
  if (pathNorm === '/api/test/session-dump' && req.method === 'GET') {
    const remoteAddr = req.socket?.remoteAddress || '';
    if (!isLoopback(remoteAddr)) {
      json(res, 403, { error: 'Acesso restrito a loopback' });
      return;
    }
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const { getAttrValue: gav } = await import('./lib/sso.mjs');
    const attrs = session.attrs;
    const payload = {
      ok: true,
      savedAt: new Date().toISOString(),
      cookie: session.cookie,
      authorization: session.authorization,
      ssoInfo: {
        matricula: matriculaFromAttrs(attrs),
        nome: nomeFromAttrs(attrs),
        nrCpf: gav(attrs, 'nr-cpf') || null,
        cdCli: gav(attrs, 'cd-cli') || null,
        prefixoDependencia: gav(attrs, 'prefixoDependencia') || null,
        uid: gav(attrs, 'uid') || null,
      },
    };
    // Salva em arquivo para ser lido pelo script de testes (test/test_protocolo.mjs).
    try {
      writeFileSync(
        join(__dirname, '.test_session.json'),
        JSON.stringify(payload, null, 2),
        'utf8'
      );
    } catch { /* não crítico */ }
    json(res, 200, payload);
    return;
  }

  if (pathNorm === '/llm/v1/ferias/contexto' && req.method === 'GET') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const cid = correlationIdFromReq(req);
    const fullUrl = new URL(req.url || '/', `https://${host}`);
    const rawFlag = fullUrl.searchParams.get('raw') === '1';
    try {
      const result = await buildFeriasContext(session);
      setCachedFeriasContext(session.cookie, result);
      const pack = normalizeBuildResultForIA(result);
      const payload = {
        ok: result.ok,
        errors: result.errors,
        contextoFeriasIA: pack.contextoFeriasIA,
        errosColeta: pack.errosColeta,
        aviso:
          'Somente leitura: gravação na plataforma só ocorre em POST /llm/v1/ferias/registrar com FERIAS_REGISTRO_MODO=real (e após validação). Use contextoFeriasIA para o assistente; ?raw=1 inclui contextoBruto (APIs completas) para diagnóstico.',
      };
      if (rawFlag) {
        payload.contextoBruto = result;
      }
      json(res, 200, payload, cid ? { 'X-Correlation-Id': cid } : {});
    } catch (e) {
      json(
        res,
        502,
        {
          error: 'Falha ao montar contexto',
          detail: String(e.message || e),
        },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
    }
    return;
  }

  if (
    pathNorm === '/llm/v1/ferias/equipe-planejamento' &&
    req.method === 'GET'
  ) {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const cid = correlationIdFromReq(req);
    const fullUrl = new URL(req.url || '/', `https://${host}`);
    const ano = fullUrl.searchParams.get('ano');
    const uorEquipe =
      fullUrl.searchParams.get('uor') || fullUrl.searchParams.get('uorEquipe');
    const matricula = fullUrl.searchParams.get('matricula');
    try {
      const result = await fetchPlanejamentoAusenciaEquipe(session, {
        ...(ano != null && String(ano).trim() !== '' ? { ano } : {}),
        ...(uorEquipe != null && String(uorEquipe).trim() !== ''
          ? { uorEquipe: String(uorEquipe).trim() }
          : {}),
        ...(matricula != null && String(matricula).trim() !== ''
          ? { matricula: String(matricula).trim() }
          : {}),
      });
      json(
        res,
        200,
        {
          ...result,
          aviso:
            'Origem: POST atendimento.intranet.bb.com.br/php/db2/index.php (id_api do planejamento equipe). A consulta pode levar ~15–30 s.',
        },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
    } catch (e) {
      json(
        res,
        502,
        {
          error: 'Falha na consulta de planejamento da equipe',
          detail: String(e.message || e),
        },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
    }
    return;
  }

  if (pathNorm === '/llm/v1/ferias/validar' && req.method === 'POST') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const cid = correlationIdFromReq(req);
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      json(
        res,
        400,
        { error: 'JSON inválido no corpo da requisição' },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
      return;
    }
    try {
      const result = await validarPlanejamento(session, body);
      json(res, 200, result, cid ? { 'X-Correlation-Id': cid } : {});
    } catch (e) {
      json(
        res,
        502,
        {
          error: 'Falha ao validar planejamento',
          detail: String(e.message || e),
        },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
    }
    return;
  }

  if (
    pathNorm === '/llm/v1/ferias/excluir-planejamento' &&
    req.method === 'POST'
  ) {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const cid = correlationIdFromReq(req);
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      json(
        res,
        400,
        { error: 'JSON inválido no corpo da requisição' },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
      return;
    }
    try {
      const result = await excluirPlanejamentoFeriasNaoDespachado(session, body);
      json(res, 200, result, cid ? { 'X-Correlation-Id': cid } : {});
    } catch (e) {
      json(
        res,
        502,
        {
          error: 'Falha ao excluir planejamento',
          detail: String(e.message || e),
        },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
    }
    return;
  }

  if (pathNorm === '/llm/v1/ferias/registrar' && req.method === 'POST') {
    const session = await requireSsoJson(req, res);
    if (!session) return;
    const cid = correlationIdFromReq(req);
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      json(
        res,
        400,
        { error: 'JSON inválido no corpo da requisição' },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
      return;
    }

    try {
      const r = await executarRegistroConformeModo(session, body);
      json(res, r.httpStatus, r.json, {
        ...(cid ? { 'X-Correlation-Id': cid } : {}),
        ...(r.headers || {}),
      });
    } catch (e) {
      json(
        res,
        502,
        {
          error: 'Falha ao registrar férias',
          detail: String(e.message || e),
        },
        cid ? { 'X-Correlation-Id': cid } : {}
      );
    }
    return;
  }

  if (pathNorm === '/' || pathNorm === '/ferias') {
    res.writeHead(302, { Location: `https://${host}${reqBase}/ferias/` });
    res.end();
    return;
  }

  if (pathNorm === '/ferias' || pathNorm.startsWith('/ferias/')) {
    const user = await requireSsoRedirect(req, res, host, '/ferias/');
    if (!user) return;
    const baseUrl = `https://${host}${reqBase}/ferias/`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(injectBase(pageHtml(user.nome, user.matricula, baseUrl), reqBase));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}).listen(PORT, '0.0.0.0', async () => {
  await warnIfDevHostnameNotLocal();
  if (SKIP_SSO) {
    console.warn('');
    console.warn('*** SKIP_SSO=1 — SSO desativado (somente desenvolvimento local) ***');
    console.warn('Páginas e APIs usam sessão simulada. Não use em produção.');
    console.warn('');
  }
  console.log(`Logs: ${LOGGER.dir}`);
  console.log(`https://${DEV_HOST}:${PORT}/test  (interface de testes)`);
  console.log(`https://${DEV_HOST}:${PORT}/ferias/`);
  console.log(`https://127.0.0.1:${PORT}/ferias/`);
  console.log(`GET  https://${DEV_HOST}:${PORT}/llm/v1/ferias/contexto  (consultas BB)`);
  console.log(
    `GET  https://${DEV_HOST}:${PORT}/llm/v1/ferias/equipe-planejamento (DB2 atendimento — equipe)`
  );
  console.log(
    `POST https://${DEV_HOST}:${PORT}/llm/v1/ferias/validar (validação BB)`
  );
  console.log(
    `POST https://${DEV_HOST}:${PORT}/llm/v1/ferias/excluir-planejamento (planejado, não despachado)`
  );
  console.log(
    `POST https://${DEV_HOST}:${PORT}/llm/v1/ferias/registrar (modo: ${getRegistroModo()})`
  );
  console.log(
    `POST https://${DEV_HOST}:${PORT}/api/agent/v1/saudacao (saudação inicial do chat)`
  );
  console.log(`https://${DEV_HOST}:${PORT}/agent  (chat do agente)`);
  console.log(`https://${DEV_HOST}:${PORT}/ai  (chat omnichannel — nova UI)`);
  console.log(`https://${DEV_HOST}:${PORT}/admin  (console técnico)`);
  console.log(`https://127.0.0.1:${PORT}/mcp  (MCP Streamable HTTP — loopback)`);
  ingestRespostasPendentes();
  setInterval(() => ingestRespostasPendentes(), 15_000);
  console.log(
    `https://${DEV_HOST}:${PORT}/agent/configuracao  (configuração do agente)`
  );
  console.log(
    `https://${DEV_HOST}:${PORT}/teams/  (simulação chat no Microsoft Teams)`
  );
});
