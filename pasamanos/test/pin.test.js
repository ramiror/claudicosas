// PIN detrás del flag PIN_REQUERIDO (Config).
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
  const codigo = call('config_').CODIGO;
  const flag = v => {
    const cfg = ctx.sheet_('Config');
    cfg.data[cfg.data.findIndex(r => r[0] === 'PIN_REQUERIDO')][1] = v;
    ctx.CacheService.getScriptCache().remove('cfg');
  };
  const entrar = (tel, extra = {}) => call('apiEntrar', { codigo, telefono: tel, nombre: 'Ana Pérez', ...extra }).token;
  return { ctx, call, codigo, flag, entrar };
}

test('apagado (default): nadie ve nada de PIN', () => {
  const { call, entrar } = boot();
  assert.equal(call('config_').PIN_REQUERIDO, 'no');
  const t = entrar('1100000001');
  assert.equal(call('apiDatos', t).me.nombre, 'Ana Pérez');
  assert.ok(entrar('1100000001'), 'vuelve a entrar sin PIN');
});

test('prendido: el que ya tenía sesión tiene que crear PIN antes de seguir', () => {
  const { call, flag, entrar } = boot();
  const t = entrar('1100000001');
  flag('si');
  assert.throws(() => call('apiDatos', t), /PIN_CREAR.*Recargá/, 'mensaje legible para páginas viejas');
  assert.throws(() => call('apiPublicar', t, []), /PIN_CREAR/);
  assert.throws(() => call('apiCrearPin', t, '12a4'), /4 a 6 números/);
  assert.throws(() => call('apiCrearPin', t, '1111'), /fácil/);
  assert.throws(() => call('apiCrearPin', t, '1234'), /fácil/);
  call('apiCrearPin', t, '2580');
  assert.equal(call('apiDatos', t).me.nombre, 'Ana Pérez', 'la sesión sigue viva');
  assert.throws(() => call('apiCrearPin', t, '9137'), /Ya tenés un PIN/, 'no se pisa');
  call('apiSalir', t); // salir siempre se puede
});

test('prendido: entrar desde otro celu pide el PIN, con tope de intentos', () => {
  const { ctx, call, flag, entrar } = boot();
  flag('si');
  const t = entrar('1100000001');
  call('apiCrearPin', t, '2580');
  const tel = '11 0000 0001';
  assert.throws(() => entrar(tel), /PIN_FALTA/);
  assert.throws(() => entrar(tel, { pin: '0000' }), /incorrecto. Te quedan 4 intentos/);
  assert.equal(call('apiDatos', t).me.nombre, 'Ana Pérez', 'un intento fallido no mata la sesión buena');
  const t2 = entrar(tel, { pin: '2580' });
  assert.notEqual(t2, t);
  for (let i = 0; i < 5; i++) assert.throws(() => entrar(tel, { pin: '9999' }), /incorrecto|Demasiados/); // acertar reinicia el contador
  assert.throws(() => entrar(tel, { pin: '2580' }), /Demasiados intentos/, 'bloqueado aunque ahora acierte');
  ctx.CacheService.getScriptCache().remove('pinko:' + ctx.rows_('Usuarios')[0].id); // pasaron los 15 min
  assert.ok(entrar(tel, { pin: '2580' }));
});

test('el PIN se guarda hasheado; borrar la celda lo resetea; apagar el flag lo ignora', () => {
  const { ctx, call, flag, entrar } = boot();
  flag('si');
  const t = entrar('1100000001');
  call('apiCrearPin', t, '2580');
  const u = ctx.rows_('Usuarios')[0];
  assert.match(u.pin, /^h1:[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(ctx.sheet_('Usuarios').data).includes('2580'));
  assert.ok(!JSON.stringify(call('apiDatos', t)).includes(u.pin), 'el hash nunca sale');

  flag('no');
  assert.ok(entrar('1100000001'), 'apagado: entra sin PIN aunque tenga');
  flag('si');
  u.pin = ''; ctx.update_('Usuarios', u); // admin borra la celda
  const t3 = entrar('1100000001');
  assert.throws(() => call('apiDatos', t3), /PIN_CREAR/);
  call('apiCrearPin', t3, '7391');
  assert.ok(entrar('1100000001', { pin: '7391' }));
});

test('registro nuevo con el flag prendido: entra y le pide crear el PIN', () => {
  const { call, flag, entrar } = boot();
  flag('si');
  const t = entrar('1100000005');
  assert.throws(() => call('apiDatos', t), /PIN_CREAR/);
});

test('migración: instalación vieja recibe la clave PIN_REQUERIDO apagada', () => {
  const { ctx, call } = boot();
  const cfg = ctx.sheet_('Config');
  cfg.data.splice(cfg.data.findIndex(r => r[0] === 'PIN_REQUERIDO'), 1);
  ctx.CacheService.getScriptCache().remove('schema'); ctx.CacheService.getScriptCache().remove('cfg'); ctx.schemaOk_ = false;
  assert.equal(call('config_').PIN_REQUERIDO, 'no');
  assert.equal(cfg.data.filter(r => r[0] === 'PIN_REQUERIDO').length, 1);
});
