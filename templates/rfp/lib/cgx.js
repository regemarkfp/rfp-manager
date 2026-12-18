/* cgx.js – tiny CasparCG HTML template runtime used by the CricketCG reference templates.
 *
 * CasparCG calls the global functions update(data), play(), next(), stop().
 * `data` may be JSON  {"key":"value"}  or classic XML
 *   <templateData><componentData id="key"><data id="text" value="value"/></componentData></templateData>
 * Both are normalised into a flat object: CGX.data.key === "value".
 *
 * Declarative bindings (re-applied after every update):
 *   <span data-f="striker_name"></span>          text content (<b> <i> <u> <s> <sup> <sub> <br> shown formatted: RFPRich)
 *   <img data-src="logos/{bat_logo}.png">          src built from a pattern (hidden if a key is empty)
 *   <div data-show="free_hit"></div>               visible only when the key is non-empty
 *   <div data-hide="target"></div>                 hidden when the key is non-empty
 *   <div data-bg="bat_color1"></div>               background colour from a key
 *   <div data-color="bat_color2"></div>            text colour from a key
 *   <div data-css="--team:{bat_color1}"></div>     arbitrary CSS custom properties
 *
 * Animation: <body> gets class "cg-in" on play() and "cg-out" on stop().
 * Custom logic: CGX.on('update'|'play'|'stop'|'next'|'change', fn)
 *
 * UPDATE ANIMATIONS – run automatically when a bound value changes while the graphic is on air:
 *   <span data-f="runs" data-anim="roll-up"></span>
 *   <div  data-anim="flash" data-anim-on="wickets,runs"></div>      any element, triggered by the listed keys
 *   options:  data-anim-dur="600"  data-anim-delay="0"  data-anim-ease="ease-out"
 *             data-anim-when="any | up | down | set | clear | 4|6|W"   (last form = new value is one of these)
 *   Several animations: data-anim="roll-up glow" (one swap/count/type + any number of accents).
 *   swap   (old value leaves, new value arrives): roll-up roll-down flip fade slide-left slide-right wipe blur zoom
 *   accent (plays after the new value is shown): pop pulse flash glow shake bounce highlight tada
 *   count  (numbers count from old to new)       type (typewriter)
 *   Any other name is added as a CSS class for the duration, so you can write your own @keyframes.
 *   JS: CGX.anim.register('name', { type: 'accent', run: function (el, ctx) {...} }),
 *       CGX.animate(elOrSelector, 'pop'), CGX.on('change', function (changes) { changes.runs.from / .to }),
 *       CGX.canAnimate() inside update/change handlers
 * They never run on the first update, while off air, when the data has _anim = "0", or with ?noanim in the URL.
 *
 * Testing in a normal browser: open  template.html?demo  (uses window.CGX_DEMO data if the template defines it)
 * or pass data in the hash:  template.html#{"line1":"HELLO"}
 *
 * Testing in a normal browser: open  template.html?demo  (uses window.CGX_DEMO data if the template defines it)
 * or pass data in the hash:  template.html#{"line1":"HELLO"}
 */
