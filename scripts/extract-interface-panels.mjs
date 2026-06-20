import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  bbAssistantAvatarHtml,
  BB_LOGO_HEADER,
  BB_LOGO_NAV,
  ASSISTANT_DISPLAY_NAME,
} from '../web/ai/bb-branding.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'web', 'ai', 'panels');

mkdirSync(outDir, { recursive: true });

const files = [
  ['interface_nova/primeira_tela.htm', 'web'],
  ['interface_nova/segunda_pagina.htm', 'teams'],
  ['interface_nova/terceira_pagina.htm', 'wa'],
];

/** Substitui logos antigas (viewBox 200×142 ou classes plata-logo). */
function patchBbLogos(html) {
  const legacyLogo =
    /<svg[^>]*viewBox="0 0 200 142"[^>]*>[\s\S]*?<\/svg>/g;
  return html
    .replace(legacyLogo, (match) => {
      if (match.includes('fill="#FCFC30"') || match.includes("fill='#FCFC30'")) {
        return BB_LOGO_HEADER;
      }
      return BB_LOGO_NAV;
    })
    .replace(
      /<svg class="plata-logo[^"]*"[^>]*>[\s\S]*?<\/svg>/g,
      BB_LOGO_NAV
    );
}

function patchBbAssistantBranding(html) {
  const av7 = bbAssistantAvatarHtml('h-7 w-7', 'mt-auto');
  const av8 = bbAssistantAvatarHtml('h-8 w-8');
  const av9 = bbAssistantAvatarHtml('h-9 w-9');
  return html
    .replace(/Aria Assistant/g, 'BB - Pessoas')
    .replace(
      /<div class="h-8 w-8 rounded-full flex items-center justify-center text-white text-\[12px\] font-semibold" style="background: var\(--teams-purple\);">AA<\/div>/g,
      av8
    )
    .replace(
      /<div class="h-7 w-7 mt-auto rounded-full flex items-center justify-center text-white text-\[10px\] font-semibold shrink-0" style="background: var\(--teams-purple\);">AA<\/div>/g,
      av7
    )
    .replace(
      /<div class="h-9 w-9 rounded-full flex items-center justify-center text-\[12px\] font-semibold bg-emerald-700">AA<\/div>/g,
      av9
    );
}

