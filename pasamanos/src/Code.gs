/**
 * Pasamanos — backend Apps Script. Base de datos: una Google Sheet.
 *
 * Primera vez: ejecutar setup() desde el editor. Crea la planilla, las
 * pestañas y la config con un código de comunidad al azar.
 */

var COLS = {
  Config: ['clave', 'valor', 'nota'],
  // pin: hash (nunca el PIN). Para resetear un PIN olvidado, borrá la celda.
  Usuarios: ['id', 'token', 'nombre', 'telefono', 'aprobado', 'creado', 'ultimoAcceso', 'pin'],
  Publicaciones: ['id', 'usuarioId', 'intent', 'tipo', 'grado', 'materia', 'titulo', 'prenda', 'talle', 'frisa',
    'detalle', 'texto', 'estado', 'creado', 'actualizado', 'isbn', 'house', 'foto', 'precio'],
  Contactos: ['fecha', 'usuarioId', 'publicacionId', 'duenoId'],
  // Catálogo que arma la comunidad: el primero que publica un ISBN lo "enseña". Editable a mano.
  Libros: ['isbn', 'titulo', 'materia', 'grado', 'fuente', 'creado', 'actualizado'],
  // Lo que cada persona escondió de su vista: una publicación ('post') o todo lo de alguien ('persona').
  Ocultos: ['usuarioId', 'tipo', 'ref', 'fecha'],
  // Fotos en el Drive del dueño de la app, PRIVADAS: solo las sirve apiFotos a gente logueada.
  Fotos: ['id', 'usuarioId', 'full', 'thumb', 'creado']
};

var DEFAULTS = [
  ['NOMBRE', 'Pasamanos', 'Nombre que ve la gente arriba de todo'],
  ['CODIGO', '', 'Código de la comunidad. Cambialo cuando quieras (los ya registrados siguen adentro)'],
  ['REQUIERE_APROBACION', 'no', 'si = cada registro nuevo espera que pongas "si" en Usuarios.aprobado'],
  ['MAX_CONTACTOS_DIA', '40', 'Cuántos teléfonos puede pedir una persona por día'],
  ['MAX_FOTOS_DIA', '60', 'Cuántas fotos puede subir una persona por día'],
  ['DIAS_VENCIMIENTO', '200', 'Las publicaciones más viejas que esto se ocultan solas'],
  ['PIN_REQUERIDO', 'no', 'si = cada persona necesita un PIN para entrar desde otro celu. Al prenderlo, a quien no tenga se le pide crearlo. PIN olvidado: borrá la celda pin en Usuarios']
];

// ---------------------------------------------------------------- web

