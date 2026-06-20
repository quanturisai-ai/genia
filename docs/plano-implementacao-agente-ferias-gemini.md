# Plano de implementação — agente de férias (Gemini + gateway BB)

Documento de referência para implementar o fluxo discutido: **contexto só leitura**, **validação agregada ativa**, **registro final controlado** (mock ou desligado até go-live), com **matrícula sempre derivada do SSO** no servidor e **conexão Gemini** alinhada ao script `test_gemini3_api_key.py`.

---

## 1. Objetivos

| Objetivo | Descrição |
|----------|-----------|
| Separação de responsabilidades | Consulta, validação pré-gravação e gravação em camadas distintas. |
| Segurança operacional | Não expor gravação real enquanto houver piloto; permitir teste de ponta a ponta com resposta controlada. |
| Contrato claro para o LLM | Tools distintas com ordem explícita: contexto → (opcional) validação → registro. |
| Identidade no servidor | Nenhuma tool de negócio deve exigir matrícula no payload; a matrícula vem da sessão/SSO (como em `buildFeriasContext`). |

---

## 2. Estado atual do repositório (linha de base)

- **HTTPS + SSO** em `server.mjs`; host de desenvolvimento `localhost.intranet.bb.com.br`.
- **`GET /llm/v1/ferias/contexto`** — orquestra apenas leitura via `buildFeriasContext` em `lib/llmContext.mjs` (várias chamadas `bbGet`/`bbPost` à plataforma).
- **`POST /llm/v1/ferias/registrar`** — hoje responde **503** (indisponível propositalmente).
- Matrícula numérica é obtida a partir de atributos SSO (`chaveFuncionario` / `ibm-nativeid` / `uid`), não enviada pelo cliente LLM.

Este plano assume que novas rotas seguem o mesmo padrão de autenticação (`requireSsoJson` ou equivalente) antes de chamar o BB.

---

## 3. Arquitetura alvo

```mermaid
flowchart LR
  U[Usuário logado SSO] --> G[Gateway Node]
  G --> C[GET contexto]
  G --> V[POST validar]
  G --> R[POST registrar]
  C --> BB1[APIs BB leitura]
  V --> BB2[APIs BB validação]
  R --> BB3[APIs BB gravação ou mock]
  LLM[Gemini + tools] --> G
```

- **Contexto**: agrega dados para decisão e explicação (já existente).
- **Validação**: novo endpoint que **só** chama APIs BB necessárias para aceitar ou recusar um planejamento **antes** de gravar (sem duplicar sem critério o que já é só “leitura de contexto”; ver §6).
- **Registro**: endpoint final; em piloto pode retornar sucesso **fictício** ou permanecer 503 até liberação.

---

## 4. APIs HTTP (propostas)

| Método | Rota sugerida | Estado desejado | Responsabilidade |
|--------|---------------|-----------------|------------------|
| `GET` | `/llm/v1/ferias/contexto` | Ativo | Contexto de leitura (atual). |
| `POST` | `/llm/v1/ferias/validar` | **Novo — ativo** | Agregar chamadas BB de validação; sessão obrigatória; body com parâmetros do período/intenção (sem matrícula). |
| `POST` | `/llm/v1/ferias/registrar` | Piloto: mock ou 503 | Gravação real ou resposta simulada; só após validação positiva no fluxo da IA. |

**Boas práticas de API**

- Versionamento já em `/llm/v1/` — manter.
- Respostas JSON consistentes: `{ ok, errors?, data? }` alinhado a `buildFeriasContext`.
- Em modo mock de registro, incluir campo explícito, por exemplo `modo: "SIMULADO"` ou header `X-Ferias-Dry-Run: 1`, para auditoria e para não confundir homologação com produção.

---

## 5. Contrato das tools (Gemini / function calling)

1. **`obter_contexto_ferias`** (ou nome equivalente)  
   - **Sem** parâmetro de matrícula.  
   - Implementação: `GET` ao gateway com cookie SSO (ou o mecanismo que o cliente usar para anexar sessão).

