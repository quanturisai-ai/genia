# System Patterns

## Padrões

- **Gateway**: Node orquestra BB; LLM nunca recebe cookies corporativos diretamente
- **Tool Registry**: descritores `*.tool.mjs` → Gemini + MCP
- **Envelope único**: `{ ok, status, data, message, evidence, error, meta }`
- **Normalização**: `contextoFeriasIA` como contrato para leitura
- **Gating**: `registrar_*` exige `validationId` da sessão
- **RAG local**: BM25 + catálogo GSV parseado (sem injetar 25KB no prompt)
- **Trace**: jsonl por turno + SSE para UI bastidores

## Anti-padrões evitados

- LLM calculando saldos
- JSON bruto de APIs na conversa
- Sucesso baseado só em HTTP 200
