/**
 * Worker: ingere JSON de teams/respostas → JSON e arquiva.
 */
import { readdirSync, readFileSync, renameSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { initDb, readAprovacoes, writeAprovacoes } from './db.mjs';
import { logInfo, logError } from './logger.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const RESPOSTAS_DIR = join(ROOT, 'teams', 'respostas');
const CONSUMIDO_DIR = join(RESPOSTAS_DIR, '_consumido');

function parseStatus(payload) {
  const s = String(payload.status || payload.despacho_aprovador || '').toLowerCase();
  if (s.includes('aprov')) return 'aprovado';
  if (s.includes('rejeit') || s.includes('neg')) return 'rejeitado';
  return 'pendente';
}

export function ingestRespostasPendentes() {
  mkdirSync(CONSUMIDO_DIR, { recursive: true });
  if (!existsSync(RESPOSTAS_DIR)) return { processed: 0 };
  try {
    initDb();
  } catch (e) {
    logError('Falha ao inicializar banco JSON', { error: String(e) });
    return { processed: 0 };
  }
  const data = readAprovacoes();
  let processed = 0;
  let changed = false;
  for (const name of readdirSync(RESPOSTAS_DIR)) {
    if (!name.endsWith('.json')) continue;
    const full = join(RESPOSTAS_DIR, name);
    try {
      const raw = readFileSync(full, 'utf8');
      const payload = JSON.parse(raw);
      const id = payload.id_solicitacao || name.split('_')[0];
      if (!id) continue;
      const status = parseStatus(payload);
      const despacho = payload.despacho_aprovador || payload.mensagem || '';
      const now = new Date().toISOString();
      const record = data.find((r) => r.id_solicitacao === id);
      if (record) {
        record.status = status;
        record.despacho = despacho;
        record.json_resposta_path = full;
        record.updated_at = now;
        changed = true;
      }
      const dest = join(CONSUMIDO_DIR, name);
      renameSync(full, dest);
      processed++;
      logInfo('Resposta processada', { id_solicitacao: id, status });
    } catch (e) {
      logError('Falha ao processar resposta', { file: name, error: String(e.message || e) });
    }
  }
  if (changed) {
    writeAprovacoes(data);
  }
  return { processed };
}
