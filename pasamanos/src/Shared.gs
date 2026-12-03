/**
 * Lógica compartida: corre en el servidor (Apps Script) y se inyecta tal cual
 * en el navegador vía sharedSource(). Nada de APIs de Google acá adentro.
 *
 * - normalize(): minúsculas, sin tildes ni signos.
 * - parse(texto): texto libre -> ítems estructurados (sin IA, a puro regex).
 * - validate(item): qué falta según el tipo.
 * - compatibles(a, b): si una oferta y una búsqueda matchean.
 */
function PM_factory() {
  'use strict';

  function normalize(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  // ---------- Diccionarios semilla (el resto lo aporta la gente) ----------

  var MATERIAS = {
    'Matemática': ['matematica', 'matematicas', 'mate'],
    'Lengua': ['lengua', 'practicas del lenguaje', 'lenguaje', 'literatura'],
    'Ciencias Naturales': ['ciencias naturales', 'naturales', 'cs naturales', 'cs nat'],
    'Ciencias Sociales': ['ciencias sociales', 'sociales', 'cs sociales', 'cs soc'],
    'Ciencias': ['ciencias'],
    'Inglés': ['ingles', 'english'],
    'Francés': ['frances'],
    'Italiano': ['italiano'],
    'Portugués': ['portugues'],
    'Biología': ['biologia'],
    'Historia': ['historia'],
    'Geografía': ['geografia'],
    'Física': ['fisica'],
    'Química': ['quimica'],
    'Música': ['musica'],
    'Plástica': ['plastica', 'artes visuales', 'arte', 'dibujo'],
    'Tecnología': ['tecnologia', 'informatica', 'computacion'],
    'Catequesis': ['catequesis', 'religion'],
    'Ciudadanía': ['ciudadania', 'formacion etica', 'construccion de ciudadania'],
    'Diccionario': ['diccionario'],
    'Atlas': ['atlas'],
    'Biciencias': ['biciencias'],
    'Manual': ['manual']
  };

  var PRENDAS = {
    'Pantalón de gimnasia': ['pantalon de gimnasia', 'pantalon de educacion fisica', 'pantalon de ed fisica',
      'pantalon deportivo', 'pantalon con frisa', 'pantalon sin frisa', 'jogging', 'joggin', 'babucha', 'pantalon frisa', 'pantalon de frisa'],
    'Pantalón': ['pantalon'],
    'Buzo': ['buzo', 'canguro'],
    'Sweater': ['sweater', 'sueter', 'pulover', 'pullover', 'chaleco'],
    'Campera': ['campera', 'camperon', 'parka'],
    'Equipo de gimnasia': ['equipo de gimnasia', 'conjunto de gimnasia', 'equipo deportivo'],
    'Chomba': ['chomba', 'polo'],
    'Remera': ['remera', 'camiseta'],
    'Camisa': ['camisa'],
    'Pollera': ['pollera', 'falda'],
    'Jumper': ['jumper'],
    'Short': ['short', 'shorts', 'bermuda'],
    'Calza': ['calza', 'calzas'],
    'Guardapolvo': ['guardapolvo', 'delantal'],
    'Medias': ['medias'],
    'Mochila': ['mochila'],
    'Gorro': ['gorro', 'gorra'],
    'Bufanda / cuello': ['bufanda', 'cuello polar', 'cuellito']
  };

  // Tela / abrigo. Se guarda en el campo "frisa" (por compatibilidad con lo ya publicado).
  var TELAS = [['si', 'Con frisa'], ['no', 'Sin frisa'], ['polar', 'Polar'], ['plush', 'Plush'], ['liviano', 'Liviano / verano']];
  var TELA_LABEL = { si: 'con frisa', no: 'sin frisa', polar: 'polar', plush: 'plush', liviano: 'liviano', indistinto: 'cualquier tela' };

  var HOUSES = ['Kerry', 'Westmeath', 'Donegal', 'Longford'];

  // Prendas donde la tela es obligatoria.
  var CON_FRISA = ['Pantalón de gimnasia', 'Buzo', 'Equipo de gimnasia'];

  var GRADOS = ['Sala de 3', 'Sala de 4', 'Sala de 5']
    .concat([1, 2, 3, 4, 5, 6, 7].map(function (n) { return n + 'º grado'; }))
    .concat([1, 2, 3, 4, 5, 6].map(function (n) { return n + 'º año'; }));

  var TALLES = ['2', '4', '6', '8', '10', '12', '14', '16', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'Único'];

  var ORDINALES = {
    primer: 1, primero: 1, primera: 1, segundo: 2, segunda: 2, tercer: 3, tercero: 3, tercera: 3,
    cuarto: 4, cuarta: 4, quinto: 5, quinta: 5, sexto: 6, sexta: 6, septimo: 7, setimo: 7, septima: 7
  };

  var RE_OFREZCO = /\b(tengo|tenemos|ofrezco|ofrecemos|vendo|vendemos|regalo|dono|doy|paso|cedo|disponible)\b/;
  var RE_BUSCO = /\b(busco|buscamos|necesito|necesitamos|preciso|precisamos|compro|quiero|alguien tiene|alguien que tenga)\b/;
  var RE_SPLIT = /(?=\b(?:tengo|tenemos|ofrezco|vendo|regalo|busco|buscamos|necesito|necesitamos|preciso)\b)/;
  var RE_LIBRO = /\b(libro|libros|manual|cuadernillo|texto)\b/;

  // [sinónimo normalizado, etiqueta canónica], del más largo al más corto.
  function buildIndex(dict, extra) {
    var out = [];
    Object.keys(dict).forEach(function (label) {
      dict[label].concat([label]).forEach(function (syn) { out.push([normalize(syn), label]); });
    });
    (extra || []).forEach(function (label) {
      var n = normalize(label);
      if (n.length >= 3) out.push([n, label]);
    });
    return out.sort(function (a, b) { return b[0].length - a[0].length; });
  }

  function synRe(syn) { return new RegExp('\\b' + syn.replace(/ /g, '\\s+') + '\\b'); }

  // -> [sinónimo, etiqueta] o null
  function findIn(index, text) {
    for (var i = 0; i < index.length; i++) {
      if (synRe(index[i][0]).test(text)) return index[i];
    }
    return null;
  }

  // Lleva "matematicas" -> "Matemática" (o deja lo que escribió la gente, prolijo).
  function canonical(dict, value) {
    var n = normalize(value);
    if (!n) return '';
    var labels = Object.keys(dict);
    for (var i = 0; i < labels.length; i++) {
      var l = labels[i];
      if (normalize(l) === n || dict[l].indexOf(n) >= 0) return l;
    }
    var s = String(value).trim().replace(/\s+/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function parseGrado(t) {
    var m;
    if ((m = t.match(/\bsala\s+(?:de\s+)?([345])\b/))) return 'Sala de ' + m[1];
    if ((m = t.match(/\b([1-7])\s*(?:o|ro|do|er|to|vo|mo|no)?\s+grado\b/))) return m[1] + 'º grado';
    if ((m = t.match(/\b([1-6])\s*(?:o|ro|do|er|to|vo|mo|no)?\s+(?:ano|anio)\b/))) return m[1] + 'º año';
    if ((m = t.match(/\b(primer|primero|primera|segundo|segunda|tercer|tercero|tercera|cuarto|cuarta|quinto|quinta|sexto|sexta|septimo|setimo|septima)\s+(grado|ano|anio)\b/)))
      return ORDINALES[m[1]] + (m[2] === 'grado' ? 'º grado' : 'º año');
    if ((m = t.match(/\b([1-7])\s*(?:ro|do|er|to|vo|mo|no)\b/))) return m[1] + 'º grado';
    if ((m = t.match(/\b(primer|primero|segundo|tercer|tercero|cuarto|quinto|sexto|septimo|setimo)\b/))) return ORDINALES[m[1]] + 'º grado';
    if ((m = t.match(/\bde\s+([1-7])\b/))) return m[1] + 'º grado';
    return '';
  }

  function parseTalle(t) {
    var m = t.match(/\b(?:talle|talla|t)\s*(?:n|nro|numero)?\s*(\d{1,2}|xxs|xs|s|m|l|xl|xxl|xxxl|unico)\b/);
    if (!m) m = t.match(/\b(xxs|xs|xl|xxl|xxxl)\b/);
    if (!m) return '';
    var v = m[1];
    if (/^\d+$/.test(v)) return String(parseInt(v, 10));
    return v === 'unico' ? 'Único' : v.toUpperCase();
  }

  function parseFrisa(t) {
    if (/\b(con o sin|sin o con)\s+fri[sz]a\b|\bindistinto\b|\b(cualquier|cualquiera)\s+(tela|abrigo)\b/.test(t)) return 'indistinto';
    if (/\bpolar\b/.test(t)) return 'polar';
    if (/\bplush\b|\bplus\b/.test(t)) return 'plush';
    if (/\b(livian[oa]s?|livianit[oa]|de verano|verano|veranieg[oa]|fresquit[oa])\b/.test(t)) return 'liviano';
    if (/\bsin\s+fri[sz]a\b/.test(t)) return 'no';
    if (/\bcon\s+fri[sz]a\b|\bfri[sz]ad[oa]s?\b|\bde\s+fri[sz]a\b/.test(t)) return 'si';
    return '';
  }

  function parseHouse(t) {
    for (var i = 0; i < HOUSES.length; i++) if (synRe(normalize(HOUSES[i])).test(t)) return HOUSES[i];
    return '';
  }

  function parseIntent(t) {
    var o = t.search(RE_OFREZCO), b = t.search(RE_BUSCO);
    if (o < 0 && b < 0) return '';
    if (o < 0) return 'busco';
    if (b < 0) return 'ofrezco';
    return o < b ? 'ofrezco' : 'busco';
  }

  var ORD = 'primer|primero|primera|segundo|segunda|tercer|tercero|tercera|cuarto|cuarta|quinto|quinta|sexto|sexta|septimo|setimo|septima';
  var STRIP_GRADO = [/\bsala\s+(?:de\s+)?[345]\b/, /\b[1-7]\s*(?:o|ro|do|er|to|vo|mo|no)?\s+(?:grado|ano|anio)\b/,
    new RegExp('\\b(?:' + ORD + ')(?:\\s+(?:grado|ano|anio))?\\b'), /\b[1-7]\s*(?:ro|do|er|to|vo|mo|no)\b/, /\bde\s+[1-7]\b/];
  var STRIP_TALLE = [/\b(?:talle|talla|t)\s*(?:n|nro|numero)?\s*(?:\d{1,2}|xxs|xs|s|m|l|xl|xxl|xxxl|unico)\b/, /\b(?:xxs|xs|xl|xxl|xxxl)\b/];
  var STRIP_FRISA = [/\b(?:con o sin|sin o con|con|sin|de)\s+fri[sz]a\b/, /\bfri[sz]ad[oa]s?\b/, /\bindistinto\b/,
    /\b(?:de\s+)?(?:polar|plush|plus)\b/, /\b(?:livian[oa]s?|livianit[oa]|de verano|verano|veranieg[oa]|fresquit[oa])\b/,
    /\b(?:cualquier|cualquiera)\s+(?:tela|abrigo)\b/];
  var STRIP_HOUSE = [/\b(?:del?\s+)?(?:house\s+)?(?:kerry|westmeath|donegal|longford)\b/, /\bhouse\b/];

  // Lo que queda después de sacar lo que ya entendimos: va como "detalle".
  // Matchea sobre el texto normalizado pero corta el original (conserva tildes).
  function leftover(raw, patterns) {
    var n = '', map = [], i, k;
    for (i = 0; i < raw.length; i++) {
      var c = raw.charAt(i).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ' ');
      for (k = 0; k < c.length; k++) { n += c.charAt(k); map.push(i); }
    }
    var kill = {};
    patterns.forEach(function (re) {
      var g = new RegExp(re.source, 'g'), m;
      while ((m = g.exec(n))) {
        if (!m[0].length) { g.lastIndex++; continue; }
        for (k = m.index; k < m.index + m[0].length; k++) kill[map[k]] = 1;
      }
    });
    var out = '';
    for (i = 0; i < raw.length; i++) out += kill[i] ? ' ' : raw.charAt(i);
    out = out.replace(/[º°ª]/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/\s+/g, ' ')
      .replace(/\s+(?:de|del|el|la|un|una|y|e|para|en|con)(?=[,;.])/gi, '') // "Huellas 5 de, forrado" -> "Huellas 5, forrado"
      .replace(/([,;])(?:\s*[,;])+/g, '$1');                                // ", ," que deja un dato sacado del medio
    var prev;
    do {
      prev = out;
      out = out.replace(/^[\s,.;:!¡¿?\-–—*•·]+|[\s,;:\-–—]+$/g, '')
        .replace(/^(?:hola|de|del|el|la|los|las|un|una|unos|unas|y|e|que|es|para|en)(?=[\s,;.]|$)/i, '')
        .replace(/\s+(?:de|del|el|la|un|una|y|e|para|en|con)$/i, '');
    } while (out !== prev);
    return out.charAt(0).toUpperCase() + out.slice(1);
  }

  // ---------- ISBN ----------
  // Devuelve el ISBN-13 canónico (solo dígitos) o '' si no es válido. Acepta ISBN-10.
  function normIsbn(s) {
    var d = String(s == null ? '' : s).replace(/[^0-9Xx]/g, '').toUpperCase();
    var i, sum = 0;
    if (d.length === 10) {
      if (!/^\d{9}[\dX]$/.test(d)) return '';
      for (i = 0; i < 10; i++) sum += (d.charAt(i) === 'X' ? 10 : +d.charAt(i)) * (10 - i);
      if (sum % 11) return '';
      d = '978' + d.slice(0, 9);
      for (sum = 0, i = 0; i < 12; i++) sum += +d.charAt(i) * (i % 2 ? 3 : 1);
      return d + ((10 - sum % 10) % 10);
    }
    if (d.length !== 13 || !/^97[89]\d{10}$/.test(d)) return '';
    for (i = 0; i < 13; i++) sum += +d.charAt(i) * (i % 2 ? 3 : 1);
    return sum % 10 ? '' : d;
  }

  function fmtIsbn(s) {
    var d = normIsbn(s);
    return d ? d.slice(0, 3) + '-' + d.slice(3) : '';
  }

  // 13 dígitos (978/979) sueltos, o 10 dígitos solo si dice "ISBN" adelante (si no, un teléfono podría pasar).
  var RE_ISBN = /(\bisbn(?:[\s-]*1[03])?[\s:#-]*)?((?:\d[\s-]?){9,12}[\dXx])(?![\dXx-])/gi;
  function extractIsbn(raw) {
    var found = '';
    var rest = String(raw).replace(RE_ISBN, function (m, kw, num) {
      if (found) return m;
      var len = num.replace(/[^0-9Xx]/g, '').length;
      var n = normIsbn(num);
      if (!n || (len === 10 && !kw)) return m;
      found = n;
      return ' ';
    });
    return { isbn: found, rest: rest };
  }

  // ---------- Precio (solo ofertas). '' = no dice, '0' = gratis, si no pesos enteros.
  var NUM = '(\\d{1,3}(?:[.,]\\d{3})+|\\d+)';
  var MULT = '(k|mil|lucas?)';
  var RE_GRATIS = /\b(gratis|gratuit[oa]s?|sin cargo|regalo|regalamos|lo regalo|de onda)\b/i;
  var RE_PRECIO_A = new RegExp('(?:\\b(?:a|por|precio:?|vale|sale)\\s*)?\\$\\s*' + NUM + '(?:\\s*' + MULT + ')?(?:\\s*(?:pesos|mangos))?', 'i');
  var RE_PRECIO_B = new RegExp('(?:\\b(?:a|por|precio:?|vale|sale)\\s*)?\\b' + NUM + '\\s*(?:' + MULT + '(?:\\s*(?:pesos|mangos))?|(?:pesos|mangos))\\b', 'i');

  function monto(num, mult) {
    var v = parseInt(String(num).replace(/[.,]/g, ''), 10) * (mult ? 1000 : 1);
    return v > 0 && v <= 10000000 ? String(v) : null;
  }

  // Del texto libre: saca el precio (si lo hay) y devuelve el resto.
  function extractPrecio(raw) {
    var m = RE_PRECIO_A.exec(raw) || RE_PRECIO_B.exec(raw);
    if (m) {
      var v = monto(m[1], m[2]);
      if (v) return { precio: v, rest: raw.slice(0, m.index) + ' ' + raw.slice(m.index + m[0].length) };
    }
    var g = /\b(gratis|gratuit[oa]s?|sin cargo|de onda)\b/i.exec(raw);
    if (g) return { precio: '0', rest: raw.slice(0, g.index) + ' ' + raw.slice(g.index + g[0].length) };
    if (RE_GRATIS.test(raw)) return { precio: '0', rest: raw }; // "regalo X": la palabra queda para la intención
    return { precio: '', rest: raw };
  }

  // Del campo del formulario: "5000", "$5.000", "5k", "5 lucas", "gratis". null = no se entiende.
  function parsePrecio(s) {
    s = String(s == null ? '' : s).trim();
    if (!s) return '';
    if (RE_GRATIS.test(s) || /^\$?\s*0+$/.test(s)) return '0';
    var m = new RegExp('^\\$?\\s*' + NUM + '\\s*' + MULT + '?\\s*(?:pesos|mangos)?$', 'i').exec(s);
    return m ? monto(m[1], m[2]) : null;
  }

  function fmtPrecio(p) {
    if (p === '' || p == null) return '';
    if (String(p) === '0') return 'Gratis';
    return '$ ' + String(p).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function parseOne(raw, opts) {
    opts = opts || {};
    raw = String(raw);
    var texto = raw.trim();
    var ex = extractIsbn(raw);
    raw = ex.rest;
    var pr$ = extractPrecio(raw);
    raw = pr$.rest;
    ex.rest = raw;
    // Lo que va entre comillas es el título: no lo usamos para adivinar materia/prenda.
    var q = raw.match(/["“«']([^"”»']{2,60})["”»']/);
    if (q) raw = raw.replace(q[0], ' ');
    var t = normalize(raw);
    var item = {
      intent: parseIntent(t) || opts.intent || '',
      tipo: '', isbn: ex.isbn, grado: '', materia: '', titulo: '',
      prenda: '', talle: '', frisa: '', house: '', detalle: '', texto: texto, precio: ''
    };
    if (item.intent === 'ofrezco') item.precio = pr$.precio;
    var pr = findIn(buildIndex(PRENDAS, opts.prendas), t);
    var idxM = buildIndex(MATERIAS, opts.materias);
    var ma = findIn(idxM, t);
    var maEnTitulo = !ma && q ? findIn(idxM, normalize(q[1])) : null;
    var dijoLibro = RE_LIBRO.test(t) || !!ex.isbn;
    var strip = [RE_OFREZCO, RE_BUSCO, /\b(?:hola|yo)\b/];

    if (dijoLibro || ((ma || maEnTitulo) && !pr)) item.tipo = 'libro';
    else if (pr) item.tipo = 'uniforme';
    else item.tipo = 'otro';

    if (item.tipo === 'libro') {
      var materia = ma ? ma[1] : maEnTitulo ? maEnTitulo[1] : '';
      item.materia = materia === 'Manual' ? '' : materia;
      item.grado = parseGrado(t);
      if (q) item.titulo = q[1].trim();
      if (materia === 'Manual' && !item.titulo) item.titulo = 'Manual';
      strip.push(RE_LIBRO);
      if (ma) strip.push(synRe(ma[0]));
      if (item.grado) strip = strip.concat(STRIP_GRADO);
      fillFromCatalog(item, opts.catalogo);
    } else if (item.tipo === 'uniforme') {
      item.prenda = pr[1];
      item.talle = parseTalle(t);
      item.frisa = parseFrisa(t);
      item.house = parseHouse(t);
      strip = strip.concat([synRe(pr[0])], STRIP_TALLE, STRIP_FRISA, STRIP_HOUSE);
    }
    if (q && item.tipo !== 'libro') raw = ex.rest; // en uniformes/otros las comillas son parte del detalle
    item.detalle = leftover(raw, strip);
    // Libro sin materia ni comillas: lo que sobra es el título ("tengo Huellas 5 de 5to, forrado").
    if (item.tipo === 'libro' && !item.titulo && !item.materia && !item.isbn && item.detalle) {
      var partes = item.detalle.split(/\s*[,;]\s*/);
      item.titulo = partes.shift().slice(0, 80);
      var resto = partes.join(', ');
      item.detalle = resto.charAt(0).toUpperCase() + resto.slice(1);
    }
    // La materia no se muestra: si no hay título, la materia ES el título ("libro de mate" -> "Matemática").
    if (item.tipo === 'libro' && !item.titulo && item.materia) item.titulo = item.materia;
    return item;
  }

  // Lo que la comunidad ya sabe de ese ISBN completa lo que falte (no pisa lo escrito).
  function fillFromCatalog(item, catalogo) {
    var c = item.isbn && catalogo && catalogo[item.isbn];
    if (!c) return item;
    ['titulo', 'materia', 'grado'].forEach(function (k) { if (!item[k] && c[k]) item[k] = c[k]; });
    return item;
  }

  function parse(text, opts) {
    opts = opts || {};
    var pieces = [];
    String(text || '').split(/\r?\n|;|•/).forEach(function (line) {
      // Partir "tengo X, busco Y" en dos.
      var norm = line.replace(/[¡!¿?]/g, ' ');
      var lower = norm.toLowerCase();
      var cuts = [0];
      lower.replace(new RegExp(RE_SPLIT.source, 'g'), function (_m, off) {
        if (off > 0 && cuts.indexOf(off) < 0) cuts.push(off);
        return _m;
      });
      for (var i = 0; i < cuts.length; i++) pieces.push(norm.slice(cuts[i], cuts[i + 1]).replace(/^[\s,.\-y]+|[\s,.\-]+$/g, ''));
    });

    var lastIntent = opts.intent || '';
    var out = [];
    pieces.forEach(function (p) {
      var n = normalize(p).replace(RE_OFREZCO, '').replace(RE_BUSCO, '').replace(/\b(hola|gente|chicos|familias|buenas|buen dia|y|el|la|los|las|un|una|de)\b/g, '').trim();
      var intentHere = parseIntent(normalize(p));
      if (intentHere) lastIntent = intentHere;
      if (n.length < 3) return; // "Hola, tengo:" no es un ítem
      out.push(parseOne(p, { intent: lastIntent, materias: opts.materias, prendas: opts.prendas, catalogo: opts.catalogo }));
    });
    return out;
  }

  function needsFrisa(prenda) { return CON_FRISA.indexOf(canonical(PRENDAS, prenda)) >= 0; }

  function validate(item) {
    var errors = [], warnings = [];
    if (item.intent !== 'ofrezco' && item.intent !== 'busco') errors.push('Elegí si lo ofrecés o lo buscás');
    if (item.tipo === 'libro') {
      if (item.isbn && !normIsbn(item.isbn)) errors.push('El ISBN no es válido: revisá los números');
      if (!item.grado) errors.push('Falta el grado');
      if (!String(item.titulo || '').trim() && !String(item.materia || '').trim()) errors.push('Falta el título');
    } else if (item.tipo === 'uniforme') {
      if (!item.prenda) errors.push('Falta qué prenda es');
      if (!item.talle) errors.push('Falta el talle');
      if (item.prenda && needsFrisa(item.prenda) && !item.frisa) errors.push('Falta la tela (con frisa, sin frisa, polar…)');
      if (item.frisa === 'indistinto' && item.intent === 'ofrezco') errors.push('Si lo ofrecés, decí qué tela es');
      if (item.house && HOUSES.indexOf(item.house) < 0) errors.push('Ese house no existe');
    } else if (item.tipo === 'otro') {
      if (normalize(item.detalle).length < 4) errors.push('Contá qué es');
      else warnings.push('No me di cuenta si es libro o uniforme: lo publico como "Otro"');
    } else {
      errors.push('Elegí el tipo');
    }
    if (String(item.detalle || '').length > 300) errors.push('El detalle es muy largo (máx. 300)');
    if (item.intent === 'ofrezco') {
      var pp = parsePrecio(item.precio);
      if (pp === '') errors.push('Falta el precio (o poné "gratis")');
      else if (pp === null) errors.push('No entiendo el precio: poné solo el número (ej: 5000) o "gratis"');
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  // Hasta MAX_FOTOS ids de foto por ítem, guardados en una sola columna separados por coma.
  var MAX_FOTOS = 3;
  function fotos(v) {
    var out = [];
    String(v || '').split(/[\s,]+/).forEach(function (id) {
      if (/^[a-f0-9]{12}$/.test(id) && out.indexOf(id) < 0 && out.length < MAX_FOTOS) out.push(id);
    });
    return out;
  }

  function clean(item) {
    var c = {
      intent: item.intent, tipo: item.tipo, isbn: '',
      grado: '', materia: '', titulo: '', prenda: '', talle: '', frisa: '', house: '',
      detalle: String(item.detalle || '').trim().slice(0, 300),
      foto: fotos(item.foto).join(','),
      precio: item.intent === 'ofrezco' ? (parsePrecio(item.precio) || '') : ''
    };
    if (item.tipo === 'libro') {
      c.isbn = normIsbn(item.isbn);
      c.grado = String(item.grado || '').trim().slice(0, 30);
      c.titulo = String(item.titulo || '').trim().slice(0, 80) || canonical(MATERIAS, item.materia).slice(0, 80);
      c.materia = materiaDe({ materia: item.materia, titulo: c.titulo }).slice(0, 60);
    } else if (item.tipo === 'uniforme') {
      c.prenda = canonical(PRENDAS, item.prenda).slice(0, 60);
      c.talle = String(item.talle || '').trim().toUpperCase().replace(/^UNICO$/, 'Único').slice(0, 10);
      c.frisa = TELA_LABEL[item.frisa] ? item.frisa : '';
      c.house = HOUSES.indexOf(item.house) >= 0 ? item.house : '';
    }
    return c;
  }

  var STOP = /\b(de|del|la|el|los|las|un|una|con|sin|para|por|y|o|en|talle|tengo|busco|muy|buen|estado)\b/g;
  function words(s) { return normalize(s).replace(STOP, ' ').split(' ').filter(function (w) { return w.length > 2; }); }

  function compatibles(a, b) {
    if (!a || !b || a.intent === b.intent || a.tipo !== b.tipo) return false;
    var n = normalize;
    if (a.tipo === 'libro') {
      // Con ISBN de los dos lados manda el ISBN (misma materia y grado puede ser otra editorial).
      var ia = normIsbn(a.isbn), ib = normIsbn(b.isbn);
      if (ia && ib) return ia === ib;
      if (n(a.grado) !== n(b.grado)) return false;
      var wa = palabrasTitulo(a.titulo), wb = palabrasTitulo(b.titulo);
      if (wa.length && wb.length && (contenidas(wa, wb) || contenidas(wb, wa))) return true;
      var ma = materiaDe(a), mb = materiaDe(b);
      return !!ma && n(ma) === n(mb);
    }
    if (a.tipo === 'uniforme') {
      if (n(canonical(PRENDAS, a.prenda)) !== n(canonical(PRENDAS, b.prenda))) return false;
      if (n(a.talle) !== n(b.talle)) return false;
      if (a.frisa && b.frisa && a.frisa !== 'indistinto' && b.frisa !== 'indistinto' && a.frisa !== b.frisa) return false;
      if (a.house && b.house && a.house !== b.house) return false;
      return true;
    }
    var wb = words(b.detalle);
    return words(a.detalle).filter(function (w) { return wb.indexOf(w) >= 0; }).length >= 2;
  }

  var IDX_MATERIAS = null;
  // Materia explícita, o la que se deduce del título ("Matemática en acción 4" -> Matemática).
  function materiaDe(it) {
    if (String(it.materia || '').trim()) return canonical(MATERIAS, it.materia);
    IDX_MATERIAS = IDX_MATERIAS || buildIndex(MATERIAS);
    var f = findIn(IDX_MATERIAS, normalize(it.titulo));
    return f ? f[1] : '';
  }
  function palabrasTitulo(t) { return words(t).filter(function (w) { return !/^\d+$/.test(w); }); }
  function contenidas(a, b) { return a.every(function (w) { return b.indexOf(w) >= 0; }); }

  function resumen(item) {
    if (item.tipo === 'libro') {
      return 'Libro "' + (item.titulo || item.materia || '?') + '" · ' + (item.grado || '?');
    }
    if (item.tipo === 'uniforme') {
      var f = TELA_LABEL[item.frisa] ? ' · ' + TELA_LABEL[item.frisa] : '';
      return (item.prenda || '?') + ' · talle ' + (item.talle || '?') + f + (item.house ? ' · ' + item.house : '');
    }
    var d = String(item.detalle || '');
    return d.length > 60 ? d.slice(0, 57) + '…' : d;
  }

  // Mensaje claro para el error más común de cada caso.
  function telError(phone) {
    if (toWa(phone)) return '';
    var d = String(phone || '').replace(/\D/g, '').replace(/^0/, '');
    if (/^15\d{8}$/.test(d)) return 'Falta el código de área: poné por ejemplo 11 (CABA) o 221 (La Plata) y el número, sin el 15.';
    if (d.length && d.length < 10) return 'Falta el código de área: ej. 11 2345 6789 (sin 0 ni 15).';
    return 'Revisá el teléfono: código de área + número, sin 0 ni 15. Ej: 11 2345 6789';
  }

  // Teléfono -> formato wa.me (Argentina por defecto). '' si no cierra.
  function toWa(phone) {
    var raw = String(phone || '').trim();
    var d = raw.replace(/\D/g, '');
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (raw.charAt(0) === '+' && d.indexOf('54') !== 0) return d.length >= 8 && d.length <= 15 ? d : '';
    if (d.indexOf('54') === 0) { d = d.slice(2); if (d.charAt(0) === '9') d = d.slice(1); }
    if (d.charAt(0) === '0') d = d.slice(1);
    if (d.length === 12) {
      for (var i = 2; i <= 4; i++) {
        if (d.substr(i, 2) === '15') { d = d.slice(0, i) + d.slice(i + 2); break; }
      }
    }
    if (d.length === 10 && d.indexOf('15') === 0) return ''; // "15 2345 6789": falta el código de área
    return d.length === 10 ? '549' + d : '';
  }

  return {
    normalize: normalize, parse: parse, validate: validate, clean: clean,
    compatibles: compatibles, resumen: resumen, toWa: toWa, telError: telError, needsFrisa: needsFrisa,
    normIsbn: normIsbn, fmtIsbn: fmtIsbn, fillFromCatalog: fillFromCatalog,
    parsePrecio: parsePrecio, fmtPrecio: fmtPrecio, fotos: fotos, MAX_FOTOS: MAX_FOTOS,
    MATERIAS: MATERIAS, PRENDAS: PRENDAS, GRADOS: GRADOS, TALLES: TALLES, TELAS: TELAS, HOUSES: HOUSES
  };
}

var PM = PM_factory();
