/** Contexto de sessão compartilhado entre chat e MCP in-process. */
let current = null;

export function setMcpContext(ctx) {
  current = ctx;
}

export function getMcpContext() {
  return current;
}

export function clearMcpContext() {
  current = null;
}
