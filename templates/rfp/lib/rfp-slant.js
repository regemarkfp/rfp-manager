/* RFP slanted look (1.59.0): puts the competition's colours on the page for lib/rfp-slant.css – comp_color1 (the slabs,
   --n) and comp_color2 (the accent, --hi); a table's own color1 / the team's accent when there is no competition colour.
   Loaded after the template's runtime (lib/cgx.js or lib/rfx.js); wraps its update(), so the data still goes there first.
   CasparCG sends the data as JSON or as XML templateData: both are read. */
(function () {
  'use strict';
  var hex = function (v) { v = String(v == null ? '' : v).trim(); return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : ''; };
  function read(raw) {
    if (raw && typeof raw === 'object') return raw;
    var s = String(raw == null ? '' : raw).trim();
    if (s.charAt(0) === '{') { try { return JSON.parse(s); } catch (e) { return {}; } }
    if (s.charAt(0) === '<' && window.DOMParser) {
      var out = {}, doc = new DOMParser().parseFromString(s, 'text/xml'), list = doc.getElementsByTagName('componentData');
      for (var i = 0; i < list.length; i++) { var d = list[i].getElementsByTagName('data')[0]; if (d) out[list[i].getAttribute('id')] = d.getAttribute('value'); }
      return out;
    }
    return {};
  }
  function paint(d) {
    var root = document.documentElement.style;
    var n = hex(d.comp_color1) || hex(d.color1), hi = hex(d.comp_color2) || hex(d.accent);
    if (n) root.setProperty('--n', n);
    if (hi) root.setProperty('--hi', hi);
  }
  var wrap = function () {
    var up = window.update;
    if (typeof up !== 'function' || up.rfpSlant) return;
    var w = function (raw) { var r = up.apply(this, arguments); try { paint(read(raw)); } catch (e) { /* the colours are a nicety */ } return r; };
    w.rfpSlant = true;
    window.update = w;
  };
  wrap();
  document.addEventListener('DOMContentLoaded', wrap);
})();
