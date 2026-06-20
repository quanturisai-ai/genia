import { readFileSync } from 'fs';
const h = readFileSync('web/ai/panels/shell.html', 'utf8');
const i = h.indexOf('<header class="flex items-center justify-between px-6');
console.log(h.slice(i, i + 2000));