2. **`validar_planejamento_ferias`**  
   - Parâmetros apenas de negócio (datas, tipo de ausência, etc., conforme BB).  
   - Implementação: `POST /llm/v1/ferias/validar`.

3. **`registrar_ferias`**  
   - Só deve ser descrita no system prompt como permitida **depois** de `validar_planejamento_ferias` com `ok: true` (regra de orquestração; reforçar em instruções do modelo).

**Instruções de sistema (recomendação)**

- Proibir chamar `registrar_ferias` se a última validação não foi bem-sucedida para o mesmo conjunto de parâmetros (quando aplicável, incluir um `validationId` ou hash do payload na resposta da validação para correlação).

---

## 6. Validação vs contexto — evitar redundância

- **Contexto** já consolida leituras para alimentar o modelo (saldo, janela, feriados, pendências, etc.).
- **Validação** deve chamar endpoints BB que representem **“checagem pré-commit”** (ex.: validação de planejamento, se existir no contrato BB capturado no HAR/`apis_ferias_bb.txt`).  
- Se a única diferença for repetir as mesmas leituras, prefira **documentar** que a validação reutiliza subconjunto mínimo ou um único endpoint BB de validação, em vez de duplicar todo o pacote do contexto.

---

## 7. Conexão com Google Gemini (alinhada a `test_gemini3_api_key.py`)

O script de teste define os parâmetros abaixo. A implementação “oficial” deve **preferir variáveis de ambiente** em vez de constantes no código (melhor prática); os valores servem de referência para desenvolvimento local.

### 7.1 Endpoint REST

```
POST https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent?key={API_KEY}
```

- **`MODEL`**: padrão `gemini-3.1-pro-preview` (no script: `DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.1-pro-preview")`).

### 7.2 Corpo da requisição (geração simples)

Estrutura base (como em `call_gemini`):

```json
{
  "contents": [ ... ],
  "generationConfig": {
    "temperature": 0.4,
    "maxOutputTokens": 512
  }
}
```

- `DEFAULT_MAX_OUTPUT_TOKENS = 512` no script; ajustar conforme necessidade de respostas longas + tools.

### 7.3 Cabeçalhos

- `Content-Type: application/json; charset=utf-8`

### 7.4 Rede e proxies