function doGet() {
  var t = HtmlService.createTemplateFromFile('Index');
  t.nombre = config_().NOMBRE || 'Pasamanos';
  return t.evaluate()
    .setTitle(t.nombre)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * API JSON para el frontend de GitHub Pages (sin iframe de Google: cámara en vivo, sin cartel).
 * Body (text/plain, para evitar el preflight CORS que Apps Script no contesta): {"fn":"apiDatos","args":[token]}
 * Respuesta: {"ok": resultado} o {"error": "mensaje"}. Siempre HTTP 200; el error va adentro.
 */
function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var api = API_();
    // hasOwnProperty: que 'constructor', '__proto__' y compañía no lleguen por el prototipo.
    if (typeof req.fn !== 'string' || !Object.prototype.hasOwnProperty.call(api, req.fn)) throw new Error('Función desconocida.');
    var fn = api[req.fn];
    out = { ok: fn.apply(null, Array.isArray(req.args) ? req.args : []) };
  } catch (err) {
    out = { error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Lista blanca: solo estas funciones se pueden llamar desde afuera.
function API_() {
  return {
    apiEntrar: apiEntrar, apiDatos: apiDatos, apiPublicar: apiPublicar, apiEditar: apiEditar,
    apiSalir: apiSalir, apiCrearPin: apiCrearPin, apiCerrar: apiCerrar, apiContacto: apiContacto, apiIsbn: apiIsbn,
    apiOcultar: apiOcultar, apiMostrar: apiMostrar, apiSubirFoto: apiSubirFoto, apiFotos: apiFotos
  };
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** Shared.gs tal cual, para el navegador. Una sola fuente de verdad. */
function sharedSource() {
  return 'var PM = (' + PM_factory.toString() + ')();';
}

// ---------------------------------------------------------------- setup

function setup() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SPREADSHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('Pasamanos - datos');
  props.setProperty('SPREADSHEET_ID', ss.getId());

  // Todo texto ('@'): "2" no es 2, "4º" no es fecha, el ISBN no se vuelve 9,78E+12.
  CacheService.getScriptCache().remove('schema');
  ensureSchema_();
  var hoja1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (hoja1 && ss.getSheets().length > 1) ss.deleteSheet(hoja1);

  var cfg = ss.getSheetByName('Config');
  var have = cfg.getDataRange().getValues().map(function (r) { return r[0]; });
  DEFAULTS.forEach(function (d) {
    if (have.indexOf(d[0]) < 0) {
      var row = d.slice();
      if (row[0] === 'CODIGO') row[1] = randomCode_();
      cfg.appendRow(row);
    }
  });
  CacheService.getScriptCache().remove('cfg');
  Logger.log('Planilla: ' + ss.getUrl());
  Logger.log('Código de la comunidad: ' + config_().CODIGO);
}

function randomCode_() {
  var w = ['girasol', 'pizarron', 'recreo', 'tiza', 'mochila', 'cartuchera', 'campana', 'globo', 'lapiz', 'patio'];
  return w[Math.floor(Math.random() * w.length)] + (100 + Math.floor(Math.random() * 900));
}

// ---------------------------------------------------------------- helpers planilla

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('La app no está configurada (falta correr setup()).');
  return SpreadsheetApp.openById(id);
}

var SCHEMA = 'v7'; // subirlo cuando cambian COLS: la planilla se migra sola
var schemaOk_ = false;

function sheet_(name) {
  if (!schemaOk_) ensureSchema_();
  return ss_().getSheetByName(name);
}

/** Crea pestañas que falten y agrega columnas nuevas al final. Idempotente. */
function ensureSchema_() {
  schemaOk_ = true;
  var cache = CacheService.getScriptCache();
  if (cache.get('schema') === SCHEMA) return;
  var ss = ss_();
  Object.keys(COLS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.setFrozenRows(1);
      if (name !== 'Contactos') sh.getRange('A:Z').setNumberFormat('@');
    }
    sh.getRange(1, 1, 1, COLS[name].length).setValues([COLS[name]]).setFontWeight('bold');
  });
  // Claves de config nuevas (no CODIGO: ese lo genera setup) aparecen solas, con su valor por defecto.
  var cfg = ss.getSheetByName('Config');
  var have = cfg.getDataRange().getValues().map(function (r) { return r[0]; });
  if (have.indexOf('CODIGO') >= 0) {
    DEFAULTS.forEach(function (d) { if (d[0] !== 'CODIGO' && have.indexOf(d[0]) < 0) cfg.appendRow(d.slice()); });
    cache.remove('cfg');
  }
  cache.put('schema', SCHEMA, 21600);
}

function rows_(name) {
  var values = sheet_(name).getDataRange().getValues();
  var head = values.shift();
  return values.map(function (r, i) {
    var o = { _row: i + 2 };
    head.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  });
}

