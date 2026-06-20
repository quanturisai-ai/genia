import assert from 'assert';
import { test, before, after } from 'node:test';
import { existsSync, readFileSync, writeFileSync, unlinkSync, readdirSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { readAprovacoes, writeAprovacoes, JSON_PATH } from '../lib/teamsAprovacao/db.mjs';
import { registrarPedidoAprovacao } from '../lib/teamsAprovacao/registrar.mjs';
import { consultarAprovacoes } from '../lib/teamsAprovacao/consultar.mjs';
import { ingestRespostasPendentes } from '../lib/teamsAprovacao/ingestRespostas.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const TEST_JSON_PATH = JSON_PATH;
let backupContent = null;

before(() => {
  // Backup existing data/aprovacoes.json
  if (existsSync(TEST_JSON_PATH)) {
    backupContent = readFileSync(TEST_JSON_PATH, 'utf8');
  }
  // Clear the database for testing
  writeAprovacoes([]);
});

after(() => {
  // Restore original data/aprovacoes.json
  if (backupContent !== null) {
    writeFileSync(TEST_JSON_PATH, backupContent, 'utf8');
  } else if (existsSync(TEST_JSON_PATH)) {
    unlinkSync(TEST_JSON_PATH);
  }

  // Clean up any test response files in _consumido
  const respostasDir = join(ROOT, 'teams', 'respostas');
  const consumidoDir = join(respostasDir, '_consumido');
  if (existsSync(consumidoDir)) {
    for (const name of readdirSync(consumidoDir)) {
      if (name.includes('SOL-') && name.endsWith('.json')) {
        try {
          unlinkSync(join(consumidoDir, name));
        } catch {}
      }
    }
  }

  // Clean up any test request files in entrada
  const entradaDir = join(ROOT, 'teams', 'entrada');
  if (existsSync(entradaDir)) {
    for (const name of readdirSync(entradaDir)) {
      if (name.includes('SOL-') && name.endsWith('.json')) {
        try {
          unlinkSync(join(entradaDir, name));
        } catch {}
      }
    }
  }
});

test('Teams Aprovacao JSON Flow', async (t) => {
  const userInfo = { nome: 'João Teste', matricula: 'F1234567' };
  const session = {
    attrs: [
      { name: 'mail', values: ['joao.teste@bb.com.br'] },
    ],
  };

  await t.test('deve registrar nova solicitação no JSON', async () => {
    const res = await registrarPedidoAprovacao(
      {
        assunto: 'Ferias',
        mensagem: 'Gostaria de tirar férias em julho.',
        aprovador_email: 'gestor@bb.com.br',
        aprovador_nome: 'Gestor Teste',
      },
      userInfo,
      session
    );

    assert.strictEqual(res.ok, true);
    assert.ok(res.id_solicitacao);
    assert.strictEqual(res.status, 'pendente');

    const data = readAprovacoes();
    assert.strictEqual(data.length, 1);
    assert.strictEqual(data[0].id_solicitacao, res.id_solicitacao);
    assert.strictEqual(data[0].assunto, 'Ferias');
    assert.strictEqual(data[0].matricula_funcionario, 'F1234567');
  });

  await t.test('deve consultar solicitações cadastradas', () => {
    const res = consultarAprovacoes({ matricula: 'F1234567' });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.total, 1);
    assert.strictEqual(res.solicitacoes[0].matricula_funcionario, 'F1234567');
  });

  await t.test('deve processar respostas do Teams e atualizar status', () => {
    const data = readAprovacoes();
    const id = data[0].id_solicitacao;

    // Simular a pasta de respostas do Teams
    const respostasDir = join(ROOT, 'teams', 'respostas');
    const respostaFile = join(respostasDir, `${id}_resposta.json`);

    const payloadResposta = {
      id_solicitacao: id,
      status: 'aprovado',
      despacho_aprovador: 'Férias deferidas.',
    };

    writeFileSync(respostaFile, JSON.stringify(payloadResposta, null, 2), 'utf8');

    // Executar a ingestão
    const resIngest = ingestRespostasPendentes();
    assert.strictEqual(resIngest.processed, 1);

    // Verificar se o banco JSON foi atualizado
    const updatedData = readAprovacoes();
    assert.strictEqual(updatedData[0].status, 'aprovado');
    assert.strictEqual(updatedData[0].despacho, 'Férias deferidas.');
  });
});
