// Edición de publicaciones, cierre de sesión en el servidor y errores de teléfono.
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

test('teléfono: mensajes claros', () => {
  const { ctx } = boot();
  assert.equal(ctx.PM.toWa('15 2345 6789'), '', 'el 15 no es código de área');
  assert.match(ctx.PM.telError('15 2345 6789'), /código de área.*sin el 15/);
  assert.match(ctx.PM.telError('2345 6789'), /Falta el código de área/);
  assert.equal(ctx.PM.telError('11 2345 6789'), '');
  assert.equal(ctx.PM.toWa('011 15 2345 6789'), '5491123456789', 'con área y 15 sigue andando');
});

test('editar: solo lo propio, valida y conserva la fecha', () => {
  const { call, codigo } = boot();
  const a = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  const b = call('apiEntrar', { codigo, telefono: '1100000002', nombre: 'Beto G' }).token;
  const p = call('apiPublicar', a, [{ intent: 'ofrezco', precio: '1000', tipo: 'uniforme', prenda: 'Buzo', talle: '4', frisa: 'no' }]).posts[0];

  const d = call('apiEditar', a, p.id, { ...p, talle: '6', frisa: 'polar', detalle: 'le cosí el botón' });
  const e = d.posts.find(x => x.id === p.id);
  assert.deepEqual([e.talle, e.frisa, e.detalle, e.creado], ['6', 'polar', 'le cosí el botón', p.creado]);
  assert.equal(d.posts.length, 1, 'no duplica');

  assert.throws(() => call('apiEditar', b, p.id, { ...p }), /No encontré/);
  assert.throws(() => call('apiEditar', a, p.id, { ...p, frisa: '' }), /tela/);

  // agregar foto después de publicada
  const jpg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 1, 2, 3]).toString('base64');
  const { id } = call('apiSubirFoto', a, { full: jpg, thumb: jpg });
  assert.equal(call('apiEditar', a, p.id, { ...e, foto: id }).posts[0].foto, id);

  call('apiCerrar', a, p.id);
  assert.throws(() => call('apiEditar', a, p.id, { ...e }), /No encontré/, 'cerrada no se edita');
});

test('salir invalida la sesión en el servidor', () => {
  const { call, codigo } = boot();
  const t = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  assert.ok(call('apiDatos', t).me);
  call('apiSalir', t);
  assert.throws(() => call('apiDatos', t), /SESION/);
  const t2 = call('apiEntrar', { codigo, telefono: '11 0000 0001' }).token;
  assert.equal(call('apiDatos', t2).me.nombre, 'Ana P');
});

test('precio: se guarda, se edita y "gratis" sobrevive a la planilla', () => {
  const { call, codigo } = boot();
  const a = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  const p = call('apiPublicar', a, [{ intent: 'ofrezco', tipo: 'otro', detalle: 'flauta dulce', precio: '$5.000' }]).posts[0];
  assert.equal(p.precio, '5000');
  assert.equal(call('apiEditar', a, p.id, { ...p, precio: 'gratis' }).posts[0].precio, '0');
  assert.throws(() => call('apiEditar', a, p.id, { ...p, precio: '' }), /Falta el precio/);
});
