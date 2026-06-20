/**
 * Adaptador: paridade Registry ↔ Gemini functionDeclarations.
 * (Orquestrador usa registry.listForGemini diretamente.)
 */
import * as registry from './registry.mjs';

export async function getGeminiFunctionDeclarations() {
  return registry.listForGemini();
}

export async function invokeTool(name, args, ctx) {
  return registry.dispatch(name, args, ctx);
}