// Evita que "=IMPORTXML(...)" se vuelva fórmula en la planilla.
function safe_(v) {
  if (v instanceof Date) return v;
  v = v == null ? '' : String(v);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function toRow_(name, obj) { return COLS[name].map(function (c) { return safe_(obj[c]); }); }

function append_(name, objs) {
  if (!objs.length) return;
  var sh = sheet_(name);
  sh.getRange(sh.getLastRow() + 1, 1, objs.length, COLS[name].length)
    .setValues(objs.map(function (o) { return toRow_(name, o); }));
}

function update_(name, obj) {
  sheet_(name).getRange(obj._row, 1, 1, COLS[name].length).setValues([toRow_(name, obj)]);
}

function config_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('cfg');
  if (hit) return JSON.parse(hit);
  var cfg = {};
  try { rows_('Config').forEach(function (r) { cfg[r.clave] = String(r.valor).trim(); }); } catch (e) { /* sin setup */ }
  cache.put('cfg', JSON.stringify(cfg), 60);
  return cfg;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function uid_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }

function auth_(token, allowPending, sinPin) {
  if (!token || String(token).length < 20) throw new Error('SESION');
  var u = rows_('Usuarios').filter(function (r) { return r.token === token; })[0];
  if (!u) throw new Error('SESION');
  // Con el PIN prendido, quien todavía no tiene uno no puede hacer nada hasta crearlo (apiCrearPin).
  // El texto es legible para las páginas viejas que no conocen PIN_CREAR.
  if (!sinPin && pinRequerido_() && !u.pin) throw new Error('PIN_CREAR: Ahora la app pide un PIN. Recargá la página para crearlo.');
  if (!allowPending && u.aprobado !== 'si') throw new Error('PENDIENTE');
  return u;
}

// ---------------------------------------------------------------- PIN (feature flag PIN_REQUERIDO)

function pinRequerido_() { return config_().PIN_REQUERIDO === 'si'; }

/** 4 a 6 dígitos, sin los obvios. Devuelve '' si está bien o el motivo. */
function pinError_(pin) {
  pin = String(pin == null ? '' : pin);
  if (!/^\d{4,6}$/.test(pin)) return 'El PIN son 4 a 6 números.';
  if (/^(\d)\1+$/.test(pin) || '0123456789'.indexOf(pin) >= 0 || '9876543210'.indexOf(pin) >= 0) return 'Ese PIN es muy fácil de adivinar: elegí otro.';
  return '';
}

// Hash con "pimienta" secreta en las propiedades del script: con la planilla sola no alcanza para sacar los PIN.
function pinHash_(userId, pin) {
  var props = PropertiesService.getScriptProperties();
  var pepper = props.getProperty('PIN_PEPPER');
  if (!pepper) { pepper = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('PIN_PEPPER', pepper); }
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pepper + ':' + userId + ':' + pin);
  return 'h1:' + bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

var PIN_INTENTOS = 5, PIN_ESPERA_SEG = 900;

/** Verifica el PIN de u, con tope de intentos por persona (15 min de castigo). */
function pinCheck_(u, pin) {
  var cache = CacheService.getScriptCache(), k = 'pinko:' + u.id;
  var fallos = parseInt(cache.get(k), 10) || 0;
  if (fallos >= PIN_INTENTOS) throw new Error('Demasiados intentos con ese número. Esperá 15 minutos y probá de nuevo.');
  if (!pin) throw new Error('PIN_FALTA: Ingresá tu PIN.');
  if (pinHash_(u.id, String(pin)) === u.pin) { cache.remove(k); return; }
  fallos++;
  cache.put(k, String(fallos), PIN_ESPERA_SEG);
  Utilities.sleep(800);
  var quedan = PIN_INTENTOS - fallos;
  throw new Error(quedan > 0 ? 'PIN incorrecto. Te quedan ' + quedan + ' intento' + (quedan > 1 ? 's' : '') + '.' : 'Demasiados intentos con ese número. Esperá 15 minutos y probá de nuevo.');
}

