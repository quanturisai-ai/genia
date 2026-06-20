import { marked } from 'https://cdn.jsdelivr.net/npm/marked@15.0.4/+esm';
import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@3.2.4/+esm';
import { refreshAuthBanner } from './authSession.mjs';
import { ASSISTANT_DISPLAY_NAME, BB_AVATAR_BUBBLE_TEAMS } from './bb-branding.mjs';

const STORAGE_KEY = 'agent_chat_ai_v1';
const BC_NAME = 'plata-ai-chat-sync';

marked.setOptions({ gfm: true, breaks: true });

const state = { messages: [], activeChannel: 0, sending: false };
const bc =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(BC_NAME) : null;

const mounts = {
  web: () => document.getElementById('msgsWeb'),
  teams: () => document.getElementById('msgsTeams'),
  whatsapp: () => document.getElementById('msgsWa'),
};

const scrollRoots = {
  web: () =>
    document.querySelector('#slideWeb .flex-1.overflow-y-auto.scrollbar-thin.px-8'),
  teams: () => document.getElementById('logTeamsScroll'),
  whatsapp: () => document.querySelector('#slideWa .wa-pattern'),
};

const inputs = {
  web: () => document.getElementById('inputWeb'),
  teams: () => document.getElementById('inputTeams'),
  whatsapp: () => document.getElementById('inputWa'),
};

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function timeLabel(at) {
  const d = at ? new Date(at) : new Date();
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function waTicks() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check-check h-3 w-3" style="color: var(--wa-tick);"><path d="M18 6 7 17l-5-5"></path><path d="m22 10-7.5 7.5L13 16"></path></svg>`;
}

/** Bolhas idênticas ao export Lovable (interface_nova). */
function bubbleWeb(m, thinking = false) {
  const ts = timeLabel(m.at);
  if (thinking) {
    return `<div class="flex justify-start" style="opacity: 1; transform: none;"><div class="max-w-[78%] px-4 py-2.5 text-[14px] leading-relaxed rounded-2xl rounded-bl-sm flex items-center gap-2" style="background: rgb(243, 245, 247); color: var(--plata-muted);"><span>Assistente</span><span class="inline-flex gap-1"><span class="inline-block w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse"></span><span class="inline-block w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" style="animation-delay:.15s"></span><span class="inline-block w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" style="animation-delay:.3s"></span></span></div></div>`;
  }
  if (m.role === 'user') {
    return `<div class="flex justify-end" style="opacity: 1; transform: none;"><div class="max-w-[78%] px-4 py-2.5 text-[14px] leading-relaxed rounded-2xl rounded-br-sm" style="background: var(--plata-navy); color: rgb(255, 255, 255);">${esc(m.content)}<div class="text-[10px] mt-1 text-white/60">${ts}</div></div></div>`;
  }
  const html = DOMPurify.sanitize(marked.parse(m.content || ''));
  return `<div class="flex justify-start" style="opacity: 1; transform: none;"><div class="max-w-[78%] px-4 py-2.5 text-[14px] leading-relaxed rounded-2xl rounded-bl-sm ai-bubble-md" style="background: rgb(243, 245, 247); color: var(--plata-text);">${html}<div class="text-[10px] mt-1 " style="color: var(--plata-muted);">${ts}</div></div></div>`;
}

function bubbleTeams(m, thinking = false) {
  const ts = timeLabel(m.at);
  if (thinking) {
    return `<div class="flex gap-2 justify-start">${BB_AVATAR_BUBBLE_TEAMS}<div class="max-w-[60%] px-3 py-2 text-[14px] bg-[#f5f5f5] rounded-md rounded-tl-none text-gray-500">${ASSISTANT_DISPLAY_NAME}…</div></div>`;
  }
  if (m.role === 'user') {
    return `<div class="flex gap-2 justify-end"><div class="max-w-[60%] items-end flex flex-col"><div class="px-3 py-2 text-[14px] leading-snug bg-[#e8ebfa] rounded-md rounded-tr-none">${esc(m.content)}</div><div class="text-[11px] text-gray-500 mt-0.5">${ts}</div></div></div>`;
  }
  const html = DOMPurify.sanitize(marked.parse(m.content || ''));
  return `<div class="flex gap-2 justify-start">${BB_AVATAR_BUBBLE_TEAMS}<div class="max-w-[60%] items-start flex flex-col"><div class="text-[12px] font-semibold mb-0.5">${ASSISTANT_DISPLAY_NAME} <span class="text-gray-500 font-normal ml-1">${ts}</span></div><div class="px-3 py-2 text-[14px] leading-snug bg-[#f5f5f5] rounded-md rounded-tl-none ai-bubble-md">${html}</div></div></div>`;
}

