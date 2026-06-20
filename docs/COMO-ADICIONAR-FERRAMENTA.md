# Como adicionar uma ferramenta (endpoint → tool)

## Passo a passo

1. **Cliente HTTP** (se sistema novo): estender `lib/bbClient.mjs` ou criar client em `lib/`.
2. **Lógica de domínio**: módulo em `lib/llm<Nome>.mjs` retornando `{ ok, errors, data }`.
3. **Descritor**: criar `src/tools/<dominio>/<nome>.tool.mjs`:

```javascript
import { successEnvelope, businessErrorEnvelope } from '../../core/envelope.mjs';
import { minhaFuncao } from '../../../lib/llmMinha.mjs';

export default {
  name: 'minha_tool',
  domain: 'ferias',
  title: 'Título curto',
  description: 'O que o modelo precisa saber para chamar.',
  inputSchema: {
    type: 'object',
    properties: { campo: { type: 'string' } },
    required: ['campo'],
  },
  mutating: false,
  requiresValidation: false,
  idempotencyKeyFields: [],

  async handler({ args, session, userInfo, cfg }) {
    const r = await minhaFuncao(session, args);
    if (!r.ok) return businessErrorEnvelope('Falha', r);
    return successEnvelope(r.data, 'Ok', { evidencia: true });
  },
};
```

4. **Reiniciar** o servidor — Registry carrega `*.tool.mjs` automaticamente.
5. **Instruções**: adicionar linha em `lib/agentConfig.mjs` → `apiInstructions` (default).
6. **Testar**: `/admin` → executar tool; ou chat com painel Bastidores.

## Flags importantes

| Flag | Uso |
|------|-----|
| `mutating: true` | Operação que altera dados |
| `requiresValidation: true` | Exige `validationId` (ex.: registrar após validar) |
| `idempotencyKeyFields` | Campos para deduplicar na sessão |

## Envelope

Sempre retorne `successEnvelope` / `businessErrorEnvelope` / `needsValidationEnvelope`.
`ok: true` só com evidência de negócio verificada.

## MCP

A mesma tool aparece em `https://127.0.0.1:PORT/mcp` (loopback) via Tool Registry.
