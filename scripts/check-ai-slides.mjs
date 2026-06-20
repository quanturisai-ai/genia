import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const h = readFileSync(join(root, 'web/ai.html'), 'utf8');

function bal(s) {
  const o = (s.match(/<div[\s>]/g) || []).length;
  const c = (s.match(/<\/div>/g) || []).length;
  return { open: o, close: c, delta: o - c };
}

const i = h.indexOf('id="slideWeb"');
const j = h.indexOf('id="slideTeams"');
const k = h.indexOf('id="slideWa"');
const t = h.indexOf('</main>');

console.log('web -> teams', bal(h.slice(i, j)));
console.log('teams -> wa', bal(h.slice(j, k)));
console.log('wa -> main', bal(h.slice(k, t)));

const trackStart = h.indexOf('id="channelTrack"');
const trackEnd = h.indexOf('</main>', trackStart);
const track = h.slice(trackStart, trackEnd);
const slides = [...track.matchAll(/id="(slide\w+)"/g)].map((m) => m[1]);
console.log('slides in track order:', slides);

// Is slideTeams inside slideWeb?
const webChunk = h.slice(i, j);
const teamsInsideWeb = webChunk.includes('id="slideTeams"');
console.log('slideTeams nested inside slideWeb chunk:', teamsInsideWeb);

for (const f of ['web', 'teams', 'wa']) {
  const s = readFileSync(join(root, 'web/ai/panels', `${f}.html`), 'utf8');
  console.log(`panel ${f}`, bal(s));
}

// raw extract (sem patch)
const primeira = readFileSync(join(root, 'interface_nova/primeira_tela.htm'), 'utf8');
const bodyM = primeira.match(/<body[^>]*>([\s\S]*)<\/body>/i);
const body0 = bodyM ? bodyM[1] : '';
const marker =
  '<div class="h-full w-full flex items-center justify-center" style="opacity: 1; transform: none;">';
const start = body0.indexOf(marker);
let pos = start + marker.length;
let depth = 1;
const tagRe = /<(\/?)div\b[^>]*>/gi;
tagRe.lastIndex = start;
let match;
let endIdx = -1;
while ((match = tagRe.exec(body0)) !== null) {
  if (match.index < start + marker.length) continue;
  if (match[1] === '/') depth--;
  else depth++;
  if (depth === 0) {
    endIdx = match.index;
    break;
  }
}
const raw = marker + body0.slice(start + marker.length, endIdx);
console.log('raw web extract', bal(raw));
