// Mock mínimo de los servicios de Apps Script que usa Code.gs.
// Sirve para tests en node y para la vista previa en el navegador.
(function (g) {
  var props = {}, cache = {}, books = {};

  function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype.getValues = function () {
    var out = [];
    for (var i = 0; i < this.nr; i++) {
      var row = this.sh.data[this.r - 1 + i] || [];
      var o = [];
      for (var j = 0; j < this.nc; j++) { var v = row[this.c - 1 + j]; o.push(v === undefined ? '' : v); }
      out.push(o);
    }
    return out;
  };
  Range.prototype.setValues = function (vals) {
    for (var i = 0; i < vals.length; i++) {
      var ri = this.r - 1 + i;
      this.sh.data[ri] = this.sh.data[ri] || [];
      for (var j = 0; j < vals[i].length; j++) {
        var v = vals[i][j];
        if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1); // como Sheets: el apóstrofo fuerza texto
        this.sh.data[ri][this.c - 1 + j] = v;
      }
    }
    return this;
  };
  Range.prototype.setFontWeight = Range.prototype.setNumberFormat = function () { return this; };

  function Sheet(name) { this.name = name; this.data = []; }
  Sheet.prototype.getRange = function (r, c, nr, nc) {
    if (typeof r === 'string') return new Range(this, 1, 1, 0, 0);
    return new Range(this, r, c, nr || 1, nc || 1);
  };
  Sheet.prototype.getDataRange = function () {
    var nc = this.data.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    return new Range(this, 1, 1, this.data.length, nc);
  };
  Sheet.prototype.getLastRow = function () { return this.data.length; };
  Sheet.prototype.appendRow = function (row) { this.data.push(row.slice()); return this; };
  Sheet.prototype.deleteRow = function (r) { this.data.splice(r - 1, 1); return this; };
  Sheet.prototype.setFrozenRows = function () {};

  function Book(name) { this.id = 'ss' + Object.keys(books).length; this.sheets = [new Sheet('Hoja 1')]; books[this.id] = this; }
  Book.prototype.getId = function () { return this.id; };
  Book.prototype.getUrl = function () { return 'https://docs.google.com/spreadsheets/d/' + this.id; };
  Book.prototype.getSheets = function () { return this.sheets.slice(); };
  Book.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
  Book.prototype.insertSheet = function (n) { var s = new Sheet(n); this.sheets.push(s); return s; };
  Book.prototype.deleteSheet = function (s) { this.sheets.splice(this.sheets.indexOf(s), 1); };

  g.SpreadsheetApp = { create: function (n) { return new Book(n); }, openById: function (id) { return books[id]; } };
  g.PropertiesService = { getScriptProperties: function () {
    return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = String(v); } };
  } };
  g.CacheService = { getScriptCache: function () {
    return { get: function (k) { return cache[k] || null; }, put: function (k, v) { cache[k] = v; }, remove: function (k) { delete cache[k]; } };
  } };
  g.LockService = { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } };
  g.Utilities = {
    getUuid: function () {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
      });
    },
    sleep: function () {},
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    // No es SHA-256 de verdad: alcanza con que sea determinístico y de 32 bytes.
    computeDigest: function (alg, s) {
      var out = [], h = 2166136261;
      for (var r = 0; r < 32; r++) {
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) + r; h = Math.imul(h, 16777619) >>> 0; }
        out.push((h & 0xff) > 127 ? (h & 0xff) - 256 : (h & 0xff));
      }
      return out;
    },
    base64Decode: function (s) { return Array.from(atob(s), function (c) { var b = c.charCodeAt(0); return b > 127 ? b - 256 : b; }); },
    base64Encode: function (bytes) { return btoa(bytes.map(function (b) { return String.fromCharCode(b & 0xff); }).join('')); },
    newBlob: function (bytes, type, name) { return { bytes: bytes.slice(), type: type, name: name }; }
  };
  var drive = {};
  function DFile(blob) { this.id = 'f' + Object.keys(drive).length; this.blob = blob; drive[this.id] = this; }
  DFile.prototype.getId = function () { return this.id; };
  DFile.prototype.getBlob = function () { var b = this.blob; return { getBytes: function () { return b.bytes.slice(); } }; };
  var folder = { getId: function () { return 'folder1'; }, createFile: function (blob) { return new DFile(blob); } };
  g.DriveApp = { createFolder: function () { return folder; }, getFolderById: function () { return folder; },
    getFileById: function (id) { if (!drive[id]) throw new Error('no existe'); return drive[id]; } };
  // Por defecto Google Books "no conoce" el libro. Tests/preview pueden reemplazar __mock.books_api.
  g.UrlFetchApp = { fetch: function (url) {
    var body = (g.__mock.books_api || function () { return { totalItems: 0 }; })(url);
    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify(body); } };
  } };
  g.ContentService = {
    MimeType: { JSON: 'application/json' },
    createTextOutput: function (s) {
      var o = { text: s, type: 'text/plain' };
      return { setMimeType: function (t) { o.type = t; return this; }, getContent: function () { return o.text; }, getMimeType: function () { return o.type; } };
    }
  };
  g.Logger = { log: function () { if (g.console) console.log.apply(console, arguments); } };
  g.__mock = { books: books, props: props, cache: cache, drive: drive };
})(typeof globalThis !== 'undefined' ? globalThis : this);