function bubbleWa(m, thinking = false) {
  const ts = timeLabel(m.at);
  if (thinking) {
    return `<div class="flex justify-start"><div class="relative max-w-[78%] px-2 py-2 text-[14px] rounded-lg rounded-tl-sm" style="background: var(--wa-bubble-in);color:var(--wa-muted)">${ASSISTANT_DISPLAY_NAME}…</div></div>`;
  }
  if (m.role === 'user') {
    return `<div class="flex justify-end"><div class="relative max-w-[78%] px-2 pt-1.5 pb-1 text-[14.2px] leading-[19px] text-[color:var(--wa-text)] shadow-sm rounded-lg rounded-tr-sm" style="background: var(--wa-bubble-out);"><span class="absolute top-0 -right-[7px] h-0 w-0" style="border-top: 8px solid var(--wa-bubble-out); border-left: 8px solid transparent;"></span><div class="pr-12">${esc(m.content)}</div><div class="absolute bottom-1 right-1.5 flex items-center gap-0.5"><span class="text-[10px] text-[color:var(--wa-muted)]">${ts}</span>${waTicks()}</div></div></div>`;
  }
  const html = DOMPurify.sanitize(marked.parse(m.content || ''));
  return `<div class="flex justify-start"><div class="relative max-w-[78%] px-2 pt-1.5 pb-1 text-[14.2px] leading-[19px] text-[color:var(--wa-text)] shadow-sm rounded-lg rounded-tl-sm ai-bubble-md" style="background: var(--wa-bubble-in);"><span class="absolute top-0 -left-[7px] h-0 w-0" style="border-top: 8px solid var(--wa-bubble-in); border-right: 8px solid transparent;"></span><div class="pr-12">${html}</div><div class="absolute bottom-1 right-1.5 flex items-center gap-0.5"><span class="text-[10px] text-[color:var(--wa-muted)]">${ts}</span></div></div></div>`;
}

const renderers = { web: bubbleWeb, teams: bubbleTeams, whatsapp: bubbleWa };

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function scrollEl(el) {
  if (!el) return;
  const run = () => {
    const end = el.scrollHeight;
    if (prefersReducedMotion()) el.scrollTop = end;
    else el.scrollTo({ top: end, behavior: 'smooth' });
  };
  requestAnimationFrame(() => requestAnimationFrame(run));
}

function scrollAll() {
  for (const ch of Object.keys(scrollRoots)) scrollEl(scrollRoots[ch]());
}

function showErr(t) {
  const el = document.getElementById('errBanner');
  if (!el) return;
  el.textContent = t || '';
  el.style.display = t ? 'block' : 'none';
  el.classList.toggle('visible', !!t);
  if (t) scrollAll();
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.messages.slice(-80)));
  } catch {
    /* ignore */
  }
  bc?.postMessage({ type: 'messages', messages: state.messages });
}

function loadPersisted() {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s) state.messages = JSON.parse(s);
  } catch {
    state.messages = [];
  }
}

function logObs(entry) {
  const el = document.getElementById('obsDynamic');
  if (!el) return;
  const div = document.createElement('div');
  div.className = 'obs-entry ' + (entry.ok === false ? 'fail' : 'ok');
  div.innerHTML = `<strong>${esc(entry.label || '—')}</strong><br>${esc(entry.detail || '')}`;
  el.appendChild(div);
  const scroll = el.closest('.ai-tracing-scroll');
  if (scroll) scroll.scrollTop = scroll.scrollHeight;
}

function clearObsDynamic() {
  const el = document.getElementById('obsDynamic');
  if (el) el.innerHTML = '';
}

