import test from 'node:test';
import assert from 'node:assert/strict';
import {
  saveValidation,
  checkValidation,
  validationPayloadHash,
} from '../src/core/validationStore.mjs';

const COOKIE = 'test-session-cookie-abc';

test('validationPayloadHash ignora validationId e campos extras', () => {
  const validar = {
    codigoTipoEstadoFuncional: 415,
    dataInicioAusencia: '11/08/2026',
    dataFimAusencia: '20/08/2026',
    anoInicioAquisicao: 2024,
    adiantarDecimoTerceiro: false,
  };
  const registrar = {
    validationId: 'abc123deadbeef',
    codigoTipoEstadoFuncional: 415,
    dataInicioAusencia: '11/08/2026',
    dataFimAusencia: '20/08/2026',
    anoInicioAquisicao: 2024,
    adiantarSalario: true,
  };
  assert.equal(validationPayloadHash(validar), validationPayloadHash(registrar));
});

test('saveValidation + checkValidation aceita registrar com validationId', () => {
  const vid = 'vid-test-001';
  const args = {
    codigoTipoEstadoFuncional: 400,
    dataInicioAusencia: '26/07/2026',
    dataFimAusencia: '26/07/2026',
  };
  saveValidation(COOKIE, vid, args);
  const check = checkValidation(COOKIE, vid, {
    validationId: vid,
    ...args,
  });
  assert.equal(check.valid, true);
});

test('checkValidation rejeita validationId ausente', () => {
  const check = checkValidation(COOKIE, '', {
    codigoTipoEstadoFuncional: 415,
    dataInicioAusencia: '11/08/2026',
    dataFimAusencia: '20/08/2026',
  });
  assert.equal(check.valid, false);
  assert.match(check.reason, /validationId obrigatório/i);
});

test('validationPayloadHash normaliza ISO vs dd/mm nas datas', () => {
  const a = validationPayloadHash({
    codigoTipoEstadoFuncional: 415,
    dataInicioAusencia: '2026-08-11',
    dataFimAusencia: '20/08/2026',
    anoInicioAquisicao: 2024,
  });
  const b = validationPayloadHash({
    validationId: 'x',
    codigoTipoEstadoFuncional: 415,
    dataInicioAusencia: '11/08/2026',
    dataFimAusencia: '20/08/2026',
    anoInicioAquisicao: 2024,
  });
  assert.equal(a, b);
});

test('checkValidation rejeita quando datas divergem', () => {
  const vid = 'vid-test-002';
  saveValidation(COOKIE, vid, {
    codigoTipoEstadoFuncional: 415,
    dataInicioAusencia: '11/08/2026',
    dataFimAusencia: '20/08/2026',
    anoInicioAquisicao: 2024,
  });
  const check = checkValidation(COOKIE, vid, {
    validationId: vid,
    codigoTipoEstadoFuncional: 415,
    dataInicioAusencia: '12/08/2026',
    dataFimAusencia: '20/08/2026',
    anoInicioAquisicao: 2024,
  });
  assert.equal(check.valid, false);
  assert.match(check.reason, /não corresponde/i);
});
