'use strict';
// Text formatting (1.27.0): <b> <i> <u> … in data shown formatted by the templates (RFPRich in rfx.js / cgx.js), safely,
// and Ctrl+B / Ctrl+I / Ctrl+U in Graphics control.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// a very small DOM: enough for RFPRich
function el(tag) {
  const e = { tagName: tag.toUpperCase(), childNodes: [], children: [], ownerDocument: doc, attrs: {}, style: {}, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(c) { this.childNodes.push(c); if (c.tagName) this.children.push(c); return c; },
    removeChild(c) { this.childNodes.splice(this.childNodes.indexOf(c), 1); const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; },
    get firstChild() { return this.childNodes[0] || null; },
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); },
    set textContent(v) { this.childNodes = [{ textContent: String(v) }]; this.children = []; },
    get html() { return this.childNodes.map((c) => (c.tagName ? (c.tagName === 'BR' ? '<br>' : `<${c.tagName.toLowerCase()}${c.style.color ? ' color=' + c.style.color : ''}${c.style.fontSize ? ' size=' + c.style.fontSize : ''}>${c.html}</${c.tagName.toLowerCase()}>`) : c.textContent)).join(''); } };
  return e;
}
const doc = { createElement: el, createTextNode: (t) => ({ textContent: t }) };

function load(file) {
  const src = fs.readFileSync(path.join(__dirname, '../templates/rfp/lib', file), 'utf8');
  const start = src.indexOf('  var RFPRich = window.RFPRich'), end = src.indexOf('window.RFPRich = RFPRich;', start);
  assert.ok(start > 0 && end > start, file + ' has RFPRich');
  const ctx = { window: {} }; vm.runInNewContext(src.slice(start, end) + 'window.RFPRich = RFPRich;', ctx);
  return ctx.window.RFPRich;
}

test('templates: tags become formatting, nothing else does', () => {
  for (const f of ['rfx.js', 'cgx.js']) {
    const R = load(f), e = el('div');
    R.set(e, '<i>Ruan</i> <b>Osborne</b>');
    assert.equal(e.html, '<i>Ruan</i> <b>Osborne</b>', f);
    assert.equal(R.raw(e), '<i>Ruan</i> <b>Osborne</b>');
    R.set(e, 'A <strong>B</strong> <EM>c</EM> x<sup>2</sup><br>new line <u>u</u> <s>s</s>');
    assert.equal(e.html, 'A <b>B</b> <i>c</i> x<sup>2</sup><br>new line <u>u</u> <s>s</s>');
    // other HTML is text: no elements made from it
    R.set(e, '<script>alert(1)</script><img src=x onerror=alert(2)> <b onclick="x()">no attributes</b>');
    assert.equal(e.children.length, 0); assert.match(e.textContent, /^<script>alert\(1\)<\/script><img/);
    // unclosed and stray tags are fine
    R.set(e, '<b>open <i>both'); assert.equal(e.html, '<b>open <i>both</i></b>');
    R.set(e, 'stray </b> close'); assert.equal(e.html, 'stray  close');
    // colour and size (1.28.0): only real colours and sizes are used
    R.set(e, 'A <color=#ff8800>orange <size=150>big</size></color> <color=red;x>no</color> <size=9999>huge</size>');
    assert.equal(e.html, 'A <span color=#ff8800>orange <span size=150%>big</span></span> <color=red;x>no <span>huge</span>');   // a colour that is not one stays text
    assert.equal(R.plain('<color=#fff>W</color><size=80>s</size>'), 'Ws');
    R.set(e, '<case=upper>ruan</case> <case=bogus>x</case>'); assert.equal(e.childNodes[0].style.textTransform, 'uppercase'); assert.equal(e.childNodes[2].style.textTransform, undefined);
    // pictures in a line (1.28.0): web, file and library addresses only
    R.set(e, 'Logo <img=img_abc123> <img=https://x.test/a.png> <img=javascript:alert(1)>');
    assert.deepEqual(e.children.map((x) => x.src), ['/media/img_abc123', 'https://x.test/a.png']);
    // plain text stays plain
    R.set(e, 'Just text'); assert.equal(e.html, 'Just text'); assert.equal(e.children.length, 0);
    assert.equal(R.plain('<b>A</b><br>B'), 'A\nB');
    // a typewriter never cuts inside a tag
    assert.deepEqual(Array.from(R.cuts('<b>ab</b>c')), [4, 5, 10]);
  }
});

test('templates and Graphics control use it', () => {
  const T = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.match(T('templates/rfp/lib/rfx.js'), /RFPRich\.set\(el, v\)/);
  assert.match(T('templates/rfp/lib/cgx.js'), /RFPRich\.set\(el, v\)/);
  for (const f of ['fullframe.html', 'sport_full.html', 'table.html', 'strip.html']) assert.match(T('templates/rfp/' + f), /RFPRich\.set\(/, f);
  const c = T('public/live/js/control.js');
  assert.match(c, /function toggleTag\(inp, tag, openTag\)/); assert.match(c, /\{ b: 'b', i: 'i', u: 'u' \}/);
  // the saved captions list shows formatting but escapes everything else
  const RICH_TAGS = /&lt;(\/?)(b|strong|i|em|u|s|sup|sub)&gt;|&lt;br\s*\/?&gt;/gi;
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const richHtml = (t) => esc(t).replace(RICH_TAGS, (m, cl, n) => (n ? `<${cl}${n.toLowerCase()}>` : '<br>'));
  assert.ok(c.includes(String.raw`const RICH_TAGS = /&lt;(\/?)(b|strong|i|em|u|s|sup|sub)&gt;|&lt;br\s*\/?&gt;/gi;`));
  assert.equal(richHtml('<i>Ruan</i> <b>Osborne</b>'), '<i>Ruan</i> <b>Osborne</b>');
  assert.equal(richHtml('<img src=x onerror=alert(1)><b x="1">y</b>'), '&lt;img src=x onerror=alert(1)&gt;&lt;b x=&quot;1&quot;&gt;y</b>');
});
