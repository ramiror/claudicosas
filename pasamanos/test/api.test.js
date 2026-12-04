// doPost: la API JSON que usa el frontend de GitHub Pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function boot() {
  const ctx = vm.createContext({ console: { log() {} }, atob, btoa });
  for (const f of ['tools/gas-mock.js', 'src/Shared.gs', 'src/Code.gs']) vm.runInContext(read(f), ctx, { filename: f });
  ctx.setup();
  const post = body => {
    const out = ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
    assert.equal(out.getMimeType(), 'application/json');
    return JSON.parse(out.getContent());
  };
  return { ctx, post, codigo: JSON.parse(JSON.stringify(ctx.config_())).CODIGO };
}

test('doPost: llama a la API y devuelve {ok}', () => {
  const { post, codigo } = boot();
  const { ok } = post({ fn: 'apiEntrar', args: [{ codigo, telefono: '1100000001', nombre: 'Ana P' }] });
  assert.match(ok.token, /^[a-f0-9-]{20,}/i);
  const d = post({ fn: 'apiDatos', args: [ok.token] });
  assert.equal(d.ok.me.nombre, 'Ana P');
  assert.equal(post({ fn: 'apiSalir', args: [ok.token] }).error, undefined);
});

test('doPost: errores adentro de {error}, nunca una excepción', () => {
  const { post, codigo } = boot();
  assert.match(post({ fn: 'apiEntrar', args: [{ codigo: 'mal', telefono: '1100000001', nombre: 'Ana' }] }).error, /código/);
  assert.match(post({ fn: 'apiDatos', args: ['x'.repeat(40)] }).error, /SESION/);
  assert.match(post('no es json').error, /./);
  assert.match(post({}).error, /desconocida/);
});

test('doPost: solo la lista blanca (nada de setup, config_ ni funciones internas)', () => {
  const { post } = boot();
  for (const fn of ['setup', 'config_', 'rows_', 'doGet', 'doPost', 'include', 'sharedSource', 'constructor', '__proto__', 'toString', 'hasOwnProperty'])
    assert.match(post({ fn, args: [] }).error, /desconocida/, fn);
});
