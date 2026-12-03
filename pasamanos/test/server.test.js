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
  return { ctx, call, codigo };
}

test('flujo completo: registro, publicar, coincidir, contactar', () => {
  const { call, codigo } = boot();
  assert.match(codigo, /^[a-z]+\d{3}$/);
  assert.throws(() => call('apiEntrar', { codigo: 'mal', telefono: '1123456789', nombre: 'Ana' }), /código/);
  assert.throws(() => call('apiEntrar', { codigo, telefono: '123', nombre: 'Ana' }), /código de área/);
  assert.throws(() => call('apiEntrar', { codigo, telefono: '1123456789' }), /primera vez/);

  const ana = call('apiEntrar', { codigo: codigo.toUpperCase() + ' ', telefono: '011 15 2345 6789', nombre: 'Ana Pérez' }).token;
  const beto = call('apiEntrar', { codigo, telefono: '11 9999 0000', nombre: 'Beto Gómez' }).token;

  call('apiPublicar', ana, [{ intent: 'ofrezco', precio: '1000', tipo: 'libro', grado: '4º grado', materia: 'matematicas', detalle: '=HYPERLINK("x")' }]);
  const d = call('apiPublicar', beto, [{ intent: 'busco', tipo: 'libro', grado: '4º grado', materia: 'Matemática' }]);

  assert.equal(d.posts.length, 2);
  assert.ok(!JSON.stringify(d).includes('2345'), 'apiDatos no debe filtrar teléfonos');
  assert.ok(!Object.keys(d.posts[0]).includes('usuarioId'));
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
  assert.throws(() => call('apiPublicar', t, [{ intent: 'ofrezco', precio: '1000', tipo: 'uniforme', prenda: 'buzo', talle: '4' }]), /frisa/);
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
  const p = call('apiPublicar', a, [{ intent: 'ofrezco', precio: '1000', tipo: 'otro', detalle: 'flauta dulce' }]).posts[0];
  ctx.CacheService.getScriptCache().put('cfg', JSON.stringify(Object.assign(call('config_'), { MAX_CONTACTOS_DIA: '2' })));
  call('apiContacto', b, p.id); call('apiContacto', b, p.id);
  assert.throws(() => call('apiContacto', b, p.id), /máximo/);
});

test('catálogo por ISBN: aprende de la comunidad y consulta Google Books', () => {
  const { ctx, call, codigo } = boot();
  const a = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  const b = call('apiEntrar', { codigo, telefono: '1100000002', nombre: 'Beto G' }).token;
  const isbn = '9788437604947';

  let urls = [];
  ctx.__mock.books_api = url => { urls.push(url); return { items: [{ volumeInfo: { title: 'Cien años de soledad', publisher: 'Cátedra' } }] }; };
  const g = call('apiIsbn', a, '84-376-0494-X');
  assert.deepEqual(g, { isbn, titulo: 'Cien años de soledad (Cátedra)', materia: '', grado: '', fuente: 'google' });
  call('apiIsbn', a, isbn);
  assert.equal(urls.length, 1, 'cachea la respuesta de Google');
  assert.throws(() => call('apiIsbn', a, '123'), /ISBN/);

  call('apiPublicar', a, [{ intent: 'ofrezco', precio: '1000', tipo: 'libro', isbn: '978-84-376-0494-7', titulo: 'Cien años', materia: 'Lengua', grado: '7º grado' }]);
  const d = call('apiDatos', b);
  assert.deepEqual(d.catalogo[isbn], { titulo: 'Cien años', materia: 'Lengua', grado: '7º grado' });
  assert.equal(d.posts[0].isbn, isbn);
  // ahora lo conoce la comunidad: no va a Google
  assert.equal(call('apiIsbn', b, isbn).fuente, 'comunidad');
  assert.equal(urls.length, 1);
  // el segundo no pisa lo que enseñó el primero
  call('apiPublicar', b, [{ intent: 'busco', tipo: 'libro', isbn, titulo: 'Otro título', materia: 'Lengua', grado: '7º grado' }]);
  assert.equal(call('apiDatos', b).catalogo[isbn].titulo, 'Cien años');
  assert.equal(ctx.sheet_('Libros').data.length, 2);
});

