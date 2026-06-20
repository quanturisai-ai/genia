/**
 * SSO BB: cookie BBSSOToken + API JSON de atributos.
 */
import https from 'https';

export const SSO_AGENT = new https.Agent({ rejectUnauthorized: false });

export function getAttrValue(attrs, name, fallback) {
  if (!Array.isArray(attrs)) return null;
  for (const a of attrs) {
    if (a && a.name === name && a.values && a.values[0]) return String(a.values[0]);
  }
  if (fallback) {
    for (const a of attrs) {
      if (a && a.name === fallback && a.values && a.values[0]) return String(a.values[0]);
    }
  }
  return null;
}

export function fetchSsoAttributes(subjectId, cookieHeader) {
  const path =
    '/sso/identity/json/attributes?subjectid=' + encodeURIComponent(subjectId);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'sso.intranet.bb.com.br',
        port: 443,
        path,
        method: 'GET',
        agent: SSO_AGENT,
        headers: {
          Accept: 'application/json, text/plain, */*',
          Cookie: cookieHeader,
          'User-Agent': 'Mozilla/5.0 (compatible; registro-ferias-gateway)',
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          let json = null;
          const ct = res.headers['content-type'] || '';
          if (String(ct).includes('json')) {
            try {
              json = JSON.parse(body);
            } catch {
              json = null;
            }
          }
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            statusCode: res.statusCode,
            json,
            body,
          });
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout SSO')));
    req.end();
  });
}