O script limpa variáveis de proxy antes das chamadas (`clear_proxy_env`), removendo entre outras: `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `http_proxy`, `https_proxy`, `all_proxy`, `GIT_HTTP_PROXY`, `GIT_HTTPS_PROXY`.  
Replicar essa lógica no runtime Node (ou garantir ambiente sem proxy interferindo) se houver falhas intermitentes de conexão.

### 7.5 Timeout

- Script Python: `timeout=90` segundos em `urlopen`. Usar timeout equivalente no cliente HTTP (Node `fetch` + `AbortSignal.timeout`, etc.).

### 7.6 Tratamento de resposta

Extrair texto de `candidates[].content.parts[].text` (como `extract_text` no script). Para **function calling**, usar o schema da API `generateContent` com `tools`/`functionDeclarations` conforme documentação atual do modelo.

### 7.7 Chave de API

Use `GEMINI_API_KEY` no ambiente ou arquivo `.env` local (veja `.env.example`). O script `test_gemini3_api_key.py` lê `os.getenv("GEMINI_API_KEY")`.

**Melhores práticas de credencial**

1. **Não** adicionar novas cópias da chave em repositórios públicos ou em código que será versionado sem controle. Migrar para:
   - `GEMINI_API_KEY` (ou `GOOGLE_API_KEY`) no ambiente, ou
   - cofre de secrets da organização em produção.
2. **Rotacionar** a chave no Google AI Studio / GCP se houver risco de vazamento (chave já aparece em arquivo de teste no repositório).
3. Adicionar `.gitignore` na raiz do projeto incluindo `.env` e documentar um `.env.example` **sem** valores reais, por exemplo:
   - `GEMINI_API_KEY=`
   - `GEMINI_MODEL=gemini-3.1-pro-preview`

### 7.8 Integração Node (sugestão)

- Variáveis: `GEMINI_API_KEY`, `GEMINI_MODEL`, opcional `GEMINI_MAX_OUTPUT_TOKENS`.
- Um módulo `lib/geminiClient.mjs` encapsula `generateContent` e, em fase 2, declaração de tools espelhando as rotas `/llm/v1/ferias/*`.
- O **gateway** que já valida SSO para o BB deve ser o único a chamar o BB; o Gemini **não** recebe cookies corporativos — o componente que orquestra (servidor ou cliente interno) repassa sessão apenas no servidor.

---

## 8. Fluxo da IA (ordem)

1. Carregar contexto (`GET .../contexto`).
2. Propor ao usuário e, quando houver intenção concreta, chamar **validação** (`POST .../validar`).
3. Se `ok`, chamar **registro** (`POST .../registrar`) — mock ou real conforme flag.

Tratar erros de rede e respostas parciais; não assumir que validação positiva garante registro se o estado mudar no BB (documentar para go-live).

---

## 9. Segurança e conformidade

- SSO obrigatório nas rotas que encaminham ao BB.
- Logs sem dados pessoais desnecessários; mascarar matrícula se possível em logs de depuração.
- Rate limiting no gateway (futuro) para `/llm/v1/*`.
- Separar claramente ambiente com **registro simulado** vs produção.

---

## 10. Fases de implementação (checklist)

### Fase A — Documentação e configuração

- [x] Introduzir `GEMINI_API_KEY` (e opcionalmente migrar `test_gemini3_api_key.py` para `os.getenv`).
- [x] `.gitignore` + `.env.example` para credenciais e modelo.

### Fase B — API de validação

- [x] Mapear no HAR/documentação BB quais endpoints compõem a validação pré-gravação.
- [x] Implementar `POST /llm/v1/ferias/validar` em `server.mjs` + módulo dedicado (ex.: `lib/llmValidar.mjs`).
- [ ] Testes manuais via `/test` ou cliente HTTP com SSO.

### Fase C — Registro controlado

- [x] Flag de ambiente `FERIAS_REGISTRO_MODO=mock|real|off` (ou similar).
- [x] Em `mock`: retorno JSON com mensagem tipo “Férias registrada com sucesso” + `modo: SIMULADO`.
- [x] Em `off`: manter 503 atual.
- [x] Em `real`: encaminhar para APIs BB de gravação (após aprovação formal).

### Fase D — Agente Gemini

- [x] Definir function declarations alinhadas às três operações.
- [x] System instructions com regra estrita: validar antes de registrar.
- [ ] Testes de regressão com `test_gemini3_api_key.py` ou cliente Node equivalente.

### Fase E — Observabilidade

- [x] Correlation id por requisição (header opcional).
- [ ] Métricas ou logs estruturados por etapa (`contexto`, `validar`, `registrar`).

---

## 11. Critérios de pronto (definição de “done” do piloto)

- Validação retorna erros compreensíveis para o modelo e para o usuário.
- Registro real permanece desligado ou claramente marcado como simulado.
- Nenhuma tool exige matrícula explícita; servidor deriva do SSO.
- Parâmetros Gemini e rede alinhados ao script de teste (endpoint, modelo, `generationConfig`, limpeza de proxy, timeout).

---

## 12. Referências de código no repositório

| Arquivo | Papel |
|---------|--------|
| `server.mjs` | Rotas `/llm/v1/ferias/*`, SSO. |
| `lib/llmContext.mjs` | Orquestração de leitura BB. |
| `lib/bbClient.mjs` | Cliente HTTP para plataforma BB. |
| `test_gemini3_api_key.py` | Referência de chamada REST ao Gemini e parâmetros padrão. |

---

*Última atualização: alinhado ao desenho acordado (contexto / validação / registro) e ao script `test_gemini3_api_key.py`.*