/** Crear el PIN propio (una sola vez; para cambiarlo, quien administra borra la celda). */
function apiCrearPin(token, pin) {
  var me = auth_(token, true, true);
  var err = pinError_(pin);
  if (err) throw new Error(err);
  return withLock_(function () {
    var u = rows_('Usuarios').filter(function (r) { return r.id === me.id; })[0];
    if (u.pin) throw new Error('Ya tenés un PIN. Si te lo olvidaste, pedile a quien administra que lo borre.');
    u.pin = pinHash_(u.id, String(pin));
    update_('Usuarios', u);
    return { ok: true };
  });
}

function displayName_(nombre) {
  var p = String(nombre || '').trim().split(/\s+/);
  return p[0] + (p[1] ? ' ' + p[1].charAt(0).toUpperCase() + '.' : '');
}

// ---------------------------------------------------------------- API (google.script.run)

/** Registro y también "volver a entrar" desde otro teléfono: código + mismo número. */
function apiEntrar(form) {
  form = form || {};
  var cfg = config_();
  if (!cfg.CODIGO || PM.normalize(form.codigo) !== PM.normalize(cfg.CODIGO)) {
    Utilities.sleep(1500);
    throw new Error('El código de la comunidad no es correcto. Pedíselo a quien te pasó el link.');
  }
  var tel = PM.toWa(form.telefono);
  if (!tel) throw new Error(PM.telError(form.telefono));
  var nombre = String(form.nombre || '').trim().replace(/\s+/g, ' ').slice(0, 60);

  return withLock_(function () {
    var now = new Date().toISOString();
    var u = rows_('Usuarios').filter(function (r) { return String(r.telefono) === tel; })[0];
    if (u) {
      if (u.aprobado === 'bloqueado') throw new Error('Este número no puede entrar. Hablá con quien administra.');
      if (pinRequerido_() && u.pin) pinCheck_(u, form.pin);
      u.token = Utilities.getUuid() + Utilities.getUuid();
      if (nombre) u.nombre = nombre;
      u.ultimoAcceso = now;
      update_('Usuarios', u);
    } else {
      if (nombre.length < 3) throw new Error('Es tu primera vez: poné tu nombre y apellido.');
      u = {
        id: uid_(), token: Utilities.getUuid() + Utilities.getUuid(), nombre: nombre, telefono: tel,
        aprobado: cfg.REQUIERE_APROBACION === 'si' ? 'no' : 'si', creado: now, ultimoAcceso: now
      };
      append_('Usuarios', [u]);
    }
    return { token: u.token };
  });
}

/** Todo lo que necesita la app en un solo viaje. Sin teléfonos. */
function apiDatos(token) {
  var me = auth_(token, true);
  var cfg = config_();
  var out = {
    nombre: cfg.NOMBRE || 'Pasamanos',
    me: { nombre: me.nombre, aprobado: me.aprobado === 'si' },
    posts: [], materias: [], prendas: [], catalogo: {}, ocultos: { posts: [], personas: [] }
  };
  if (!out.me.aprobado) return out;

  var users = {};
  rows_('Usuarios').forEach(function (u) { users[u.id] = u; });
  var limite = Date.now() - (parseInt(cfg.DIAS_VENCIMIENTO, 10) || 200) * 864e5;
  var mats = {}, prs = {};

  rows_('Publicaciones').forEach(function (p) {
    if (p.estado !== 'activa') return;
    var owner = users[p.usuarioId];
    if (!owner || owner.aprobado !== 'si') return;
    var creado = new Date(p.creado);
    if (isNaN(creado.getTime())) creado = new Date(0);
    if (creado.getTime() < limite) return;
    if (p.materia) mats[p.materia] = 1;
    if (p.prenda) prs[p.prenda] = 1;
    out.posts.push({
      id: p.id, mine: p.usuarioId === me.id, autor: displayName_(owner.nombre), autorId: p.usuarioId, isbn: String(p.isbn || ''),
      intent: p.intent, tipo: p.tipo, grado: String(p.grado), materia: String(p.materia), titulo: String(p.titulo),
      prenda: String(p.prenda), talle: String(p.talle), frisa: String(p.frisa), house: String(p.house || ''), foto: String(p.foto || ''), precio: String(p.precio === 0 ? '0' : p.precio || ''), detalle: String(p.detalle),
      creado: creado.toISOString()
    });
  });
  out.materias = Object.keys(mats).sort();
  out.catalogo = catalogo_();
  rows_('Ocultos').forEach(function (o) {
    if (o.usuarioId !== me.id) return;
    if (o.tipo === 'post') out.ocultos.posts.push(String(o.ref));
    else if (o.tipo === 'persona' && users[o.ref]) out.ocultos.personas.push({ id: String(o.ref), autor: displayName_(users[o.ref].nombre) });
  });
  out.prendas = Object.keys(prs).sort();
  return out;
}

