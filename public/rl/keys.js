/* Rocket League keyboard shortcuts (1.9.9) for the control and remote pages. The list of actions comes from RFP Manager
   (RL.hotkeys: [id, label, default key]); the keys chosen are in RL.control.hotkeys, shared by every operator.
   A key not set uses its default, '' switches it off. Shortcuts never fire while typing in a field or with Ctrl / Alt. */
(function () {
  'use strict';
  const K = {};
  let capture = null;                                   // the editor waiting for a key: fn(key)
  K.keyOf = (id) => { const h = (RL.control && RL.control.hotkeys) || {}, d = (RL.hotkeys.find((x) => x[0] === id) || [])[2] || ''; return h[id] !== undefined ? h[id] : d; };
  K.name = (e) => {
    if (e.code && /^Numpad\d$/.test(e.code)) return e.code;
    if (e.key === ' ') return 'Space';
    return e.key && e.key.length === 1 ? e.key.toUpperCase() : e.key || '';
  };
  K.show = (k) => ({ Space: '␣', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: '↵' }[k] || k.replace(/^Numpad/, 'Num '));
  // what each shortcut does
  K.run = (id) => {
    const c = RL.control; if (!c) return;
    const m = /^show:(\w+)$/.exec(id);
    if (m) return RL.patch({ show: { [m[1]]: !c.show[m[1]] } });
    const series = (i, d) => { const s = [...c.series]; s[i] += d; RL.patch({ series: s }); };
    ({
      goalA: () => RL.action('testGoal', { team: 0 }), goalB: () => RL.action('testGoal', { team: 1 }), transition: () => RL.action('testTransition'),
      go: () => RL.action('testGo'), overtime: () => RL.action('testOT'), winnerA: () => RL.action('testWinner', { team: 0 }), winnerB: () => RL.action('testWinner', { team: 1 }),
      icons: () => RL.action('testIcons'), snapshot: () => RL.action('snapshotPostgame'), swap: () => RL.action('swapTeams'), resetSeries: () => RL.action('resetSeries'), recordGame: () => RL.action('recordGame'), nextMatch: () => RL.action('nextMatch'), removeLastGame: () => RL.action('removeLastGame'),
      'seriesA+': () => series(0, 1), 'seriesB+': () => series(1, 1), 'seriesA-': () => series(0, -1), 'seriesB-': () => series(1, -1),
    }[id] || (() => {}))();
  };
  K.flash = (id) => document.querySelectorAll(`[data-hk="${CSS.escape(id)}"]`).forEach((el) => { el.classList.remove('hk-hit'); void el.offsetWidth; el.classList.add('hk-hit'); });
  // the key next to each button that has one: <button data-hk="goalA">
  K.paint = () => document.querySelectorAll('[data-hk]').forEach((el) => {
    const k = K.keyOf(el.dataset.hk); let kb = el.querySelector(':scope > kbd.hk');
    if (!k) { if (kb) kb.remove(); return; }
    if (!kb) { kb = document.createElement('kbd'); kb.className = 'hk'; el.appendChild(kb); }
    kb.textContent = K.show(k);
  });
  K.attach = () => {
    document.addEventListener('keydown', (e) => {
      if (capture) { e.preventDefault(); const f = capture; capture = null; f(e.key === 'Escape' ? null : (e.key === 'Backspace' || e.key === 'Delete') ? '' : K.name(e)); return; }
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const t = e.target; if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
      if (!RL.canControl || !RL.hotkeys.length) return;
      const k = K.name(e); if (!k) return;
      const hit = RL.hotkeys.find(([id]) => K.keyOf(id) === k);
      if (!hit) return;
      e.preventDefault(); K.run(hit[0]); K.flash(hit[0]);
    });
    RL.on('control', K.paint); RL.on('open', K.paint);
  };
  // Customise → Keyboard shortcuts: press a button, then the key (Backspace = none, Esc = cancel)
  K.editor = (box) => {
    const draw = () => {
      if (!RL.hotkeys.length) { box.innerHTML = '<div class="hint">Waiting for RFP Manager …</div>'; return; }
      box.innerHTML = '<div class="hk-list">' + RL.hotkeys.map(([id, label, def]) => {
        const k = K.keyOf(id);
        return `<div class="hk-row"><span>${RL.esc(label)}</span><button type="button" class="hk-set${k ? '' : ' none'}" data-hkset="${RL.esc(id)}" title="Default: ${RL.esc(def || 'none')}">${k ? RL.esc(K.show(k)) : '—'}</button></div>`;
      }).join('') + '</div>';
      box.querySelectorAll('[data-hkset]').forEach((b) => b.onclick = () => {
        if (!RL.canControl) return;
        box.querySelectorAll('.hk-set.wait').forEach((x) => x.classList.remove('wait'));
        b.classList.add('wait'); b.textContent = 'Press a key …';
        capture = (k) => {
          if (k === null) { draw(); return; }
          const id = b.dataset.hkset, p = { [id]: k };
          if (k) for (const [other] of RL.hotkeys) if (other !== id && K.keyOf(other) === k) p[other] = '';   // one key, one action
          RL.patch({ hotkeys: p });
        };
      });
    };
    RL.on('control', () => { if (!capture) draw(); });
    RL.on('open', draw);
    draw();
    return { defaults: () => RL.patch({ hotkeys: Object.fromEntries(RL.hotkeys.map(([id, , d]) => [id, d])) }) };
  };
  window.RLKeys = K;
})();
