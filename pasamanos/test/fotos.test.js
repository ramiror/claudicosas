// Hasta 3 fotos por ítem, guardadas en la columna `foto` separadas por coma.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function boot() {
  const ctx = vm.createContext({ console: { log() {} }, atob, btoa });
  for (const f of ['tools/gas-mock.js', 'src/Shared.gs', 'src/Code.gs']) vm.runInContext(read(f), ctx, { filename: f });
  const call = (fn, ...a) => JSON.parse(JSON.stringify(ctx[fn](...a)));
  ctx.setup();
  return { ctx, call, codigo: call('config_').CODIGO };
}
const jpg = n => 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, ...Array(n).fill(7)]).toString('base64');

test('PM.fotos: hasta 3, sin repetidas ni basura, compatible con una sola', () => {
  const { ctx } = boot();
  const f = v => JSON.parse(JSON.stringify(ctx.PM.fotos(v)));
  assert.deepEqual(f('aaaaaaaaaaaa'), ['aaaaaaaaaaaa']);
  assert.deepEqual(f('aaaaaaaaaaaa,x,aaaaaaaaaaaa, bbbbbbbbbbbb,cccccccccccc,dddddddddddd'), ['aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'cccccccccccc']);
  assert.deepEqual(f(''), []);
  assert.equal(ctx.PM.clean({ intent: 'busco', tipo: 'otro', detalle: 'x', foto: 'eeeeeeeeeeee,=HYPERLINK()' }).foto, 'eeeeeeeeeeee');
});

test('tres fotos: publicar, editar y no colgarse de las ajenas', () => {
  const { call, codigo } = boot();
  const a = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  const b = call('apiEntrar', { codigo, telefono: '1100000002', nombre: 'Beto G' }).token;
  const [f1, f2, f3, f4] = [1, 2, 3, 4].map(n => call('apiSubirFoto', a, { full: jpg(100 * n), thumb: jpg(n) }).id);
  const ajena = call('apiSubirFoto', b, { full: jpg(50), thumb: jpg(5) }).id;

  const p = call('apiPublicar', a, [{ intent: 'ofrezco', precio: '1000', tipo: 'otro', detalle: 'flauta', foto: [f1, ajena, f2, f3, f4].join(',') }]).posts[0];
  assert.equal(p.foto, [f1, f2].join(','), 'saca la ajena y después corta en 3 (la ajena ocupaba un lugar)');

  const e = call('apiEditar', a, p.id, { ...p, foto: [f3, f1, f2].join(',') }).posts[0];
  assert.equal(e.foto, [f3, f1, f2].join(','), 'el orden lo elige quien publica');
  assert.equal(call('apiEditar', a, p.id, { ...e, foto: f2 }).posts[0].foto, f2);

  const got = call('apiFotos', b, [f1, f2, f3], 'thumb');
  assert.deepEqual(Object.keys(got).sort(), [f1, f2, f3].sort());
});
