import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnvelope, successEnvelope } from '../src/core/envelope.mjs';
import { listForGemini, getTool, dispatch } from '../src/core/registry.mjs';
import { validateProtocoloPair, searchProtocolos } from '../src/rag/catalogoGsv.mjs';

test('envelope success', () => {
  const e = successEnvelope({ x: 1 }, 'ok', { n: 1 });
  assert.equal(e.ok, true);
  assert.equal(e.status, 'success');
});

test('registry loads tools', async () => {
  const list = await listForGemini();
  assert.ok(list.length >= 7);
  const t = await getTool('obter_contexto_ferias');
  assert.ok(t?.handler);
});

test('gsv catalog validate pair', () => {
  const hits = searchProtocolos('folha pagamento', 3);
  assert.ok(Array.isArray(hits));
  if (hits.length) {
    const v = validateProtocoloPair(hits[0].cdAtividade, hits[0].cdDetalhe);
    assert.equal(v.valid, true);
  }
  const bad = validateProtocoloPair(99999, 99999);
  assert.equal(bad.valid, false);
});

test('dispatch unknown tool', async () => {
  const r = await dispatch('tool_inexistente_xyz', {}, { session: { cookie: 'x' } });
  assert.equal(r.ok, false);
});
