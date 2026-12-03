// node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/Shared.gs'), 'utf8') + '\nthis.PM = PM;', ctx);
const PM = new Proxy(ctx.PM, { get: (o, k) => typeof o[k] === "function" ? (...a) => JSON.parse(JSON.stringify(o[k](...a)) ?? "null") : o[k] });
// Las ofertas exigen precio; donde el test no es sobre eso, se completa uno.
const V = it => PM.validate(it.intent === 'ofrezco' && !it.precio ? { ...it, precio: '1000' } : it);
const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));

test('libro simple', () => {
  const [i] = PM.parse('Tengo el libro de matemáticas de 4º grado disponible');
  assert.deepEqual(pick(i, ['intent', 'tipo', 'materia', 'grado']),
    { intent: 'ofrezco', tipo: 'libro', materia: 'Matemática', grado: '4º grado' });
  assert.ok(V(i).ok);
});

test('variantes de grado', () => {
  const g = t => PM.parse('busco libro de lengua ' + t)[0].grado;
  assert.equal(g('de 6º grado'), '6º grado');
  assert.equal(g('6to'), '6º grado');
  assert.equal(g('de sexto grado'), '6º grado');
  assert.equal(g('de 6'), '6º grado');
  assert.equal(g('2do año'), '2º año');
  assert.equal(g('sala de 5'), 'Sala de 5');
});

test('uniforme con frisa', () => {
  const [i] = PM.parse('tengo un pantalón de gimnasia talle 2 con frisa');
  assert.deepEqual(pick(i, ['tipo', 'prenda', 'talle', 'frisa']),
    { tipo: 'uniforme', prenda: 'Pantalón de gimnasia', talle: '2', frisa: 'si' });
  assert.ok(V(i).ok);
});

test('buzo sin frisa con manchita, detalle conservado', () => {
  const [i] = PM.parse('tengo un buzo talle 4 sin frisa con una manchita');
  assert.equal(i.prenda, 'Buzo'); assert.equal(i.talle, '4'); assert.equal(i.frisa, 'no');
  assert.match(i.detalle, /manchita/);
});

test('faltan datos -> errores', () => {
  const [i] = PM.parse('tengo un buzo talle 6');
  const v = V(i);
  assert.equal(v.ok, false);
  assert.deepEqual(v.errors, ['Falta la tela (con frisa, sin frisa, polar…)']);
  const [l] = PM.parse('busco el libro de inglés');
  assert.deepEqual(V(l).errors, ['Falta el grado']);
});

test('varios ítems en un mensaje, hereda intención', () => {
  const items = PM.parse('Hola! Tengo:\n- libro de mate de 4to\n- libro de lengua de 6º grado\nBusco buzo talle 8 con o sin frisa');
  assert.equal(items.length, 3);
  assert.deepEqual(items.map(i => i.intent), ['ofrezco', 'ofrezco', 'busco']);
  assert.equal(items[2].frisa, 'indistinto');
  assert.ok(items.every(i => V(i).ok));
});

test('tengo X busco Y en una línea', () => {
  const items = PM.parse('tengo chomba talle 10, busco chomba talle 12');
  assert.deepEqual(items.map(i => [i.intent, i.talle]), [['ofrezco', '10'], ['busco', '12']]);
});

test('materias aprendidas de la comunidad', () => {
  const [i] = PM.parse('tengo el libro de Robótica de 5to', { materias: ['Robótica'] });
  assert.equal(i.materia, 'Robótica');
});

test('otro', () => {
  const [i] = PM.parse('regalo flauta dulce yamaha');
  assert.equal(i.tipo, 'otro');
  const v = V(i);
  assert.ok(v.ok); assert.equal(v.warnings.length, 1);
});

