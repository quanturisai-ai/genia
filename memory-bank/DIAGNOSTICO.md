# Diagnóstico — Estado antes da refatoração 2026

Ver seção 1 do plano `mvp_rh_agente_estado-da-arte`. Resumo:

1. **Orquestração**: loop manual, sem trace, sem anti-loop, sem gating validar→registrar em código.
2. **Anti-fingir**: `llmRegistrar` ok=HTTP; protocolo sem validação de par; validação ausência só local.
3. **Integração**: sem retries; 6–9 arquivos por tool nova.
4. **RAG**: markdown 25KB no prompt, sem busca.
5. **Observabilidade**: só logs BB; UI sem bastidores.
6. **Teams**: worker ingestão não versionado; fallback `listar_todas` inseguro.
7. **Ambiente**: deps não declaradas; sqlite native mismatch; OneDrive locks.

Arquitetura alvo documentada em `docs/ARQUITETURA.md`.
