# Tech Context

## Stack

- Node.js >= 20, ESM
- HTTPS local (`selfsigned`), `server.mjs`
- Gemini REST `generateContent` (v1beta)
- `@modelcontextprotocol/sdk` 1.29 (Streamable HTTP)
- `better-sqlite3` (aprovações Teams)
- Windows 10/11, PowerShell `restart.ps1`

## Env

- `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_AGENT_*`
- `FERIAS_REGISTRO_MODO=off|mock|real`
- `PORT` (default 8443)
- `SKIP_SSO=1` — bypass SSO local (dev); ver `docs/ARQUITETURA.md`

## Estrutura nova

- `src/core/` — registry, orchestrator, envelope, MCP
- `src/tools/` — descritores por domínio
- `src/rag/` — BM25 + parse GSV
- `src/obs/` — trace
- `lib/` — domínio legado (reuso)
