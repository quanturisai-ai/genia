/**
 * Script de testes isolado para o endpoint de abertura de protocolos GSV GEPES.
 * POST https://atendimento.intranet.bb.com.br/gsv-web-gepes-backend/protocolos/registrar
 *
 * PASSO 1 — Obter sessão:
 *   Abra no browser (autenticado): https://localhost.intranet.bb.com.br:8443/api/test/session-dump
 *   Copie o campo "cookie" e cole em BB_TEST_COOKIE abaixo (ou defina a env var).
 *   Copie o campo "authorization" e cole em BB_TEST_AUTH (opcional mas recomendado).
 *   Copie ssoInfo.nrCpf, ssoInfo.cdCli, ssoInfo.matricula para confirmar os dados.
 *
 * PASSO 2 — Executar:
 *   $env:BB_TEST_COOKIE="<cookie>"; node test/test_protocolo.mjs
 *   OU edite as constantes SESSION_* abaixo diretamente.
 *
 * O script testa uma matriz de combinações cdAtividade × cdDetalhe × cdOrigem
 * e salva resultados em test/test_protocolo_results.json.
 */

import https from 'https';
import { writeFileSync, existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ─── CONFIG DA SESSÃO ────────────────────────────────────────────────────────
// Tenta ler automaticamente de .test_session.json (gerado pelo endpoint /api/test/session-dump).
// Fallback: env vars ou constantes manuais abaixo.
function loadSession() {
  const sessionFile = join(__dirname, '..', '.test_session.json');
  if (existsSync(sessionFile)) {
    try {
      const raw = readFileSync(sessionFile, 'utf8');
      const data = JSON.parse(raw);
      const ageMs = Date.now() - new Date(data.savedAt || 0).getTime();
      if (ageMs < 8 * 60 * 60 * 1000) { // válido por 8h
        console.log(`[sessão] Lida de .test_session.json (salva ${Math.round(ageMs / 60000)} min atrás)`);
        return data;
      } else {
        console.log('[sessão] .test_session.json muito antiga — usando env vars ou constantes.');
      }
    } catch { /* ignora */ }
  }
  return null;
}

const _sess = loadSession();

const SESSION_COOKIE = process.env.BB_TEST_COOKIE || _sess?.cookie || '';
const SESSION_AUTH   = process.env.BB_TEST_AUTH   || _sess?.authorization || '';

// ─── DADOS DO FUNCIONÁRIO ────────────────────────────────────────────────────
const FUNC_CPF_CNPJ      = process.env.BB_TEST_CPF       || _sess?.ssoInfo?.nrCpf      || '';
const FUNC_MCI           = process.env.BB_TEST_MCI       || _sess?.ssoInfo?.cdCli      || '';
const FUNC_NOME          = process.env.BB_TEST_NOME      || _sess?.ssoInfo?.nome        || '';
const FUNC_MATRICULA     = process.env.BB_TEST_MATRICULA || _sess?.ssoInfo?.matricula   || '';
const FUNC_CD_USU_ENTD   = process.env.BB_TEST_CD_USU    || FUNC_MATRICULA;

// ─── CÓDIGO DE ORIGEM (FIXO) ──────────────────────────────────────────────────
const CD_ORIGEM = 495;

// ─── PARES VÁLIDOS cdAtividade × cdDetalhe ───────────────────────────────────
// Somente combinações da mesma linha são válidas.
// Ordenados por relevância: FÉRIAS primeiro, depois AUSÊNCIAS ABONADAS, etc.
const PARES_VALIDOS = [
  // FÉRIAS (35008)
  { cdAtividade: 35008, cdDetalhe: 30035, label: 'FÉRIAS / DÚVIDAS' },
  { cdAtividade: 35008, cdDetalhe: 30036, label: 'FÉRIAS / CONVERSÕES E ADIANTAMENTOS' },
  { cdAtividade: 35008, cdDetalhe: 30037, label: 'FÉRIAS / REG FLEXIB/UTIL EXCEPCIONAL' },
  { cdAtividade: 35008, cdDetalhe: 30038, label: 'FÉRIAS / CANCELAMENTO/INTERRUPÇÃO' },
  { cdAtividade: 35008, cdDetalhe: 33209, label: 'FÉRIAS / ANÁLISE/CONTAGEM DE DIAS/FAL' },
  // AUSÊNCIAS ABONADAS (35011)
  { cdAtividade: 35011, cdDetalhe: 30051, label: 'AUS ABONADAS / ACOMP FILHO' },
  { cdAtividade: 35011, cdDetalhe: 30073, label: 'AUS ABONADAS / ABONOS' },
  // LICENÇAS (35033)
  { cdAtividade: 35033, cdDetalhe: 30157, label: 'LICENÇAS / LICENÇA PRÊMIO' },
  { cdAtividade: 35033, cdDetalhe: 30159, label: 'LICENÇAS / LIC. MATERNIDADE E ADOÇÃO' },
  { cdAtividade: 35033, cdDetalhe: 30160, label: 'LICENÇAS / LIC. PATERNIDADE' },
  // PONTO ELETRÔNICO (35093)
  { cdAtividade: 35093, cdDetalhe: 30294, label: 'PONTO / DÚVIDAS E SOLICITAÇÕES' },
  { cdAtividade: 35093, cdDetalhe: 30302, label: 'PONTO / VALID PONTO/REG DE JORNADA' },
  // FOLHA DE PAGAMENTO (35021)
  { cdAtividade: 35021, cdDetalhe: 31433, label: 'FOLHA / DÚVIDAS' },
  { cdAtividade: 35021, cdDetalhe: 30115, label: 'FOLHA / PROVENTOS NÃO CREDITADOS' },
  // FALTA NÃO ABONADA (35012)
  { cdAtividade: 35012, cdDetalhe: 30074, label: 'FALTA / DÚVIDAS E SOLICITAÇÕES' },
  // LICENÇA SAÚDE (35006)
  { cdAtividade: 35006, cdDetalhe: 31483, label: 'LIC SAÚDE / DÚVIDAS' },
  // GEPES ATENDIMENTO (35947)
  { cdAtividade: 35947, cdDetalhe: 33210, label: 'GEPES ATENDIMENTO / TEMAS SENSÍVEIS' },
  // REMOÇÃO (35023)
  { cdAtividade: 35023, cdDetalhe: 30121, label: 'REMOÇÃO / DÚVIDAS' },
  // DOCUMENTAÇÃO TRABALHISTA (35004)
  { cdAtividade: 35004, cdDetalhe: 30013, label: 'DOC TRAB / SOLIC DECLARAÇÕES' },
  // CLIMA ORGANIZACIONAL (30931)
  { cdAtividade: 30931, cdDetalhe: 33145, label: 'CLIMA ORG / SOLICITAÇÕES' },
  { cdAtividade: 30931, cdDetalhe: 31415, label: 'CLIMA ORG / PESQUISA' },
];

const TXT_OBS = 'Abertura de protocolo via assistente virtual - assunto encaminhado ao setor responsável.';

// ─── ENDPOINT ────────────────────────────────────────────────────────────────
// O script chama o SERVIDOR LOCAL que faz o proxy para o GSV GEPES.
// Isso permite rodar a partir do Cursor (sem acesso direto à intranet BB),
// pois o servidor local roda na máquina do usuário e tem acesso à rede.
const PORT = process.env.PORT || '8443';
const PROXY_URL = `https://localhost.intranet.bb.com.br:${PORT}/api/test/protocolo-run`;
const AGENT = new https.Agent({ rejectUnauthorized: false });

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function validateConfig() {
  const missing = [];
  if (!SESSION_COOKIE) missing.push('BB_TEST_COOKIE (ou SESSION_COOKIE)');
  if (!FUNC_CPF_CNPJ)  missing.push('BB_TEST_CPF');
  if (!FUNC_MCI)       missing.push('BB_TEST_MCI');
  if (!FUNC_NOME)      missing.push('BB_TEST_NOME');
  if (!FUNC_MATRICULA) missing.push('BB_TEST_MATRICULA');
  if (missing.length) {
    console.error('\n❌  Configuração incompleta. Variáveis ausentes:\n  -', missing.join('\n  - '));
    console.error('\nPasso 1: Abra no browser (logado no BB):');
    console.error('  https://localhost.intranet.bb.com.br:8443/api/test/session-dump\n');
    console.error('Passo 2: Defina as env vars e re-execute:');
    console.error('  $env:BB_TEST_COOKIE="<valor cookie>"; $env:BB_TEST_CPF="<cpf>"; ...\n');
    process.exit(1);
  }
}

/**
 * Chama o endpoint proxy no servidor local.
 * O servidor local valida SSO com os cookies e encaminha ao GSV GEPES.
 */
function postProxy(params, cookie) {
  const payload = JSON.stringify(params);
  const url = new URL(PROXY_URL);

  const headers = {
    Accept: 'application/json, text/plain, */*',
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload, 'utf8'),
    'User-Agent': 'test_protocolo/1.0',
    Cookie: cookie,
  };

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        method: 'POST',
        agent: AGENT,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try { parsed = raw ? JSON.parse(raw) : null; } catch { /* ok */ }
          resolve({ statusCode: res.statusCode, json: parsed, raw });
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
    req.write(payload, 'utf8');
    req.end();
  });
}