test('compatibles', () => {
  const C = (t, o) => PM.clean(PM.parse(t, o)[0]);
  assert.ok(PM.compatibles(C('tengo libro de matematicas de 4 grado'), C('busco el de mate de cuarto grado')));
  assert.ok(!PM.compatibles(C('tengo libro de mate de 4 grado'), C('busco libro de mate de 5 grado')));
  assert.ok(!PM.compatibles(C('tengo libro de mate de 4 grado'), C('tengo libro de mate de 4 grado')));
  assert.ok(PM.compatibles(C('tengo buzo talle 4 sin frisa'), C('busco buzo t 4 con o sin frisa')));
  assert.ok(!PM.compatibles(C('tengo buzo talle 4 sin frisa'), C('busco buzo talle 4 con frisa')));
  assert.ok(PM.compatibles(C('regalo flauta dulce yamaha'), C('busco una flauta dulce')));
});

test('toWa', () => {
  assert.equal(PM.toWa('11 2345 6789'), '5491123456789');
  assert.equal(PM.toWa('011 15 2345 6789'), '5491123456789');
  assert.equal(PM.toWa('+54 9 11 2345-6789'), '5491123456789');
  assert.equal(PM.toWa('0221 15 456 7890'), '5492214567890');
  assert.equal(PM.toWa('+598 99 123 456'), '59899123456');
  assert.equal(PM.toWa('1234'), '');
});

test('clean canoniza', () => {
  const c = PM.clean({ intent: 'ofrezco', tipo: 'libro', grado: '4º grado', materia: 'matematicas', detalle: ' x ' });
  assert.equal(c.materia, 'Matemática'); assert.equal(c.detalle, 'x');
});

test('detalle = solo lo que sobra', () => {
  const d = t => PM.parse(t)[0].detalle;
  assert.equal(d('Tengo el libro de matemáticas de 4º grado disponible'), '');
  assert.equal(d('tengo un buzo talle 4 sin frisa con una manchita'), 'Con una manchita');
  assert.equal(d('pantalón de gimnasia talle 2 con frisa, impecable'), 'Impecable');
  const [i] = PM.parse('tengo libro de lengua de 6to "Prácticas del lenguaje 6" forrado');
  assert.equal(i.materia, 'Lengua'); assert.equal(i.titulo, 'Prácticas del lenguaje 6'); assert.equal(i.detalle, 'Forrado');
  assert.equal(PM.parse('busco "Biciencias 5" de 5to grado')[0].materia, 'Biciencias');
  assert.equal(d('regalo flauta dulce yamaha'), 'Flauta dulce yamaha');
});

test('ISBN: validación y normalización', () => {
  assert.equal(PM.normIsbn('978-950-07-3542-8'), '');            // dígito verificador mal
  assert.equal(PM.normIsbn('978-84-376-0494-7'), '9788437604947'); // Cien años de soledad
  assert.equal(PM.normIsbn('84-376-0494-X'), '9788437604947');     // ISBN-10 -> 13
  assert.equal(PM.normIsbn('0-306-40615-2'), '9780306406157');
  assert.equal(PM.normIsbn('1123456789'), '');
  assert.equal(PM.fmtIsbn('9788437604947'), '978-8437604947');
});

test('ISBN en texto libre', () => {
  const [a] = PM.parse('tengo 978-84-376-0494-7 de 4to, mate');
  assert.equal(a.tipo, 'libro'); assert.equal(a.isbn, '9788437604947');
  assert.equal(a.grado, '4º grado'); assert.equal(a.materia, 'Matemática');
  const [b] = PM.parse('busco libro ISBN 84-376-0494-X');
  assert.equal(b.isbn, '9788437604947');
  // un teléfono de 10 dígitos sin "ISBN" no es ISBN
  assert.equal(PM.parse('tengo libro de mate 4to grado, llamame 0306406152')[0].isbn, '');
});

test('ISBN completa desde el catálogo de la comunidad', () => {
  const catalogo = { '9788437604947': { titulo: 'Biciencias 4', materia: 'Ciencias Naturales', grado: '4º grado' } };
  const [i] = PM.parse('tengo 9788437604947 muy bien cuidado', { catalogo });
  assert.equal(i.titulo, 'Biciencias 4'); assert.equal(i.materia, 'Ciencias Naturales');
  assert.ok(V(i).ok);
  assert.equal(i.detalle, 'Muy bien cuidado');
});