function stripTracingChrome(inner) {
  let out = inner
    .replace(/<header class="flex items-center justify-between[\s\S]*?<\/header>\s*/i, '')
    .replace(/<footer class="[\s\S]*?<\/footer>\s*/gi, '')
    .replace(/<button type="button" id="btnTracingClose"[\s\S]*?<\/button>\s*/gi, '');
  const scrollStart = out.search(
    /<div class="(?:ai-tracing-scroll )?flex-1(?: min-h-0)? overflow-y-auto/
  );
  if (scrollStart >= 0) {
    out = out.slice(scrollStart);
  } else {
    out = out.replace(/<div class="grid grid-cols-3[\s\S]*?<\/div>\s*/i, '');
  }
  return out;
}

function unwrapTracingInner(html) {
  const m = html.match(/<aside id="tracingPanel"[^>]*>([\s\S]*?)<\/aside>/i);
  if (!m) return '';
  let inner = m[1].trim();
  inner = inner.replace(/^<div class="w-\[420px\] h-full flex flex-col">/, '').replace(/<\/div>\s*$/, '');
  inner = stripTracingChrome(inner);
  inner = inner.replace(
    /<div class="(?:ai-tracing-scroll )?flex-1(?: min-h-0)? overflow-y-auto scrollbar-thin px-3 py-[23] space-y-1\.5">[\s\S]*$/,
    '<div class="ai-tracing-scroll flex-1 min-h-0 overflow-y-auto scrollbar-thin px-3 py-2 space-y-1.5"><div id="obsDynamic"></div></div>'
  );
  return inner.trim();
}

function stripRightTracing(html) {
  return html
    .replace(/<div id="tracingBackdrop"[\s\S]*?<\/div>\s*/gi, '')
    .replace(/<aside id="tracingPanel"[\s\S]*?<\/aside>\s*/gi, '')
    .replace(/<button type="button" id="btnTracingOpen"[\s\S]*?<\/button>\s*/gi, '')
    .replace(/<aside class="h-full shrink-0 overflow-hidden border-l"[\s\S]*?<\/aside>\s*/gi, '');
}

function patchAiShell(html) {
  let work = html.replace(/Observabilidade/g, 'Tracing');
  work = work.replace(
    /<aside class="h-full shrink-0 overflow-hidden border-l" style="border-color: var\(--border\); background: rgb\(250, 251, 252\); width: 420px; opacity: 1;">/,
    '<aside id="tracingPanel">'
  );

  const tracingInner = unwrapTracingInner(work);
  work = stripRightTracing(work);

  let sidebarNav = readFileSync(join(root, 'web/ai/sidebar-nav.html'), 'utf8').trim();
  const tracingSection = tracingInner
    ? `<section id="tracingSection" class="ai-sidebar-tracing flex-1 min-h-0 flex flex-col min-w-0 border-t" style="border-color:var(--border)"><h2 class="ai-tracing-label shrink-0 px-3 pt-2.5 pb-1">Tracing</h2><div id="tracingPanel" class="ai-tracing-inner flex flex-col flex-1 min-h-0 min-w-0">${tracingInner}</div></section>`
    : '';
  sidebarNav = sidebarNav.replace('<!-- __TRACING_SECTION__ -->', tracingSection);

  const sidebarToggle = readFileSync(join(root, 'web/ai/sidebar-toggle.html'), 'utf8').trim();

  let out = work.replace(
    '<div class="relative min-h-screen w-full bg-white flex">',
    `<div class="ai-shell sidebar-closed relative min-h-screen w-full bg-white flex">${sidebarNav}`
  );

  out = out.replace(
    '<div class="flex-1 min-w-0 flex flex-col relative">',
    `<div class="ai-stage flex-1 min-w-0 flex flex-col relative min-h-0">${sidebarToggle}`
  );

  // Remove header superior (controles vão para a sidebar)
  out = out.replace(
    /<header class="flex items-center justify-between px-6 py-4 border-b"[\s\S]*?<\/header>/,
    ''
  );

  // Remove footer com pills (canais na sidebar)
  out = out.replace(/<footer class="flex items-center justify-center pb-5[\s\S]*?<\/footer>/, '');

  return out;
}

function injectPlataLogo(html) {
  let out = html
    .replace(
      /<h1 class="text-\[19px\] font-extrabold tracking-tight" style="color: var\(--plata-yellow\); ?">Plata\.IA<\/h1>/,
      `<h1 class="text-[19px] font-extrabold tracking-tight flex items-center gap-2" style="color: var(--plata-yellow);">${BB_LOGO_HEADER}Plata.IA</h1>`
    )
    .replace(
      /<h1 class="text-\[19px\] font-extrabold tracking-tight flex items-center gap-2" style="color: var\(--plata-yellow\);[^"]*">(?:<svg[\s\S]*?<\/svg>)?Plata\.IA<\/h1>/,
      `<h1 class="text-[19px] font-extrabold tracking-tight flex items-center gap-2" style="color: var(--plata-yellow);">${BB_LOGO_HEADER}Plata.IA</h1>`
    )
    .replace(
      /<h1 class="text-sm font-semibold tracking-tight" style="color:var\(--plata-text\)">Plata\.IA · Omnichannel<\/h1>/,
      `<h1 class="text-sm font-semibold tracking-tight flex items-center gap-2" style="color:var(--plata-text)">${BB_LOGO_NAV}Plata.IA · Omnichannel</h1>`
    );
  return patchBbLogos(out);
}

function extractBody(html) {
  const m = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  return m ? m[1] : '';
}

function extractShell(body) {
  const endAside = body.indexOf('</aside></div><!--/$-->');
  if (endAside < 0) return null;
  return body.slice(0, endAside + '</aside>'.length);
}

function extractCenterSlide(body) {
  const marker =
    '<div class="h-full w-full flex items-center justify-center" style="opacity: 1; transform: none;">';
  const start = body.indexOf(marker);
  if (start < 0) return null;
  let pos = start + marker.length;
  let depth = 1;
  const tagRe = /<(\/?)div\b[^>]*>/gi;
  tagRe.lastIndex = start;
  let match;
  while ((match = tagRe.exec(body)) !== null) {
    if (match.index < start + marker.length) continue;
    if (match[1] === '/') depth--;
    else depth++;
    if (depth === 0) {
      // Inclui o </div> do marker; sem isso os slides seguintes ficam aninhados no Web
      return marker + body.slice(start + marker.length, match.index) + match[0];
    }
  }
  return null;
}

function patchPanel(html, channel) {
  let out = html;
  out = out.replace(
    /href="https:\/\/preview--synapse-chat-demo\.lovable\.app\/settings"[^>]*>/g,
    'href="/admin" title="Console técnico">'
  );
  // Replace static demo thread with empty mount + keep welcome chrome on web
  if (channel === 'web') {
    out = out.replace(
      /<div class="space-y-3">[\s\S]*?<\/div><\/div><\/div><div class="px-6 pb-5 pt-2">/,
      '<div id="msgsWeb" class="space-y-3" data-msg-mount="web"></div></div></div><div class="px-6 pb-5 pt-2">'
    );
    const inp = out.match(
      /<input class="flex-1 bg-transparent outline-none text-\[14px\][^>]*placeholder="[^"]*"[^>]*>/
    );
    if (inp) {
      out = out.replace(inp[0], inp[0].replace('<input ', '<input id="inputWeb" data-chat-input="web" '));
    }
    const sendBtn = out.match(
      /<button class="h-8 w-8 flex items-center justify-center rounded"[^>]*><svg[^>]*class="lucide lucide-send/
    );
    if (sendBtn) {
      out = out.replace(
        sendBtn[0],
        sendBtn[0].replace('<button ', '<button type="button" data-send-btn="web" ')
      );
    }
    out = out.replace(
      /<div class="flex items-center gap-1" style="color: var\(--plata-yellow\);">/,
      '<div class="ai-plata-toolbar flex items-center gap-2.5" style="color: var(--plata-yellow);">'
    );
    out = out.replace(
      /<button class="h-9 w-9 rounded-md hover:bg-white\/10 flex items-center justify-center" title="Nova conversa">/,
      '<button type="button" id="btnReset" class="ai-plata-header-btn rounded-md hover:bg-white/10 flex items-center justify-center" title="Nova conversa">'
    );
    out = out.replace(
      /<button class="h-9 w-9 rounded-md hover:bg-white\/10 flex items-center justify-center"/g,
      '<button type="button" class="ai-plata-header-btn rounded-md hover:bg-white/10 flex items-center justify-center"'
    );
    out = out.replace(/font-family:\s*&quot;Inter&quot;,\s*system-ui;?/g, '');
    out = out.replace(/Assistente IN\.GPT 2\.0/g, ASSISTANT_DISPLAY_NAME);
  }
  if (channel === 'teams') {
    out = out.replace(
      /<div class="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-3">[\s\S]*?<\/div><div class="px-5 pb-4">/,
      '<div id="logTeamsScroll" class="flex-1 overflow-y-auto scrollbar-thin px-5 py-4"><div id="msgsTeams" class="space-y-3" data-msg-mount="teams"></div></div><div class="px-5 pb-4">'
    );
    out = out.replace(
      /<input class="w-full px-3 py-2\.5 text-\[14px\] outline-none" placeholder="Digite uma nova mensagem">/,
      '<input id="inputTeams" data-chat-input="teams" class="w-full px-3 py-2.5 text-[14px] outline-none" placeholder="Digite uma nova mensagem">'
    );
    out = out.replace(
      /<button class="p-1\.5 rounded text-white" style="background: var\(--teams-purple\);"><svg[^>]*lucide-send/,
      (m) => m.replace('<button ', '<button type="button" data-send-btn="teams" ')
    );
    out = out.replace(
      /<div class="text-\[12px\] text-gray-600 truncate">Feito ✅ Relatório enviado…<\/div>/,
      '<div id="teamsListPreview" class="text-[12px] text-gray-600 truncate">…</div>'
    );
    out = out.replace(
      /<span class="text-\[14px\] font-semibold truncate">BB - Pessoas<\/span><span class="text-\[11px\] text-gray-500">[^<]*<\/span>/,
      '<span class="text-[14px] font-semibold truncate">BB - Pessoas</span><span id="teamsListTime" class="text-[11px] text-gray-500"></span>'
    );
  }
  if (channel === 'wa') {
    out = out.replace(
      /(<div class="wa-pattern h-\[calc\(100%-160px\)\] overflow-y-auto scrollbar-hidden px-2\.5 py-3 space-y-1\.5">)([\s\S]*?)(<\/div><div class="absolute bottom-0)/,
      (_, open, inner, close) => {
        const msgStart = inner.indexOf('<div class="flex justify-end">');
        const prefix = msgStart > 0 ? inner.slice(0, msgStart) : '';
        return `${open}${prefix}<div id="msgsWa" class="space-y-1.5" data-msg-mount="wa"></div>${close}`;
      }
    );
    out = out.replace(
      /<input class="flex-1 bg-transparent outline-none px-2 text-\[15px\] placeholder:text-\[color:var\(--wa-muted\)\]" placeholder="Mensagem">/,
      '<input id="inputWa" data-chat-input="whatsapp" class="flex-1 bg-transparent outline-none px-2 text-[15px] placeholder:text-[color:var(--wa-muted)]" placeholder="Mensagem">'
    );
    out = out.replace(
      /<button class="h-11 w-11 rounded-full flex items-center justify-center text-white shrink-0" style="background: var\(--wa-header\);"><svg[^>]*lucide-mic/,
      (m) => m.replace('<button ', '<button type="button" data-send-btn="whatsapp" ')
    );
  }
  if (channel === 'teams' || channel === 'wa') {
    out = patchBbAssistantBranding(out);
  }
  out = injectPlataLogo(out);
  return patchBbLogos(out);
}

const primeira = readFileSync(join(root, 'interface_nova/primeira_tela.htm'), 'utf8');
const body0 = extractBody(primeira);
const shell = extractShell(body0);
if (!shell) throw new Error('shell not found');

let shellPatched = injectPlataLogo(
  shell
    .replace(
      /href="https:\/\/preview--synapse-chat-demo\.lovable\.app\/settings"[^>]*>/g,
      'href="/admin" title="Console técnico">'
    )
    .replace(/<script src="[^"]*lovable\.js"[^>]*><\/script>/, '')
    .replace(/<aside id="lovable-badge"[\s\S]*$/, '')
);

// Replace main content with carousel placeholder
const mainStart = shellPatched.indexOf('<main class');
const mainEnd = shellPatched.indexOf('</main>', mainStart) + 7;
const mainPrefix = shellPatched.slice(0, mainStart);
const mainSuffix = shellPatched.slice(mainEnd);

const carouselMain = `<main class="ai-main relative flex-1 w-full min-h-0 flex flex-col px-2 sm:px-4 py-4 overflow-hidden">
<button type="button" id="btnPrev" class="ai-carousel-arrow absolute left-1 sm:left-2 top-1/2 -translate-y-1/2 z-20 rounded-full border bg-white hover:bg-slate-50 transition flex items-center justify-center shadow-sm" style="border-color:var(--border);color:var(--plata-navy)" aria-label="Canal anterior"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-left h-4 w-4"><path d="m15 18-6-6 6-6"></path></svg></button>
<button type="button" id="btnNext" class="ai-carousel-arrow absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 z-20 rounded-full border bg-white hover:bg-slate-50 transition flex items-center justify-center shadow-sm" style="border-color:var(--border);color:var(--plata-navy)" aria-label="Próximo canal"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right h-4 w-4"><path d="m9 18 6-6-6-6"></path></svg></button>
<div id="channelViewport" class="ai-channel-viewport relative flex-1 w-full min-h-0 mx-auto max-w-full overflow-hidden">
<div id="channelTrack" class="ai-channel-track relative h-full w-full">
<div id="slideWeb" class="ai-channel-slide ai-slide-web channel-slide-active h-full w-full" data-channel-slide="0">__PANEL_WEB__</div>
<div id="slideTeams" class="ai-channel-slide h-full w-full" data-channel-slide="1" style="display:none">__PANEL_TEAMS__</div>
<div id="slideWa" class="ai-channel-slide h-full w-full" data-channel-slide="2" style="display:none">__PANEL_WA__</div>
</div></div></main>`;

const panels = {};
for (const [rel, name] of files) {
  const html = readFileSync(join(root, rel), 'utf8');
  const body = extractBody(html);
  const slide = extractCenterSlide(body);
  if (!slide) throw new Error(`center slide not found: ${name}`);
  panels[name] = patchPanel(slide, name);
  writeFileSync(join(outDir, `${name}.html`), panels[name], 'utf8');
  console.log('panel', name, panels[name].length);
}

let assembled = mainPrefix + carouselMain + mainSuffix;
assembled = assembled
  .replace('__PANEL_WEB__', panels.web)
  .replace('__PANEL_TEAMS__', panels.teams)
  .replace('__PANEL_WA__', panels.wa);

assembled = patchAiShell(assembled);

writeFileSync(join(outDir, 'shell.html'), assembled, 'utf8');
console.log('shell', assembled.length);
