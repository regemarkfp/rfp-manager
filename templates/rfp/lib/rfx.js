/* RFP Manager production templates runtime (advert, table, countdown). The match templates use lib/cgx.js.
   CasparCG calls update(data) / play() / stop() / next(); data arrives as JSON or as XML templateData.
   Bind data to the page with attributes:
     data-f="key"            text (<b> <i> <u> <s> <sup> <sub> <br> in it are shown formatted: RFPRich)
     data-src="key"          image address (element is hidden while empty)
     data-show="key"         shown only when the value is not empty   (data-show="!key" for the opposite)
     data-bg="key"           background colour (add data-contrast to pick black or white text automatically)
     data-color="key"        text colour
     data-clock              running match clock        data-countdown   countdown timer
   <body> gets data-layout / data-kind from the data and the classes cg-in / cg-out for animation.
   Test in a browser:  template.html?demo   or   template.html#{"line1":"TEST"}                          */
(function () {
  'use strict';
  var state = {}, clock = null, count = null;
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

  function parse(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    raw = String(raw).trim();
    if (raw.charAt(0) === '{') { try { return JSON.parse(raw); } catch (e) { return {}; } }
    if (raw.charAt(0) === '<') {
      var out = {}, doc = new DOMParser().parseFromString(raw, 'text/xml');
      var nodes = doc.getElementsByTagName('componentData');
      for (var i = 0; i < nodes.length; i++) {
        var d = nodes[i].getElementsByTagName('data')[0];
        out[nodes[i].getAttribute('id')] = d ? d.getAttribute('value') || '' : '';
      }
      return out;
    }
    return {};
  }

  function contrast(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    if (!m) return '#ffffff';
    var l = (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255;
    return l > 0.6 ? '#111111' : '#ffffff';
  }
  var fmt = function (ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return h ? h + ':' + two(m) + ':' + two(x) : two(Math.floor(s / 60)) + ':' + two(x);
  };
  var val = function (k) { return state[k] === undefined || state[k] === null ? '' : String(state[k]); };
  var each = function (sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); };

  function bind() {
    var b = document.body, root = document.documentElement.style;
    b.setAttribute('data-layout', val('layout'));
    b.setAttribute('data-kind', val('kind'));
    [['--accent', 'accent'], ['--c1', 'color1'], ['--c2', 'color2'], ['--a1', 'teamA_color1'], ['--a2', 'teamA_color2'], ['--b1', 'teamB_color1'], ['--b2', 'teamB_color2']].forEach(function (p) {
      if (val(p[1])) root.setProperty(p[0], val(p[1]));
    });
    if (val('accent')) root.setProperty('--on-accent', contrast(val('accent')));
    each('[data-f]', function (el) { var v = val(el.getAttribute('data-f')); if (RFPRich.raw(el) !== v) RFPRich.set(el, v); el.classList.toggle('cg-ml', /\n|<br\s*\/?>/i.test(v)); });
    each('[data-src]', function (el) {
      var v = val(el.getAttribute('data-src'));
      if (v) { if (el.getAttribute('src') !== v) el.setAttribute('src', v); el.style.display = ''; } else { el.removeAttribute('src'); el.style.display = 'none'; }
    });
    each('[data-show]', function (el) {
      var k = el.getAttribute('data-show'), neg = k.charAt(0) === '!';
      var on = !!val(neg ? k.slice(1) : k);
      el.style.display = (neg ? !on : on) ? '' : 'none';
    });
    each('[data-bg]', function (el) { var v = val(el.getAttribute('data-bg')); if (v) { el.style.background = v; if (el.hasAttribute('data-contrast')) el.style.color = contrast(v); } });
    each('[data-color]', function (el) { var v = val(el.getAttribute('data-color')); if (v) el.style.color = v; });
    if (typeof window.onCgData === 'function') window.onCgData(state, { contrast: contrast, fmt: fmt });
  }

  function tick() {
    var now = Date.now();
    if (clock) {
      var e = clock.running ? now - clock.at : 0;
      var ms = clock.dir === 'down' ? Math.max(0, clock.ms - e) : clock.ms + e;
      each('[data-clock]', function (el) { var t = fmt(ms); if (el.textContent !== t) el.textContent = t; });
    }
    if (count) each('[data-countdown]', function (el) { var t = fmt(Math.max(0, count.ms - (now - count.at)) + 999); if (el.textContent !== t) el.textContent = t; });
  }

  window.update = function (raw) {
    var d = parse(raw);
    for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) state[k] = d[k];
    if (d.clock_ms !== undefined) clock = { ms: Number(d.clock_ms) || 0, at: Date.now(), running: !!val('clock_running'), dir: val('clock_dir') || 'up' };
    if (d.countdown_ms !== undefined) count = { ms: Number(d.countdown_ms) || 0, at: Date.now() };
    bind(); tick();
  };
  // a clean out frame (1.43.2): whatever a template's out animation leaves behind, 4 s after STOP nothing is shown
  var cleanTimer = null;
  window.play = function () { clearTimeout(cleanTimer); document.body.style.opacity = ''; document.body.classList.remove('cg-out'); void document.body.offsetWidth; document.body.classList.add('cg-in'); };
  window.stop = function () { document.body.classList.remove('cg-in'); document.body.classList.add('cg-out'); clearTimeout(cleanTimer); cleanTimer = setTimeout(function () { if (document.body.classList.contains('cg-out')) document.body.style.opacity = '0'; }, 4000); };
  window.next = function () { if (typeof window.onCgNext === 'function') window.onCgNext(state); };
  window.cgState = state;
  setInterval(tick, 200);

  function fromAddress() {
    var h = decodeURIComponent(location.hash.slice(1));
    if (h.charAt(0) === '{' || h.charAt(0) === '<') { window.update(h); window.play(); }
    else if (/[?&]demo/.test(location.search) && window.CG_DEMO) { window.update(window.CG_DEMO); window.play(); }
  }
  document.addEventListener('DOMContentLoaded', fromAddress);
  window.addEventListener('hashchange', fromAddress);
})();
