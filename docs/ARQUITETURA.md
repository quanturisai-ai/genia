# Arquitetura — MVP RH Conversacional/Transacional

## Visão

Gateway Node.js (HTTPS + SSO) que expõe endpoints legados do BB como **ferramentas** para Gemini 3.1, com núcleo declarativo (`src/tools/`) registrado no **Tool Registry** e exposto também como **servidor MCP in-process** (Streamable HTTP).

## Camadas

| Camada | Pasta | Responsabilidade |
|--------|-------|------------------|
| UI | `web/` | Chat (SSE + bastidores), config, admin, testes |
| API | `server.mjs` | Rotas HTTPS, SSO, `/api/agent/v1/*`, `/mcp` |

## SSO e desenvolvimento local

O gateway valida o cookie `BBSSOToken` (API `sso.intranet.bb.com.br`) em páginas HTML (`requireSsoRedirect`) e nas APIs JSON (`requireSsoJson`).

Para **testar layout ou chat sem login** no ambiente local, defina no `.env`:

```env
SKIP_SSO=1
```

Com isso:

- Páginas (`/ai`, `/agent`, `/admin`, etc.) abrem sem redirect ao login.
- APIs do agente aceitam requisições com **sessão simulada** (usuário `Dev Local`, matrícula `F0000001`).
- O servidor imprime aviso no console ao subir.
- **Não use em produção** — APIs reais do BB podem falhar sem identidade verdadeira.

O front consulta `GET /api/agent/v1/session` e exibe faixa de status (`authBanner`): verde (autenticado), âmbar (`SKIP_SSO`), vermelho (sem sessão).
| Orquestração | `src/core/orchestrator.mjs` | Loop Gemini + tools, anti-loop, gating validar→registrar |
| Registry | `src/core/registry.mjs` | Carrega `*.tool.mjs`, dispatch, listForGemini/MCP |
| Tools | `src/tools/<dominio>/` | Descritores declarativos (schema + handler) |
| Domínio | `lib/` | Clientes BB, normalização, lógica legada reutilizada |
| RAG | `src/rag/` | Catálogo GSV estruturado + BM25 local |
| Observabilidade | `src/obs/trace.mjs` | Trace por turno (jsonl) |

## Fluxo de um turno

1. Usuário envia mensagem → `POST /api/agent/v1/chat` (ou SSE stream).
2. Orquestrador monta system instruction + histórico.
3. Gemini retorna `functionCall` → Registry.dispatch → envelope padronizado.
4. Trace registra cada passo; UI mostra no painel Bastidores.
5. Repete até resposta textual final.

## Envelope de tool

Toda tool retorna: `{ ok, status, data, message, evidence, error, meta }`.

Status: `success` | `business_error` | `transport_error` | `simulated` | `needs_validation`.

## MCP

- Endpoint: `https://localhost:PORT/mcp` (Streamable HTTP, loopback).
- Mesmas tools do Registry — inspecionável via MCP Inspector.
- Adaptador interno: Registry → Gemini functionDeclarations (sem processo extra).

## Windows / ambiente

- Node **>= 20** recomendado.

## Adicionar ferramenta

Ver `docs/COMO-ADICIONAR-FERRAMENTA.md`.
