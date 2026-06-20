import test from 'node:test';
import assert from 'node:assert/strict';
import { validarPlanejamentoAusenciaJornada } from '../lib/llmValidarAusencia.mjs';
import { normalizeValidacaoParaIA, normalizeRegistroParaIA } from '../lib/normalizeToolResponses.mjs';

test('validarPlanejamentoAusenciaJornada não exige ano aquisitivo', async () => {
  const r = await validarPlanejamentoAusenciaJornada(
    { attrs: [{ name: 'uid', values: ['2419627'] }] },
    {
      codigoTipoEstadoFuncional: 400,
      dataInicioAusencia: '10/06/2026',
      dataFimAusencia: '10/06/2026',
    }
  );
  assert.equal(r.ok, true);
  const out = normalizeValidacaoParaIA(r);
  assert.equal(out.validacaoPlanejamento.fonte, 'validarPlanejamentoAusenciaJornada');
  assert.equal(out.validacaoPlanejamento.fluxo, 'intencaoAusencia');
});

test('normalizeRegistroParaIA incluirPlanejamentoFuncionario', () => {
  const out = normalizeRegistroParaIA(200, {
    ok: true,
    modo: 'REAL',
    data: {
      fonteEndpoint: 'incluirPlanejamentoFuncionario',
      body: {
        status: 'OK',
        data: 'Planejamento incluído com sucesso.',
        messages: [],
      },
    },
  }, true);
  assert.equal(out.registroFerias.sucesso, true);
  assert.equal(out.registroFerias.fonte, 'incluirPlanejamentoFuncionario');
  assert.equal(out.registroFerias.mensagemIA, 'Planejamento incluído com sucesso.');
});
