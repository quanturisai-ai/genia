# Progress

## Funcionando (baseline)

- SSO + HTTPS + rotas `/llm/v1/ferias/*`
- Chat Gemini com function calling (legado `lib/agentChat.mjs`)
- Normalização `contextoFeriasIA`
- Config UI + `data/agent-config.json`
- Teams aprovação (registro entrada + SQLite)

## Implementado (refatoração 2026)

- Tool Registry (`src/core/registry.mjs`) + 8 descritores `*.tool.mjs`
- Orquestrador (`src/core/orchestrator.mjs`) com anti-loop, validationId, trace
- MCP in-process `/mcp` (Streamable HTTP)
- RAG BM25 + `buscar_protocolo_gsv`
- Trace jsonl + SSE chat + painel Bastidores + `/admin`
- HTTP retries em GET (`src/core/httpClient.mjs`)
- Worker ingestão Teams (`lib/teamsAprovacao/ingestRespostas.mjs`)
- Sessão conversa (`src/core/sessionStore.mjs` + localStorage)

## Problemas conhecidos (pré-refator)

- `validationId` não enforced no registrar
- `llmRegistrar` ok=HTTP não negócio
- Worker PA respostas ausente no repo
- UI opaca para tool calls
