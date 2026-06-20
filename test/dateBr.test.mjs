import test from 'node:test';
import assert from 'node:assert/strict';
import { toBbDate } from '../lib/dateBr.mjs';
import { buildPeriodoFeriasPayload } from '../lib/feriasPayload.mjs';
import { buildIncluirPlanejamentoJornadaPayload } from '../lib/ausenciaPayload.mjs';

test('toBbDate converte ISO (aaaa-mm-dd) para dd/mm/aaaa', () => {
  assert.equal(toBbDate('2026-08-03'), '03/08/2026');
  assert.equal(toBbDate('2026-08-10'), '10/08/2026');
  assert.equal(toBbDate('2026-8-3'), '03/08/2026');
  assert.equal(toBbDate('2026-08-03T00:00:00'), '03/08/2026');
});

test('toBbDate mantém dd/mm/aaaa e normaliza separadores', () => {
  assert.equal(toBbDate('13/07/2026'), '13/07/2026');
  assert.equal(toBbDate('3/7/2026'), '03/07/2026');
  assert.equal(toBbDate('03-08-2026'), '03/08/2026');
  assert.equal(toBbDate('03.08.2026'), '03/08/2026');
});

test('toBbDate é tolerante a valores vazios/desconhecidos', () => {
  assert.equal(toBbDate(''), '');
  assert.equal(toBbDate('  13/07/2026  '), '13/07/2026');
  assert.equal(toBbDate('texto livre'), 'texto livre');
});

test('buildPeriodoFeriasPayload normaliza data ISO para o contrato dd/mm/aaaa', () => {
  const built = buildPeriodoFeriasPayload('2419627', {
    dataInicioAusencia: '2026-08-03',
    dataFimAusencia: '2026-08-14',
    anoInicioAquisicao: 2024,
  });
  assert.equal(built.error, undefined);
  assert.equal(built.payload.dataInicioAusencia, '03/08/2026');
  assert.equal(built.payload.dataFimAusencia, '14/08/2026');
});

test('buildIncluirPlanejamentoJornadaPayload normaliza data ISO (abono/folga)', () => {
  const built = buildIncluirPlanejamentoJornadaPayload('2419627', {
    dataInicioAusencia: '2026-07-26',
    dataFimAusencia: '2026-07-26',
    codigoTipoEstadoFuncional: 400,
  });
  assert.equal(built.error, undefined);
  assert.equal(built.payload.dataInicioAusencia, '26/07/2026');
  assert.equal(built.payload.dataFimAusencia, '26/07/2026');
});
