/**
 * Cliente HTTP para a plataforma corporativa (sessão repassada — não persistir segredos).
 */
import https from 'https';
import { URL } from 'url';
import { logApiCall } from './appLogger.mjs';
import { withRetry, checkCircuit, recordCircuitFailure, recordCircuitSuccess } from '../src/core/httpClient.mjs';

const BB_BASE =
  process.env.BB_PLATAFORMA_BASE ||
  'https://plataforma.atendimento.bb.com.br:49286/arh-ausencias/APPS/resource/api/v1';

const BB_ORIGIN =
  process.env.BB_ORIGIN || 'https://plataforma.atendimento.bb.com.br:49286';

/** RESTEasy exige lista de Accept como no browser; só "application/json" gera NotAcceptableException. */
const BB_ACCEPT =
  process.env.BB_ACCEPT || 'application/json, text/plain, */*';

const BB_REFERER =
  process.env.BB_REFERER ||
  'https://plataforma.atendimento.bb.com.br:49286/arh-ausencias/APPS/app/spas/jornadaTrabalhoAusencias/views/jornadaTrabalhoAusencias.app.html';

const BB_AGENT = new https.Agent({ rejectUnauthorized: false });

/** Base da API IIB Cyborg (operações como op2137611v2-4.7.0). */
const IIB_CYPORG_BASE =
  process.env.BB_IIB_CYPORG_BASE ||
  'https://plataforma.atendimento.bb.com.br:49286/iib-cyborg-api/v3/api';

function buildHeaders(cookie, authorization) {
  const h = {
    Accept: BB_ACCEPT,
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
    'Accept-Language': 'pt-BR,pt;q=0.8,en-US;q=0.5,en;q=0.3',
    Origin: BB_ORIGIN,
    Referer: BB_REFERER,
    Cookie: cookie || '',
  };
  if (authorization) {
    h.Authorization = authorization;
  }
  return h;
}

/**
 * @param {string} pathQuery - começa com / e inclui querystring
 */
export function bbRequest(method, pathQuery, { cookie, authorization, body } = {}) {
  const url = new URL(BB_BASE + pathQuery);
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method,
      agent: BB_AGENT,
      headers: buildHeaders(cookie, authorization),
    };
    if (body != null && method !== 'GET' && method !== 'HEAD') {
      opts.headers['Content-Type'] = 'application/json;charset=utf-8';
      opts.headers['Content-Length'] = Buffer.byteLength(body, 'utf8');
    }
    const start = Date.now();
    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        const ct = res.headers['content-type'] || '';
        if (String(ct).includes('json') && raw) {
          try {
            json = JSON.parse(raw);
          } catch {
            json = null;
          }
        }
        const ok = res.statusCode >= 200 && res.statusCode < 300;
        logApiCall({
          method,
          endpoint: pathQuery,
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
          json,
          raw,
        });
      });
    });
    req.on('error', (err) => {
      logApiCall({
        method,
        endpoint: pathQuery,
        ok: false,
        durationMs: Date.now() - start,
        error: String(err.message || err),
      });
      reject(err);
    });
    req.setTimeout(60000, () => req.destroy(new Error('timeout BB')));
    if (body != null && method !== 'GET' && method !== 'HEAD') {
      req.write(body, 'utf8');
    }
    req.end();
  });
}

export function bbGet(pathQuery, session) {
  const url = new URL(BB_BASE + pathQuery);
  if (!checkCircuit(url.hostname)) {
    return Promise.reject(new Error(`circuit_open:${url.hostname}`));
  }
  return withRetry(() => bbRequest('GET', pathQuery, session), { method: 'GET' })
    .then((r) => {
      recordCircuitSuccess(url.hostname);
      return r;
    })
    .catch((e) => {
      recordCircuitFailure(url.hostname);
      throw e;
    });
}

export function bbPost(pathQuery, bodyObj, session) {
  let body;
  if (typeof bodyObj === 'string') {
    body = bodyObj;
  } else if (bodyObj === undefined || bodyObj === null) {
    body = '{}';
  } else {
    body = JSON.stringify(bodyObj);
  }
  return bbRequest('POST', pathQuery, { ...session, body });
}

/**
 * POST na API IIB Cyborg (caminho absoluto a partir da base, ex.: /op2137611v2-4.7.0).
 * @param {string} pathSuffix - começa com /
 * @param {object} bodyObj
 * @param {{ cookie: string, authorization?: string }} session
 */
export function iibCyborgPost(pathSuffix, bodyObj, session) {
  const base = String(IIB_CYPORG_BASE || '').replace(/\/$/, '');
  const suf = pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`;
  const url = new URL(base + suf);
  const { cookie, authorization = '' } = session;
  let body;
  if (typeof bodyObj === 'string') {
    body = bodyObj;
  } else if (bodyObj === undefined || bodyObj === null) {
    body = '{}';
  } else {
    body = JSON.stringify(bodyObj);
  }
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: 'POST',
      agent: BB_AGENT,
      headers: buildHeaders(cookie, authorization),
    };
    opts.headers['Content-Type'] = 'application/json;charset=utf-8';
    opts.headers['Content-Length'] = Buffer.byteLength(body, 'utf8');
    const start = Date.now();
    const endpointLabel = `IIB_CYPORG:${suf}`;
    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        const ct = res.headers['content-type'] || '';
        if (String(ct).includes('json') && raw) {
          try {
            json = JSON.parse(raw);
          } catch {
            json = null;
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
          json,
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
    req.setTimeout(60000, () => req.destroy(new Error('timeout IIB Cyborg')));
    req.write(body, 'utf8');
    req.end();
  });
}
