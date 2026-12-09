/* cgx-lottie.js – drive a LottieFiles / Bodymovin animation as a CasparCG template.
 *
 * Text:   name a text layer exactly like a data key (e.g. "striker_name") and it is replaced live.
 *         A layer name containing {placeholders} is formatted, e.g. "{runs}-{wickets}" or "{bowler_figures} ({bowler_overs})".
 *         Layers whose name starts with "#" are ignored.
 * Markers (optional, add them in After Effects / LottieFiles):
 *         "in"   played on play()          "loop"  looped after "in" finishes
 *         "out"  played on stop()          "next"  played on next()
 *         No markers: play() plays the whole animation, stop() plays it backwards.
 * Update animations (played automatically when data changes while on air):
 *         "update"              any key used by a text layer changed
 *         "update:runs,wickets" or "update_runs"   only when one of those keys changed (checked first)
 *         Text is swapped at the start of the segment, or at a marker "swap" placed inside the update
 *         segment (e.g. animate the old value out, swap, animate the new value in).
 *         After the segment the animation returns to "loop" (if any) or holds on the last frame of "in".
 * Config: set window.LOTTIE_CONFIG before this script (see lottie-template.html).
 */
(function () {
  'use strict';
  var cfg = window.LOTTIE_CONFIG || {};
  var anim = null, ready = false, markers = {}, pending = [];
  var textLayers = [];   // { el, name }
  var phase = 'idle';    // idle | in | hold | update | out
  var updates = [];      // { seg, keys[] | null }
  var container = document.getElementById(cfg.container || 'lottie');

  function fail(msg) {
    console.error('cgx-lottie:', msg);
    var d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:40px;top:40px;background:#8e1f24;color:#fff;font:28px Arial;padding:12px 18px;border-radius:6px';
    d.textContent = 'Lottie template error: ' + msg;
    document.body.appendChild(d);
  }

  function loadData(cb) {
    if (window.LOTTIE_DATA) return cb(window.LOTTIE_DATA);
    var src = cfg.animation || '';
    if (!src) return fail('LOTTIE_CONFIG.animation is not set');
    if (/\.js(\?|$)/i.test(src)) {
      // .js wrapper (window.LOTTIE_DATA = {...}) works from file:// inside CasparCG
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { window.LOTTIE_DATA ? cb(window.LOTTIE_DATA) : fail(src + ' did not set window.LOTTIE_DATA'); };
      s.onerror = function () { fail('could not load ' + src); };
      document.head.appendChild(s);
    } else {
      fetch(src).then(function (r) { return r.json(); }).then(cb).catch(function (e) {
        fail('could not fetch ' + src + ' (' + e.message + '). From file:// use the .js wrapper instead.');
      });
    }
  }

  function readMarkers(data) {
    (data.markers || []).forEach(function (m) {
      var name = m.cm;
      try { var j = JSON.parse(m.cm); if (j && j.name) name = j.name; } catch (e) { /* plain string */ }
      var key = String(name).toLowerCase(), seg = [m.tm, m.tm + (m.dr || 0)];
      markers[key] = seg;
      var um = /^update(?:[:_](.+))?$/.exec(String(name).trim());
      if (um) updates.push({ seg: seg, at: m.tm, keys: um[1] ? um[1].split(/[\s,]+/).filter(Boolean) : null });
    });
    // "swap" markers: remember their frame so text changes mid-segment
    updates.forEach(function (u) {
      (data.markers || []).forEach(function (m) {
        var nm = m.cm; try { var j = JSON.parse(m.cm); if (j && j.name) nm = j.name; } catch (e) { }
        if (String(nm).toLowerCase() === 'swap' && m.tm > u.seg[0] && m.tm < u.seg[1]) u.swap = m.tm;
      });
    });
  }

  function collectText(elements) {
    (elements || []).forEach(function (el) {
      if (!el || !el.data) return;
      if (el.data.ty === 5 && el.data.nm && el.data.nm.charAt(0) !== '#') textLayers.push({ el: el, name: el.data.nm });
      if (el.elements) collectText(el.elements);
    });
  }

  function applyText(d) {
    textLayers.forEach(function (t) {
      var name = t.name, val;
      if (cfg.map && cfg.map[name]) name = cfg.map[name];
      if (name.indexOf('{') >= 0) val = CGX.fmt(name, d);
      else if (Object.prototype.hasOwnProperty.call(d, name)) val = d[name];
      else return;
      val = String(val == null ? '' : val);
      if (t.last === val) return;
      t.last = val;
      try { t.el.updateDocumentData({ t: val }, 0); } catch (e) { console.warn('text update failed for', t.name, e); }
    });
  }

  function layerKeys(t) {
    var name = cfg.map && cfg.map[t.name] ? cfg.map[t.name] : t.name, out = [];
    if (name.indexOf('{') >= 0) name.replace(/\{([\w.-]+)\}/g, function (_, k) { out.push(k); return ''; });
    else out.push(name);
    return out;
  }

  function holdOrLoop() {
    if (markers['loop']) { anim.loop = true; anim.playSegments(markers['loop'], true); }
    else { anim.loop = false; anim.goToAndStop(markers['in'] ? markers['in'][1] : anim.currentRawFrame, true); }
    phase = 'hold';
  }

  /** Pick the update segment for these changed keys (specific markers first). */
  function pickUpdate(changes) {
    var changed = Object.keys(changes), used = {};
    textLayers.forEach(function (t) { layerKeys(t).forEach(function (k) { used[k] = 1; }); });
    for (var i = 0; i < updates.length; i++) {
      var u = updates[i];
      if (u.keys && u.keys.some(function (k) { return changes[k]; })) return u;
    }
    for (i = 0; i < updates.length; i++) if (!updates[i].keys && changed.some(function (k) { return used[k]; })) return updates[i];
    return null;
  }

  function playUpdate(u, d) {
    phase = 'update';
    anim.loop = false; anim.setDirection(1);
    var swapped = false;
    var swap = function () { if (!swapped) { swapped = true; applyText(d); } };
    if (!u.swap) swap();
    var onFrame = function (e) { if (u.swap && !swapped && e.currentTime + u.seg[0] >= u.swap) swap(); };
    var onDone = function () {
      anim.removeEventListener('complete', onDone); anim.removeEventListener('enterFrame', onFrame);
      swap();
      if (phase === 'update') holdOrLoop();
    };
    anim.addEventListener('enterFrame', onFrame);
    anim.addEventListener('complete', onDone);
    anim.playSegments(u.seg, true);
  }

  function whenReady(fn) { if (ready) fn(); else pending.push(fn); }

  if (!window.lottie) { fail('lottie.min.js not found – copy it into templates/cricketcg/lib/'); return; }
  if (!container) { fail('no #lottie container'); return; }

  loadData(function (data) {
    readMarkers(data);
    anim = lottie.loadAnimation({
      container: container,
      renderer: cfg.renderer || 'svg',
      loop: false,
      autoplay: false,
      animationData: data,
      assetsPath: cfg.assetsPath || 'lottie/images/',
      rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: false },
    });
    anim.addEventListener('DOMLoaded', function () {
      collectText(anim.renderer.elements);
      anim.goToAndStop(0, true);
      ready = true;
      pending.splice(0).forEach(function (fn) { fn(); });
    });
  });

  function playIn() {
    phase = 'in';
    anim.setDirection(1);
    if (markers['in']) {
      anim.playSegments(markers['in'], true);
      if (markers['loop']) {
        var onDone = function () {
          anim.removeEventListener('complete', onDone);
          if (phase !== 'in') return;
          phase = 'hold';
          anim.loop = true;
          anim.playSegments(markers['loop'], true);
        };
        anim.addEventListener('complete', onDone);
      } else {
        var onIn = function () { anim.removeEventListener('complete', onIn); if (phase === 'in') phase = 'hold'; };
        anim.addEventListener('complete', onIn);
      }
    } else {
      var firstUpd = updates.reduce(function (m, u) { return Math.min(m, u.seg[0]); }, Infinity);
      var end = Math.min(markers['out'] ? markers['out'][0] : anim.totalFrames, firstUpd);
      if (!markers['in']) markers['in'] = [0, end];
      var onEnd = function () { anim.removeEventListener('complete', onEnd); if (phase === 'in') phase = 'hold'; };
      anim.addEventListener('complete', onEnd);
      anim.playSegments([0, end], true);
    }
  }

  function playOut() {
    phase = 'out';
    anim.loop = false;
    if (markers['out']) { anim.setDirection(1); anim.playSegments(markers['out'], true); }
    else { anim.setDirection(-1); anim.play(); }
  }

  CGX.on('update', function (d) {
    var live = CGX.canAnimate && CGX.canAnimate(), changes = CGX._changes || {};
    whenReady(function () {
      var u = live && phase === 'hold' && updates.length ? pickUpdate(changes) : null;
      if (u) playUpdate(u, d); else applyText(d);
    });
  });
  CGX.on('play', function () { whenReady(function () { applyText(CGX.data); playIn(); }); });
  CGX.on('stop', function () { whenReady(playOut); });
  CGX.on('next', function () { whenReady(function () { if (markers['next']) { anim.loop = false; anim.playSegments(markers['next'], true); } }); });
})();
