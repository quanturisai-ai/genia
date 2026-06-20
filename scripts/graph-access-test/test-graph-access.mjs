#!/usr/bin/env node
/**
 * Teste isolado de acesso Microsoft Graph (Teams + SharePoint + Planner).
 * Não importa código da aplicação principal.
 *
 * Uso:
 *   cd scripts/graph-access-test
 *   cp .env.example .env   # preencha GRAPH_CLIENT_SECRET
 *   node test-graph-access.mjs
 *
 * Ou via variáveis de ambiente:
 *   $env:GRAPH_TENANT_ID="..."; $env:GRAPH_CLIENT_ID="..."; $env:GRAPH_CLIENT_SECRET="..."; node test-graph-access.mjs
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadDotEnv() {
  const envPath = join(__dirname, '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnv();

const TENANT_ID = process.env.GRAPH_TENANT_ID;
const CLIENT_ID = process.env.GRAPH_CLIENT_ID;
const CLIENT_SECRET = process.env.GRAPH_CLIENT_SECRET;
const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

const REQUIRED = [
  ['GRAPH_TENANT_ID', TENANT_ID],
  ['GRAPH_CLIENT_ID', CLIENT_ID],
  ['GRAPH_CLIENT_SECRET', CLIENT_SECRET],
];

function decodeJwtPayload(token) {
  try {
    const payload = token.split('.')[1];
    const json = Buffer.from(payload, 'base64url').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

async function acquireToken() {
  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });

  const res = await fetch(
    `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    },
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Token falhou (${res.status}): ${data.error_description || data.error || JSON.stringify(data)}`);
  }
  return data.access_token;
}

async function graphGet(token, path, label) {
  const url = path.startsWith('http') ? path : `${GRAPH_BASE}${path}`;
  const started = Date.now();
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  let body;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 300) };
  }

  const ms = Date.now() - started;
  const ok = res.ok;
  const summary = summarizeResponse(body);

  return {
    label,
    path,
    ok,
    status: res.status,
    ms,
    summary,
    error: ok ? null : body?.error?.message || body?.error?.code || text.slice(0, 200),
    body,
  };
}

function summarizeResponse(body) {
  if (!body || typeof body !== 'object') return '(vazio)';
  if (Array.isArray(body.value)) {
    const n = body.value.length;
    if (n === 0) return '0 itens';
    const first = body.value[0];
    const keys = ['displayName', 'name', 'title', 'id', 'webUrl', 'description'].filter((k) => first?.[k]);
    const sample = keys.map((k) => `${k}=${JSON.stringify(first[k])}`).join(', ');
    return `${n} item(ns) — ex.: ${sample || JSON.stringify(first).slice(0, 80)}`;
  }
  if (body.displayName || body.name || body.title) {
    return [body.displayName, body.name, body.title, body.webUrl].filter(Boolean).join(' | ');
  }
  return JSON.stringify(body).slice(0, 120);
}

function printResult(r) {
  const icon = r.ok ? 'OK' : 'FALHA';
  console.log(`\n[${icon}] ${r.label}`);
  console.log(`  GET ${r.path}`);
  console.log(`  HTTP ${r.status} (${r.ms}ms)`);
  if (r.ok) console.log(`  ${r.summary}`);
  else console.log(`  Erro: ${r.error}`);
}

async function main() {
  console.log('=== Teste Microsoft Graph (isolado) ===');
  console.log(`Tenant: ${TENANT_ID}`);
  console.log(`Client: ${CLIENT_ID}`);

  const missing = REQUIRED.filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) {
    console.error(`\nVariáveis ausentes: ${missing.join(', ')}`);
    console.error('Defina em scripts/graph-access-test/.env ou no ambiente.');
    process.exit(1);
  }

  let token;
  try {
    token = await acquireToken();
    console.log('\n[OK] Token OAuth2 (client credentials) obtido.');
  } catch (err) {
    console.error(`\n[FALHA] Autenticação: ${err.message}`);
    process.exit(1);
  }

  const jwt = decodeJwtPayload(token);
  if (jwt?.roles?.length) {
    console.log('\nPermissões de aplicativo no token (roles):');
    for (const role of jwt.roles.sort()) console.log(`  - ${role}`);
  } else {
    console.log('\nAviso: token sem claim "roles" — permissões de app podem não estar concedidas.');
  }

  const results = [];

  // --- SharePoint ---
  results.push(await graphGet(token, '/sites?search=*', 'SharePoint — buscar sites'));
  results.push(await graphGet(token, '/sites/root', 'SharePoint — site raiz'));

  const sites = results[0].ok ? results[0].body?.value : [];
  if (sites?.length) {
    const siteId = sites[0].id;
    results.push(
      await graphGet(
        token,
        `/sites/${siteId}/drive/root/children?$top=3`,
        'SharePoint — arquivos na raiz do 1º site',
      ),
    );
  }

  // --- Teams (estrutura) ---
  results.push(
    await graphGet(
      token,
      "/groups?$filter=resourceProvisioningOptions/Any(x:x eq 'Team')&$top=5&$select=id,displayName",
      'Teams — listar grupos do tipo Team',
    ),
  );

  const teams = results.find((r) => r.label.startsWith('Teams — listar'))?.body?.value;
  if (teams?.length) {
    const teamId = teams[0].id;
    const teamName = teams[0].displayName;
    results.push(
      await graphGet(
        token,
        `/teams/${teamId}/channels?$top=5`,
        `Teams — canais do time "${teamName}"`,
      ),
    );

    const channels = results.at(-1).body?.value;
    if (channels?.length) {
      const channelId = channels[0].id;
      const channelName = channels[0].displayName;
      results.push(
        await graphGet(
          token,
          `/teams/${teamId}/channels/${channelId}/messages?$top=3`,
          `Teams — mensagens do canal "${channelName}"`,
        ),
      );
    }
  }

  // --- Chats (1:1 / grupo fora de canal) ---
  results.push(await graphGet(token, '/chats?$top=3', 'Teams — chats (1:1/grupo)'));

  const chats = results.at(-1).body?.value;
  if (chats?.length) {
    const chatId = chats[0].id;
    results.push(
      await graphGet(
        token,
        `/chats/${chatId}/messages?$top=3`,
        'Teams — mensagens do 1º chat',
      ),
    );
  }

  // --- Planner ---
  const plannerGroupId = process.env.PLANNER_GROUP_ID;
  let groupsForPlanner = null;

  if (plannerGroupId) {
    results.push(
      await graphGet(
        token,
        `/groups/${plannerGroupId}?$select=id,displayName`,
        'Planner — grupo informado (PLANNER_GROUP_ID)',
      ),
    );
    groupsForPlanner = results.at(-1).ok ? [results.at(-1).body] : null;
  } else {
    results.push(
      await graphGet(
        token,
        '/groups?$top=10&$select=id,displayName,resourceProvisioningOptions',
        'Planner — listar grupos Microsoft 365',
      ),
    );
    groupsForPlanner = results.at(-1).ok ? results.at(-1).body?.value : null;
  }

  if (groupsForPlanner?.length) {
    const group = groupsForPlanner[0];
    results.push(
      await graphGet(
        token,
        `/groups/${group.id}/planner/plans`,
        `Planner — planos do grupo "${group.displayName}"`,
      ),
    );

    const plans = results.at(-1).body?.value;
    if (plans?.length) {
      const plan = plans[0];
      results.push(
        await graphGet(
          token,
          `/planner/plans/${plan.id}/tasks?$top=5`,
          `Planner — tarefas do plano "${plan.title || plan.id}"`,
        ),
      );

      const tasks = results.at(-1).body?.value;
      if (tasks?.length) {
        results.push(
          await graphGet(
            token,
            `/planner/tasks/${tasks[0].id}`,
            `Planner — detalhe da tarefa "${tasks[0].title || tasks[0].id}"`,
          ),
        );
      }

      results.push(
        await graphGet(
          token,
          `/planner/plans/${plan.id}/buckets`,
          `Planner — buckets do plano "${plan.title || plan.id}"`,
        ),
      );
    }
  }

  console.log('\n--- Resultados ---');
  for (const r of results) printResult(r);

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);

  console.log('\n=== Resumo ===');
  console.log(`${passed}/${results.length} testes com sucesso.`);

  if (failed.length) {
    console.log('\nFalhas (provável falta de permissão de aplicativo no Entra ID):');
    for (const r of failed) {
      console.log(`  - ${r.label}: ${r.error}`);
    }
    console.log('\nConceda as permissões em Azure Portal → App registrations → API permissions → Grant admin consent.');
  }

  const teamsMsg = results.find((r) => r.label.includes('mensagens'));
  const spOk = results.some((r) => r.label.startsWith('SharePoint') && r.ok);
  const plannerOk = results.some((r) => r.label.startsWith('Planner') && r.ok);

  console.log('\n=== Conclusão ===');
  console.log(`SharePoint acessível: ${spOk ? 'SIM' : 'NÃO'}`);
  console.log(
    `Mensagens Teams acessíveis: ${
      teamsMsg?.ok ? 'SIM (pelo menos leitura em canal/chat)' : 'NÃO ou sem dados para testar'
    }`,
  );
  console.log(
    `Planner acessível: ${
      plannerOk ? 'SIM (planos/tarefas/buckets)' : 'NÃO — exige Tasks.Read.All + Group.Read.All (consentimento admin)'
    }`,
  );

  process.exit(failed.some((r) => r.label.includes('Token')) ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
