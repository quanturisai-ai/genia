/**
 * Indicador de sessão SSO no front (GET /api/agent/v1/session).
 */

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * @param {HTMLElement | null} el
 * @param {Record<string, unknown>} s
 */
/**
 * @param {HTMLElement | null} el
 * @param {Record<string, unknown>} s
 * @param {{ compact?: boolean }} [opts]
 */
export function applyAuthBanner(el, s, opts = {}) {
  if (!el) return;
  el.hidden = false;
  el.setAttribute('role', 'status');
  const compact = !!opts.compact;

  if (s.authenticated) {
    if (compact) {
      el.className = 'ai-session-hint ai-session-hint--ok';
      el.textContent =
        s.matricula && s.nome
          ? `${s.nome}`
          : s.nome || s.matricula || 'Sessão ativa';
      return;
    }
    el.className = 'auth-banner auth-banner--ok';
    const who =
      s.nome && s.matricula
        ? `${s.nome} · ${s.matricula}`
        : s.nome || s.matricula || 'Sessão autenticada';
    el.textContent = `Autenticado: ${who}`;
    return;
  }

  if (s.devBypass || s.skipSso) {
    if (compact) {
      el.className = 'ai-session-hint ai-session-hint--dev';
      el.textContent = 'Sessão simulada';
      return;
    }
    el.className = 'auth-banner auth-banner--dev';
    const who =
      s.nome && s.matricula ? ` (${s.nome} · ${s.matricula})` : '';
    el.textContent =
      (s.message ||
        'SSO desativado (SKIP_SSO=1). Sessão simulada para desenvolvimento.') +
      who;
    return;
  }

  if (compact) {
    el.className = 'ai-session-hint ai-session-hint--warn';
    const login = s.loginUrl
      ? ` <a href="${escHtml(s.loginUrl)}">SSO</a>`
      : '';
    el.innerHTML = escHtml(s.message || 'Sem sessão') + login;
    return;
  }

  el.className = 'auth-banner auth-banner--warn';
  const msg = escHtml(s.message || 'Não autenticado.');
  const login = s.loginUrl
    ? ` <a href="${escHtml(s.loginUrl)}">Entrar no SSO</a>`
    : '';
  el.innerHTML = msg + login;
}

/** @param {string} [elementId] */
export async function refreshAuthBanner(elementId = 'authBanner') {
  const el = document.getElementById(elementId);
  if (!el) return null;
  try {
    const r = await fetch('/api/agent/v1/session', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    const s = await r.json().catch(() => ({}));
    applyAuthBanner(el, s, { compact: elementId === 'authSidebar' });
    return s;
  } catch {
    el.hidden = false;
    if (elementId === 'authSidebar') {
      el.className = 'ai-session-hint ai-session-hint--warn';
      el.textContent = 'Sessão indisponível';
    } else {
      el.className = 'auth-banner auth-banner--warn';
      el.textContent = 'Não foi possível verificar a sessão.';
    }
    return null;
  }
}
