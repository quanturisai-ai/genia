import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  findPlanejamentoPorSequencialEmListarMeses,
  toContextoFeriasIA,
} from '../lib/normalizeContextoFeriasIA.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('toContextoFeriasIA: saldos, períodos, sem CPF no funcionário', () => {
  const raw = JSON.parse(
    readFileSync(join(__dirname, 'fixtures', 'build-context-sample.json'), 'utf8')
  );
  const { contextoFeriasIA, errosColeta } = toContextoFeriasIA(raw);

  assert.equal(contextoFeriasIA.versaoNormalizacao, '1.0');
  assert.equal(contextoFeriasIA.funcionario.matricula, '2419627');
  assert.equal('cpf' in contextoFeriasIA.funcionario, false);

  assert.equal(contextoFeriasIA.saldosDisponiveisAgora.ferias.diasDisponiveis, 30);
  assert.equal(contextoFeriasIA.saldosDisponiveisAgora.abono.diasDisponiveis, 5);
  assert.equal(contextoFeriasIA.saldosDisponiveisAgora.folga.diasDisponiveis, 2);

  const lista = contextoFeriasIA.periodosAquisitivos.lista;
  assert.ok(lista.length >= 2);
  assert.equal(lista[0].estadoIA, 'DISPONIVEL');
  assert.equal(lista[1].estadoIA, 'FUTURO_EM_AQUISICAO');

  assert.ok(contextoFeriasIA.antecipacaoFerias.periodosCandidatosAntecipacao.length >= 1);

  assert.ok(
    contextoFeriasIA.planejamentos.itensIgnorados.some(
      (x) => x.motivo === 'VAZIO_TECNICO'
    )
  );
  assert.ok(contextoFeriasIA.planejamentos.pendentes.length >= 1);

  assert.equal(contextoFeriasIA.pendencias.autorizacoesPendentes.length, 1);
  assert.equal(contextoFeriasIA.pendencias.autorizacoesPendentes[0].dataInicioAusencia, '20/07/2026');

  assert.ok(contextoFeriasIA.feriados.datas.includes('21/04/2026'));

  assert.equal(
    contextoFeriasIA.tiposPlanejamentoAusenciaRegistraveis.lista.length,
    2
  );
  assert.equal(
    contextoFeriasIA.tiposPlanejamentoAusenciaRegistraveis.lista[0].codigoTipoEstadoFuncional,
    415
  );

  const lf = contextoFeriasIA.calendarioPlanejamento.listaFuncionario[0];
  assert.equal(lf.matriculaFuncionario, '1000001');
  assert.equal('textoFotoParticipante' in lf, false);

  assert.ok(Array.isArray(errosColeta));
});

test('toContextoFeriasIA: build sem dados', () => {
  const { contextoFeriasIA, ok } = toContextoFeriasIA({ ok: false, errors: [], data: null });
  assert.equal(ok, false);
  assert.ok(Array.isArray(contextoFeriasIA.regrasParaIA));
});

test('toContextoFeriasIA: extrai férias e abono de listas aninhadas no body do mês', () => {
  const raw = {
    ok: true,
    errors: [],
    data: {
      sso: { nome: 'Fixture', matriculaNumerica: '2419627' },
      buscarFuncionario: null,
      consultarAusenciasSaldosFuncionario: null,
      recuperaPeriodoAquisicaoFerias: null,
      listarFeriadosEmPeriodoUnidadeOrganizacional: null,
      listarPendenciasAvisoFeriasFuncionario: null,
      recuperarInformacoesPlanejamentoAusencia: null,
      tiposPlanejamentoAusenciaRegistravel: null,
      listarAusenciasFuncionarioEmPeriodo: [
        {
          ano: 2026,
          mes: 7,
          ok: true,
          body: {
            messages: [],
            data: {
              listaIntencaoFerias: [
                {
                  numeroSequencial: 41,
                  dataInicio: '13/07/2026',
                  dataFim: '01/08/2026',
                  quantidadeDias: 20,
                  codigoSituacao: 415,
                  nomeSituacao: 'FERIAS',
                  codigoEstadoPlanejamento: 1,
                  indicadorDespachoEfetivado: false,
                },
              ],
              listaIntencaoAbono: [
                {
                  numeroSequencial: 42,
                  dataInicio: '05/07/2026',
                  dataFim: '05/07/2026',
                  quantidadeDias: 1,
                  codigoSituacao: 400,
                  nomeSituacao: 'ABONO ASSIDUIDADE',
                  codigoEstadoPlanejamento: 1,
                  indicadorDespachoEfetivado: false,
                },
              ],
            },
            status: 'OK',
          },
        },
      ],
      _planejamentoMeta: null,
    },
  };
  const { contextoFeriasIA } = toContextoFeriasIA(raw);
  const pendentes = contextoFeriasIA.planejamentos.pendentes;
  const seqs = pendentes.map((p) => p.numeroSequencial).sort((a, b) => a - b);
  assert.deepEqual(seqs, [41, 42]);
  assert.ok(pendentes.some((p) => String(p.nomeSituacao).includes('ABONO')));
});

test('findPlanejamentoPorSequencialEmListarMeses encontra abono no body aninhado', () => {
  const packs = [
    {
      ano: 2026,
      mes: 7,
      body: {
        data: {
          listaIntencaoAbono: [
            {
              numeroSequencial: 42,
              dataInicio: '05/07/2026',
              dataFim: '05/07/2026',
              codigoSituacao: 400,
              nomeSituacao: 'ABONO ASSIDUIDADE',
              codigoEstadoPlanejamento: 1,
              indicadorDespachoEfetivado: false,
            },
          ],
        },
      },
    },
  ];
  const hit = findPlanejamentoPorSequencialEmListarMeses(packs, 42);
  assert.ok(hit);
  assert.equal(hit.mapped.codigoSituacao, 400);
  assert.equal(hit.ano, 2026);
  assert.equal(hit.mes, 7);
});
