import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPeriodoFeriasPayload,
  withGravacaoConfirmado,
} from '../lib/feriasPayload.mjs';

test('buildPeriodoFeriasPayload monta payload de validação compatível com HAR', () => {
  const built = buildPeriodoFeriasPayload('2419627', {
    dataInicioAusencia: '13/07/2026',
    dataFimAusencia: '24/07/2026',
    anoInicioAquisicao: 2024,
  });

  assert.equal(built.error, undefined);
  assert.deepEqual(withGravacaoConfirmado(built.payload, 'N'), {
    codigoMatriculaFuncionario: '2419627',
    dataInicioAusencia: '13/07/2026',
    dataFimAusencia: '24/07/2026',
    anoInicioAquisicao: 2024,
    quantidadeDiaConversaoEspecie: 0,
    indicadorAdiantamentoDecimoTerceiroSalario: 'N',
    indicadorAdiantamentoReposicaoSalario: 'N',
    codigoOrigemSolicitacao: 1,
    indicadorDocumentoAnexado: 'N',
    indicadorGravacaoConfirmado: 'N',
  });
});

test('payload de inclusão remove indicadorDocumentoAnexado e inclui numeroDocumento nulo', () => {
  const built = buildPeriodoFeriasPayload('2419627', {
    dataInicioAusencia: '13/07/2026',
    dataFimAusencia: '24/07/2026',
    anoInicioAquisicao: 2024,
  });
  const payloadInclusao = { ...built.payload };
  delete payloadInclusao.indicadorDocumentoAnexado;

  assert.deepEqual(
    {
      ...withGravacaoConfirmado(payloadInclusao, 'N'),
      numeroDocumentoSolicitacaoFerias: null,
    },
    {
      codigoMatriculaFuncionario: '2419627',
      dataInicioAusencia: '13/07/2026',
      dataFimAusencia: '24/07/2026',
      anoInicioAquisicao: 2024,
      quantidadeDiaConversaoEspecie: 0,
      indicadorAdiantamentoDecimoTerceiroSalario: 'N',
      indicadorAdiantamentoReposicaoSalario: 'N',
      codigoOrigemSolicitacao: 1,
      indicadorGravacaoConfirmado: 'N',
      numeroDocumentoSolicitacaoFerias: null,
    }
  );
});
