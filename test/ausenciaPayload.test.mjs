import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIncluirPlanejamentoJornadaPayload } from '../lib/ausenciaPayload.mjs';
import { isFluxoLicencaFerias, CODIGO_TIPO_FERIAS } from '../lib/tipoAusenciaRouting.mjs';

test('buildIncluirPlanejamentoJornadaPayload alinha com HAR abono', () => {
  const { payload } = buildIncluirPlanejamentoJornadaPayload('2419627', {
    dataInicioAusencia: '10/06/2026',
    dataFimAusencia: '10/06/2026',
    codigoTipoEstadoFuncional: 400,
    codigoEstadoPlanejamento: 1,
  });
  assert.equal(payload.codigoMatriculaFuncionario, '2419627');
  assert.equal(payload.codigoTipoEstadoFuncional, 400);
  assert.equal(payload.numeroSequencialPlanejamentoFuncionario, null);
  assert.equal(payload.codigoEstadoPlanejamento, 1);
});

test('isFluxoLicencaFerias somente 415', () => {
  assert.equal(isFluxoLicencaFerias(CODIGO_TIPO_FERIAS), true);
  assert.equal(isFluxoLicencaFerias(400), false);
});
