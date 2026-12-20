class Sketch {
  static version = '0.9.0';

  // Sketch speaks the same language as LiteView's Sketch engine: same tags, same expression grammar,
  // same value rules, same filters. Expressions are parsed, never handed to the JS engine.

  static MAX_SOURCE = 4 * 1024 * 1024;
  static MAX_BLOCK_DEPTH = 100;
  static MAX_EXPR_DEPTH = 100;
  static MAX_EXPR_LEN = 16 * 1024;
  static MAX_FILTER_ARGS = 16;
  static MAX_TIME = 8640000000000;

  static _ParseError = class extends Error {};

  // ─── Values ─────────────────────────────────────────────────────────────────
  // nil is null or undefined. A Hash is a plain object, an Array is an Array.

  static _isHash(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date); }

  static _has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  static _len(s) {
    let n = s.length;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        const d = s.charCodeAt(i + 1);
        if (d >= 0xDC00 && d <= 0xDFFF) { n--; i++; }
      }
    }
    return n;
  }

  static _t(v) {
    if (v == null || v === false) return false;
    if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
    if (typeof v === 'string') return v.length !== 0;
    return true;
  }

  // Float#to_s as the Ruby side prints it: integers without a fraction, e-notation outside 1e-4..1e16
  static _num(n) {
    if (Number.isNaN(n)) return 'NaN';
    if (!Number.isFinite(n)) return n < 0 ? '-Infinity' : 'Infinity';
    if (n === 0) return '0';
    const a = Math.abs(n);
    if (Number.isInteger(n) && a < 1e16) return String(n);
    if (a >= 1e-4 && a < 1e16) return String(n);
    const [m, e] = n.toExponential().split('e');
    const sign = e[0] === '-' ? '-' : '+';
    const digits = e.replace(/^[+-]/, '').padStart(2, '0');
    return (m.includes('.') ? m : m + '.0') + 'e' + sign + digits;
  }

  static _inspect(v) {
    if (v == null) return 'nil';
    if (typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(x => this._inspect(x)).join(', ') + ']';
    if (this._isHash(v)) {
      const ks = Object.keys(v);
      return ks.length ? '{' + ks.map(k => JSON.stringify(k) + ' => ' + this._inspect(v[k])).join(', ') + '}' : '{}';
    }
    return this._str(v);
  }

  // the string a value prints as (nil is empty)
  static _str(v) {
    if (v == null) return '';
    switch (typeof v) {
      case 'string': return v;
      case 'number': return this._num(v);
      case 'boolean': return v ? 'true' : 'false';
    }
    if (v instanceof Date) return v.toISOString();
    return this._inspect(v);
  }

  static _escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  static escape(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, c => this._escapeMap[c]);
  }

  static _esc(s) { return /[&<>"']/.test(s) ? s.replace(/[&<>"']/g, c => this._escapeMap[c]) : s; }

  // System values start with `$`; the data's own value of that name wins. `$now`: the Unix time when the render began.
  // `$template`: options.template, the name of the page.
  static clock = () => Math.floor(Date.now() / 1000);
  static _v(sc, name) {
    if (this._has(sc, name)) return sc[name];
    return name === "$now" ? this._now : name === "$template" ? this._template : undefined;
  }

  static _get(o, name) {
    const len = name === 'length' || name === 'size';
    if (typeof o === 'string') return len ? this._len(o) : undefined;
    if (Array.isArray(o)) return len ? o.length : undefined;
    if (this._isHash(o)) {
      if (this._has(o, name)) return o[name];
      return len ? Object.keys(o).length : undefined;
    }
    return undefined;
  }

  static _idx(o, k) {
    if (Array.isArray(o)) return Number.isInteger(k) && k >= 0 && k < o.length ? o[k] : undefined;
    if (this._isHash(o)) return typeof k === 'string' && this._has(o, k) ? o[k] : undefined;
    return undefined;
  }

  static _eq(a, b) {
    if (a == null || b == null) return a == null && b == null;
    if (a === b) return true;
    if (typeof a !== typeof b) return false;
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) return false;
      return a.every((x, i) => this._eq(x, b[i]));
    }
    if (this._isHash(a)) {
      if (!this._isHash(b)) return false;
      const ka = Object.keys(a);
      return ka.length === Object.keys(b).length && ka.every(k => this._has(b, k) && this._eq(a[k], b[k]));
    }
    return false;
  }

  static _ne(a, b) { return !this._eq(a, b); }

  // -1, 0, 1, or null when the two values cannot be ordered
  static _cmp(a, b) {
    if (typeof a === 'number' && typeof b === 'number') {
      if (Number.isNaN(a) || Number.isNaN(b)) return null;
      return a > b ? 1 : a < b ? -1 : 0;
    }
    if (typeof a === 'string' && typeof b === 'string') {
      const n = Math.min(a.length, b.length);
      const fold = u => u >= 0xE000 ? u - 0x800 : u >= 0xD800 ? u + 0x2000 : u;
      for (let i = 0; i < n; i++) {
        const x = a.charCodeAt(i), y = b.charCodeAt(i);
        if (x !== y) return fold(x) > fold(y) ? 1 : -1;
      }
      return a.length > b.length ? 1 : a.length < b.length ? -1 : 0;
    }
    return null;
  }

  static _lt(a, b) { const c = this._cmp(a, b); return c !== null && c < 0; }
  static _le(a, b) { const c = this._cmp(a, b); return c !== null && c <= 0; }
  static _gt(a, b) { const c = this._cmp(a, b); return c !== null && c > 0; }
  static _ge(a, b) { const c = this._cmp(a, b); return c !== null && c >= 0; }

  static _n(v) { return v == null ? 0 : typeof v === 'number' ? v : NaN; }

  static _add(a, b) {
    if (typeof a === 'string' || typeof b === 'string') return this._str(a) + this._str(b);
    return this._n(a) + this._n(b);
  }
  static _sub(a, b) { return this._n(a) - this._n(b); }
  static _mul(a, b) { return this._n(a) * this._n(b); }
  static _div(a, b) { return this._n(a) / this._n(b); }
  static _mod(a, b) { return this._n(a) % this._n(b); }
  static _neg(v) { return typeof v === 'number' ? -v : NaN; }

  static _cls(v) {
    if (v == null) return 'NilClass';
    if (Array.isArray(v)) return 'Array';
    switch (typeof v) {
      case 'string': return 'String';
      case 'number': return Number.isInteger(v) ? 'Integer' : 'Float';
      case 'boolean': return v ? 'TrueClass' : 'FalseClass';
    }
    return this._isHash(v) ? 'Hash' : 'Object';
  }

  static _loopErr(what, v, src) { return `[Sketch error: ${what}, got ${this._cls(v)} for: ${src}]`; }

  // ─── Filters ────────────────────────────────────────────────────────────────

  // a number as a filter reads it: numbers, nil (0), booleans, numeric strings; null otherwise
  static _toNum(v) {
    if (typeof v === 'number') return Number.isNaN(v) ? null : v;
    if (v == null || v === false) return 0;
    if (v === true) return 1;
    if (typeof v === 'string') {
      if (v.length > 63) return null;
      const s = v.replace(/^[ \t\n]+|[ \t\n]+$/g, '');
      if (s === '') return 0;
      if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return Number(s);
      let m = /^([+-]?)(inf(?:inity)?)$/i.exec(s);
      if (m) return m[1] === '-' ? -Infinity : Infinity;
      m = /^([+-]?)0[xX]([0-9a-fA-F]*)(?:\.([0-9a-fA-F]*))?(?:[pP]([+-]?\d+))?$/.exec(s);
      if (m && (m[2] || m[3])) {
        const v = parseInt((m[2] || '') + (m[3] || '') || '0', 16) * 2 ** (Number(m[4] || 0) - 4 * (m[3] || '').length);
        return m[1] === '-' ? -v : v;
      }
      return null;
    }
    return null;
  }

  static _invalidNum(v) { return `[invalid number: ${this._str(v)}]`; }
  static _invalidDate(v) { return `[invalid date: ${this._str(v)}]`; }

  static _argInt(a, i, dflt, lo, hi) {
    if (i >= a.length) return dflt;
    const d = this._toNum(a[i]);
    if (d === null) return dflt;
    return Math.trunc(Math.min(hi, Math.max(lo, d)));
  }

  // "%.*f" as Ruby formats it: a port of ruby_dtoa in mode 3 (David Gay's dtoa with Ruby's half-even
  // patch). Up to 14 digits it works in floating point and, when it cannot tell which side of a tie a
  // value is on, rounds half to even on the digit string. Otherwise the exact binary value is rounded.
  static _fixed(d, dec) {
    if (!Number.isFinite(d)) return Number.isNaN(d) ? 'NaN' : d < 0 ? '-Inf' : 'Inf';
    const q = (d === 0 ? '0' : this._scaled(Math.abs(d), dec)).padStart(dec + 1, '0');
    return (d < 0 ? '-' : '') + (dec ? q.slice(0, -dec) + '.' + q.slice(-dec) : q);
  }

  static _TENS = [1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22];
  static _BIGTENS = [1e16, 1e32, 1e64, 1e128, 1e256];

  // the digits of round(a * 10^dec), a > 0
  static _scaled(a, dec) {
    const T = this._TENS, B = this._BIGTENS;
    const buf = new DataView(new ArrayBuffer(8));
    buf.setFloat64(0, a);
    const biased = (buf.getUint32(0) >>> 20) & 0x7ff;
    let half = false;
    if (biased !== 0) {
      const i0 = biased - 1023;
      buf.setUint32(0, (buf.getUint32(0) & 0x000fffff) | 0x3ff00000);
      const d2 = buf.getFloat64(0);
      const est = (d2 - 1.5) * 0.289529654602168 + 0.1760912590558 + i0 * 0.301029995663981;
      let k = Math.trunc(est);
      if (est < 0 && est !== k) k--;
      let kCheck = true;
      if (k >= 0 && k <= 22) { if (a < T[k]) k--; kCheck = false; }
      let ilim = dec + k + 1;
      if (ilim >= 0 && ilim <= 14) {
        let d = a, ieps = 2, i = 0, failed = false;
        if (k > 0) {
          let ds = T[k & 15], j = k >> 4;
          if (j & 16) { j &= 15; d /= B[4]; ieps++; }
          for (; j; j >>= 1, i++) if (j & 1) { ieps++; ds *= B[i]; }
          d /= ds;
        } else if (k < 0) {
          const j1 = -k;
          d *= T[j1 & 15];
          for (let j = j1 >> 4; j; j >>= 1, i++) if (j & 1) { ieps++; d *= B[i]; }
        }
        if (kCheck && d < 1 && ilim > 0) {
          if (ilim - 1 <= 0) failed = true;
          else { ilim--; k--; d *= 10; ieps++; }
        }
        if (!failed) {
          let eps = (ieps * d + 7) * 2 ** -52;
          if (ilim === 0) {
            d -= 5;
            if (d > eps) return '1';
            if (d < -eps) return '0';
          } else {
            eps *= T[ilim - 1];
            const digs = [];
            for (let n = 1; ; n++, d *= 10) {
              const L = Math.trunc(d);
              d -= L;
              if (d === 0) ilim = n;
              digs.push(L);
              if (n === ilim) {
                let bump = false;
                if (d > 0.5 + eps) bump = true;
                else if (d < 0.5 - eps) bump = false;
                else { half = true; if (L & 1) bump = true; else break; }
                let r = digs;
                if (bump) {
                  let x = r.length - 1;
                  while (x >= 0 && r[x] === 9) x--;
                  if (x < 0) { r = [1]; k++; }
                  else { r = r.slice(0, x); r.push(digs[x] + 1); }
                }
                return r.join('').padEnd(k + 1 + dec, '0');
              }
            }
          }
        }
      }
    }
    return this._exactScaled(a, dec, half);
  }

  // round(a * 10^dec) from the exact binary value of a, as a digit string. Ties go to even; with
  // half set, a value above a tie also goes to even.
  static _exactScaled(a, dec, half = false) {
    const buf = new DataView(new ArrayBuffer(8));
    buf.setFloat64(0, a);
    const bits = buf.getBigUint64(0);
    const exp = Number((bits >> 52n) & 0x7ffn);
    let m = bits & 0xfffffffffffffn;
    if (exp !== 0) m |= 1n << 52n;
    const e = exp === 0 ? -1074 : exp - 1075;
    const scaled = m * 10n ** BigInt(dec);
    if (e >= 0) return (scaled << BigInt(e)).toString();
    const k = BigInt(-e);
    let q = scaled >> k;
    const rem = scaled - (q << k);
    const mid = 1n << (k - 1n);
    const odd = (q & 1n) === 1n;
    if ((rem > mid && (odd || !half)) || (rem === mid && odd)) q += 1n;
    return q.toString();
  }

  static _seps(loc) {
    const l = typeof loc === 'string' ? loc : 'de-DE';
    let lang = '';
    for (let i = 0; i < l.length && i < 7; i++) {
      if (l[i] === '-' || l[i] === '_') break;
      lang += l[i];
    }
    const dot = 'de es it nl pt tr id da el ro hr sl is'.split(' ');
    const nbsp = 'ru pl cs sv nb no fi uk bg sk hu lt lv et'.split(' ');
    if (lang === 'fr') return [' ', ','];
    if (lang === 'de' && l.length >= 5 && l.slice(3, 5) === 'CH') return ['’', '.'];
    if (dot.includes(lang)) return ['.', ','];
    if (nbsp.includes(lang)) return [' ', ','];
    return [',', '.'];
  }

  static _tm(v, seconds) {
    const pick = d => ({ y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds() });
    if (v instanceof Date) {
      const t = v.getTime() / 1000;
      return Math.abs(t) < this.MAX_TIME ? pick(v) : null;
    }
    if (typeof v === 'string' && !seconds) {
      if (v.length >= 64) return null;
      const m = /^[ \t\n]*([+-]?\d+)-[ \t\n]*([+-]?\d+)-[ \t\n]*([+-]?\d+)(?:[T ]+[ \t\n]*([+-]?\d+)(?::[ \t\n]*([+-]?\d+)(?::[ \t\n]*([+-]?\d+))?)?)?/.exec(v);
      if (!m) return null;
      return { y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0) };
    }
    const d = this._toNum(v);
    if (d === null) return null;
    const secs = seconds ? Math.trunc(d) : Math.floor(d / 1000);
    if (!(secs > -this.MAX_TIME && secs < this.MAX_TIME)) return null;
    return pick(new Date(secs * 1000));
  }

  static _date(v, a, seconds) {
    const t = this._tm(v, seconds);
    if (!t) return this._invalidDate(v);
    const f = a.length > 0 ? this._str(a[0]) : 'YYYY-MM-DD';
    const p2 = n => String(n).padStart(2, '0');
    let r = '';
    for (let i = 0; i < f.length;) {
      const s4 = f.substr(i, 4), s2 = f.substr(i, 2);
      if (s4 === 'YYYY') { r += t.y; i += 4; }
      else if (s2 === 'YY') { r += p2(t.y % 100); i += 2; }
      else if (s2 === 'MM') { r += p2(t.mo); i += 2; }
      else if (s2 === 'DD') { r += p2(t.d); i += 2; }
      else if (s2 === 'HH') { r += p2(t.h); i += 2; }
      else if (s2 === 'mm') { r += p2(t.mi); i += 2; }
      else if (s2 === 'ss') { r += p2(t.s); i += 2; }
      else { r += f[i++]; }
    }
    return r;
  }

  static _iso(v, div) {
    const d = this._toNum(v);
    if (d !== null && Number.isFinite(d) && Math.abs(d) < 1e18) {
      const secs = Math.floor(Math.floor(d) / div);
      if (secs > -this.MAX_TIME && secs < this.MAX_TIME) {
        const t = new Date(secs * 1000);
        const y = t.getUTCFullYear();
        if (y >= 0 && y <= 9999) return t.toISOString().slice(0, 19) + 'Z';
      }
    }
    return this._invalidDate(v);
  }

  static _filters = {
    upper:      (v) => Sketch._str(v).toUpperCase(),
    lower:      (v) => Sketch._str(v).toLowerCase(),
    trim:       (v) => Sketch._str(v).replace(/^[ \t\n\v\f\r]+/, '').replace(/[ \t\n\v\f\r\0]+$/, ''),
    capitalize: (v) => {
      const s = Sketch._str(v);
      if (s === '') return s;
      const first = String.fromCodePoint(s.codePointAt(0));
      return first.toUpperCase() + s.slice(first.length);
    },
    length:     (v) => typeof v === 'string' ? Sketch._len(v) : Array.isArray(v) ? v.length : Sketch._isHash(v) ? Object.keys(v).length : 0,
    default:    (v, ...a) => (v == null || v === '') ? (a.length ? a[0] : '') : v,
    json:       (v, ...a) => {
      const n = Sketch._argInt(a, 0, 2, 0, 16);
      const out = JSON.stringify(v === undefined ? null : v, null, n > 0 ? 1 : 0) ?? 'null';
      return n > 1 ? out.replace(/^ +/gm, sp => ' '.repeat(sp.length * n)) : out;
    },
    round:      (v, ...a) => {
      const d = Sketch._toNum(v);
      if (d === null) return Sketch._invalidNum(v);
      const dec = Sketch._argInt(a, 0, 0, 0, 20);
      if (!Number.isFinite(d) || Math.abs(d) >= 1e21) return Sketch._num(d);
      return Sketch._fixed(d, dec);
    },
    currency:   (v, ...a) => {
      const d = Sketch._toNum(v);
      if (d === null) return Sketch._invalidNum(v);
      const sym = a.length > 0 ? Sketch._str(a[0]) : '€';
      const dec = Sketch._argInt(a, 1, 2, 0, 20);
      if (!Number.isFinite(d) || Math.abs(d) >= 1e21) return sym + Sketch._num(d);
      const [grp, dsep] = Sketch._seps(a.length > 2 ? a[2] : null);
      const num = Sketch._fixed(Math.abs(d), dec);
      const dot = num.indexOf('.');
      const int = dot < 0 ? num : num.slice(0, dot);
      let r = sym + (d < 0 ? '-' : '');
      for (let i = 0; i < int.length; i++) {
        if (i > 0 && (int.length - i) % 3 === 0) r += grp;
        r += int[i];
      }
      return dot < 0 ? r : r + dsep + num.slice(dot + 1);
    },
    numunits:   (v) => {
      const n = Sketch._toNum(v);
      if (n === null) return Sketch._invalidNum(v);
      if (n >= 1e9) return Sketch._fixed(n / 1e9, 2) + 'B';
      if (n >= 1e6) return Sketch._fixed(n / 1e6, 2) + 'M';
      if (n >= 1e3) return Sketch._fixed(n / 1e3, 2) + 'K';
      return Sketch._num(n);
    },
    date:       (v, ...a) => Sketch._date(v, a, false),
    unixdate:   (v, ...a) => Sketch._date(v, a, true),
    iso8601:    (v) => Sketch._iso(v, 1),
    iso8601ms:  (v) => Sketch._iso(v, 1000),
    nonascii:   (v) => typeof v === 'string' && /[^\x00-\x7f]/.test(v),
    contains:   (v, ...a) => a.length > 0 && Sketch._str(v).includes(Sketch._str(a[0])),
  };

  static registerFilter(name, fn) {
    if (!/^\w+$/.test(name)) throw new Error('bad filter name');
    this._filters[name] = fn;
  }

  // ─── Registries ─────────────────────────────────────────────────────────────

  static _templates = {};
  static _pathCache = new Map();
  static _constants = {};
  static _compiled = new Map();

  static registerTemplate(name, str) {
    this._templates[name] = str;
    this._compiled.clear();
  }

  // A compile-time constant: a name that is not a loop variable resolves to it before the data does.
  static constant(name, value) {
    this._constants[name] = value;
    this._compiled.clear();
  }

  static templateURLPrefix = '/templates/';
  static templateURLSuffix = '.tpl.html';

  // Fetch a template for {include path:name} so sync render() can use it.
  static async prefetch(name) {
    if (this._pathCache.has(name)) return;
    const resolved = await this._fetchPath(name);
    if (resolved.error) throw new Error(resolved.error);
  }

  static prefetchAll(...names) {
    return Promise.all(names.map(n => this.prefetch(n))).then(() => {});
  }

  static _checkPath(name) {
    if (name === '' || name.includes('\0') || name.startsWith('/') || name.split('/').includes('..')) {
      throw new this._ParseError(`invalid include path '${name}'`);
    }
  }

  static async _fetchPath(name) {
    if (this._pathCache.has(name)) return { str: this._pathCache.get(name) };
    try {
      this._checkPath(name);
      const res = await fetch(this.templateURLPrefix + name + this.templateURLSuffix);
      if (!res.ok) return { error: `[Sketch error: cannot read template path '${name}': ${res.status} ${res.statusText}]` };
      const str = await res.text();
      this._pathCache.set(name, str);
      this._compiled.clear();
      return { str };
    } catch (e) {
      return { error: `[Sketch error: ${e instanceof this._ParseError ? e.message : `cannot read template path '${name}': ${e.message}`}]` };
    }
  }

  static _resolveInclude(source, value) {
    if (source === 'key') {
      if (!this._has(this._templates, value)) throw new this._ParseError(`no template registered for key '${value}'`);
      return this._templates[value];
    }
    this._checkPath(value);
    if (!this._pathCache.has(value)) {
      throw new this._ParseError(`template path '${value}' is not loaded (use renderAsync, compileAsync or prefetch)`);
    }
    return this._pathCache.get(value);
  }

  // ─── Inline Template Preservation ──────────────────────────────────────────

  static _preserved = new Map();
  static _counter = 0;
  static PLACEHOLDER = '__SKETCH_PRESERVE__';
  static PLACEHOLDER_RE = /__SKETCH_PRESERVE__(\d+)__/g;

  static _decodeEntities(str) {
    const txt = document.createElement('textarea');
    txt.innerHTML = str;
    return txt.value;
  }

  static preserve(html, selector) {
    const tmp = document.createElement('template');
    tmp.innerHTML = html;

    tmp.content.querySelectorAll('script:not([flow-script]):not([flow]):not([flow-link]):not([flow-form]):not([flow-template])').forEach(el => {
      const id = this._counter++;
      this._preserved.set(id, el.innerHTML);
      el.innerHTML = `${this.PLACEHOLDER}${id}__`;
    });

    tmp.content.querySelectorAll('[flow],[flow-link],[flow-form],[flow-template]').forEach(el => {
      const attrVal =
        el.getAttribute('flow') ||
        el.getAttribute('flow-link') ||
        el.getAttribute('flow-form') ||
        el.getAttribute('flow-template') || '';
      if (selector && !selector(attrVal)) return;
      const id = this._counter++;
      this._preserved.set(id, el.innerHTML);
      el.innerHTML = `${this.PLACEHOLDER}${id}__`;
    });

    return tmp.innerHTML
      .replace(/(\{\{\{[\s\S]*?\}\}\}|\{\{[\s\S]*?\}\}|\{[^}]*\})/g,
        token => this._decodeEntities(token));
  }

  static restore(html) {
    return html.replace(this.PLACEHOLDER_RE, (match, id) => {
      const content = this._preserved.get(Number(id));
      return content !== undefined ? content : match;
    });
  }

  // ─── Tokenizer ──────────────────────────────────────────────────────────────

  static _TAG_RE = /(\{\{\{[\s\S]*?\}\}\}|\{\{[\s\S]*?\}\}|(?<!\$)\{\/?\w+[^}]*\})/;

  static _strip(s) { return s.replace(/^[ \t\n\v\f\r]+/, '').replace(/[ \t\n\v\f\r\0]+$/, ''); }

  static _tokenize(src) {
    if (typeof src !== 'string') throw new Error('template must be a String');
    if (src.length > this.MAX_SOURCE) throw new Error('template too large');
    const toks = [];
    src.split(this._TAG_RE).forEach((part, i) => {
      if (i % 2 === 1) toks.push(this._tagToken(part));
      else if (part !== '') toks.push(['text', part]);
    });
    return toks;
  }

  static _tagToken(raw) {
    if (raw.startsWith('{{{')) return ['raw', this._strip(raw.slice(3, -3))];
    if (raw.startsWith('{{')) return ['esc', this._strip(raw.slice(2, -2))];
    const inner = this._strip(raw.slice(1, -1));
    const ws = inner.search(/[ \t\n\v\f\r]/);
    const kw = ws < 0 ? inner : inner.slice(0, ws);
    const rest = ws < 0 ? '' : this._strip(inner.slice(ws).replace(/^[ \t\n\v\f\r]+/, ''));
    switch (kw) {
      case 'if': return ['if', rest];
      case 'elseif': return ['elseif', rest];
      case 'else': return ['else'];
      case '/if': return ['endif'];
      case 'forelse': return ['forelse'];
      case '/foreach': return ['endforeach'];
      case '/forin': return ['endforin'];
      case 'yield': return ['yield'];
      case 'foreach':
      case 'forin': {
        const m = rest.match(/^([\s\S]+?)[ \t\n\v\f\r]+as[ \t\n\v\f\r]+(\w+)$/);
        return m ? [kw, this._strip(m[1]), m[2]] : ['error', `invalid ${kw}: ${raw}`];
      }
      case 'include': {
        const c = rest.indexOf(':');
        if (c < 0) return ['error', `include requires a source prefix (key:, path:): ${raw}`];
        const source = this._strip(rest.slice(0, c));
        if (source !== 'key' && source !== 'path') return ['error', `unknown include source '${source}', expected key or path`];
        return ['include', source, this._strip(rest.slice(c + 1))];
      }
      default: return ['text', raw];
    }
  }

  // ─── Expression parser ──────────────────────────────────────────────────────

  static _ExprParser = class {
    static KEYWORDS = { true: true, false: false, null: null, undefined: null, nil: null };
    static EQ = { '==': 'eq', '!=': 'ne' };
    static REL = { '<': 'lt', '<=': 'le', '>': 'gt', '>=': 'ge' };
    static ADD = { '+': 'add', '-': 'sub' };
    static MUL = { '*': 'mul', '/': 'div', '%': 'mod' };

    constructor(src, compiler) {
      const S = Sketch;
      if (src.length * 3 > S.MAX_EXPR_LEN && new TextEncoder().encode(src).length > S.MAX_EXPR_LEN) {
        throw new S._ParseError('expression too long');
      }
      this.c = compiler;
      this.toks = this.lex(src);
      this.i = 0;
      this.depth = 0;
    }

    fail(msg) { throw new Sketch._ParseError(msg); }

    parseFull() {
      if (this.toks.length === 0) this.fail('empty expression');
      let e = this.ternary();
      e = this.filters(e);
      if (this.i < this.toks.length) this.fail(`unexpected '${this.toks[this.i][1]}'`);
      return e;
    }

    lex(src) {
      const toks = [];
      let i = 0;
      const rules = [
        [/[ \t\r\n\f\v]+/y, null],
        [/\d+\.\d+|\d+/y, m => toks.push(['num', Number(m[0])])],
        [/'((?:[^'\\]|\\[\s\S])*)'/y, m => toks.push(['str', this.unescape(m[1])])],
        [/"((?:[^"\\]|\\[\s\S])*)"/y, m => toks.push(['str', this.unescape(m[1])])],
        [/[A-Za-z_$][\w$]*/y, m => toks.push(['id', m[0]])],
        [/===|!==|==|!=|<=|>=|&&|\|\||[-+*\/%<>!?:.,\[\]()|]/y, m => {
          toks.push(['op', m[0] === '===' ? '==' : m[0] === '!==' ? '!=' : m[0]]);
        }],
      ];
      while (i < src.length) {
        let hit = false;
        for (const [re, fn] of rules) {
          re.lastIndex = i;
          const m = re.exec(src);
          if (m) { if (fn) fn(m); i = re.lastIndex; hit = true; break; }
        }
        if (!hit) this.fail(`unexpected character '${String.fromCodePoint(src.codePointAt(i))}'`);
      }
      return toks;
    }

    unescape(s) {
      return s.replace(/\\([\s\S])/g, (_, c) => c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c);
    }

    peekOp(s) { const t = this.toks[this.i]; return !!t && t[0] === 'op' && t[1] === s; }
    accept(s) { if (!this.peekOp(s)) return false; this.i++; return true; }
    expect(s) { if (!this.accept(s)) this.fail(`expected '${s}'`); }
    enter() { if (++this.depth > Sketch.MAX_EXPR_DEPTH) this.fail('expression nested too deeply'); }
    leave() { this.depth--; }

    ternary() {
      this.enter();
      const c = this.logicalOr();
      let r = c;
      if (this.accept('?')) {
        const a = this.ternary();
        this.expect(':');
        const b = this.ternary();
        r = ['cond', c, a, b];
      }
      this.leave();
      return r;
    }

    logicalOr() {
      let l = this.logicalAnd();
      while (this.accept('||')) l = ['or', l, this.logicalAnd()];
      return l;
    }

    logicalAnd() {
      let l = this.equality();
      while (this.accept('&&')) l = ['and', l, this.equality()];
      return l;
    }

    level(ops, next) {
      let l = next();
      for (;;) {
        const t = this.toks[this.i];
        const op = t && t[0] === 'op' && Object.prototype.hasOwnProperty.call(ops, t[1]) && ops[t[1]];
        if (!op) break;
        this.i++;
        l = ['bin', op, l, next()];
      }
      return l;
    }

    equality() { return this.level(Sketch._ExprParser.EQ, () => this.relational()); }
    relational() { return this.level(Sketch._ExprParser.REL, () => this.additive()); }
    additive() { return this.level(Sketch._ExprParser.ADD, () => this.multiplicative()); }
    multiplicative() { return this.level(Sketch._ExprParser.MUL, () => this.unary()); }

    unary() {
      this.enter();
      let r;
      if (this.accept('!')) r = ['not', this.unary()];
      else if (this.accept('-')) {
        const o = this.unary();
        r = o[0] === 'lit' && typeof o[1] === 'number' ? ['lit', -o[1]] : ['neg', o];
      } else r = this.postfix();
      this.leave();
      return r;
    }

    postfix() {
      let e = this.primary();
      for (;;) {
        if (this.accept('.')) {
          const t = this.toks[this.i];
          if (!(t && t[0] === 'id')) this.fail("expected a name after '.'");
          this.i++;
          if (this.peekOp('(')) this.fail(`method calls are not supported: .${t[1]}(...)`);
          e = ['get', e, t[1]];
        } else if (this.accept('[')) {
          const k = this.ternary();
          this.expect(']');
          e = k[0] === 'lit' && typeof k[1] === 'string' ? ['get', e, k[1]] : ['idx', e, k];
        } else if (this.peekOp('(')) {
          this.fail('function calls are not supported');
        } else break;
      }
      return e;
    }

    primary() {
      const t = this.toks[this.i];
      if (!t) this.fail('unexpected end of expression');
      this.i++;
      switch (t[0]) {
        case 'num': case 'str': return ['lit', t[1]];
        case 'id': {
          const K = Sketch._ExprParser.KEYWORDS;
          if (Object.prototype.hasOwnProperty.call(K, t[1])) return ['lit', K[t[1]]];
          const b = this.c.lookup(t[1]);
          if (b !== null) return ['local', b];
          if (Sketch._has(Sketch._constants, t[1])) return ['const', t[1]];
          return ['var', t[1]];
        }
        default:
          if (t[1] === '(') {
            let e = this.ternary();
            e = this.filters(e);
            this.expect(')');
            return e;
          }
          this.fail(`unexpected '${t[1]}'`);
      }
    }

    filters(e) {
      while (this.accept('|')) {
        const t = this.toks[this.i];
        if (!(t && t[0] === 'id')) this.fail('expected a filter name');
        this.i++;
        const args = [];
        while (this.accept(':')) args.push(this.unary());
        if (args.length > Sketch.MAX_FILTER_ARGS) this.fail('too many filter arguments');
        if (!Sketch._has(Sketch._filters, t[1])) this.fail(`unknown filter '${t[1]}'`);
        e = ['filter', t[1], e, args];
      }
      return e;
    }
  };

  // ─── Compiler: tokens to a JS function ──────────────────────────────────────

  static _Compiler = class {
    constructor() {
      this.env = [];
      this.stack = [];
      this.depth = 0;
      this.uid = 0;
      this.ntmp = 0;
    }

    lookup(name) {
      for (let i = this.env.length - 1; i >= 0; i--) {
        if (Sketch._has(this.env[i], name)) return this.env[i][name];
      }
      return null;
    }

    tmp() { return `__t${this.ntmp++}`; }
    err(msg) { return `[Sketch error: ${msg}]`; }

    compile(src) {
      const [stmts] = this.body(new Sketch._Tokens(Sketch._tokenize(src)), []);
      const lines = [];
      this.emit(stmts, lines);
      const temps = this.ntmp ? `let ${Array.from({ length: this.ntmp }, (_, i) => `__t${i}`).join(',')};` : '';
      return new Function('S', '__sc', '__y', `let __o = '';${temps}\n${lines.join('\n')}\nreturn __o;`);
    }

    expr(text) { return new Sketch._ExprParser(text, this).parseFull(); }

    body(ts, stops) {
      if (++this.depth > Sketch.MAX_BLOCK_DEPTH) throw new Error('blocks nested too deeply');
      const out = [];
      let stop = null;
      for (let t; (t = ts.next());) {
        const type = t[0];
        if (stops.includes(type)) { stop = t; break; }
        switch (type) {
          case 'text': out.push(['text', t[1]]); break;
          case 'error': out.push(['text', this.err(t[1])]); break;
          case 'esc': case 'raw': out.push(this.outputStmt(t[1], type === 'esc')); break;
          case 'yield': out.push(['yield']); break;
          case 'if': out.push(...this.ifStmt(t, ts)); break;
          case 'foreach': case 'forin': out.push(...this.loopStmt(t, ts)); break;
          case 'include': out.push(...this.includeStmts(t)); break;
          default: out.push(['text', this.err(`${type} without a matching open tag`)]);
        }
      }
      this.depth--;
      return [this.coalesce(out), stop];
    }

    coalesce(stmts) {
      const out = [];
      for (const s of stmts) {
        const last = out[out.length - 1];
        if (s[0] === 'text' && last && last[0] === 'text') out[out.length - 1] = ['text', last[1] + s[1]];
        else out.push(s);
      }
      return out;
    }

    outputStmt(text, esc) {
      try { return ['out', this.expr(text), esc]; }
      catch (e) { if (e instanceof Sketch._ParseError) return ['text', this.err(e.message)]; throw e; }
    }

    guarded(text, pre) {
      try { return this.expr(text); }
      catch (e) {
        if (!(e instanceof Sketch._ParseError)) throw e;
        pre.push(['text', this.err(e.message)]);
        return ['lit', null];
      }
    }

    ifStmt(t, ts) {
      const pre = [];
      const branches = [];
      let els = null;
      let cond = this.guarded(t[1], pre);
      for (;;) {
        const [stmts, stop] = this.body(ts, ['elseif', 'else', 'endif']);
        branches.push([cond, stmts]);
        if (stop === null) { pre.push(['text', this.err('unclosed block: if')]); break; }
        if (stop[0] === 'elseif') cond = this.guarded(stop[1], pre);
        else if (stop[0] === 'else') {
          const [e2, stop2] = this.body(ts, ['endif']);
          els = e2;
          if (stop2 === null) pre.push(['text', this.err('unclosed block: if')]);
          break;
        } else break;
      }
      return [...pre, ['if', branches, els]];
    }

    loopStmt(t, ts) {
      const kind = t[0];
      const pre = [];
      const coll = this.guarded(t[1], pre);
      const item = `__l${this.uid++}`, idx = `__l${this.uid++}`;
      this.env.push({ [t[2]]: item, [`${t[2]}_i`]: idx });
      const close = kind === 'foreach' ? 'endforeach' : 'endforin';
      let [stmts, stop] = this.body(ts, ['forelse', close]);
      this.env.pop();
      let els = null;
      if (stop && stop[0] === 'forelse') [els, stop] = this.body(ts, [close]);
      if (stop === null) pre.push(['text', this.err(`unclosed block: ${kind}`)]);
      return [...pre, [kind, coll, item, idx, stmts, els, t[1]]];
    }

    includeStmts(t) {
      const key = `${t[1]}:${t[2]}`;
      if (this.stack.includes(key)) return [['text', this.err(`circular include detected: ${key}`)]];
      try {
        const str = Sketch._resolveInclude(t[1], t[2]);
        this.stack.push(key);
        const [stmts] = this.body(new Sketch._Tokens(Sketch._tokenize(str)), []);
        this.stack.pop();
        return stmts;
      } catch (e) {
        if (e instanceof Sketch._ParseError) return [['text', this.err(e.message)]];
        throw e;
      }
    }

    // ── code generation ──

    ex(a) {
      switch (a[0]) {
        case 'lit': {
          const v = a[1];
          if (v === null || v === undefined) return 'undefined';
          if (typeof v === 'number') return v < 0 || Object.is(v, -0) ? `(${v})` : String(v);
          return JSON.stringify(v);
        }
        case 'local': return a[1];
        case 'const': return `S._constants[${JSON.stringify(a[1])}]`;
        case 'var': return `S._v(__sc,${JSON.stringify(a[1])})`;
        case 'get': return `S._get(${this.ex(a[1])},${JSON.stringify(a[2])})`;
        case 'idx': return `S._idx(${this.ex(a[1])},${this.ex(a[2])})`;
        case 'not': return `!S._t(${this.ex(a[1])})`;
        case 'neg': return `S._neg(${this.ex(a[1])})`;
        case 'and': { const t = this.tmp(); return `(S._t(${t}=${this.ex(a[1])})?${this.ex(a[2])}:${t})`; }
        case 'or': { const t = this.tmp(); return `(S._t(${t}=${this.ex(a[1])})?${t}:${this.ex(a[2])})`; }
        case 'cond': return `(S._t(${this.ex(a[1])})?${this.ex(a[2])}:${this.ex(a[3])})`;
        case 'bin': return `S._${a[1]}(${this.ex(a[2])},${this.ex(a[3])})`;
        case 'filter': return `S._filters[${JSON.stringify(a[1])}](${[a[2], ...a[3]].map(x => this.ex(x)).join(',')})`;
      }
    }

    emit(stmts, lines) {
      for (const s of stmts) {
        switch (s[0]) {
          case 'text': lines.push(`__o+=${JSON.stringify(s[1])};`); break;
          case 'yield': lines.push('__o+=__y==null?"":__y;'); break;
          case 'out': lines.push(`__o+=${s[2] ? 'S._esc(S._str(' + this.ex(s[1]) + '))' : 'S._str(' + this.ex(s[1]) + ')'};`); break;
          case 'if':
            s[1].forEach(([cond, body], i) => {
              lines.push(`${i === 0 ? 'if' : '}else if'}(S._t(${this.ex(cond)})){`);
              this.emit(body, lines);
            });
            if (s[2]) { lines.push('}else{'); this.emit(s[2], lines); }
            lines.push('}');
            break;
          case 'foreach': {
            const [, coll, item, idx, body, els, src] = s;
            const c = `__c${this.uid++}`, n = `__n${this.uid++}`;
            lines.push(`{const ${c}=${this.ex(coll)};`);
            lines.push(`if(${c}==null||(Array.isArray(${c})&&${c}.length===0)){`);
            if (els) this.emit(els, lines);
            lines.push(`}else if(!Array.isArray(${c})){__o+=S._loopErr("foreach expects an array",${c},${JSON.stringify(src)});}else{`);
            lines.push(`for(let ${n}=0;${n}<${c}.length;${n}++){const ${item}=${c}[${n}],${idx}=${n};`);
            this.emit(body, lines);
            lines.push('}}}');
            break;
          }
          case 'forin': {
            const [, coll, item, idx, body, els, src] = s;
            const c = `__c${this.uid++}`, ks = `__k${this.uid++}`, n = `__n${this.uid++}`;
            lines.push(`{const ${c}=${this.ex(coll)};`);
            lines.push(`if(${c}==null||(S._isHash(${c})&&Object.keys(${c}).length===0)){`);
            if (els) this.emit(els, lines);
            lines.push(`}else if(!S._isHash(${c})){__o+=S._loopErr("forin expects a hash",${c},${JSON.stringify(src)});}else{`);
            lines.push(`const ${ks}=Object.keys(${c});for(let ${n}=0;${n}<${ks}.length;${n}++){const ${item}=${ks}[${n}],${idx}=${n};`);
            this.emit(body, lines);
            lines.push('}}}');
            break;
          }
        }
      }
    }
  };

  static _Tokens = class {
    constructor(a) { this.a = a; this.i = 0; }
    next() { const t = this.a[this.i]; if (t) this.i++; return t; }
  };

  // ─── Public API ─────────────────────────────────────────────────────────────

  static _program(src) {
    let p = this._compiled.get(src);
    if (!p) {
      p = new this._Compiler().compile(src);
      if (this._compiled.size >= 512) this._compiled.clear();
      this._compiled.set(src, p);
    }
    return p;
  }

  static _scope(scope) {
    if (scope == null) return {};
    if (Array.isArray(scope)) return { items: scope };
    return this._isHash(scope) ? scope : {};
  }

  /**
   * Compile a template string into a reusable render function.
   * @param {string} templateStr
   * @returns {function(scope?: object, options?: { layout?: string }): string}
   */
  static compile(templateStr) {
    const page = this._program(templateStr);
    return (scope = {}, options = {}) => {
      const sc = this._scope(scope);
      this._now = this.clock();
      this._template = options.template == null ? undefined : options.template;
      const html = page(this, sc, null);
      return options.layout ? this._program(options.layout)(this, sc, html) : html;
    };
  }

  static render(templateStr, scope = {}, options = {}) {
    return this.compile(templateStr)(scope, options);
  }

  // Fetch every {include path:...} reachable from a template (through key includes too).
  static async _loadPaths(src, seen = new Set()) {
    for (const t of this._tokenize(src)) {
      if (t[0] !== 'include') continue;
      const key = `${t[1]}:${t[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (t[1] === 'path') {
        const r = await this._fetchPath(t[2]);
        if (!r.error) await this._loadPaths(r.str, seen);
      } else if (this._has(this._templates, t[2])) {
        await this._loadPaths(this._templates[t[2]], seen);
      }
    }
  }

  static async compileAsync(templateStr, layoutStr) {
    await this._loadPaths(templateStr);
    if (layoutStr) await this._loadPaths(layoutStr);
    return this.compile(templateStr);
  }

  static async renderAsync(templateStr, scope = {}, options = {}) {
    const render = await this.compileAsync(templateStr, options.layout);
    return render(scope, options);
  }
}
