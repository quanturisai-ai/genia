FROM docker.binarios.intranet.bb.com.br/node:20-alpine

# Definir diretório de trabalho
WORKDIR /app

# Copiar arquivos de dependências
COPY package*.json ./

# Instalar dependências (incluindo selfsigned, dotenv, zod, etc.)
RUN npm ci

# Copiar os fontes do projeto
COPY . .

# Compilar os recursos da interface da IA (build:ai)
RUN npm run build:ai

# Expor a porta configurada
EXPOSE 8443

# Variáveis de ambiente padrão
ENV PORT=8443
ENV NODE_ENV=production

# Comando para rodar a aplicação
CMD ["node", "server.mjs"]
