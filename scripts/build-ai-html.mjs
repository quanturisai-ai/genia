import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const primeira = readFileSync(join(root, 'interface_nova/primeira_tela.htm'), 'utf8');
const srcStyles = join(root, 'interface_nova/primeira_tela_arquivos/styles-qFCKpA9J.css');
const dstStyles = join(root, 'web/ai/styles.css');

if (existsSync(srcStyles)) {
  copyFileSync(srcStyles, dstStyles);
  console.log('copied styles.css from interface_nova');
}

const headMatch = primeira.match(/<head>([\s\S]*?)<\/head>/i);
let head = headMatch ? headMatch[1] : '';
head = head
  .replace(/href="primeira_tela_arquivos\/styles[^"]*"/, 'href="/ai/styles.css"')
  .replace(/<link rel="modulepreload"[^>]*>/g, '')
  .replace(/lang="en"/, 'lang="pt-BR"');
head += '\n<link rel="stylesheet" href="/ai/fonts.css" />\n<link rel="stylesheet" href="/ai/carousel.css" />\n';

const shell = readFileSync(join(root, 'web/ai/panels/shell.html'), 'utf8');

let body = shell;
if (!body.includes('id="obsDynamic"')) {
  body = body.replace(
    /<div class="ai-tracing-scroll flex-1 min-h-0 overflow-y-auto scrollbar-thin px-3 py-[23] space-y-1\.5">/,
    '<div class="ai-tracing-scroll flex-1 min-h-0 overflow-y-auto scrollbar-thin px-3 py-2 space-y-1.5"><div id="obsDynamic"></div>'
  );
}

const html = `<!DOCTYPE html>
<html lang="pt-BR" class="ai-page">
<head>
${head}
</head>
<body class="ai-page">
<div id="errBanner" class="err-banner-ai" role="alert" style="display:none"></div>
${body}
<script type="module" src="/ai/omnichannel.mjs"></script>
</body>
</html>`;

writeFileSync(join(root, 'web/ai.html'), html, 'utf8');
console.log('wrote ai.html', html.length);