test('matching por ISBN', () => {
  const base = { tipo: 'libro', grado: '4º grado', materia: 'Matemática' };
  const o = { ...base, intent: 'ofrezco', isbn: '9788437604947' };
  assert.ok(PM.compatibles(o, { ...base, intent: 'busco', isbn: '9788437604947' }));
  assert.ok(!PM.compatibles(o, { ...base, intent: 'busco', isbn: '9780306406157' }), 'otra editorial');
  assert.ok(PM.compatibles(o, { ...base, intent: 'busco', isbn: '' }), 'sin ISBN cae a grado+materia');
});

test('talles pegados: t4, t10, T.2, talla', () => {
  const t = s => PM.parse('tengo buzo ' + s + ' sin frisa')[0];
  assert.equal(t('t4').talle, '4');
  assert.equal(t('t10').talle, '10');
  assert.equal(t('T.2').talle, '2');
  assert.equal(t('talla M').talle, 'M');
  assert.equal(t('t10').detalle, '');
});

test('telas: polar, plush, liviano', () => {
  const f = s => PM.parse(s)[0];
  assert.equal(f('tengo buzo polar t6').frisa, 'polar');
  assert.equal(f('tengo campera de plush talle 8').frisa, 'plush');
  assert.equal(f('busco short de verano t4').frisa, 'liviano');
  assert.equal(f('tengo short liviano t4').frisa, 'liviano');
  assert.equal(PM.resumen(PM.clean(f('tengo buzo polar t6'))), 'Buzo · talle 6 · polar');
  assert.ok(V(f('tengo buzo polar t6')).ok);
  assert.deepEqual(V(f('tengo buzo t6')).errors, ['Falta la tela (con frisa, sin frisa, polar…)']);
  const C = s => PM.clean(f(s));
  assert.ok(!PM.compatibles(C('tengo buzo polar t6'), C('busco buzo con frisa t6')));
  assert.ok(PM.compatibles(C('tengo buzo polar t6'), C('busco buzo t6 cualquier tela')));
});

test('houses', () => {
  const [i] = PM.parse('tengo remera de Kerry t10, impecable');
  assert.equal(i.house, 'Kerry'); assert.equal(i.prenda, 'Remera'); assert.equal(i.talle, '10');
  assert.equal(i.detalle, 'Impecable');
  assert.equal(PM.resumen(PM.clean(i)), 'Remera · talle 10 · Kerry');
  assert.equal(PM.parse('busco medias house donegal talle 8')[0].house, 'Donegal');
  const C = s => PM.clean(PM.parse(s)[0]);
  assert.ok(PM.compatibles(C('tengo remera kerry t10'), C('busco remera kerry t10')));
  assert.ok(!PM.compatibles(C('tengo remera kerry t10'), C('busco remera longford t10')));
  assert.ok(PM.compatibles(C('tengo remera t10'), C('busco remera longford t10')), 'sin house no descarta');
  assert.equal(PM.clean({ intent: 'busco', tipo: 'uniforme', prenda: 'Remera', talle: '4', house: 'Hogwarts' }).house, '');
});

test('libro solo con título (sin materia)', () => {
  const [i] = PM.parse('tengo libro Huellas 5 de 5to grado, forrado');
  assert.equal(i.titulo, 'Huellas 5'); assert.equal(i.materia, ''); assert.equal(i.detalle, 'Forrado');
  assert.ok(V(i).ok);
  assert.equal(PM.resumen(PM.clean(i)), 'Libro "Huellas 5" · 5º grado');
  assert.deepEqual(V({ intent: 'busco', tipo: 'libro', grado: '5º grado' }).errors, ['Falta el título']);
  const C = s => PM.clean(PM.parse(s)[0]);
  assert.ok(PM.compatibles(C('tengo libro "Huellas 5" de 5to'), C('busco libro huellas de 5to grado')));
  assert.ok(!PM.compatibles(C('tengo libro "Huellas 5" de 5to'), C('busco libro "Mundo Mágico" de 5to')));
  assert.ok(!PM.compatibles(C('tengo libro "Huellas 5" de 5to'), C('busco libro "Huellas 6" de 6to')), 'otro grado');
  // título con materia adentro matchea con quien puso solo la materia
  assert.ok(PM.compatibles(C('tengo libro "Matemática en acción" de 4to'), C('busco libro de mate de 4to')));
});

