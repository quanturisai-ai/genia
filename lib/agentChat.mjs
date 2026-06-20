/**
 * Fachada do chat — delega ao orquestrador (src/core/orchestrator.mjs).
 */
import { runAgentTurn } from '../src/core/orchestrator.mjs';

export async function runAgentChat(session, clientMessages, cfg, userInfo, options) {
  return runAgentTurn(session, clientMessages, cfg, userInfo, options);
}
