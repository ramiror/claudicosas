#!/usr/bin/env node
// Arma el frontend para GitHub Pages: la app entera, sin iframe, hablándole a doPost de Apps Script.
//   EXEC_URL=https://script.google.com/macros/s/<id>/exec node tools/build-web.js [carpeta]   (default: dist/web)
const fs = require('fs');
const path = require('path');
const { render, R } = require('./render');

const EXEC_URL = process.env.EXEC_URL || '';
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(EXEC_URL)) {
  console.error('Falta EXEC_URL (https://script.google.com/macros/s/<id>/exec). En Actions: variable PASAMANOS_EXEC_URL.');
  process.exit(1);
}

const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'web'));
fs.mkdirSync(out, { recursive: true });

const html = render({
  head: R('web', 'head.html'),
  script: R('src', 'Shared.gs') + '\n;var PM_EXEC_URL = ' + JSON.stringify(EXEC_URL) + ';'
});
fs.writeFileSync(path.join(out, 'index.html'), html);

// Estáticos: manifest e íconos.
for (const f of fs.readdirSync(path.join(__dirname, '..', 'web'))) {
  if (f !== 'head.html') fs.copyFileSync(path.join(__dirname, '..', 'web', f), path.join(out, f));
}
console.log(out);