function apiPublicar(token, items) {
  var me = auth_(token);
  if (!Array.isArray(items) || !items.length) throw new Error('No hay nada para publicar.');
  if (items.length > 30) throw new Error('Máximo 30 por vez.');
  var now = new Date().toISOString();
  var nuevos = items.map(function (raw, i) {
    var c = PM.clean(raw || {});
    var v = PM.validate(c);
    if (!v.ok) throw new Error('Ítem ' + (i + 1) + ': ' + v.errors.join(', '));
    c.foto = fotosDe_(c.foto, me.id);
    c.id = uid_(); c.usuarioId = me.id; c.texto = String(raw.texto || '').slice(0, 500);
    c.estado = 'activa'; c.creado = now; c.actualizado = now;
    return c;
  });
  withLock_(function () {
    append_('Publicaciones', nuevos);
    aprenderLibros_(nuevos, now);
  });
  return apiDatos(token);
}

// ---------------------------------------------------------------- fotos

function fotosFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('FOTOS_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  var f = DriveApp.createFolder('Pasamanos - fotos');
  props.setProperty('FOTOS_FOLDER_ID', f.getId());
  return f;
}

/** Deja solo las fotos (hasta 3) que subió esta persona: nadie se cuelga de fotos ajenas. */
function fotosDe_(v, usuarioId) {
  var ids = PM.fotos(v);
  if (!ids.length) return '';
  var mias = {};
  rows_('Fotos').forEach(function (f) { if (f.usuarioId === usuarioId) mias[f.id] = 1; });
  return ids.filter(function (id) { return mias[id]; }).join(',');
}

// "data:image/jpeg;base64,..." -> bytes, validando tipo y tamaño (la achica el celular antes de mandar).
function jpeg_(dataUrl, max) {
  var m = /^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('La foto no tiene un formato válido.');
  var b = Utilities.base64Decode(m[1]);
  if (b.length > max) throw new Error('La foto es muy pesada.');
  if ((b[0] & 0xff) !== 0xff || (b[1] & 0xff) !== 0xd8) throw new Error('La foto no es un JPEG.');
  return b;
}

/** Sube una foto (grande + miniatura) y devuelve su id. Se asocia al ítem al publicar. */
function apiSubirFoto(token, foto) {
  var me = auth_(token);
  foto = foto || {};
  var full = jpeg_(foto.full, 600 * 1024), thumb = jpeg_(foto.thumb, 60 * 1024);
  var desde = Date.now() - 864e5;
  var hoy = rows_('Fotos').filter(function (f) { return f.usuarioId === me.id && new Date(f.creado).getTime() > desde; }).length;
  if (hoy >= (parseInt(config_().MAX_FOTOS_DIA, 10) || 60)) throw new Error('Llegaste al máximo de fotos por hoy.');
  var id = uid_(), dir = fotosFolder_();
  var f1 = dir.createFile(Utilities.newBlob(full, 'image/jpeg', id + '.jpg'));
  var f2 = dir.createFile(Utilities.newBlob(thumb, 'image/jpeg', id + '-mini.jpg'));
  withLock_(function () { append_('Fotos', [{ id: id, usuarioId: me.id, full: f1.getId(), thumb: f2.getId(), creado: new Date().toISOString() }]); });
  return { id: id };
}

