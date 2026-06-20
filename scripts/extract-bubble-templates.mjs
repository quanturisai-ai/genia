import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function extractBetween(html, startPat, endPat) {
  const start = html.indexOf(startPat);
  if (start < 0) return null;
  const end = html.indexOf(endPat, start);
  if (end < 0) return null;
  return html.slice(start, end + endPat.length);
}

const webHtml = readFileSync(join(root, 'interface_nova/primeira_tela.htm'), 'utf8');
const teamsHtml = readFileSync(join(root, 'interface_nova/segunda_pagina.htm'), 'utf8');
const waHtml = readFileSync(join(root, 'interface_nova/terceira_pagina.htm'), 'utf8');

const templates = {
  web: {
    user: extractBetween(
      webHtml,
      '<div class="flex justify-end" style="opacity: 1; transform: none;"><div class="max-w-[78%] px-4 py-2.5',
      '</div></div></div><div class="flex justify-start"'
    ),
    assistant: extractBetween(
      webHtml,
      '<div class="flex justify-start" style="opacity: 1; transform: none;"><div class="max-w-[78%] px-4 py-2.5 text-[14px] leading-relaxed rounded-2xl rounded-bl-sm" style="background: rgb(243, 245, 247);',
      '</div></div></div><div class="flex justify-end" style="opacity: 1; transform: none;"><div class="max-w-[78%] px-4 py-2.5 text-[14px] leading-relaxed rounded-2xl rounded-br-sm" style="background: var(--plata-navy); color: rgb(255, 255, 255);">Gera o PDF'
    ),
  },
  teams: {
    user: extractBetween(
      teamsHtml,
      '<div class="flex gap-2 justify-end"><div class="max-w-[60%] items-end flex flex-col"><div class="px-3 py-2 text-[14px] leading-snug bg-[#e8ebfa] rounded-md rounded-tr-none">Oi!',
      '</div></div></div><div class="flex gap-2 justify-start"><div class="h-7 w-7 mt-auto'
    ),
    assistant: extractBetween(
      teamsHtml,
      '<div class="flex gap-2 justify-start"><div class="h-7 w-7 mt-auto rounded-full flex items-center justify-center text-white text-[10px] font-semibold shrink-0" style="background: var(--teams-purple);">AA</div><div class="max-w-[60%] items-start flex flex-col"><div class="text-[12px] font-semibold mb-0.5">Aria Assistant <span class="text-gray-500 font-normal ml-1">09:41</span></div><div class="px-3 py-2 text-[14px] leading-snug bg-[#f5f5f5] rounded-md rounded-tl-none">Claro!',
      '</div></div></div><div class="flex gap-2 justify-start"><div class="h-7 w-7 mt-auto rounded-full flex items-center justify-center text-white text-[10px] font-semibold shrink-0" style="background: var(--teams-purple);">AA</div><div class="max-w-[60%] items-start flex flex-col"><div class="text-[12px] font-semibold mb-0.5">Aria Assistant <span class="text-gray-500 font-normal ml-1">09:41</span></div><div class="px-3 py-2 text-[14px] leading-snug bg-[#f5f5f5] rounded-md rounded-tl-none">Encontrei'
    ),
  },
  wa: {
    user: extractBetween(
      waHtml,
      '<div class="flex justify-end"><div class="relative max-w-[78%] px-2 pt-1.5 pb-1 text-[14.2px] leading-[19px] text-[color:var(--wa-text)] shadow-sm rounded-lg rounded-tr-sm" style="background: var(--wa-bubble-out);"><span class="absolute top-0 -right-[7px]',
      '</div></div></div><div class="flex justify-start"><div class="relative max-w-[78%] px-2 pt-1.5 pb-1 text-[14.2px] leading-[19px] text-[color:var(--wa-text)] shadow-sm rounded-lg rounded-tl-sm" style="background: var(--wa-bubble-in);"><span class="absolute top-0 -left-[7px]'
    ),
    assistant: extractBetween(
      waHtml,
      '<div class="flex justify-start"><div class="relative max-w-[78%] px-2 pt-1.5 pb-1 text-[14.2px] leading-[19px] text-[color:var(--wa-text)] shadow-sm rounded-lg rounded-tl-sm" style="background: var(--wa-bubble-in);"><span class="absolute top-0 -left-[7px] h-0 w-0" style="border-top: 8px solid var(--wa-bubble-in); border-right: 8px solid transparent;"></span><div class="pr-12">Claro!',
      '</div></div></div><div class="flex justify-end"><div class="relative max-w-[78%] px-2 pt-1.5 pb-1 text-[14.2px] leading-[19px] text-[color:var(--wa-text)] shadow-sm rounded-lg rounded-tr-sm" style="background: var(--wa-bubble-out);"><span class="absolute top-0 -right-[7px] h-0 w-0" style="border-top: 8px solid var(--wa-bubble-out); border-left: 8px solid transparent;"></span><div class="pr-12">Gera o PDF'
    ),
  },
};

writeFileSync(
  join(root, 'web', 'ai', 'bubble-templates.json'),
  JSON.stringify(templates, null, 2),
  'utf8'
);
for (const [ch, roles] of Object.entries(templates)) {
  for (const [role, html] of Object.entries(roles)) {
    console.log(ch, role, html ? html.length : 'MISSING');
  }
}
