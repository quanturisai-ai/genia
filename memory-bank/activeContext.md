# Active Context

## Trabalho atual

Nova UI omnichannel em `/ai`: HTML extraído literalmente de `interface_nova/*.htm` (3 painéis no carousel + shell Lovable). Rebuild: `npm run build:ai`. Chat em `web/ai/omnichannel.mjs`. `/agent` intacto.

## Decisões travadas

- MCP in-process (Streamable HTTP)
- Reestruturação reusando `lib/`
- Execução sempre real (retries no HTTP client)
- RAG lexical local (BM25)

## Confiabilidade do loop de ferramentas (jun/2026)

Corrigido o sintoma "modelo anuncia tool mas nunca chama" (texto-só "chamando ferramenta… um momento" encerrava o turno sem executar):

- `lib/agentConfig.mjs` → `TOOL_USE_RULES` (sempre aplicado): proíbe narrar intenção; obriga function call imediata; define decisão em transport_error/timeout.
- `src/core/orchestrator.mjs`:
  - Anti-stall: se a rodada vier só com texto que anuncia ação (`INTENT_TO_CALL_RE`), força nova rodada com `functionCallingConfig.mode = 'ANY'` (cap `GEMINI_AGENT_MAX_FORCED_CALLS`, default 2).
  - `dispatchWithTimeout`: timeout por tool (`GEMINI_AGENT_TOOL_TIMEOUT_MS`, 30s) + heartbeat SSE (`GEMINI_AGENT_TOOL_HEARTBEAT_MS`, 4s); em timeout devolve envelope ao modelo decidir.
  - Falha transitória/timeout libera o bloqueio de duplicata (retry permitido).
- `web/agent-chat.html`: bastidores tratam `tool_progress`, `tool_timeout`, `stall_detected`.

### Memória fiel das execuções (histórico estruturado)

functionCall/functionResponse passam a ser persistidos entre turnos:

- `orchestrator.mjs`: aceita `options.priorContents`; se contínuo (`structuredMatchesText`: +1 msg de usuário), retoma do histórico estruturado e anexa só a nova mensagem; mantém `durable` (exclui narração/nudge do anti-stall) e retorna `contents`.
- `sessionStore.mjs`: salva `geminiContents`; `compactGeminiContents` mantém últimos `CHAT_MAX_STORED_TURNS` (40), garante início em turno de usuário válido e enxuga `data > CHAT_STRUCT_DATA_MAX` (1200) preservando ok/status/message/evidence/meta (validationId sobrevive).
- `server.mjs`: carrega `stored.geminiContents` como `priorContents`, persiste `out.contents`, e remove `out.contents` do evento SSE `final`.
- Fallback seguro: se a contagem não casar (reset/restauração/compactação de texto), reconstrói por texto.

### Correções de bugs (jun/2026)

- **Formato de data BB**: o modelo enviava ISO (`2026-08-03`) e `licencaFerias/calculaDifDatas` rejeitava (`Unparseable date`); contrato é `dd/mm/aaaa`. Novo `lib/dateBr.mjs` (`toBbDate`) normaliza ISO/`dd-mm`/`dd.mm` → `dd/mm/aaaa`, aplicado em `feriasPayload.mjs` e `ausenciaPayload.mjs` (cobre validar+registrar, férias+ausência). Não afeta o gating de `validationId` (hash usa args crus do modelo).
- **Trace duplicado**: `registry.dispatch` e o orquestrador chamavam `onToolComplete` → entradas duplicadas (e log tardio pós-timeout). Removido o log do `registry.mjs`; orquestrador é o único logger (cobre timeout/duplicata).
- Testes: 27/27 (5 novos em `test/dateBr.test.mjs`).

## Próximo

- Demo ao vivo com SSO + Gemini
- `npm run rebuild:native` se SQLite falhar no Node do host
- MCP Inspector em `https://127.0.0.1:8443/mcp`
- Validar em conversa real o fluxo validar→registrar de abono (caso que estava travando)
