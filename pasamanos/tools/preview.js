#!/usr/bin/env node
// Arma dist/preview.html: la UI real + Code.gs corriendo en el navegador contra
// una planilla en memoria. Sirve para probar sin tocar Google.  node tools/preview.js
const fs = require('fs');
const path = require('path');
const R = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

const seed = `
setup();
(function () {
  var codigo = config_().CODIGO;
  window.__CODIGO = codigo;
  function u(n, t, items) { var tok = apiEntrar({ codigo: codigo, telefono: t, nombre: n }).token; if (items) apiPublicar(tok, items); return tok; }
  u('Laura Fernández', '1155550001', PM.parse('busco libro de matemática de 4º grado\\nbusco buzo talle 6 con o sin frisa'));
  u('Martín Sosa', '1155550002', PM.parse('tengo libro de lengua de 6to "Prácticas del lenguaje 6" a $6000\\ntengo pantalón de gimnasia talle 2 con frisa, impecable, 4 lucas'));
  u('Caro Ruiz', '1155550003', PM.parse('busco pantalón de gimnasia talle 2 con frisa\\nregalo flauta dulce yamaha'));
  __mock.books_api = function (url) { return /9780306406157/.test(url) ? { items: [{ volumeInfo: { title: 'English File', subtitle: 'Elementary', publisher: 'Oxford' } }] } : { totalItems: 0 }; };
  u('Sofi Luna', '1155550005', [{ intent: 'busco', tipo: 'libro', isbn: '9788437604947', grado: '7º grado', materia: 'Lengua', titulo: 'Cien años de soledad' }]);
  window.__DEMO = u('Vos Demo', '1155550009', PM.parse('tengo el libro de matemáticas de 4º grado a $5.500\\nregalo buzo talle 6 sin frisa con una manchita'));
})();
var google = { script: { run: (function mk(h) {
  return new Proxy({}, { get: function (_, k) {
    if (k === 'withSuccessHandler') return function (f) { return mk(Object.assign({}, h, { ok: f })); };
    if (k === 'withFailureHandler') return function (f) { return mk(Object.assign({}, h, { ko: f })); };
    return function () { var a = arguments; setTimeout(function () {
      try { var r = JSON.parse(JSON.stringify(window[k].apply(null, a))); h.ok && h.ok(r); } catch (e) { h.ko && h.ko(e); }
    }, 250); };
  } });
})({}) } };
if (location.hash === '#demo') try { localStorage.setItem('pm_token', window.__DEMO); } catch (e) {}
`;

// ZXING_LOCAL=/ruta/index.min.js: inyecta ZXing local (sin CDN) para probar el escáner offline.
const zx = process.env.ZXING_LOCAL ? '<script>' + fs.readFileSync(process.env.ZXING_LOCAL, 'utf8') + '</script>' : '';

let html = R('src', 'Index.html')
  .replace(/<\?=\s*nombre\s*\?>/g, 'Pasamanos')
  .replace(/<\?!=\s*include\('(\w+)'\)\s*\?>/g, (_, f) => R('src', f + '.html'))
  .replace(/<\?!=\s*sharedSource\(\)\s*\?>/, () => [R('tools', 'gas-mock.js'), R('src', 'Shared.gs'), R('src', 'Code.gs'), seed].join('\n;\n'));

html = html.replace('</head>', () => zx + '</head>');
fs.mkdirSync(path.join(__dirname, '..', 'dist'), { recursive: true });
const out = path.join(__dirname, '..', 'dist', 'preview.html');
fs.writeFileSync(out, html);
console.log(out);
