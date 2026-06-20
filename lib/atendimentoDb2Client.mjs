/**
 * Cliente para API DB2 do portal atendimento.intranet.bb.com.br (PHP index.php).
 * @see HAR: POST .../php/db2/index.php com JSON { id_api, params }
 */
import https from 'https';
import { URL } from 'url';

const DEFAULT_URL =
  process.env.BB_ATENDIMENTO_DB2_URL ||
  'https://atendimento.intranet.bb.com.br/php/db2/index.php';

const AGENT = new https.Agent({ rejectUnauthorized: false });

const TIMEOUT_MS = Number(process.env.BB_ATENDIMENTO_DB2_TIMEOUT_MS || 120000);

/**
 * @param {object} body - { id_api, params: { ANO, UOR_EQUIPE, MATRICULA, ... } }
 * @param {{ cookie: string, authorization?: string }} session
 */
export function postAtendimentoDb2(body, session) {
  const { cookie, authorization = '' } = session;
  const url = new URL(DEFAULT_URL);
  const payload = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const opts = {
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: 'POST',
      agent: AGENT,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload, 'utf8'),
        Origin: 'https://atendimento.intranet.bb.com.br',
        Referer: 'https://atendimento.intranet.bb.com.br/php/db2/api_form.php',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
        Cookie: cookie || '',
      },
    };
    if (authorization) {
      opts.headers.Authorization = authorization;
    }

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
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          statusCode: res.statusCode,
          json,
          raw,
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(TIMEOUT_MS, () =>
      req.destroy(new Error(`timeout atendimento DB2 após ${TIMEOUT_MS}ms`))
    );
    req.write(payload, 'utf8');
    req.end();
  });
}
