import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeValidacaoParaIA,
  normalizeRegistroParaIA,
  normalizeExclusaoParaIA,
} from '../lib/normalizeToolResponses.mjs';

test('normalizeValidacaoParaIA', () => {
  const r = {
    ok: true,
    errors: [],
    data: {
      validationId: 'abc',
      validarPlanejamento: {
        body: {
          status: 'OK',
          messages: [],
        },
      },
    },
  };
  const out = normalizeValidacaoParaIA(r);
  assert.equal(out.validacaoPlanejamento.aprovada, true);
  assert.equal(out.validacaoPlanejamento.podeIncluir, true);
});

test('normalizeValidacaoParaIA preserva erro direto da intranet', () => {
  const r = {
    ok: false,
    errors: [{ step: 'validarPlanejamento', httpStatus: 500 }],
    data: {
      validationId: 'abc',
      validarPlanejamento: {
        ok: false,
        httpStatus: 500,
        body: {
          text: 'As férias devem iniciar em dia útil (M045-001)',
          type: 'ERROR',
          fields: [],
        },
      },
    },
  };

  const out = normalizeValidacaoParaIA(r);
  assert.equal(out.validacaoPlanejamento.aprovada, false);
  assert.deepEqual(out.validacaoPlanejamento.mensagens, [
    {
      type: 'ERROR',
      text: 'As férias devem iniciar em dia útil (M045-001)',
    },
  ]);
});

test('normalizeRegistroParaIA simulado', () => {
  const json = {
    ok: true,
    modo: 'SIMULADO',
    mensagemUsuario: 'ok',
  };
  const out = normalizeRegistroParaIA(200, json, true);
  assert.equal(out.registroFerias.sucesso, true);
});

test('normalizeRegistroParaIA preserva mensagens de falha da plataforma', () => {
  const json = {
    ok: false,
    modo: 'REAL',
    errors: [{ step: 'incluirPeriodoFerias', httpStatus: 500 }],
    data: {
      httpStatus: 500,
      body: {
        messages: [
          {
            text: 'Failure extracting body',
            type: 'ERROR',
          },
        ],
      },
    },
  };

  const out = normalizeRegistroParaIA(502, json, false);
  assert.equal(out.registroFerias.sucesso, false);
  assert.equal(out.registroFerias.mensagemIA, 'Failure extracting body');
  assert.deepEqual(out.registroFerias.mensagens, [
    {
      type: 'ERROR',
      text: 'Failure extracting body',
    },
  ]);
});

test('normalizeRegistroParaIA repassa atualizacaoPosOperacao', () => {
  const stub = { contextoFeriasIA: { x: 1 }, ok: true, errosColeta: [] };
  const json = {
    ok: true,
    modo: 'REAL',
    data: {
      body: { status: 'OK', messages: [] },
      atualizacaoPosOperacao: stub,
    },
  };
  const out = normalizeRegistroParaIA(200, json, true);
  assert.equal(out.registroFerias.sucesso, true);
  assert.equal(out.registroFerias.atualizacaoPosOperacao, stub);
});

test('normalizeExclusaoParaIA', () => {
  const stub = { contextoFeriasIA: { y: 2 }, ok: true, errosColeta: [] };
  const out = normalizeExclusaoParaIA({
    ok: true,
    errors: [],
    data: { mensagem: 'ok', atualizacaoPosOperacao: stub },
  });
  assert.equal(out.exclusaoPlanejamento.sucesso, true);
  assert.equal(out.exclusaoPlanejamento.atualizacaoPosOperacao, stub);
});

test('normalizeExclusaoParaIA sem atualização', () => {
  const out = normalizeExclusaoParaIA({
    ok: true,
    errors: [],
    data: { mensagem: 'ok' },
  });
  assert.equal(out.exclusaoPlanejamento.sucesso, true);
  assert.equal(out.exclusaoPlanejamento.atualizacaoPosOperacao, undefined);
});

test('normalizeExclusaoParaIA repassa fonteEndpoint (jornada)', () => {
  const out = normalizeExclusaoParaIA({
    ok: true,
    errors: [],
    data: {
      mensagem: 'ok',
      fonteEndpoint: 'excluirPlanejamentoAusencias',
    },
  });
  assert.equal(out.exclusaoPlanejamento.fonte, 'excluirPlanejamentoAusencias');
});