/** Devuelve {id: dataUrl} para hasta 30 fotos. tam = 'thumb' | 'full'. */
function apiFotos(token, ids, tam) {
  auth_(token);
  tam = tam === 'full' ? 'full' : 'thumb';
  ids = (Array.isArray(ids) ? ids : []).slice(0, 30).map(String);
  var cache = CacheService.getScriptCache(), out = {}, faltan = [];
  ids.forEach(function (id) {
    var hit = cache.get('foto:' + tam + ':' + id);
    if (hit) out[id] = hit; else faltan.push(id);
  });
  if (faltan.length) {
    var byId = {};
    rows_('Fotos').forEach(function (f) { byId[f.id] = f; });
    faltan.forEach(function (id) {
      var f = byId[id]; if (!f) return;
      try {
        var url = 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(f[tam]).getBlob().getBytes());
        out[id] = url;
        if (url.length < 95000) cache.put('foto:' + tam + ':' + id, url, 21600);
      } catch (e) { /* archivo borrado a mano en Drive */ }
    });
  }
  return out;
}

/** Esconder de MI vista una publicación o todo lo de una persona. Idempotente. */
function apiOcultar(token, tipo, ref) {
  var me = auth_(token);
  if (tipo !== 'post' && tipo !== 'persona') throw new Error('Tipo inválido.');
  ref = String(ref || '').slice(0, 40);
  withLock_(function () {
    var ya = rows_('Ocultos').some(function (o) { return o.usuarioId === me.id && o.tipo === tipo && o.ref === ref; });
    if (!ya) append_('Ocultos', [{ usuarioId: me.id, tipo: tipo, ref: ref, fecha: new Date().toISOString() }]);
  });
  return { ok: true };
}

/** Volver a mostrar. */
function apiMostrar(token, tipo, ref) {
  var me = auth_(token);
  withLock_(function () {
    var sh = sheet_('Ocultos');
    rows_('Ocultos').filter(function (o) { return o.usuarioId === me.id && o.tipo === tipo && o.ref === String(ref); })
      .reverse().forEach(function (o) { sh.deleteRow(o._row); });
  });
  return { ok: true };
}

/** Editar una publicación propia (mismas validaciones que al publicar). */
function apiEditar(token, postId, raw) {
  var me = auth_(token);
  var c = PM.clean(raw || {});
  var v = PM.validate(c);
  if (!v.ok) throw new Error(v.errors.join(', '));
  c.foto = fotosDe_(c.foto, me.id);
  withLock_(function () {
    var p = rows_('Publicaciones').filter(function (r) { return r.id === postId; })[0];
    if (!p || p.usuarioId !== me.id || p.estado !== 'activa') throw new Error('No encontré esa publicación.');
    Object.keys(c).forEach(function (k) { p[k] = c[k]; });
    p.actualizado = new Date().toISOString();
    update_('Publicaciones', p);
    c.isbn = p.isbn;
    aprenderLibros_([c], p.actualizado);
  });
  return apiDatos(token);
}

/** Cerrar sesión de verdad: el token viejo deja de servir aunque alguien lo haya copiado. */
function apiSalir(token) {
  withLock_(function () {
    var u = rows_('Usuarios').filter(function (r) { return r.token === token; })[0];
    if (u) { u.token = 'x' + Utilities.getUuid(); update_('Usuarios', u); }
  });
  return { ok: true };
}

function apiCerrar(token, postId) {
  var me = auth_(token);
  withLock_(function () {
    var p = rows_('Publicaciones').filter(function (r) { return r.id === postId; })[0];
    if (!p || p.usuarioId !== me.id) throw new Error('No encontré esa publicación.');
    p.estado = 'cerrada'; p.actualizado = new Date().toISOString();
    update_('Publicaciones', p);
  });
  return apiDatos(token);
}

