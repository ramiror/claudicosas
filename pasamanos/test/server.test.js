const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function boot() {
  const ctx = vm.createContext({ console: { log() {} } });
  for (const f of ['tools/gas-mock.js', 'src/Shared.gs', 'src/Code.gs']) vm.runInContext(read(f), ctx, { filename: f });
  const call = (fn, ...a) => JSON.parse(JSON.stringify(ctx[fn](...a)));
  ctx.setup();
  const codigo = call('config_').CODIGO;
  return { ctx, call, codigo };
}

test('flujo completo: registro, publicar, coincidir, contactar', () => {
  const { call, codigo } = boot();
  assert.match(codigo, /^[a-z]+\d{3}$/);
  assert.throws(() => call('apiEntrar', { codigo: 'mal', telefono: '1123456789', nombre: 'Ana' }), /código/);
  assert.throws(() => call('apiEntrar', { codigo, telefono: '123', nombre: 'Ana' }), /teléfono/);
  assert.throws(() => call('apiEntrar', { codigo, telefono: '1123456789' }), /primera vez/);

  const ana = call('apiEntrar', { codigo: codigo.toUpperCase() + ' ', telefono: '011 15 2345 6789', nombre: 'Ana Pérez' }).token;
  const beto = call('apiEntrar', { codigo, telefono: '11 9999 0000', nombre: 'Beto Gómez' }).token;

  call('apiPublicar', ana, [{ intent: 'ofrezco', tipo: 'libro', grado: '4º grado', materia: 'matematicas', detalle: '=HYPERLINK("x")' }]);
  const d = call('apiPublicar', beto, [{ intent: 'busco', tipo: 'libro', grado: '4º grado', materia: 'Matemática' }]);

  assert.equal(d.posts.length, 2);
  assert.ok(!JSON.stringify(d).includes('2345'), 'apiDatos no debe filtrar teléfonos');
  assert.ok(!JSON.stringify(d).includes('usuarioId'));
  const deAna = d.posts.find(p => !p.mine);
  assert.equal(deAna.autor, 'Ana P.');
  assert.equal(deAna.materia, 'Matemática');
  assert.equal(deAna.detalle, '=HYPERLINK("x")');

  const c = call('apiContacto', beto, deAna.id);
  assert.deepEqual(c, { nombre: 'Ana P.', telefono: '5491123456789' });
  assert.throws(() => call('apiContacto', ana, deAna.id), /tuya/);

  // re-entrar desde otro teléfono con el mismo número: token nuevo, el viejo muere
  const ana2 = call('apiEntrar', { codigo, telefono: '+54 9 11 2345-6789' }).token;
  assert.notEqual(ana2, ana);
  assert.throws(() => call('apiDatos', ana), /SESION/);
  assert.equal(call('apiDatos', ana2).me.nombre, 'Ana Pérez');

  assert.throws(() => call('apiCerrar', beto, deAna.id), /No encontré/);
  assert.equal(call('apiCerrar', ana2, deAna.id).posts.length, 1);
});

test('validación del lado del servidor', () => {
  const { call, codigo } = boot();
  const t = call('apiEntrar', { codigo, telefono: '1123456789', nombre: 'Ana P' }).token;
  assert.throws(() => call('apiPublicar', t, [{ intent: 'ofrezco', tipo: 'uniforme', prenda: 'buzo', talle: '4' }]), /frisa/);
  assert.throws(() => call('apiPublicar', t, [{ intent: 'x', tipo: 'libro', grado: '1º grado', materia: 'a' }]), /ofrecés/);
});

test('aprobación manual', () => {
  const { ctx, call, codigo } = boot();
  const cfg = ctx.sheet_('Config');
  const row = cfg.data.findIndex(r => r[0] === 'REQUIERE_APROBACION');
  cfg.data[row][1] = 'si'; ctx.CacheService.getScriptCache().remove('cfg');
  const t = call('apiEntrar', { codigo, telefono: '1123456789', nombre: 'Ana P' }).token;
  assert.equal(call('apiDatos', t).me.aprobado, false);
  assert.throws(() => call('apiPublicar', t, [{}]), /PENDIENTE/);
});

test('tope de contactos por día', () => {
  const { ctx, call, codigo } = boot();
  const a = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  const b = call('apiEntrar', { codigo, telefono: '1100000002', nombre: 'Beto G' }).token;
  const p = call('apiPublicar', a, [{ intent: 'ofrezco', tipo: 'otro', detalle: 'flauta dulce' }]).posts[0];
  ctx.CacheService.getScriptCache().put('cfg', JSON.stringify(Object.assign(call('config_'), { MAX_CONTACTOS_DIA: '2' })));
  call('apiContacto', b, p.id); call('apiContacto', b, p.id);
  assert.throws(() => call('apiContacto', b, p.id), /máximo/);
});