(function () {
  'use strict';
  var handlers = { update: [], play: [], stop: [], next: [] };

  /* Text formatting (1.27.0): <b> <i> <u> <s> <sup> <sub> <br> in a text value are shown as bold, italic …, safely –
     only these tags become elements, everything else stays text (no HTML from the data ever runs). RFPRich.set(el, text) */
  var RFPRich = window.RFPRich || (function () {
    /* 1.28.0: also <color=#ff8800>…</color>, <size=150>…</size> (per cent of the line) and <case=upper|lower|title|none>…</case> */
    /* 1.28.0: and <img=/media/img_…> (or http(s):, file:) – a picture in the line, as high as the text */
    var TAG = /<(\/?)(b|strong|i|em|u|s|sup|sub|br|color|size|case)(?:=([#\w.]{1,12}))?\s*\/?>|<img=([^\s"'<>]{1,600})\s*\/?>/gi, MAP = { strong: 'b', em: 'i' };
    var IMG_OK = /^(https?:\/\/|file:\/\/|\/|img_[\w-]+$|data:image\/(png|jpeg|gif|webp);)/i;
    function styled(doc, n, v) {
      if (n === 'color') { var sp = doc.createElement('span'); sp.setAttribute('data-tag', 'color'); if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v || '')) sp.style.color = v; return sp; }
      if (n === 'size') { var sz = doc.createElement('span'); sz.setAttribute('data-tag', 'size'); var pc = parseFloat(v); if (pc >= 20 && pc <= 400) sz.style.fontSize = pc + '%'; return sz; }
      if (n === 'case') { var cs = doc.createElement('span'); cs.setAttribute('data-tag', 'case'); var tt = { upper: 'uppercase', lower: 'lowercase', title: 'capitalize', none: 'none' }[String(v || '').toLowerCase()]; if (tt) cs.style.textTransform = tt; return cs; }
      return doc.createElement(n);
    }
    function has(t) { TAG.lastIndex = 0; return TAG.test(String(t == null ? '' : t)); }
    function plain(t) { return String(t == null ? '' : t).replace(TAG, function (m, c, n) { return n && n.toLowerCase() === 'br' ? '\n' : ''; }); }
    function set(el, t) {
      t = String(t == null ? '' : t); el._rfpRaw = t;
      if (!has(t)) { if (el.textContent !== t || el.children.length) el.textContent = t; return; }
      while (el.firstChild) el.removeChild(el.firstChild);
      var stack = [el], at = 0, m, doc = el.ownerDocument;
      TAG.lastIndex = 0;
      while ((m = TAG.exec(t))) {
        if (m.index > at) stack[stack.length - 1].appendChild(doc.createTextNode(t.slice(at, m.index)));
        at = TAG.lastIndex;
        if (m[4] !== undefined) {
          var src = /^img_[\w-]+$/.test(m[4]) ? '/media/' + m[4] : m[4];
          if (IMG_OK.test(src) && !/^javascript:/i.test(src)) { var im = doc.createElement('img'); im.setAttribute('data-src', m[4]); im.src = src; im.alt = ''; im.style.height = '1.1em'; im.style.width = 'auto'; im.style.verticalAlign = '-0.2em'; im.style.display = 'inline'; stack[stack.length - 1].appendChild(im); }
          continue;
        }
        var n = m[2].toLowerCase(); n = MAP[n] || n;
        if (n === 'br') { stack[stack.length - 1].appendChild(doc.createElement('br')); continue; }
        if (!m[1]) { var e = styled(doc, n, m[3]); stack[stack.length - 1].appendChild(e); stack.push(e); continue; }
        for (var k = stack.length - 1; k > 0; k--) if ((stack[k].getAttribute('data-tag') || stack[k].tagName.toLowerCase()) === n) { stack.length = k; break; }
      }
      if (at < t.length) stack[stack.length - 1].appendChild(doc.createTextNode(t.slice(at)));
    }
    /* where a typewriter may cut the text: after each character, never inside a tag */
    function cuts(t) {
      t = String(t); var out = [], i = 0;
      while (i < t.length) { TAG.lastIndex = i; var m = TAG.exec(t); if (m && m.index === i) { i = TAG.lastIndex; continue; } i++; out.push(i); }
      return out;
    }
    function raw(el) { return el._rfpRaw !== undefined ? el._rfpRaw : el.textContent; }
    return { set: set, has: has, plain: plain, cuts: cuts, raw: raw };
  })();
  window.RFPRich = RFPRich;
  var CGX = {
    data: {},
    playing: false,
    on: function (ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); },
    fire: function (ev, arg) { (handlers[ev] || []).forEach(function (fn) { try { fn(arg, CGX.data); } catch (e) { console.error(e); } }); },

    parse: function (raw) {
      if (raw == null) return {};
      if (typeof raw === 'object') return raw;
      var s = String(raw).trim();
      if (!s) return {};
      if (s.charAt(0) === '{') {
        try { return JSON.parse(s); } catch (e) { console.error('cgx: bad JSON', e); return {}; }
      }
      if (s.charAt(0) === '<') {
        var out = {};
        try {
          var doc = new DOMParser().parseFromString(s, 'text/xml');
          var comps = doc.getElementsByTagName('componentData');
          for (var i = 0; i < comps.length; i++) {
            var id = comps[i].getAttribute('id');
            var d = comps[i].getElementsByTagName('data');
            var val = '';
            for (var j = 0; j < d.length; j++) if (d[j].getAttribute('id') === 'text' || j === 0) val = d[j].getAttribute('value') || '';
            out[id] = val;
          }
        } catch (e) { console.error('cgx: bad XML', e); }
        return out;
      }
      return {};
    },

    /** Replace {key} tokens with data values. */
    /** Logo / photo address: a full address is used as it is, a plain key means logos/KEY.png next to the template. */
    logo: function (k) { k = k == null ? '' : String(k); if (!k) return ''; return /[:\/]/.test(k) ? k : 'logos/' + encodeURIComponent(k) + '.png'; },

    fmt: function (pattern, data) {
      data = data || CGX.data;
      return String(pattern).replace(/\{([\w.-]+)\}/g, function (_, k) { return data[k] == null ? '' : data[k]; });
    },

    /** True if every {key} in the pattern has a value. */
    complete: function (pattern, data) {
      data = data || CGX.data;
      var ok = true;
      String(pattern).replace(/\{([\w.-]+)\}/g, function (_, k) { if (data[k] == null || data[k] === '') ok = false; return ''; });
      return ok;
    },

    v: function (k, def) { var x = CGX.data[k]; return x == null || x === '' ? (def == null ? '' : def) : x; },

    bind: function (root) {
      root = root || document;
      var d = CGX.data, i, el, k;
      var q = function (sel) { return root.querySelectorAll(sel); };
      var ch = CGX._changes || {}, live = CGX._animOn;
      var els = q('[data-f]');
      for (i = 0; i < els.length; i++) {
        el = els[i]; k = el.getAttribute('data-f');
        var nv = d[k] == null ? '' : String(d[k]);
        if (el._cgxTarget === nv || (el._cgxTarget === undefined && RFPRich.raw(el) === nv)) { el.classList.toggle('cg-ml', /\n|<br\s*\/?>/i.test(nv)); continue; }
        var from = el._cgxTarget !== undefined ? el._cgxTarget : RFPRich.raw(el);
        el._cgxTarget = nv;
        (function (el, nv) {
          Anim.apply(el, live && Anim.triggered(el, [k], ch, from, nv), from, nv, function (v) {
            RFPRich.set(el, v); el.classList.toggle('cg-ml', /\n|<br\s*\/?>/i.test(String(v)));
            if (el._cgxFit) CGX.fit(el, el._cgxFit, true);
          });
        })(el, nv);
      }
      els = q('[data-src]');
      for (i = 0; i < els.length; i++) {
        el = els[i]; var p = el.getAttribute('data-src'), src = '';
        if (CGX.complete(p)) {
          // RFP Manager sends logos and photos as full addresses (file:///… from this machine's image folder, or /media/…).
          var lm = /^logos\/\{([\w.-]+)\}\.png$/.exec(p);
          src = lm ? CGX.logo(d[lm[1]]) : CGX.fmt(p);
        }
        if (el._cgxTarget === src) continue;
        var prevSrc = el._cgxTarget;
        el._cgxTarget = src;
        (function (el, src) {
          Anim.apply(el, live && prevSrc !== undefined && Anim.triggered(el, keysOf(p), ch, prevSrc, src), prevSrc, src, function (v) {
            if (v) { if (el.getAttribute('src') !== v) el.setAttribute('src', v); el.style.visibility = ''; } else el.style.visibility = 'hidden';
          }, true);
        })(el, src);
      }
      // accent-only elements: data-anim + data-anim-on, no binding of their own
      if (live) {
        els = q('[data-anim-on]');
        for (i = 0; i < els.length; i++) {
          el = els[i]; if (el.hasAttribute('data-f') || el.hasAttribute('data-src')) continue;
          var keys = el.getAttribute('data-anim-on').split(/[\s,]+/).filter(Boolean), hit = null;
          for (var j = 0; j < keys.length; j++) if (keys[j] === '*' ? Object.keys(ch).length : ch[keys[j]]) { hit = keys[j] === '*' ? Object.keys(ch)[0] : keys[j]; break; }
          if (hit && Anim.when(el, ch[hit].from, ch[hit].to)) Anim.accents(el, Anim.names(el));
        }
      }
      els = q('[data-show]');
      for (i = 0; i < els.length; i++) { el = els[i]; k = el.getAttribute('data-show'); el.style.display = d[k] ? '' : 'none'; }
      els = q('[data-hide]');
      for (i = 0; i < els.length; i++) { el = els[i]; k = el.getAttribute('data-hide'); el.style.display = d[k] ? 'none' : ''; }
      els = q('[data-bg]');
      for (i = 0; i < els.length; i++) { el = els[i]; k = el.getAttribute('data-bg'); if (d[k]) el.style.background = d[k]; }
      els = q('[data-color]');
      for (i = 0; i < els.length; i++) { el = els[i]; k = el.getAttribute('data-color'); if (d[k]) el.style.color = d[k]; }
      els = q('[data-css]');
      for (i = 0; i < els.length; i++) {
        el = els[i];
        el.getAttribute('data-css').split(';').forEach(function (pair) {
          var ix = pair.indexOf(':'); if (ix < 0) return;
          var name = pair.slice(0, ix).trim(), val = CGX.fmt(pair.slice(ix + 1).trim());
          if (val) el.style.setProperty(name, val);
        });
      }
    },

    /** Shrink text to fit its box (call after update for long names). */
    fit: function (el, minPx, again) {
      if (!el) return;
      el._cgxFit = minPx || 12;   // re-fitted automatically when an update animation swaps the text later
      el.style.fontSize = '';
      var size = parseFloat(getComputedStyle(el).fontSize), min = minPx || 12;
      while (el.scrollWidth > el.clientWidth && size > min) { size -= 1; el.style.fontSize = size + 'px'; }
    },
  };

  // ------------------------------------------------------------ update animations
  function keysOf(pattern) { var out = []; String(pattern).replace(/\{([\w.-]+)\}/g, function (_, k) { out.push(k); return ''; }); return out; }
  function num(v) { var s = String(v == null ? '' : v).trim(); return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null; }
  function ms(el, attr, def) { var v = el.getAttribute(attr); return v == null || v === '' || isNaN(+v) ? def : +v; }

  var Anim = {
    defs: {},
    register: function (name, def) { Anim.defs[name] = def; },
    names: function (el) { return (el.getAttribute('data-anim') || '').split(/\s+/).filter(Boolean); },

    /** Should this element animate for this change? */
    triggered: function (el, keys, ch, from, to) {
      if (!el.hasAttribute('data-anim')) return false;
      var on = el.getAttribute('data-anim-on');
      if (on) keys = on.split(/[\s,]+/).filter(Boolean);
      var hit = false;
      for (var i = 0; i < keys.length; i++) if (keys[i] === '*' || ch[keys[i]]) { hit = true; break; }
      if (!hit) return false;
      return Anim.when(el, from, to);
    },

    when: function (el, from, to) {
      var w = (el.getAttribute('data-anim-when') || 'any').trim();
      if (w === 'any' || w === '') return true;
      var a = num(from), b = num(to);
      if (w === 'up') return a != null && b != null ? b > a : false;
      if (w === 'down') return a != null && b != null ? b < a : false;
      if (w === 'set') return to !== '' && to != null;
      if (w === 'clear') return to === '' || to == null;
      return w.split('|').indexOf(String(to)) >= 0;
    },

    timing: function (el) {
      return { dur: ms(el, 'data-anim-dur', 500), delay: ms(el, 'data-anim-delay', 0), ease: el.getAttribute('data-anim-ease') || '' };
    },

    prep: function (el) {
      if (el._cgxPrepped) return;
      el._cgxPrepped = true;
      if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block';
    },

    /** Class-based animation: add cls for dur ms (restarts if already running). */
    cls: function (el, cls, dur, ease, delay, done) {
      Anim.prep(el);
      el.classList.remove(cls); void el.offsetWidth;
      el.style.setProperty('--cgx-dur', dur + 'ms');
      el.style.setProperty('--cgx-delay', (delay || 0) + 'ms');
      if (ease) el.style.setProperty('--cgx-ease', ease);
      el.classList.add(cls);
      clearTimeout(el['_cgxT_' + cls]);
      el['_cgxT_' + cls] = setTimeout(function () { el.classList.remove(cls); if (done) done(); }, dur + (delay || 0) + 30);
    },

    accents: function (el, names) {
      var t = Anim.timing(el);
      names.forEach(function (n) {
        var def = Anim.defs[n];
        if (def && def.type !== 'accent') return;
        if (def && def.run) { setTimeout(function () { def.run(el, t); }, t.delay); return; }
        Anim.cls(el, def ? 'cgx-a-' + n : n, t.dur, t.ease, t.delay);
      });
    },

    /** Apply a new value to an element, animating if asked. set(v) writes the value. */
    apply: function (el, animate, from, to, set, isImage) {
      var tok = (el._cgxTok || 0) + 1; el._cgxTok = tok;
      if (!animate) { set(to); return; }
      var names = Anim.names(el), t = Anim.timing(el), main = null;
      names.forEach(function (n) { var dd = Anim.defs[n]; if (dd && dd.type !== 'accent' && !main) main = n; });
      var def = main && Anim.defs[main];
      var accentsAfter = function () { if (tok === el._cgxTok) Anim.accents(el, names.filter(function (n) { return n !== main; })); };

      if (def && def.type === 'count' && !isImage) {
        var a = num(from), b = num(to);
        if (a == null || b == null) { set(to); accentsAfter(); return; }
        var dec = (String(to).split('.')[1] || '').length, start = 0;
        setTimeout(function () {
          var step = function (now) {
            if (tok !== el._cgxTok) return;
            if (!start) start = now;
            var k = Math.min(1, (now - start) / t.dur), e = 1 - Math.pow(1 - k, 3);
            set(k >= 1 ? to : (a + (b - a) * e).toFixed(dec));
            if (k < 1) requestAnimationFrame(step); else accentsAfter();
          };
          requestAnimationFrame(step);
        }, t.delay);
        return;
      }
      if (def && def.type === 'type' && !isImage) {
        var s = String(to), i = 0, cut = RFPRich.cuts(s), per = Math.max(15, t.dur / Math.max(1, cut.length));
        set('');
        var tick = function () {
          if (tok !== el._cgxTok) return;
          i++; set(s.slice(0, cut[i - 1]));
          if (i < cut.length) setTimeout(tick, per); else accentsAfter();
        };
        setTimeout(tick, t.delay);
        return;
      }
      if (def && def.type === 'swap') {
        var half = Math.round(t.dur / 2);
        if (from === '' || from == null) {          // nothing to animate out
          set(to);
          Anim.cls(el, 'cgx-in-' + main, half, t.ease, t.delay, accentsAfter);
          return;
        }
        Anim.cls(el, 'cgx-out-' + main, half, t.ease, t.delay, function () {
          if (tok !== el._cgxTok) return;
          set(to);
          Anim.cls(el, 'cgx-in-' + main, half, t.ease, 0, accentsAfter);
        });
        return;
      }
      if (def && def.run) { set(to); def.run(el, t, from, to); accentsAfter(); return; }
      set(to);
      accentsAfter();
    },
  };
  ['roll-up', 'roll-down', 'flip', 'fade', 'slide-left', 'slide-right', 'wipe', 'blur', 'zoom'].forEach(function (n) { Anim.register(n, { type: 'swap' }); });
  ['pop', 'pulse', 'flash', 'glow', 'shake', 'bounce', 'highlight', 'tada'].forEach(function (n) { Anim.register(n, { type: 'accent' }); });
  Anim.register('count', { type: 'count' });
  Anim.register('type', { type: 'type' });

  CGX.anim = Anim;
  /** True inside update/change handlers when update animations are allowed for this update. */
  CGX.canAnimate = function () { return !!CGX._animOn; };
  /** Run an animation on demand: CGX.animate('#score', 'pop') */
  CGX.animate = function (target, name, opts) {
    var els = typeof target === 'string' ? document.querySelectorAll(target) : (target && target.length !== undefined ? target : [target]);
    opts = opts || {};
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var def = Anim.defs[name], dur = opts.dur || ms(el, 'data-anim-dur', 500);
      if (def && def.type === 'swap') Anim.cls(el, 'cgx-in-' + name, dur, opts.ease, opts.delay || 0);
      else if (def && def.run) def.run(el, { dur: dur, delay: 0, ease: opts.ease || '' });
      else Anim.cls(el, def ? 'cgx-a-' + name : name, dur, opts.ease, opts.delay || 0);
    }
  };

  function diff(prev, d) {
    var out = {}, seen = {}, k;
    for (k in d) { seen[k] = 1; var a = prev[k] == null ? '' : String(prev[k]), b = d[k] == null ? '' : String(d[k]); if (a !== b) out[k] = { from: a, to: b }; }
    for (k in prev) if (!seen[k] && prev[k] != null && prev[k] !== '') out[k] = { from: String(prev[k]), to: '' };
    return out;
  }
  var noAnimUrl = /[?&]noanim\b/.test(location.search);
  var updates = 0;

  // ------------------------------------------------------------ CasparCG entry points
  window.update = function (raw) {
    var d = CGX.parse(raw);
    var prev = CGX.data;
    CGX.prev = prev;
    CGX._changes = diff(prev, d);
    CGX._animOn = CGX.playing && updates > 0 && !noAnimUrl && String(d._anim) !== '0' && String(d._anim).toLowerCase() !== 'false';
    updates++;
    CGX.data = d;
    CGX.bind();
    CGX.fire('update', d);
    if (Object.keys(CGX._changes).length) CGX.fire('change', CGX._changes);
    CGX._animOn = false;
  };
  // a clean out frame (1.43.2): whatever a template's out animation leaves behind, 4 s after STOP nothing is shown
  var cleanTimer = null;
  window.play = function () {
    CGX.playing = true;
    clearTimeout(cleanTimer); document.body.style.opacity = '';
    document.body.classList.remove('cg-out');
    // force reflow so the "in" transition always runs
    void document.body.offsetWidth;
    document.body.classList.add('cg-in');
    CGX.fire('play');
  };
  window.stop = function () {
    CGX.playing = false;
    document.body.classList.remove('cg-in');
    document.body.classList.add('cg-out');
    clearTimeout(cleanTimer); cleanTimer = setTimeout(function () { if (!CGX.playing) document.body.style.opacity = '0'; }, 4000);
    CGX.fire('stop');
  };
  window.next = function () { CGX.fire('next'); };
  window.remove = function () { };

  window.CGX = CGX;

  // ------------------------------------------------------------ browser testing
  window.addEventListener('load', function () {
    var h = decodeURIComponent((location.hash || '').slice(1));
    if (h && h.charAt(0) === '{') { window.update(h); window.play(); return; }
    if (/[?&]demo\b/.test(location.search) && window.CGX_DEMO) { window.update(window.CGX_DEMO); window.play(); }
  });
})();