/** Trecho da última mensagem para preview na lista do Teams (sem HTML). */
function plainPreview(text, maxLen = 72) {
  let s = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_~>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

function updateTeamsListPreview(thinking = false) {
  const previewEl = document.getElementById('teamsListPreview');
  const timeEl = document.getElementById('teamsListTime');
  if (!previewEl && !timeEl) return;

  let preview = '…';
  let at = Date.now();

  if (thinking) {
    preview = `${ASSISTANT_DISPLAY_NAME}…`;
  } else if (state.messages.length) {
    const last = state.messages[state.messages.length - 1];
    at = last.at || at;
    const snippet = plainPreview(last.content);
    if (last.role === 'user') {
      preview = snippet ? `Você: ${snippet}` : 'Você:';
    } else {
      preview = snippet || ASSISTANT_DISPLAY_NAME;
    }
  } else {
    preview = 'Inicie a conversa';
  }

  if (previewEl) previewEl.textContent = preview;
  if (timeEl) timeEl.textContent = timeLabel(at);
}

function renderAll(thinking = false) {
  for (const [ch, fn] of Object.entries(renderers)) {
    const mount = mounts[ch]();
    if (!mount) continue;
    let html = '';
    for (const m of state.messages) html += fn(m);
    if (thinking) html += fn({ role: 'assistant', content: '' }, true);
    mount.innerHTML = html;
  }
  updateTeamsListPreview(thinking);
  scrollAll();
}

export function setChannel(index) {
  const i = ((index % 3) + 3) % 3;
  state.activeChannel = i;
  document.querySelectorAll('[data-channel-slide]').forEach((el) => {
    const on = Number(el.dataset.channelSlide) === i;
    el.classList.toggle('channel-slide-active', on);
    el.removeAttribute('hidden');
    el.style.display = on ? 'flex' : 'none';
    el.setAttribute('aria-hidden', on ? 'false' : 'true');
  });
  document.querySelectorAll('[data-channel-pill]').forEach((btn) => {
    const active = Number(btn.dataset.channelPill) === i;
    btn.classList.toggle('channel-pill-active', active);
    btn.classList.toggle('channel-pill-inactive', !active);
  });
  scrollAll();
}

function channelNext(delta) {
  setChannel(state.activeChannel + delta);
}

async function fetchGreetingText() {
  const r = await fetch('/api/agent/v1/saudacao', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: '{}',
  });
  const data = await r.json().catch(() => ({}));
  if (r.ok && typeof data.text === 'string' && data.text.trim()) return data.text.trim();
  return 'Olá! Sou o assistente de férias. Em que posso ajudar?';
}

async function showFreshGreeting() {
  state.messages = [{ role: 'assistant', content: await fetchGreetingText(), at: Date.now() }];
  renderAll();
  persist();
}

export async function resetConversation() {
  if (!confirm('Iniciar uma nova conversa? O histórico e o contexto do agente serão apagados.')) {
    return;
  }
  setBusy(true);
  showErr('');
  clearObsDynamic();
  try {
    const r = await fetch('/api/agent/v1/conversation/reset', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      showErr(data.error || data.detail || 'Falha ao reiniciar conversa.');
      return;
    }
    state.messages = [];
    localStorage.removeItem(STORAGE_KEY);
    await fetch('/llm/v1/ferias/contexto', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    }).catch(() => null);
    await showFreshGreeting();
    bc?.postMessage({ type: 'reset' });
  } catch (e) {
    showErr(String(e.message || e));
  } finally {
    setBusy(false);
    focusInput();
  }
}

function setBusy(disabled) {
  for (const ch of Object.keys(inputs)) {
    const inp = inputs[ch]();
    if (inp) inp.disabled = disabled;
  }
  document.querySelectorAll('[data-send-btn]').forEach((b) => {
    b.disabled = disabled;
  });
}

function focusInput() {
  const keys = ['web', 'teams', 'whatsapp'];
  inputs[keys[state.activeChannel]]()?.focus();
}

