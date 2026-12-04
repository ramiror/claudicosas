// Arma el HTML de la app a partir de src/Index.html, igual que lo hace Apps Script en doGet,
// pero en node. Lo usan tools/preview.js (con backend falso) y tools/build-web.js (GitHub Pages).
const fs = require('fs');
const path = require('path');
const R = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

/**
 * @param {object} o
 * @param {string} o.script  JS que reemplaza a sharedSource() (tiene que definir PM).
 * @param {string} [o.head]  HTML extra antes de </head>.
 * @param {string} [o.nombre]
 */
function render({ script, head = '', nombre = 'Pasamanos' }) {
  return R('src', 'Index.html')
    .replace(/<\?=\s*nombre\s*\?>/g, () => nombre)
    .replace(/<\?!=\s*include\('(\w+)'\)\s*\?>/g, (_, f) => R('src', f + '.html'))
    .replace(/<\?!=\s*sharedSource\(\)\s*\?>/, () => script)
    .replace('</head>', () => head + '</head>');
}

module.exports = { render, R };
