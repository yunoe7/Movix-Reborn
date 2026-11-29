// Génère des planches de contrôle visuel pour les logos locaux des sagas.
// Usage : node tests/logo-review/generate.mjs
// Puis ouvrir tests/logo-review/sheet-1.html, sheet-2.html, sheet-3.html.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const logoDir = path.join(root, 'public/logos/studios');

const files = fs.readdirSync(logoDir)
  .filter((file) => /\.(png|jpg)$/i.test(file))
  .sort();
const dataUri = (file) => {
  const mime = file.toLowerCase().endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  return `data:${mime};base64,${fs.readFileSync(path.join(logoDir, file)).toString('base64')}`;
};
const perSheet = 16;
const sheetCount = Math.ceil(files.length / perSheet);

for (let sheet = 0; sheet < sheetCount; sheet++) {
  const chunk = files.slice(sheet * perSheet, (sheet + 1) * perSheet);
  const cards = chunk.map((file, index) => `
    <figure class="card">
      <div class="index">${sheet * perSheet + index + 1}</div>
      <img src="${dataUri(file)}" alt="${file}">
      <figcaption>${file}</figcaption>
    </figure>`).join('');
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Logo review ${sheet + 1}</title>
<style>
body{margin:0;padding:24px;background:#e8edf2;color:#17212b;font:14px/1.4 system-ui,sans-serif}
h1{margin:0 0 20px;font-size:22px}
.grid{display:grid;grid-template-columns:repeat(4,360px);gap:18px}
.card{position:relative;margin:0;padding:18px;min-height:206px;background:#fff;border:1px solid #cbd5e1;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(15,23,42,.08)}
.card img{max-width:300px;max-height:140px;object-fit:contain}
.card .index{position:absolute;top:8px;left:12px;font-weight:700;color:#64748b}
figcaption{margin-top:14px;font-weight:600;text-align:center;word-break:break-word}
</style></head><body>
<h1>Logos locaux — planche ${sheet + 1}/${sheetCount}</h1>
<div class="grid">${cards}</div>
</body></html>`;
  fs.writeFileSync(path.join(here, `sheet-${sheet + 1}.html`), html);
}

console.log(`${sheetCount} planches générées pour ${files.length} logos`);