export async function sendFromChannel(channel, raw) {
  const text = (raw || '').trim();
  if (!text || state.sending) return;
  showErr('');
  for (const ch of Object.keys(inputs)) {
    const inp = inputs[ch]();
    if (inp) inp.value = '';
  }

  state.sending = true;
  setBusy(true);
  state.messages.push({ role: 'user', content: text, at: Date.now() });
  renderAll(true);
  persist();
  clearObsDynamic();
  logObs({ label: 'Turno', detail: 'Iniciando…' });

  try {
    const r = await fetch('/api/agent/v1/chat/stream', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ messages: state.messages, useStoredSession: true }),
    });
    if (!r.ok) {
      const data = await r.json().catch(() => ({}));
      state.messages.pop();
      renderAll();
      persist();
      if (r.status === 401) refreshAuthBanner('authSidebar');
      showErr(data.error || data.detail || 'Falha (' + r.status + ')');
      return;
    }
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let finalText = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() || '';
      for (const chunk of parts) {
        const line = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        let ev;
        try {
          ev = JSON.parse(line.slice(6));
        } catch {
          continue;
        }
        if (ev.event === 'tool_start') {
          logObs({ label: `Tool ▶ ${ev.name}`, detail: JSON.stringify(ev.args || {}).slice(0, 120) });
        }
        if (ev.event === 'tool_progress') {
          logObs({
            label: `Tool ⏳ ${ev.name}`,
            detail: `processando… ${Math.round((ev.elapsedMs || 0) / 1000)}s`,
          });
        }
        if (ev.event === 'tool_timeout') {
          logObs({
            label: `Tool ⌛ ${ev.name}`,
            detail: `timeout ${Math.round((ev.elapsedMs || 0) / 1000)}s`,
            ok: false,
          });
        }
        if (ev.event === 'stall_detected') {
          logObs({ label: 'Auto-correção', detail: `forçando tool (tentativa ${ev.attempt})` });
        }
        if (ev.event === 'tool') {
          logObs({
            label: `Tool ${ev.envelope?.ok ? '✓' : '✗'} ${ev.name}`,
            detail: (ev.envelope?.message || ev.envelope?.status || '').slice(0, 200),
            ok: ev.envelope?.ok,
          });
        }
        if (ev.event === 'final' && ev.text) finalText = ev.text;
        if (ev.event === 'error') showErr(ev.error || 'Erro no stream');
        if (ev.traceId) {
          const sid = document.getElementById('sidebarTraceId');
          if (sid && ev.traceId) {
            sid.textContent = ev.traceId;
            sid.title = ev.traceId;
          }
        }
      }
    }
    const reply = (finalText || '').trim();
    if (!reply) {
      state.messages.pop();
      renderAll();
      persist();
      showErr('Resposta vazia do agente.');
      return;
    }
    state.messages.push({ role: 'assistant', content: reply, at: Date.now() });
    renderAll();
    persist();
    bc?.postMessage({ type: 'messages', messages: state.messages });
  } catch (e) {
    state.messages.pop();
    renderAll();
    persist();
    showErr(String(e.message || e));
  } finally {
    state.sending = false;
    setBusy(false);
    focusInput();
  }
}

function bindChannel(channel) {
  const inp = inputs[channel]();
  inp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendFromChannel(channel, inp.value);
    }
  });
}

function initSidebar() {
  const shell = document.querySelector('.ai-shell');
  const toggle = document.getElementById('btnSidebarToggle');

  const setOpen = (open) => {
    shell?.classList.toggle('sidebar-open', open);
    shell?.classList.toggle('sidebar-closed', !open);
    const label = open ? 'Fechar painel lateral' : 'Abrir painel lateral';
    toggle?.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle?.setAttribute('title', label);
    toggle?.setAttribute('aria-label', label);
  };

  toggle?.addEventListener('click', () => {
    setOpen(!shell?.classList.contains('sidebar-open'));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && shell?.classList.contains('sidebar-open')) setOpen(false);
  });
  setOpen(false);
}

function init() {
  loadPersisted();
  setChannel(0);
  initSidebar();

  document.getElementById('btnPrev')?.addEventListener('click', () => channelNext(-1));
  document.getElementById('btnNext')?.addEventListener('click', () => channelNext(1));
  document.querySelectorAll('[data-channel-pill]').forEach((btn) => {
    btn.addEventListener('click', () => setChannel(Number(btn.dataset.channelPill)));
  });
  document.querySelectorAll('[data-send-btn]').forEach((btn) => {
    btn.addEventListener('click', () => sendFromChannel(btn.getAttribute('data-send-btn'), inputs[btn.getAttribute('data-send-btn')]()?.value));
  });
  document.getElementById('btnReset')?.addEventListener('click', () => resetConversation());
  document.getElementById('btnSidebarReset')?.addEventListener('click', () => resetConversation());

  for (const ch of Object.keys(inputs)) bindChannel(ch);

  bc?.addEventListener('message', (ev) => {
    const d = ev.data || {};
    if (d.type === 'messages' && Array.isArray(d.messages)) {
      state.messages = d.messages;
      renderAll();
    }
    if (d.type === 'reset') {
      state.messages = [];
      renderAll();
    }
  });

  for (const mount of Object.values(mounts)) {
    const el = mount();
    if (el && typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver(() => scrollAll());
      mo.observe(el, { childList: true, subtree: true });
    }
  }

  (async () => {
    await refreshAuthBanner('authSidebar');
    setBusy(true);
    renderAll(true);
    try {
      await fetch('/llm/v1/ferias/contexto', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      }).catch(() => null);
      if (!state.messages.length) await showFreshGreeting();
      else renderAll();
    } catch (e) {
      state.messages = [
        { role: 'assistant', content: 'Olá! Sou o assistente de férias. Em que posso ajudar?', at: Date.now() },
      ];
      renderAll();
      showErr(String(e.message || e));
    } finally {
      setBusy(false);
      focusInput();
    }
  })();
}

init();