function catalogo_() {
  var out = {};
  rows_('Libros').forEach(function (l) {
    var k = PM.normIsbn(l.isbn);
    if (k) out[k] = { titulo: String(l.titulo || ''), materia: String(l.materia || ''), grado: String(l.grado || '') };
  });
  return out;
}

function aprenderLibros_(items, now) {
  var libros = rows_('Libros'), byIsbn = {}, nuevos = [];
  libros.forEach(function (l) { byIsbn[PM.normIsbn(l.isbn)] = l; });
  items.forEach(function (it) {
    if (it.tipo !== 'libro' || !it.isbn) return;
    var l = byIsbn[it.isbn];
    if (!l) {
      l = { isbn: it.isbn, titulo: it.titulo, materia: it.materia, grado: it.grado, fuente: 'comunidad', creado: now, actualizado: now };
      byIsbn[it.isbn] = l; nuevos.push(l);
      return;
    }
    var cambio = false;
    ['titulo', 'materia', 'grado'].forEach(function (k) { if (!l[k] && it[k]) { l[k] = it[k]; cambio = true; } });
    if (cambio && l._row) { l.actualizado = now; update_('Libros', l); }
  });
  append_('Libros', nuevos);
}

/** Datos de un ISBN: primero lo que sabe la comunidad, si no Google Books (gratis, sin clave). */
function apiIsbn(token, isbn) {
  auth_(token);
  var n = PM.normIsbn(isbn);
  if (!n) throw new Error('Ese número no es un ISBN válido.');
  var c = catalogo_()[n];
  if (c) return { isbn: n, titulo: c.titulo, materia: c.materia, grado: c.grado, fuente: 'comunidad' };

  var cache = CacheService.getScriptCache();
  var hit = cache.get('gb:' + n);
  if (hit) return JSON.parse(hit);
  var out = { isbn: n, titulo: '', materia: '', grado: '', fuente: '' };
  try {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + n, { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      var it = (JSON.parse(r.getContentText()).items || [])[0];
      var v = it && it.volumeInfo;
      if (v && v.title) {
        out.titulo = (v.title + (v.subtitle ? ': ' + v.subtitle : '') + (v.publisher ? ' (' + v.publisher + ')' : '')).slice(0, 80);
        out.fuente = 'google';
      }
    }
  } catch (e) { /* sin red o cuota: seguimos sin título */ }
  cache.put('gb:' + n, JSON.stringify(out), 6 * 3600);
  return out;
}

/** Único lugar donde sale un teléfono. Queda registrado y con tope diario. */
function apiContacto(token, postId) {
  var me = auth_(token);
  var cfg = config_();
  var p = rows_('Publicaciones').filter(function (r) { return r.id === postId && r.estado === 'activa'; })[0];
  if (!p) throw new Error('Esa publicación ya no está.');
  if (p.usuarioId === me.id) throw new Error('Es tuya 😅');
  var owner = rows_('Usuarios').filter(function (u) { return u.id === p.usuarioId; })[0];
  if (!owner || owner.aprobado !== 'si') throw new Error('Esa persona ya no está en la comunidad.');

  var desde = Date.now() - 864e5;
  var hoy = rows_('Contactos').filter(function (c) {
    return c.usuarioId === me.id && new Date(c.fecha).getTime() > desde;
  }).length;
  if (hoy >= (parseInt(cfg.MAX_CONTACTOS_DIA, 10) || 40)) throw new Error('Llegaste al máximo de contactos por hoy. Probá mañana.');

  sheet_('Contactos').appendRow([new Date(), me.id, p.id, owner.id]);
  return { nombre: displayName_(owner.nombre), telefono: String(owner.telefono) };
}
