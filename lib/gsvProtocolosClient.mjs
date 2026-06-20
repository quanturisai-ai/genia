/**
 * Cliente HTTP para o endpoint de protocolos GEPES.
 * POST https://atendimento.intranet.bb.com.br/gsv-web-gepes-backend/protocolos/registrar
 */
import https from 'https';
import { URL } from 'url';
import { logApiCall } from './appLogger.mjs';

const GSV_BASE =
  process.env.BB_GSV_GEPES_BASE ||
  'https://atendimento.intranet.bb.com.br/gsv-web-gepes-backend';

const GSV_ORIGIN = 'https://atendimento.intranet.bb.com.br';

const GSV_REFERER =
  process.env.BB_GSV_GEPES_REFERER ||
  'https://atendimento.intranet.bb.com.br/gsv-web-gepes/index.html';

const AGENT = new https.Agent({ rejectUnauthorized: false });

const TIMEOUT_MS = Number(process.env.BB_GSV_GEPES_TIMEOUT_MS || 60000);

function buildHeaders(cookie, authorization) {
  const h = {
    Accept: 'application/json, text/plain, */*',
    'Content-Type': 'application/json; charset=utf-8',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
    'Accept-Language': 'pt-BR,pt;q=0.8,en-US;q=0.5,en;q=0.3',
    Origin: GSV_ORIGIN,
    Referer: GSV_REFERER,
    Cookie: cookie || '',
  };
  if (authorization) {
    h.Authorization = authorization.startsWith('Bearer ')
      ? authorization
      : `Bearer ${authorization}`;
  }
  return h;
}

/**
 * Registra um protocolo no GSV GEPES.
 * @param {object} body - campos do RegistrarProtocoloDTO
 * @param {{ cookie: string, authorization?: string }} session
 * @returns {Promise<{ ok: boolean, statusCode: number, json: any, raw: string }>}
 */
export function registrarProtocolo(body, session) {
  const { cookie, authorization = '' } = session;
  const url = new URL(`${GSV_BASE}/protocolos/registrar`);
  const payload = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const headers = buildHeaders(cookie, authorization);
    headers['Content-Length'] = Buffer.byteLength(payload, 'utf8');

    const opts = {
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: 'POST',
      agent: AGENT,
      headers,
    };

    const start = Date.now();
    const endpointLabel = `GSV_GEPES:POST /protocolos/registrar`;

    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        const ct = res.headers['content-type'] || '';
        if (String(ct).includes('json') && raw) {
          try {
            parsed = JSON.parse(raw);
          } catch {
            parsed = null;
          }
        }
        const ok = res.statusCode >= 200 && res.statusCode < 300;
        logApiCall({
          method: 'POST',
          endpoint: endpointLabel,
          httpStatus: res.statusCode,
          ok,
          durationMs: Date.now() - start,
          summary: raw
            ? ok
              ? `raw:${raw.length}b`
              : `raw:${raw.length}b body:${raw.slice(0, 800)}`
            : undefined,
        });
        resolve({
          ok,
          statusCode: res.statusCode,
          json: parsed,
          raw,
        });
      });
    });

    req.on('error', (err) => {
      logApiCall({
        method: 'POST',
        endpoint: endpointLabel,
        ok: false,
        durationMs: Date.now() - start,
        error: String(err.message || err),
      });
      reject(err);
    });

    req.setTimeout(TIMEOUT_MS, () =>
      req.destroy(new Error(`timeout GSV GEPES após ${TIMEOUT_MS}ms`))
    );
    req.write(payload, 'utf8');
    req.end();
  });
}