function buildParams(cdAtividade, cdDetalhe) {
  return {
    cpfCnpj:    FUNC_CPF_CNPJ  || undefined,
    mci:        FUNC_MCI       ? Number(FUNC_MCI) : undefined,
    nmCli:      FUNC_NOME      || undefined,
    cdUsuEntd:  FUNC_CD_USU_ENTD || undefined,
    cdAtividade,
    cdDetalhe,
    cdOrigem: CD_ORIGEM,
    txtObs: TXT_OBS,
  };
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────
async function main() {
  validateConfig();

  console.log('\n======================================================');
  console.log(' Teste: gsv-web-gepes-backend/protocolos/registrar');
  console.log('======================================================');
  console.log(`  CPF:       ${FUNC_CPF_CNPJ}`);
  console.log(`  MCI:       ${FUNC_MCI}`);
  console.log(`  Nome:      ${FUNC_NOME}`);
  console.log(`  CdUsuEntd: ${FUNC_CD_USU_ENTD}`);
  console.log(`  Proxy:     ${PROXY_URL}`);
  console.log(`  cdOrigem:  ${CD_ORIGEM} (fixo)`);
  console.log(`  Pares:     ${PARES_VALIDOS.length} combinações válidas`);
  console.log('------------------------------------------------------\n');

  const results = [];
  let successes = 0;
  const total = PARES_VALIDOS.length;

  for (let attempt = 0; attempt < total; attempt++) {
    const { cdAtividade, cdDetalhe, label } = PARES_VALIDOS[attempt];
    const params = buildParams(cdAtividade, cdDetalhe);
    const tag = `[${attempt + 1}/${total}] atv=${cdAtividade} det=${cdDetalhe} | ${label}`;
    process.stdout.write(`${tag}\n    → `);

    let result;
    try {
      result = await postProxy(params, SESSION_COOKIE);
    } catch (err) {
      console.log(`ERRO: ${err.message}`);
      results.push({ cdAtividade, cdDetalhe, label, error: err.message });
      continue;
    }

    // O proxy retorna { ok, statusCode, response }
    const proxyResp = result.json;
    const innerStatus = proxyResp?.statusCode ?? result.statusCode;
    const gsvResp = proxyResp?.response;

    // Considera sucesso: HTTP 2xx OU protocolo criado com numeroProtocoloGSV
    const numeroProtocolo = gsvResp?.numeroProtocoloGSV ?? gsvResp?.nrProtocolo ?? null;
    const innerOk = (result.statusCode >= 200 && result.statusCode < 300)
      || proxyResp?.ok === true
      || (numeroProtocolo != null && String(gsvResp?.codigo ?? '') !== '0');

    const distribOk = result.statusCode >= 200 && result.statusCode < 300;
    const tag2 = distribOk ? ' ✅  SUCESSO TOTAL!' : (numeroProtocolo ? ' ⚠️  CRIADO (dist. falhou)' : ' ❌');
    const summary = JSON.stringify(gsvResp ?? proxyResp).slice(0, 300);

    console.log(`HTTP proxy=${result.statusCode} gsv=${innerStatus}${tag2} → ${summary}`);
    if (numeroProtocolo) {
      console.log(`    ↳ numeroProtocoloGSV: ${numeroProtocolo}`);
    }

    results.push({
      cdAtividade, cdDetalhe, label,
      proxyStatus: result.statusCode,
      gsvStatus: innerStatus,
      ok: innerOk,
      numeroProtocolo,
      distribOk,
      response: gsvResp ?? result.json,
    });

    if (innerOk) {
      successes++;
      if (!distribOk) {
        console.log('    ℹ️  Protocolo registrado mas distribuição automática falhou (normal em alguns casos).');
        console.log('       O número pode ser consultado no GSV.');
      }
      break;
    }

    await new Promise(r => setTimeout(r, 400));
  }

  console.log('\n======================================================');
  console.log(` Resultado: ${successes} sucesso(s) em ${total} tentativas`);
  console.log('======================================================\n');

  const outPath = join(__dirname, 'test_protocolo_results.json');
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        executadoEm: new Date().toISOString(),
        config: { cpfCnpj: FUNC_CPF_CNPJ, mciFuncionario: FUNC_MCI, cdUsuEntd: FUNC_CD_USU_ENTD },
        totalTentativas: attempt,
        sucessos: successes,
        resultados: results,
      },
      null,
      2
    ),
    'utf8'
  );
  console.log(`Resultados salvos em: ${outPath}`);

  if (successes === 0) {
    console.log('\n⚠️  Nenhuma combinação funcionou. Verifique:');
    console.log('   1. Se o cookie da sessão ainda é válido');
    console.log('   2. Se os valores de cdAtividade/cdDetalhe/cdOrigem estão nas constantes corretas');
    console.log('   3. Os erros detalhados em test_protocolo_results.json');
    console.log('\n   Para expandir os valores testados, edite as constantes');
    console.log('   CD_ORIGENS, CD_ATIVIDADES, CD_DETALHES neste arquivo.\n');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Erro fatal:', err);
  process.exit(1);
});
