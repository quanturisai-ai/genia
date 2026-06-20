# Registro de Férias — MVP Agente RH

Assistente conversacional que transforma endpoints legados do BB em ferramentas para LLM (Gemini 3.1).

## Requisitos

- **Node.js >= 20**
- Hosts: `127.0.0.1 localhost.intranet.bb.com.br`
- `.env` com `GEMINI_API_KEY` (ver `.env.example`)
- Opcional (só dev local): `SKIP_SSO=1` — desativa redirect/API SSO; ver [docs/ARQUITETURA.md](docs/ARQUITETURA.md#sso-e-desenvolvimento-local)

## Início rápido (Windows)

```powershell
npm install
npm start
# ou
npm run restart
```

URLs:

- Chat (nova UI): `https://localhost.intranet.bb.com.br:8443/ai`
- Chat (clássico): `https://localhost.intranet.bb.com.br:8443/agent`
- Config: `https://localhost.intranet.bb.com.br:8443/agent/configuracao`
- Admin: `https://localhost.intranet.bb.com.br:8443/admin`
- Testes gateway: `https://localhost.intranet.bb.com.br:8443/test`
- MCP (loopback): `https://127.0.0.1:8443/mcp`

## Documentação

- [docs/ARQUITETURA.md](docs/ARQUITETURA.md)
- [docs/COMO-ADICIONAR-FERRAMENTA.md](docs/COMO-ADICIONAR-FERRAMENTA.md)
- [memory-bank/](memory-bank/)