test('migración: planilla vieja sin Libros ni columna isbn', () => {
  const { ctx, call, codigo } = boot();
  const ss = ctx.ss_();
  ss.deleteSheet(ss.getSheetByName('Libros'));
  ss.getSheetByName('Publicaciones').data[0].pop(); // sin 'isbn'
  ctx.CacheService.getScriptCache().remove('schema'); ctx.schemaOk_ = false;
  const t = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  call('apiPublicar', t, [{ intent: 'ofrezco', precio: '1000', tipo: 'libro', isbn: '9780306406157', materia: 'Inglés', grado: '1º año' }]);
  assert.equal(call('apiDatos', t).posts[0].isbn, '9780306406157');
});

test('ocultar y volver a mostrar (publicación y persona)', () => {
  const { call, codigo } = boot();
  const a = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana Pérez' }).token;
  const b = call('apiEntrar', { codigo, telefono: '1100000002', nombre: 'Beto G' }).token;
  const posts = call('apiPublicar', a, [{ intent: 'ofrezco', precio: '1000', tipo: 'otro', detalle: 'flauta dulce' }, { intent: 'ofrezco', precio: '1000', tipo: 'otro', detalle: 'guitarra criolla' }]).posts;
  const [p1] = posts;
  call('apiOcultar', b, 'post', p1.id);
  call('apiOcultar', b, 'post', p1.id); // idempotente
  let d = call('apiDatos', b);
  assert.deepEqual(d.ocultos.posts, [p1.id]);
  assert.equal(d.posts.length, 2, 'el servidor manda todo; filtra el cliente');
  call('apiOcultar', b, 'persona', p1.autorId);
  d = call('apiDatos', b);
  assert.deepEqual(d.ocultos.personas, [{ id: p1.autorId, autor: 'Ana P.' }]);
  assert.deepEqual(call('apiDatos', a).ocultos, { posts: [], personas: [] }, 'cada uno ve lo suyo');
  call('apiMostrar', b, 'post', p1.id);
  call('apiMostrar', b, 'persona', p1.autorId);
  assert.deepEqual(call('apiDatos', b).ocultos, { posts: [], personas: [] });
  assert.throws(() => call('apiOcultar', b, 'cualquiera', 'x'), /Tipo/);
});

test('fotos: subir, asociar al publicar y servir solo logueado', () => {
  const { ctx, call, codigo } = boot();
  const a = call('apiEntrar', { codigo, telefono: '1100000001', nombre: 'Ana P' }).token;
  const b = call('apiEntrar', { codigo, telefono: '1100000002', nombre: 'Beto G' }).token;
  const jpg = n => 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, ...Array(n).fill(7)]).toString('base64');
  const { id } = call('apiSubirFoto', a, { full: jpg(5000), thumb: jpg(500) });
  assert.match(id, /^[a-f0-9]{12}$/);
  assert.throws(() => call('apiSubirFoto', a, { full: 'data:image/png;base64,AAAA', thumb: jpg(10) }), /formato/);
  assert.throws(() => call('apiSubirFoto', a, { full: 'data:image/jpeg;base64,' + Buffer.from('<svg>').toString('base64'), thumb: jpg(10) }), /JPEG/);
  assert.throws(() => call('apiSubirFoto', a, { full: jpg(700 * 1024), thumb: jpg(10) }), /pesada/);

  // Beto no puede colgarse de la foto de Ana
  const pb = call('apiPublicar', b, [{ intent: 'ofrezco', precio: '1000', tipo: 'otro', detalle: 'flauta dulce', foto: id }]).posts[0];
  assert.equal(pb.foto, '');
  const pa = call('apiPublicar', a, [{ intent: 'ofrezco', precio: '1000', tipo: 'otro', detalle: 'guitarra criolla', foto: id }]).posts.find(p => p.mine);
  assert.equal(pa.foto, id);

  const f = call('apiFotos', b, [id, 'nope'], 'thumb');
  assert.deepEqual(Object.keys(f), [id]);
  assert.equal(f[id], jpg(500));
  assert.equal(call('apiFotos', b, [id], 'full')[id], jpg(5000));
  assert.throws(() => call('apiFotos', 'x'.repeat(40), [id]), /SESION/);
  assert.equal(Object.keys(ctx.__mock.drive).length, 2);
});