test('materia oculta: hace de título y se deduce para coincidir', () => {
  const [i] = PM.parse('busco libro de mate de 4to');
  assert.equal(i.titulo, 'Matemática');
  assert.equal(PM.resumen(PM.clean(i)), 'Libro "Matemática" · 4º grado');
  // la materia se guarda deducida del título, aunque nadie la escriba
  assert.equal(PM.clean({ intent: 'ofrezco', tipo: 'libro', grado: '4º grado', titulo: 'Matemática en acción 4' }).materia, 'Matemática');
  const C = s => PM.clean(PM.parse(s)[0]);
  assert.ok(PM.compatibles(C('tengo libro "Matemática en acción 4" de 4to'), C('busco libro de mate de 4to')));
  assert.ok(PM.compatibles(C('tengo "Prácticas del lenguaje 6" de 6to'), C('busco libro de lengua de 6to')), 'sinónimos de materia');
  assert.ok(!PM.compatibles(C('tengo libro Huellas 5 de 5to'), C('busco libro de mate de 5to')));
  // publicaciones viejas con solo materia siguen mostrándose bien
  assert.equal(PM.resumen({ tipo: 'libro', materia: 'Inglés', titulo: '', grado: '1º año' }), 'Libro "Inglés" · 1º año');
});

test('precio en texto libre (solo ofertas)', () => {
  const P = s => PM.parse(s)[0];
  assert.equal(P('tengo buzo talle 4 sin frisa a $5.000').precio, '5000');
  assert.equal(P('tengo buzo talle 4 sin frisa, 5 lucas').precio, '5000');
  assert.equal(P('tengo buzo t4 sin frisa 7k').precio, '7000');
  assert.equal(P('tengo libro de mate de 4to 3500 pesos').precio, '3500');
  assert.equal(P('tengo libro de mate de 4to, $ 12.500, forrado').detalle, 'Forrado');
  assert.equal(P('regalo flauta dulce yamaha').precio, '0');
  assert.equal(P('tengo buzo t4 sin frisa, gratis').precio, '0');
  assert.equal(P('tengo buzo t4 sin frisa, gratis').detalle, '');
  assert.equal(P('busco buzo t4 con frisa $5000').precio, '', 'en búsquedas no hay precio');
  // que no se coma talles ni grados
  const b = P('tengo pantalón de gimnasia talle 2 con frisa');
  assert.equal(b.precio, ''); assert.equal(b.talle, '2');
  assert.equal(P('tengo libro de mate de 4to').grado, '4º grado');
});

test('precio en el formulario', () => {
  assert.equal(PM.parsePrecio('5000'), '5000');
  assert.equal(PM.parsePrecio('$5.000'), '5000');
  assert.equal(PM.parsePrecio('5 lucas'), '5000');
  assert.equal(PM.parsePrecio('Gratis'), '0');
  assert.equal(PM.parsePrecio('0'), '0');
  assert.equal(PM.parsePrecio(''), '');
  assert.equal(PM.parsePrecio('barato'), null);
  assert.equal(PM.fmtPrecio('12500'), '$ 12.500');
  assert.equal(PM.fmtPrecio('0'), 'Gratis');
  const it = { intent: 'ofrezco', tipo: 'otro', detalle: 'flauta dulce', precio: 'barato' };
  assert.match(V(it).errors[0], /precio/);
  assert.equal(PM.clean({ ...it, precio: '$ 3.000' }).precio, '3000');
  assert.equal(PM.clean({ ...it, intent: 'busco', precio: '3000' }).precio, '');
});

test('precio obligatorio en ofertas, no en búsquedas', () => {
  const base = { tipo: 'otro', detalle: 'flauta dulce' };
  assert.deepEqual(PM.validate({ ...base, intent: 'ofrezco' }).errors, ['Falta el precio (o poné "gratis")']);
  assert.ok(PM.validate({ ...base, intent: 'ofrezco', precio: 'gratis' }).ok);
  assert.ok(PM.validate({ ...base, intent: 'busco' }).ok);
});
