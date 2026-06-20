/**
 * Servidor MCP in-process (Streamable HTTP) expondo o Tool Registry.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as registry from './registry.mjs';
import { getMcpContext } from './mcpContext.mjs';

let mcpServer = null;
let transport = null;

async function ensureServer() {
  if (mcpServer) return { mcpServer, transport };
  mcpServer = new McpServer(
    { name: 'registro-ferias-rh', version: '1.0.0' },
    { capabilities: { tools: {} } },
  );

  const tools = await registry.listTools();
  for (const t of tools) {
    mcpServer.registerTool(
      t.name,
      {
        title: t.title || t.name,
        description: t.description || '',
        inputSchema: t.inputSchema || { type: 'object', properties: {} },
      },
      async (args) => {
        const ctx = getMcpContext();
        if (!ctx?.session) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  ok: false,
                  status: 'business_error',
                  message:
                    'Sessão SSO não disponível neste canal MCP. Use o chat autenticado ou configure contexto.',
                }),
              },
            ],
          };
        }
        const envelope = await registry.dispatch(t.name, args, ctx);
        return {
          content: [{ type: 'text', text: JSON.stringify(envelope) }],
        };
      },
    );
  }

  transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  await mcpServer.connect(transport);
  return { mcpServer, transport };
}

/**
 * Handler para integrar em server.mjs (path /mcp).
 */
export async function handleMcpHttp(req, res, parsedBody) {
  const { transport: t } = await ensureServer();
  await t.handleRequest(req, res, parsedBody);
}

export async function reloadMcpTools() {
  mcpServer = null;
  transport = null;
  await registry.reloadTools();
  return ensureServer();
}
