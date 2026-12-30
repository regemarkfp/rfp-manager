/* Dashboard, generic list / edit screens, fixtures, images. */
'use strict';
(() => {
  const E = Schema.ENTITIES;
  // event graphics (1.40.0): a production that is not a match or a church service (corporate event, conference, awards …)
  // is set on air like a match; Graphics control then has its Event page (lower thirds, status strip, full screen)
  App.eventAirButton = (doc) => {
    const p = (App.docs.get(doc.id) || doc).data || {};
    if (!Schema.eventGfx(p.type) || !(App.gfx || App.machine.outputKey) || !App.can('score')) return null;
    if (App.machine.onAirEvent === doc.id) return h('span', { class: 'row no-print', style: { gap: '8px' } }, h('a', { class: 'btn', href: '/live/control.html', title: 'Lower thirds, status strip and full screen in this production\'s colours and logos' }, 'Graphics control ↗'),
      h('button', { title: 'Graphics control goes back to the match on air (or nothing)', onclick: () => App.gfxDo('setEvent', { productionId: '' }).then(() => { App.machine.onAirEvent = ''; toast('Off air'); route(); }).catch(oops) }, 'Take off air'));
    return h('button', { class: 'no-print', title: 'Graphics control, outputs and monitors switch to this production: lower thirds, a status strip and a full screen in its colours and logos (Production → Graphics). A match on air goes off air.',
      onclick: () => App.gfxDo('setEvent', { productionId: doc.id }).then(() => { App.machine.onAirEvent = doc.id; App.machine.onAirFixture = ''; toast('On air: ' + (p.name || 'production')); route(); }).catch(oops) }, 'Set on air');
  };
  const cur = () => App.org().currency || 'ZAR';
  const res = (f) => f.result || null;
  const scoreText = (f) => (res(f) && res(f).started ? res(f).text : '');
  const statusPill = (f) => h('span', { class: 'pill' + (f.status === 'Live' ? ' live' : f.status === 'Completed' ? ' ok' : '') }, f.status || 'Upcoming');

  // what can be done with a match: score, results, put on air, graphics, rundown
  function fxActions(d) {
    const f = d.data, air = App.machine.onAirFixture === d.id;
    return [air ? h('span', { class: 'pill live', title: 'Graphics, outputs and monitors follow this match' }, 'ON AIR') : null,
      App.canScore() ? h('a', { class: 'btn sm' + (f.status === 'Live' ? ' primary' : ''), href: App.scorerUrl(d.id, f) }, 'Score') : null,
      /rocket/i.test(f.sport || '') && App.can('score') ? h('a', { class: 'btn sm', href: '#/rlmatch/' + d.id, title: 'Each game\'s score and, if wanted, each player\'s stats' }, 'Results') : null,
      App.gfx && App.can('score') && !air ? h('button', { class: 'sm', title: 'Graphics control, outputs and monitors switch to this match', onclick: () => App.gfxDo('setFixture', { fixtureId: d.id }).then(() => { App.machine.onAirFixture = d.id; toast('On air: ' + App.fixtureName(f)); route(); }).catch(oops) }, 'Put on air') : null,
      App.gfx && App.can('score') && air ? h('a', { class: 'btn sm primary', href: '/live/control.html', title: 'Graphics control for the match on air' }, 'Graphics ↗') : null,
      App.limited() ? null : h('a', { class: 'btn sm', href: '#/rundown/fixture/' + d.id }, 'Rundown')];
  }
  function fixtureRow(d, { showDate } = {}) {
    const f = d.data, r = res(f);
    return h('div', { class: 'fx' },
      h('div', { class: 'when' }, showDate ? UI.fmtDate(f.startDate, { day: 'numeric', month: 'short' }) : (f.startTime || '--:--')),
      h('div', { class: 'grow' }, h('a', { href: '#/edit/fixture/' + d.id }, h('b', {}, App.fixtureName(f))),
        h('div', { class: 'dim small' }, [f.sport, App.title('competition', f.competition), App.title('venue', f.venue), showDate ? f.startTime : ''].filter(Boolean).join(' · '))),
      r && r.started ? h('span', { class: 'sc' }, r.text) : f.officialReport && f.officialReport.scoreA !== '' ? h('span', { class: 'sc', title: 'Confirmed by ' + f.officialReport.by }, `${f.officialReport.scoreA} – ${f.officialReport.scoreB}`) : null,
      r && f.status === 'Live' ? h('span', { class: 'dim small' }, r.period) : null,
      statusPill(f), ...fxActions(d));
  }

  // A match as a banner (dashboard, 1.12.0): each team on its colours with its logo, the competition's logo (or the score)
  // between them, and the date, competition, venue and sport underneath.
  function teamLook(id) {
    const s = App.get(id) || {}, c = (s.club && App.get(s.club)) || {};
    const pick = (k) => s[k] || c[k] || '';
    const col = pick('primaryColor') || '#3a3a3a';
    const hex = /^#([0-9a-f]{6})$/i.exec(col), lum = hex ? ((n) => (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255)(parseInt(hex[1], 16)) : 0.2;
    return { name: String(s.name || c.fullGraphicName || c.name || App.title('squad', id) || 'TBC').toUpperCase(), color: col,
      short: String(pick('abbreviation') || c.graphicName || String(s.name || c.name || 'TBC').trim().split(/\s+/).pop()).toUpperCase(),
      text: pick('primaryTextColor') || (lum > 0.62 ? '#111111' : '#ffffff'), logo: App.img(pick('image')) || '' };
  }
  function matchBanner(d, { actions } = {}) {
    const f = d.data, r = res(f), comp = App.get(f.competition) || {};
    const side = (id, cls) => {
      const t = teamLook(id);
      const ok = (v, dflt) => (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(String(v).trim()) ? String(v).trim() : dflt);
      return h('div', { class: 'mb-team ' + cls, style: `--c:${ok(t.color, '#3a3a3a')};--t:${ok(t.text, '#ffffff')}` },
        t.logo ? h('img', { class: 'wm', src: t.logo, alt: '' }) : null, t.logo ? h('img', { class: 'lg', src: t.logo, alt: '' }) : null,
        h('b', { class: 'full' }, t.name), h('b', { class: 'short' }, t.short));
    };
    const score = r && r.started ? r.text : f.officialReport && f.officialReport.scoreA !== '' ? `${f.officialReport.scoreA} – ${f.officialReport.scoreB}` : '';
    const compLogo = App.img(comp.logo);
    const when = [UI.fmtDate(f.startDate, { day: 'numeric', month: 'short' }), f.startTime].filter(Boolean).join('  ');
    return h('div', { class: 'mb' },
      h('a', { class: 'mb-row', href: '#/edit/fixture/' + d.id, title: App.fixtureName(f) },
        side(f.team1, 'a'),
        h('div', { class: 'mb-mid' }, score ? h('b', { class: 'mb-score' }, score) : compLogo ? h('img', { src: compLogo, alt: comp.name || '' }) : h('b', { class: 'mb-vs' }, 'VS'), f.status === 'Live' && r && r.period ? h('span', { class: 'mb-period' }, r.period) : null, statusPill(f)),
        side(f.team2, 'b')),
      h('div', { class: 'mb-foot' }, h('b', { class: 'mb-when' }, when),
        h('span', { class: 'mb-where' }, [App.title('competition', f.competition), App.title('venue', f.venue)].filter(Boolean).join(' · ')),
        h('b', { class: 'mb-sport' }, String(f.sport || '').toUpperCase())),
      actions ? h('div', { class: 'mb-act' }, fxActions(d)) : null);
  }
  App.matchBanner = matchBanner;
  App.fixtureRow = fixtureRow;

  // ---- dashboard ------------------------------------------------------------------------------
  App.pages.dashboard = () => {
    const el = h('div', {});
    const paint = () => {
      const org = App.org(), today = UI.today();
      const fx = App.list('fixture').sort((a, b) => String(a.data.startDate + a.data.startTime).localeCompare(String(b.data.startDate + b.data.startTime)));
      const live = fx.filter((d) => d.data.status === 'Live');
      const todays = fx.filter((d) => d.data.startDate === today && d.data.status !== 'Live');
      const later = fx.filter((d) => d.data.startDate > today && d.data.status === 'Upcoming'), next = later.slice(0, 3);
      const allProds = App.list('production').filter((d) => d.data.date >= today).sort((a, b) => String(a.data.date).localeCompare(String(b.data.date))), prods = allProds.slice(0, 3);
      const more = (href) => h('a', { class: 'more-link', href }, 'MORE ', h('span', { class: 'tri' }, '▶'));
      const first = !App.list('club').length && !App.list('production').length && !fx.length;
      el.replaceChildren(
        h('div', { class: 'hero' }, org.image && App.img(org.image) ? h('img', { src: App.img(org.image), alt: '' }) : null,
          h('div', {}, h('h1', {}, org.name || 'Production team'), h('div', { class: 'dim' }, UI.fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))),
          (App.gfx || App.machine.outputKey) && App.can('score') ? h('div', { class: 'row', style: { marginLeft: 'auto' } },
            h('a', { class: 'btn', href: '/live/worship.html', title: 'Songs, scripture and slides for services' }, 'Worship control ↗'),
            h('a', { class: 'btn primary', href: '/live/control.html', title: 'Take graphics for the match on air' }, 'Graphics control ↗')) : null),
        App.dashBelowHero ? App.dashBelowHero() : null,
        h('div', { class: 'cards', style: { marginBottom: '16px' } },
          h('div', { class: 'tile' }, h('b', {}, live.length), h('span', {}, 'Live now')),
          h('div', { class: 'tile' }, h('b', {}, todays.length + live.length), h('span', {}, 'Matches today')),
          h('div', { class: 'tile' }, h('b', {}, App.list('production').filter((d) => d.data.date === today).length), h('span', {}, 'Productions today')),
          h('div', { class: 'tile' }, h('b', {}, App.list('crewMember').length), h('span', {}, 'Crew on the books'))),
        first ? h('div', { class: 'card' }, h('h2', {}, 'Getting started'), h('ol', { style: { margin: 0, paddingLeft: '20px', lineHeight: 1.9 } },
          h('li', {}, 'Add your ', h('a', { href: '#/list/club' }, 'clubs'), ', their ', h('a', { href: '#/list/squad' }, 'teams'), ' and ', h('a', { href: '#/list/player' }, 'players'), ' (or import your XML save file in ', h('a', { href: '#/settings' }, 'Settings'), ').'),
          h('li', {}, 'Create ', h('a', { href: '#/fixtures' }, 'fixtures'), '. Each venue gets its own production for the day automatically.'),
          h('li', {}, 'Set up ', h('a', { href: '#/list/crewRole' }, 'crew roles'), ', ', h('a', { href: '#/list/crewMember' }, 'crew'), ' and ', h('a', { href: '#/list/equipment' }, 'equipment'), ' to cost productions.'),
          h('li', {}, 'Score a match, then take graphics from ', h('a', { href: '/live/control.html' }, 'Graphics control'), '.'))) : '',
        h('div', { class: 'two' },
          h('div', { class: 'card' }, h('h2', {}, 'Live & today'),
            live.length + todays.length ? [...live, ...todays].map((d) => matchBanner(d, { actions: true })) : h('div', { class: 'empty' }, 'No matches today.')),
          h('div', { class: 'card' }, h('h2', {}, 'Coming up'),
            next.length ? [...next.map((d) => matchBanner(d)), h('div', { class: 'more-row' }, more('#/fixtures', later.length > next.length ? later.length - next.length : 0))] : h('div', { class: 'empty' }, 'Nothing scheduled. ', App.canEdit('fixture') ? h('a', { href: '#/edit/fixture/new' }, 'Add a fixture') : null))),
        h('div', { class: 'card', style: { marginTop: '16px' } }, h('div', { class: 'spread' }, h('h2', {}, 'Upcoming productions'), App.canEdit('production') ? h('a', { class: 'btn sm', href: '#/edit/production/new' }, '+ New production') : null),
          prods.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tbody', {}, prods.map((d) => h('tr', { class: 'click', onclick: () => { location.hash = '#/edit/production/' + d.id; } },
            h('td', { class: 'nowrap' }, UI.fmtDate(d.data.date)), h('td', {}, h('b', {}, d.data.name)), h('td', {}, d.data.type || ''), h('td', {}, App.title('venue', d.data.venue)), h('td', { class: 'r dim' }, `${(d.data.crew || []).length} crew`))))))
            : h('div', { class: 'empty' }, 'No productions planned.'),
          prods.length ? h('div', { class: 'more-row' }, more('#/list/production', allProds.length - prods.length)) : null));
    };
    paint();
    return { el, keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc') paint(); }, 150) };
  };

  // ---- generic list ---------------------------------------------------------------------------
  function cell(type, f, v, data) {
    if (v === undefined || v === null || v === '') {
      if (type === 'squad' && f.inherit) {
        const c = App.get(data.club);
        if (!c || !c[f.inherit]) return '';
        if (f.t === 'image') return App.img(c[f.inherit]) ? h('img', { class: 'thumb', src: App.img(c[f.inherit]), alt: '', loading: 'lazy' }) : '';   // 1.64.0: the club's logo
        return h('span', { class: 'dim' }, c[f.inherit]);
      }
      return '';
    }
    switch (f.t) {
      case 'image': return App.img(v) ? h('img', { class: 'thumb', src: App.img(v), alt: '', loading: 'lazy' }) : '';
      case 'color': return h('span', { class: 'nowrap' }, h('span', { class: 'swatch', style: { background: v } }), v);
      case 'ref': return App.title(f.ref, v);
      case 'member': { const m = App.list('member').find((x) => x.data.email === v); return m ? (m.data.name || m.data.email) : v || ''; }
      case 'multi': return (v || []).join(', ');
      case 'money': return UI.money(v, cur());
      case 'date': return UI.fmtDate(v);
      case 'bool': return v ? 'Yes' : '';
      default: return String(v);
    }
  }

  // what deleting says: a club takes its teams with it (players stay)
  const teamsOf = (ids) => App.list('squad').filter((s) => ids.includes(s.data.club));
  function deleteText(type, ids) {
    const e = E[type] || { label: type === 'image' ? 'Image' : 'Item', plural: type === 'image' ? 'Images' : 'Items' }, n = ids.length, what = n === 1 ? `this ${e.label.toLowerCase()}` : `these ${n} ${e.plural.toLowerCase()}`;
    const t = type === 'club' ? teamsOf(ids).length : 0;
    return `Delete ${what}${t ? ` and ${n === 1 ? 'its' : 'their'} ${t} team${t === 1 ? '' : 's'}` : ''}? ${t ? 'The players stay in the players database. ' : ''}This cannot be undone.`;
  }
  // a few at a time, so a long list does not flood the website
  async function each(ids, fn, label) {
    let done = 0, failed = 0;
    const queue = ids.slice();
    const work = async () => { while (queue.length) { const id = queue.shift(); try { await fn(id); done++; } catch (e) { failed++; console.warn(label, id, e.message); } } };
    await Promise.all([work(), work(), work(), work()]);
    return { done, failed };
  }
  // the fields that can be set for several records at once (simple ones: text, choices, yes/no, a link to another record)
  const bulkFields = (type) => Schema.fieldsFor(type, App.org()).filter((f) => !f.hidden && !f.readonly && !f.inherit && ['text', 'combo', 'select', 'bool', 'ref', 'number', 'date', 'multi'].includes(f.t) && !['name', 'surname', 'abbreviation', 'graphicName', 'fullGraphicName', 'graphicFirstName', 'graphicLastName'].includes(f.k));
  function setField(type, docs, after) {
    const fields = bulkFields(type);
    let f = fields[0], value;
    const slot = h('div', {});
    let mode = 'set';
    const modeSel = h('select', { onchange: (ev) => { mode = ev.target.value; } }, h('option', { value: 'set' }, 'Replace with'), h('option', { value: 'add' }, 'Add'), h('option', { value: 'remove' }, 'Remove'));
    const modeBox = h('label', { class: 'f wide' }, h('span', {}, 'How'), modeSel);
    const paintInput = () => { value = f.t === 'bool' ? false : f.t === 'multi' ? [] : ''; mode = 'set'; modeSel.value = 'set'; modeBox.style.display = f.t === 'multi' ? '' : 'none'; slot.replaceChildren(fieldInput(f, value, (v) => { value = v; })); };
    paintInput();
    UI.modal({ title: `Change a field for ${docs.length} ${E[type].plural.toLowerCase()}`, body: h('div', { class: 'form' },
      h('label', { class: 'f wide' }, h('span', {}, 'Field'), h('select', { onchange: (ev) => { f = fields.find((x) => x.k === ev.target.value); paintInput(); } }, fields.map((x) => h('option', { value: x.k }, x.l)))),
      modeBox, h('div', { class: 'f wide' }, h('span', { class: 'flabel' }, 'New value'), slot),
      h('p', { class: 'help wide' }, 'Every selected record gets this value. Leave it empty to clear the field.')),
    actions: [{ label: 'Cancel' }, { label: 'Apply', primary: true, onClick: async () => {
      if (f.req && (value === '' || value === undefined || (Array.isArray(value) && !value.length))) { toast(`${f.l} cannot be empty`, 'error'); return false; }
      const next = (cur) => (f.t !== 'multi' || mode === 'set' ? value : mode === 'add' ? [...new Set([...(cur || []), ...value])] : (cur || []).filter((x) => !value.includes(x)));
      const r = await each(docs.map((d) => d.id), (id) => { const d = App.docs.get(id); return App.save(type, id, { ...d.data, [f.k]: next(d.data[f.k]) }); }, 'Changed');
      toast(`${f.l} changed on ${r.done}${r.failed ? `, ${r.failed} not` : ''}`); after();
    } }] });
  }
  // players into a team's list (the ones already in it are left as they are)
  function addToTeam(ids, after) {
    const squads = App.sorted('squad').filter((s) => !s.data.archived);
    if (!squads.length) { toast('Make a team first (Sport → Teams)', 'error'); return; }
    let sq = squads[0].id;
    UI.modal({ title: `Add ${ids.length} player${ids.length === 1 ? '' : 's'} to a team`, body: h('div', { class: 'form' },
      h('label', { class: 'f wide' }, h('span', {}, 'Team'), h('select', { onchange: (ev) => { sq = ev.target.value; } }, squads.map((s) => h('option', { value: s.id }, App.title('squad', s.id)))))),
    actions: [{ label: 'Cancel' }, { label: 'Add', primary: true, onClick: async () => {
      const d = App.docs.get(sq), rows = (d.data.players || []).slice();
      const add = ids.filter((id) => !rows.some((r) => r.player === id));
      for (const id of add) rows.push({ number: '', player: id, position: (App.docs.get(id) || { data: {} }).data.position || '' });
      await App.save('squad', sq, { ...d.data, players: rows });
      toast(`${add.length} added to ${App.title('squad', sq)}${ids.length > add.length ? ` (${ids.length - add.length} already in it)` : ''}`); after();
    } }] });
  }

  // ---- bulk: the bar over a list once records are ticked (generic lists, fixtures, images)
  //   delete, archive, change a field (add/remove for lists), export the ticked ones as CSV; players → add to a team
  const csvCell = (v) => { const t = String(v == null ? '' : v); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  function exportCsv(type, docs) {
    const fields = Schema.fieldsFor(type, App.org()).filter((f) => !f.hidden && !['image', 'list', 'html', 'json'].includes(f.t) && f.t);
    const val = (f, v) => (v === undefined || v === null ? '' : f.t === 'ref' ? App.title(f.ref, v) : f.t === 'multi' ? (v || []).join(', ') : f.t === 'bool' ? (v ? 'Yes' : 'No') : typeof v === 'object' ? JSON.stringify(v) : v);
    const rows = [['id', ...fields.map((f) => f.l)], ...docs.map((d) => [d.id, ...fields.map((f) => val(f, d.data[f.k]))])];
    const blob = new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${E[type].plural.replace(/[^\w]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function makeBulkBar(type, { picked, shown, after, simple = false }) {
    const bar = h('div', { class: 'bulk-bar', style: { display: 'none' } });
    bar.paint = () => {
      for (const id of [...picked]) if (!App.docs.get(id)) picked.delete(id);
      if (!picked.size) { bar.style.display = 'none'; return; }
      const ids = [...picked], n = ids.length, list = shown();
      const docsOf = () => ids.map((id) => App.docs.get(id)).filter(Boolean);
      const done = () => { picked.clear(); after(); };
      const run = async (label, fn) => { const r = await each(ids, fn, label); done(); toast(`${label}: ${r.done} done${r.failed ? `, ${r.failed} not (no permission or in use)` : ''}`); };
      const archivedAll = docsOf().every((d) => d.data.archived);
      bar.style.display = '';
      bar.replaceChildren(h('b', {}, `${n} selected`),
        h('button', { class: 'sm ghost', onclick: () => { picked.clear(); after(); } }, 'Clear'),
        n < list.length ? h('button', { class: 'sm', onclick: () => { for (const d of list) picked.add(d.id); after(); } }, `Select all ${list.length}`) : null,
        h('span', { class: 'grow' }),
        type === 'player' ? h('button', { class: 'sm', onclick: () => addToTeam(ids, done) }, 'Add to team…') : null,
        !simple && bulkFields(type).length ? h('button', { class: 'sm', onclick: () => setField(type, docsOf(), done) }, 'Change a field…') : null,
        !simple ? h('button', { class: 'sm', title: 'A spreadsheet of the selected records', onclick: () => exportCsv(type, docsOf()) }, 'Export CSV') : null,
        !simple ? h('button', { class: 'sm', onclick: () => run(archivedAll ? 'Unarchived' : 'Archived', (id) => { const d = App.docs.get(id); return App.save(type, id, { ...d.data, archived: !archivedAll }); }) }, archivedAll ? 'Unarchive' : 'Archive') : null,
        h('button', { class: 'sm danger', onclick: async () => {
          if (!(await confirmBox(deleteText(type, ids)))) return;
          let teams = 0;
          await run('Deleted', async (id) => { const r = await App.remove(type, id); teams += ((r && r.removed) || []).length; });
          if (teams) toast(`Also deleted ${teams} team${teams === 1 ? '' : 's'}`);
        } }, 'Delete'));
    };
    return bar;
  }
  App.makeBulkBar = makeBulkBar;

  // ---- filters for a list: the choice fields that tell records apart (sport, status, type, category, club …),
  // a date range, archived; kept per list while the app is open
  const FILTER_T = ['select', 'combo', 'ref', 'bool', 'multi'];
  const fval = (f, v) => (f.t === 'bool' ? (v ? 'yes' : 'no') : f.t === 'multi' ? (Array.isArray(v) ? v : []) : v === undefined || v === null ? '' : String(v));
  function filterFieldsOf(type, docs) {
    const fields = Schema.fieldsFor(type, App.org()).filter((f) => !f.hidden && FILTER_T.includes(f.t) && !['archived', 'theme'].includes(f.k));
    const cols = E[type].cols || [];
    const out = [];
    for (const f of fields) {
      const vals = new Set();
      for (const d of docs) { const v = fval(f, d.data[f.k]); for (const x of [v].flat()) if (x !== '') vals.add(x); }
      if (f.t === 'bool' ? vals.has('yes') && vals.has('no') : vals.size >= 2 && vals.size <= 80) out.push({ f, vals: [...vals], col: cols.includes(f.k) });
    }
    const rank = (x) => (x.col ? 0 : 1) + (/status|type|sport|category|kind|club|competition|venue|channel|role|owner|condition|active|series|visibility|source|production/i.test(x.f.k) ? 0 : 2);
    return out.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
  }
  const optLabel = (f, v) => (f.t === 'ref' ? App.title(f.ref, v) || v : f.t === 'bool' ? (v === 'yes' ? 'Yes' : 'No') : v);
  const sortKey = (f, v) => (v === undefined || v === null || v === '' ? null : f.t === 'ref' ? String(App.title(f.ref, v)).toLowerCase() : ['number', 'money'].includes(f.t) ? Number(v) : f.t === 'multi' ? (v || []).join(', ').toLowerCase() : f.t === 'bool' ? (v ? 1 : 0) : String(v).toLowerCase());

  const DUPLICABLE = new Set(['player', 'crewMember', 'venue', 'equipment', 'service', 'client', 'song', 'advert', 'channel']);
  App.pages.list = (type) => {
    const e = E[type];
    if (!e) return App.pages.notfound();
    const LF = App.listFilters || (App.listFilters = {});
    const st = LF[type] || (LF[type] = { q: '', f: {}, archived: '', from: '', to: '', sort: '', dir: 1 });
    const multi = App.canEdit(type) && App.editable(type);
    const picked = new Set();
    let shown = [];
    const fields = Schema.fieldsFor(type, App.org());
    const cols = e.cols.map((k) => fields.find((f) => f.k === k)).filter(Boolean);
    const dateF = cols.find((f) => f.t === 'date') || fields.find((f) => f.t === 'date' && !f.hidden);
    const body = h('div', {}), filterRow = h('div', { class: 'row list-filters' });
    // 1.65.0: productions in three tabs – Upcoming (soonest first), Completed and Cancelled (newest first)
    const PHASES = [['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled']];
    const phaseOf = (d) => (d.data.status === 'Completed' ? 'completed' : d.data.status === 'Cancelled' ? 'cancelled' : 'upcoming');
    if (type === 'production' && !st.phase) st.phase = 'upcoming';
    const phaseTabs = h('div', { class: 'tabs', role: 'tablist', style: type === 'production' ? {} : { display: 'none' } });
    const bar = makeBulkBar(type, { picked, shown: () => shown, after: () => paint() });
    const paintFilters = (all, fl) => {
      const anyArchived = all.some((d) => d.data.archived);
      const active = Object.values(st.f).some(Boolean) || st.archived || st.from || st.to || st.team;
      const sel = (val, opts, on, label) => h('select', { class: val ? 'on' : '', 'aria-label': label, onchange: (ev) => on(ev.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: v === val }, t)));
      filterRow.replaceChildren(
        fl.map(({ f, vals }) => sel(st.f[f.k] || '', [['', 'Any ' + f.l.toLowerCase()], ...vals.map((v) => [v, optLabel(f, v)]).sort((a, b) => String(a[1]).localeCompare(String(b[1]), undefined, { numeric: true }))], (v) => { st.f[f.k] = v; paint(); }, f.l)),
        dateF && all.length > 8 ? h('span', { class: 'row dates', title: dateF.l }, h('span', { class: 'dim small' }, dateF.l), h('input', { type: 'date', value: st.from, 'aria-label': 'From', onchange: (ev) => { st.from = ev.target.value; paint(); } }), h('span', { class: 'dim' }, '–'), h('input', { type: 'date', value: st.to, 'aria-label': 'To', onchange: (ev) => { st.to = ev.target.value; paint(); } })) : null,
        // 1.49.0: players – which team they are in, and the newest first
        type === 'player' ? sel(st.team || '', [['', 'Any team'], ...App.list('squad').filter((q) => !q.data.archived).map((q) => [q.id, App.title('squad', q.id)]).sort((a, b) => a[1].localeCompare(b[1]))], (v) => { st.team = v; paint(); }, 'Team') : null,
        type === 'player' ? sel(st.order || '', [['', 'A to Z'], ['new', 'Recently added'], ['changed', 'Recently changed']], (v) => { st.order = v; st.sort = ''; paint(); }, 'Order') : null,
        anyArchived || st.archived ? sel(st.archived, [['', 'Archived last'], ['active', 'Hide archived'], ['only', 'Archived only']], (v) => { st.archived = v; paint(); }, 'Archived') : null,
        active ? h('button', { class: 'sm ghost', onclick: () => { st.f = {}; st.archived = ''; st.from = ''; st.to = ''; st.team = ''; paint(); } }, '✕ Clear filters') : null);
      filterRow.style.display = filterRow.childElementCount ? '' : 'none';
    };
    const paint = () => {
      const all = App.sorted(type);
      const fl = filterFieldsOf(type, all);
      const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
      if (type === 'production') phaseTabs.replaceChildren(...PHASES.map(([k, l]) => h('button', { class: k === st.phase ? 'on' : '', role: 'tab', 'aria-selected': String(k === st.phase), onclick: () => { st.phase = k; paint(); } },
        l, h('span', { class: 'tab-n' }, String(all.filter((d) => phaseOf(d) === k).length)))));
      const docs = all.filter((d) => {
        if (type === 'production' && phaseOf(d) !== st.phase) return false;
        if (st.archived === 'active' && d.data.archived) return false;
        if (st.archived === 'only' && !d.data.archived) return false;
        if (st.team) { const q = App.get(st.team); if (!q || !(q.players || []).some((r) => r && r.player === d.id)) return false; }
        for (const { f } of fl) { const want = st.f[f.k]; if (!want) continue; const v = fval(f, d.data[f.k]); if (Array.isArray(v) ? !v.includes(want) : v !== want) return false; }
        if (dateF && (st.from || st.to)) { const v = String(d.data[dateF.k] || ''); if (!v || (st.from && v < st.from) || (st.to && v > st.to)) return false; }
        if (words.length) { const text = (App.title(type, d.id) + ' ' + JSON.stringify(d.data) + ' ' + cols.filter((f) => f.t === 'ref').map((f) => App.title(f.ref, d.data[f.k])).join(' ')).toLowerCase(); if (!words.every((w) => text.includes(w))) return false; }
        return true;
      });
      const sf = st.sort && fields.find((f) => f.k === st.sort);
      if (sf) docs.sort((a, b) => { const x = sortKey(sf, a.data[sf.k]), y = sortKey(sf, b.data[sf.k]); if (x === y) return 0; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : 1) * st.dir; });
      else if (st.order === 'new' || st.order === 'changed') { const t = (d) => (st.order === 'new' ? d.data.addedAt || d.updatedAt || 0 : d.updatedAt || 0); docs.sort((a, b) => t(b) - t(a)); }
      else {
        if (type === 'production') docs.sort((a, b) => (st.phase === 'upcoming' ? String(a.data.date || '9999').localeCompare(String(b.data.date || '9999')) : String(b.data.date || '').localeCompare(String(a.data.date || ''))));
        docs.sort((a, b) => (a.data.archived ? 1 : 0) - (b.data.archived ? 1 : 0));                   // archived last, greyed out
      }
      shown = docs;
      paintFilters(all, fl);
      for (const id of [...picked]) if (!App.docs.get(id)) picked.delete(id);
      const allOn = multi && docs.length && docs.every((d) => picked.has(d.id));
      const tick = (d) => h('td', { class: 'pick', onclick: (ev) => ev.stopPropagation() }, h('input', { type: 'checkbox', checked: picked.has(d.id), 'aria-label': 'Select', onchange: (ev) => { if (ev.target.checked) picked.add(d.id); else picked.delete(d.id); ev.target.closest('tr').classList.toggle('picked', ev.target.checked); bar.paint(); } }));
      const th = (f) => h('th', { class: 'sortable' + (f.t === 'money' || f.t === 'number' ? ' r' : '') + (st.sort === f.k ? ' sorted' : ''), title: 'Sort', onclick: () => { if (st.sort === f.k) { if (st.dir === 1) st.dir = -1; else { st.sort = ''; st.dir = 1; } } else { st.sort = f.k; st.dir = 1; } paint(); } },
        f.l, st.sort === f.k ? (st.dir === 1 ? ' ▲' : ' ▼') : '');
      const filtered = words.length || Object.values(st.f).some(Boolean) || st.archived || st.from || st.to;
      body.replaceChildren(
        filtered && all.length ? h('p', { class: 'dim small', style: { margin: '0 0 8px' } }, `${docs.length} of ${all.length}`) : null,
        docs.length
          ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, multi ? h('th', { class: 'pick' }, h('input', { type: 'checkbox', checked: allOn, title: 'Select all shown', 'aria-label': 'Select all', onchange: (ev) => { for (const d of docs) { if (ev.target.checked) picked.add(d.id); else picked.delete(d.id); } paint(); } })) : null, cols.map(th))),
            h('tbody', {}, docs.map((d) => h('tr', { class: 'click' + (picked.has(d.id) ? ' picked' : ''), tabindex: '0', style: d.data.archived ? { opacity: '.45' } : {}, onclick: () => { location.hash = `#/edit/${type}/${d.id}`; }, onkeydown: (ev) => { if (ev.key === 'Enter') location.hash = `#/edit/${type}/${d.id}`; } },
              multi ? tick(d) : null, cols.map((f) => h('td', { class: f.t === 'money' || f.t === 'number' ? 'r num' : '' }, cell(type, f, d.data[f.k], d.data))))))))
          : filtered ? h('div', { class: 'card empty' }, 'Nothing matches the search and filters. ', h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); st.q = ''; st.f = {}; st.archived = ''; st.from = ''; st.to = ''; route(); } }, 'Clear them'))
            : type === 'production' && all.length ? h('div', { class: 'card empty' }, `No ${PHASES.find((x) => x[0] === st.phase)[1].toLowerCase()} productions.`)
            : h('div', { class: 'card empty big-empty' }, h('div', { class: 'em-title' }, `No ${e.plural.toLowerCase()} yet`), window.RFPHelp && RFPHelp.hint('#/list/' + type) ? h('p', { class: 'dim' }, RFPHelp.hint('#/list/' + type)) : null,
              App.canCreate(type) ? h('a', { class: 'btn primary', href: `#/edit/${type}/new` }, '+ Add the first ' + e.label.toLowerCase()) : null),
        type === 'advert' ? adReport() : null);
      bar.paint();
    };
    paint();
    const el = h('div', {}, pageHead(e.plural,
      h('input', { type: 'search', placeholder: 'Search…', value: st.q, 'aria-label': 'Search', style: { width: '220px' }, oninput: UI.debounce((ev) => { st.q = ev.target.value; paint(); }, 150) }),
      type === 'song' && App.canEdit('song') ? h('button', { title: 'SongSelect lyrics (.txt), SongSelect .usr and ChordPro files', onclick: () => App.importSongs() }, 'Import song files…') : null,
      (type === 'song' || type === 'service') && (App.gfx || App.machine.outputKey) && App.can('score') ? h('a', { class: 'btn', href: '/live/worship.html' }, 'Worship control ↗') : null,
      !App.editable(type) && App.can('edit') ? h('a', { class: 'btn', href: App.onlineUrl(`#/list/${type}`), target: '_blank', rel: 'noopener', title: 'Records are managed on the website' }, 'Manage on the website ↗') : null,
      App.canCreate(type) ? h('a', { class: 'btn primary', href: `#/edit/${type}/new` }, '+ New ' + e.label.toLowerCase()) : null), phaseTabs, filterRow, bar, body);
    return { el, keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc') paint(); }, 200) };
  };

  // Proof of play for sponsors: how often and how long each advert has been on air.
  function adReport() {
    const rows = {};
    for (const d of App.list('adlog')) for (const e of d.data.entries || []) {
      const r = (rows[e.advert] = rows[e.advert] || { name: e.name, sponsor: e.sponsor, plays: 0, seconds: 0, last: 0 });
      r.plays++; r.seconds += Number(e.seconds) || 0; r.last = Math.max(r.last, e.at);
    }
    const list = Object.values(rows).sort((a, b) => b.plays - a.plays);
    if (!list.length) return null;
    return h('div', { class: 'card', style: { marginTop: '16px' } }, h('h2', {}, 'Proof of play'), h('div', { class: 'tablewrap' }, h('table', { class: 't' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Advert'), h('th', {}, 'Sponsor'), h('th', { class: 'r' }, 'Plays'), h('th', { class: 'r' }, 'Air time'), h('th', {}, 'Last played'))),
      h('tbody', {}, list.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.sponsor), h('td', { class: 'r num' }, r.plays), h('td', { class: 'r num' }, Schema.fmtDuration(r.seconds)), h('td', {}, new Date(r.last).toLocaleString('en-GB'))))))));
  }

  // ---- generic edit ---------------------------------------------------------------------------
  const PANELS = {
    dashboard(doc) {
      const d = doc.data, n = (d.pages || []).reduce((s, p) => s + (p.controls || []).length, 0);
      const url = '/live/dash.html?id=' + encodeURIComponent(doc.id);
      return h('div', { class: 'card' }, h('div', { class: 'spread' }, h('div', {}, h('h2', { style: { margin: 0 } }, 'Dashboard'), h('div', { class: 'dim small' }, `${(d.pages || []).length || 1} page${(d.pages || []).length > 1 ? 's' : ''} · ${n} control${n === 1 ? '' : 's'} · ${d.width || 1280} × ${d.height || 720}`)),
        h('div', { class: 'row' }, App.can('edit') ? h('a', { class: 'btn primary', href: url + '&edit=1', target: '_blank', rel: 'noopener' }, 'Design ↗') : null, h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'Open ↗'))),
        h('p', { class: 'dim small', style: { marginBottom: 0 } }, 'Drag buttons, take / out buttons, toggles, faders, lists, text boxes, number steppers, live text, clocks and pictures onto a page and link them to graphics, macros, adverts, devices and your own variables (Live → Variables & triggers). Use it on the PC, a tablet or a phone: it scales to the screen.'));
    },
    timeline(doc) {
      const d = doc.data, n = (d.cues || []).length, t = (d.tracks || []).length;
      const url = '/live/timeline.html?id=' + encodeURIComponent(doc.id);
      return h('div', { class: 'card' }, h('div', { class: 'spread' }, h('div', {}, h('h2', { style: { margin: 0 } }, 'Timeline'),
        h('div', { class: 'dim small' }, `${t} track${t === 1 ? '' : 's'} · ${n} cue${n === 1 ? '' : 's'} · ${(d.sections || []).length} sections · ${(d.comments || []).filter((c) => !c.done).length} open comments`)),
        h('div', { class: 'row' }, h('a', { class: 'btn primary', href: url, target: '_blank', rel: 'noopener' }, 'Open timeline ↗'), h('a', { class: 'btn', href: url + '&view=crew', target: '_blank', rel: 'noopener' }, 'Crew view ↗'))),
        h('p', { class: 'dim small', style: { marginBottom: 0 } }, 'Lay the show out on tracks (shots, graphics, lyrics, lights, audio, playback), give cues actions (graphics, vMix, ATEM, HyperDeck, macros, AMCP) and run it from the production PC with PLAY and GO. Crew follow their tracks in the crew view (Monitors → Timeline crew view). Choose a production or match below to bring its rundown in.'));
    },
    player(doc) {
      const d = doc.data, st = Scoring.playerStats(App.list('fixture').map((x) => x.data))[doc.id] || { matches: 0, stats: {}, teams: [] };
      const sq = App.list('squad').filter((s) => (s.data.players || []).some((r) => r.player === doc.id));
      const names = sq.map((s) => Schema.resolveSquad(s.data, App.get(s.data.club)).name);
      return h('div', { class: 'card' }, h('h2', {}, 'Profile & statistics'), h('div', { class: 'cards' },
        h('div', { class: 'tile' }, h('b', {}, Schema.age(d.dateOfBirth) || d.age || '–'), h('span', {}, 'Age')),
        h('div', { class: 'tile' }, h('b', {}, st.matches), h('span', {}, 'Matches')),
        Object.entries(st.stats).map(([k, v]) => h('div', { class: 'tile' }, h('b', {}, v), h('span', {}, k)))),
      h('p', { class: 'dim small' }, 'Statistics are pulled from completed matches.'),
      h('div', { class: 'row' }, h('span', { class: 'dim' }, 'Current team:'), sq.length ? sq.map((s) => h('a', { class: 'pill', href: '#/edit/squad/' + s.id }, App.title('squad', s.id))) : '–'),
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'dim' }, 'Previous teams:'), st.teams.filter((t) => !names.includes(t)).map((t) => h('span', { class: 'pill' }, t)), st.teams.filter((t) => !names.includes(t)).length ? null : '–'));
    },
    competition(doc) {
      // chess (1.51.0): a tournament, no match log
      if (/chess/i.test(doc.data.sport || '')) return h('div', {}, (App.tournamentCard && App.tournamentCard(doc)) || h('div', { class: 'card' }, h('h2', {}, 'Tournament'),
        h('p', { class: 'dim', style: { margin: 0 } }, 'A chess competition runs as a tournament: choose the format on the Tournament tab below, add the players on the Players tab, save, and start it here.')));
      const c = doc.data, fx = App.list('fixture').filter((d) => d.data.competition === doc.id);
      const n = (v, def) => (v === undefined || v === '' ? def : Number(v));
      const rows = Scoring.standings(fx.map((d) => d.data), { win: n(c.pointsWin, 3), draw: n(c.pointsDraw, 1), loss: n(c.pointsLoss, 0), teams: (c.teams || []).map((t) => t && t.team), name: (id) => Schema.snapshotTeam((x) => App.get(x), id, '').name });
      return h('div', {}, App.tournamentCard ? App.tournamentCard(doc) : null, h('div', { class: 'card' }, h('h2', {}, 'Log'), rows.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' },
        h('thead', {}, h('tr', {}, ['#', 'Team', 'P', 'W', 'D', 'L', 'For', 'Agst', '+/-', 'Pts'].map((x, i) => h('th', { class: i > 1 ? 'r' : '' }, x)))),
        h('tbody', {}, rows.map((r, i) => h('tr', {}, h('td', {}, i + 1), h('td', {}, h('b', {}, r.name)), [r.P, r.W, r.D, r.L, r.PF, r.PA, r.PD, r.Pts].map((x) => h('td', { class: 'r num' }, x)))))))
        : h('div', { class: 'dim' }, 'The log fills in as teams get matches in this competition; points count when a match is completed.'),
      h('p', { class: 'dim small', style: { marginBottom: 0 } }, `${fx.length} match${fx.length === 1 ? '' : 'es'} in this competition.`)),
      // its own data addresses (1.11.6): every match a row with every value, for vMix titles and spreadsheets
      App.dataLinksBox && (App.cfg.mode === 'local' || App.pc) ? h('div', { class: 'card' },
        h('h2', {}, 'Data for vMix & spreadsheets'),
        App.dataLinksBox([['/tournament/' + encodeURIComponent(doc.id) + '/all', 'Every match', 'a row per match with every value of that match – pick the row in vMix to show that match'],
          ['/tournament/' + encodeURIComponent(doc.id), 'Matches (summary)', 'teams, logos, score, status'],
          ['/tournament/' + encodeURIComponent(doc.id) + '/standings', 'Log table', 'a row per team'],
          ['/tournament/' + encodeURIComponent(doc.id) + '/live', 'Its match being played', 'one row']])) : null);
    },
    // 1.47.0: players from a spreadsheet – download the template, fill it in (Excel, Google Sheets), upload it; a check
    // of every row first (new player / update / problem), then the players are made or updated, headshots fetched,
    // and added to their team (this one unless the Team column names another)
    squad(doc, form) {
      const thisId = doc && doc.id && !/\/new$/.test(location.hash) ? doc.id : '';
      const thisName = thisId ? App.title('squad', thisId) : '';
      const file = h('input', { type: 'file', accept: '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hidden: true, 'aria-label': 'Players file (Excel or CSV)', onchange: () => { const f = file.files[0]; file.value = ''; if (f) readFile(f); } });
      const low = (x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const teamsCtx = () => App.list('squad').filter((q) => !q.data.archived || q.id === thisId).map((q) => {
        const club = App.get(q.data.club), r = Schema.resolveSquad(q.data, club) || {};
        const names = [App.title('squad', q.id), r.name, [r.name, q.data.ageGroup].filter(Boolean).join(' '), q.data.name, [q.data.name, q.data.ageGroup].filter(Boolean).join(' '), r.graphicName, r.abbreviation, club && club.name, club && [club.name, q.data.ageGroup].filter(Boolean).join(' ')]
          .filter(Boolean).map(low);
        return { id: q.id, names: [...new Set(names)], sport: q.data.sport || '' };
      });
      async function readFile(f) {
        if (f.size > 2 * 1024 * 1024) { toast('That file is too big for a players list (2 MB at most)', 'error'); return; }
        if (await App.checkVersion()) { toast('RFP Manager was updated: reload the page, then upload the file again (this page still reads the old columns)', 'error'); return; }
        let parsed;
        if (/\.xlsx$/i.test(f.name) || /spreadsheetml/.test(f.type)) {   // 1.62.0: an Excel file, read by the server
          try { parsed = PlayerCsv.grid((await api('POST', '/api/players/read', f)).rows); } catch (e) { oops(e); return; }
        } else parsed = PlayerCsv.parse(await f.text());
        if (parsed.errors.length) { toast(parsed.errors[0], 'error'); return; }
        if (!parsed.rows.length) { toast('No players in that file (the example rows are skipped)', 'error'); return; }
        // 1.62.0: the sports, birthday and teams of every player, so a same-name player in another sport is not taken
        const inTeams = {};
        for (const q of App.list('squad')) for (const x of q.data.players || []) if (x.player) (inTeams[x.player] = inTeams[x.player] || []).push(q.id);
        const rows = PlayerCsv.plan(parsed.rows, { players: App.list('player').map((x) => ({ id: x.id, name: x.data.name, surname: x.data.surname, sports: x.data.sports || [], dob: x.data.dateOfBirth || '', teams: inTeams[x.id] || [] })), teams: teamsCtx(), thisTeam: thisId, sport: form.data.sport || '' });
        const ok = rows.filter((r) => r.action !== 'skip');
        const LABEL = { new: 'New player', update: 'Update', skip: 'Skipped' };
        // who a same-name player is: their sports, birthday and teams
        const who = (id) => { const x = App.get(id) || {}; return [[x.name, x.surname].filter(Boolean).join(' '), (x.sports || []).join(', ') || 'no sport', x.dateOfBirth ? 'born ' + x.dateOfBirth : x.age ? x.age + ' years' : '', (inTeams[id] || []).map((q) => App.title('squad', q)).join(', ')].filter(Boolean).join(' · '); };
        const summary = h('p', { style: { marginTop: 0 } });
        const sum = () => { const nNew = ok.filter((r) => r.action === 'new').length, nAsk = ok.filter((r) => r.ask).length;
          summary.textContent = `${ok.length} of ${rows.length} row${rows.length === 1 ? '' : 's'} ready: ${nNew} new player${nNew === 1 ? '' : 's'}, ${ok.length - nNew} already in the players list (their details are updated).` + (nAsk ? ` ${nAsk} ha${nAsk === 1 ? 's' : 've'} the same name as a player already in the list: check who they are below.` : ''); };
        sum();
        const choose = (r) => {
          if (!r.ask) return h('span', { class: 'pill' + (r.action === 'skip' ? ' bad' : r.action === 'new' ? ' ok' : '') }, LABEL[r.action]);
          return h('select', { 'aria-label': 'Who is ' + [r.name, r.surname].join(' '), style: { maxWidth: '320px' }, onchange: (e) => { const v = e.target.value; r.player = v === 'new' ? '' : v; r.action = v === 'new' ? 'new' : 'update'; sum(); } },
            h('option', { value: 'new', selected: r.action === 'new' }, 'A new player'),
            r.choices.map((id) => h('option', { value: id, selected: r.player === id }, 'The same person: ' + who(id))));
        };
        const body = h('div', {},
          summary,
          h('div', { class: 'tablewrap', style: { maxHeight: '50vh', overflow: 'auto' } }, h('table', { class: 't' },
            h('thead', {}, h('tr', {}, ['Row', 'Name', 'No.', 'Position', 'Age / born', 'Team', 'Headshot', ''].map((x) => h('th', {}, x)))),
            h('tbody', {}, rows.map((r) => h('tr', { style: r.action === 'skip' ? { opacity: '.75' } : null },
              h('td', { class: 'dim' }, r.line), h('td', {}, h('b', {}, [r.name, r.surname].filter(Boolean).join(' ') || '—')), h('td', {}, r.number), h('td', {}, r.position),
              h('td', { class: 'nowrap' }, r.dob || (r.age ? r.age + ' years' : r.ageText)), h('td', { class: 'small' }, !r.teamFound ? r.teamText : r.team ? App.title('squad', r.team) : '—'), h('td', {}, r.headshot ? '✓' : ''),
              h('td', {}, choose(r), r.problems.length ? h('div', { class: 'small', style: { color: 'var(--danger)' } }, r.problems.join('; ')) : r.why ? h('div', { class: 'small dim' }, r.why) : null)))))));
        UI.modal({ title: 'Import players', wide: true, body, actions: [{ label: 'Cancel' }, ok.length ? { label: `Import ${ok.length} player${ok.length === 1 ? '' : 's'}`, primary: true, onClick: () => { run(ok); } } : null].filter(Boolean) });
      }
      async function run(rows) {
        let made = 0, updated = 0, pics = 0, picFail = 0;
        const add = new Map();                                  // team → rows to add
        toast(`Importing ${rows.length} player${rows.length === 1 ? '' : 's'}…`);
        try {
          for (const r of rows) {
            const cur = r.player ? App.docs.get(r.player) : null, d = cur ? { ...cur.data } : { name: r.name, surname: r.surname, sports: form.data.sport ? [form.data.sport] : [] };
            if (r.position) d.position = r.position;
            if (r.dob) { d.dateOfBirth = r.dob; delete d.age; } else if (r.age) d.age = r.age;
            if (r.nationality) d.nationality = r.nationality;
            if (r.height) d.height = Number(r.height);
            if (r.weight) d.weight = Number(r.weight);
            if (r.graphicFirstName) d.graphicFirstName = r.graphicFirstName;
            if (r.graphicLastName) d.graphicLastName = r.graphicLastName;
            if (r.battingStyle) d.battingStyle = r.battingStyle;
            if (r.bowlingStyle) d.bowlingStyle = r.bowlingStyle;
            if (form.data.sport && !(d.sports || []).includes(form.data.sport)) d.sports = [...(d.sports || []), form.data.sport];
            if (r.headshot) {
              try { const x = await api('POST', '/api/images/url', { team: App.team, url: r.headshot, name: [r.name, r.surname].filter(Boolean).join(' ') }); d.image = x.id; pics++; } catch (e) { picFail++; }
            }
            const p = await App.save('player', cur ? cur.id : App.newId('player'), d);
            if (cur) updated++; else made++;
            if (!add.has(r.team)) add.set(r.team, []);
            add.get(r.team).push({ number: r.number, player: p.id, position: r.position });
          }
          for (const [team, list] of add) {
            const merge = (rowsNow) => { const out = rowsNow.slice(); for (const x of list) { const i = out.findIndex((y) => y.player === x.player); if (i >= 0) out[i] = { ...out[i], number: x.number || out[i].number, position: x.position || out[i].position }; else out.push(x); } return out; };
            if (team === thisId) { const rowsNow = merge(form.data.players || []); form.data.players = rowsNow; form.widgets.players.setRows(rowsNow); }
            else { const q = App.docs.get(team); if (q) await App.save('squad', q.id, { ...q.data, players: merge(q.data.players || []) }); }
          }
          if (pics) await App.loadDocs().catch(() => {});
          const others = [...add.keys()].filter((t) => t !== thisId).length;
          toast(`${made} new, ${updated} updated${pics ? `, ${pics} headshot${pics === 1 ? '' : 's'}` : ''}${picFail ? ` (${picFail} headshot${picFail === 1 ? '' : 's'} could not be fetched)` : ''}.${add.has(thisId) ? ' Press Save to keep this team\'s list.' : ''}${others ? ` ${others} other team${others === 1 ? '' : 's'} saved.` : ''}`);
        } catch (e) { oops(e); }
      }
      return h('div', { class: 'card' }, h('h2', {}, 'Import players'),
        h('p', { class: 'dim small', style: { marginTop: 0 } }, 'Download the template, fill it in (Excel or Google Sheets) and upload it as it is. Columns: Name, Surname, Position, Number, Age/date of birth, Team, Headshot URL, Nationality, Height, Weight, Name and Surname on graphics (only what the TV graphics show, e.g. SIYA – not a second player), Batting and Bowling style (cricket), Player ID (filled in by "This team in Excel"). Only Name is needed; empty cells are left as they are. Leave Team empty for this team. The example rows are skipped.'),
        h('div', { class: 'row' },
          h('a', { class: 'btn', href: '/api/players/template.xlsx?name=' + encodeURIComponent(thisName), download: '' }, '⬇ Download the template (Excel)'),
          thisId && (form.data.players || []).length ? h('a', { class: 'btn', href: `/api/players/template.xlsx?name=${encodeURIComponent(thisName)}&squad=${encodeURIComponent(thisId)}&team=${encodeURIComponent(App.team)}`, download: '', title: 'This team\'s players in a spreadsheet, to change and upload again' }, '⬇ This team in Excel') : null,
          h('button', { class: 'primary', onclick: () => file.click() }, '⬆ Upload players (Excel or CSV)'), file),
        h('p', { class: 'dim small', style: { marginBottom: 0 } }, 'Prefer CSV? ', h('a', { href: '/api/players/template.csv?team=' + encodeURIComponent(thisName), download: '' }, 'The template as CSV'), '. A player with the same name as one already in the list is only updated when it is surely them (the Player ID column, already in this team, or the same date of birth); otherwise you choose.'));
    },
    fixture(doc) {
      const f = doc.data, r = res(f), sp = Scoring.sportFor(f.sport);
      return h('div', { class: 'card' }, h('div', { class: 'spread' }, h('div', {}, h('h2', { style: { marginBottom: '4px' } }, App.fixtureName(f)), h('div', { class: 'row' }, statusPill(f), r && r.started ? h('b', {}, r.text) : null, r && r.started ? h('span', { class: 'dim' }, r.status || r.period) : null)),
        h('div', { class: 'row' }, App.canScore() ? h('a', { class: 'btn primary', href: App.scorerUrl(doc.id, f) }, sp && sp.id === 'cricket' ? 'Open cricket scorer' : sp && sp.id === 'rocketleague' ? (App.cfg.mode === 'local' ? 'Open Rocket League controller' : 'Enter results') : 'Open scorer') : null,
          sp && sp.id === 'rocketleague' ? h('a', { class: 'btn', href: '#/rlmatch/' + doc.id, title: 'Each game\'s score and, if wanted, each player\'s stats' }, 'Results & player stats') : null,
          App.gfx && App.can('score') ? (App.machine.onAirFixture === doc.id ? h('a', { class: 'btn', href: '/live/control.html' }, 'Graphics control ↗')
            : h('button', { title: 'Graphics control, outputs and monitors switch to this match', onclick: () => App.gfxDo('setFixture', { fixtureId: doc.id }).then(() => { App.machine.onAirFixture = doc.id; App.machine.onAirEvent = ''; toast('On air: ' + App.fixtureName(f)); route(); }).catch(oops) }, 'Put on air')) : null,
          h('a', { class: 'btn', href: App.commsUrl(doc.id, f), target: '_blank', rel: 'noopener' }, 'Commentary screen ↗'), h('a', { class: 'btn', href: '#/rundown/fixture/' + doc.id }, `Rundown (${(f.rundown || []).length})`), App.addToStreamButton ? App.addToStreamButton(doc.id) : null)),
        sp ? null : h('p', { class: 'pill warn', style: { marginTop: '10px' } }, f.sport ? `There are no built-in rules for "${f.sport}". The scorer opens on its Setup tab so you can pick the closest sport.` : 'Choose a sport so the right scorer and rules are used.'));
    },
    production(doc, form) {
      const box = h('div', {});
      const paint = () => {
        const p = form.data, c = Schema.costing({ ...p, expenses: App.list('expense').filter((x) => x.data.production === doc.id).map((x) => ({ id: x.id, ...x.data })) }, (id) => App.get(id));
        const over = {};
        for (const r of p.crew || []) if (r.role) over[r.role] = (over[r.role] || 0) + 1;
        const warn = Object.entries(over).map(([id, n]) => { const role = App.get(id); return role && Number(role.maxQuantity) && n > Number(role.maxQuantity) ? `${role.name}: ${n} booked, maximum is ${role.maxQuantity}` : null; }).filter(Boolean);
        const clash = (p.crew || []).filter((r) => r.crewMember).map((r) => r.crewMember).filter((id, i, a) => a.indexOf(id) !== i).map((id) => App.title('crewMember', id));
        const fx = (p.fixtures || []).map((r) => App.docs.get(r.fixture)).filter(Boolean);
        box.replaceChildren(...[
          fx.length ? h('div', { class: 'card' }, h('h2', {}, 'Matches in this production'), h('div', { class: 'mb-grid' }, fx.map((d) => matchBanner(d, { actions: true })))) : null,
          h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', {}, 'Costing'), h('div', { class: 'row no-print' }, h('a', { class: 'btn sm', href: '#/rundown/production/' + doc.id }, `Rundown (${(p.rundown || []).length})`), h('a', { class: 'btn sm', href: '#/callsheet/' + doc.id }, 'Call sheet'), App.canEdit('production') ? h('button', { class: 'sm', title: 'A folder on the NAS for this production: invite crew and clients to upload and download footage', onclick: (e) => { e.preventDefault(); App.openShare(doc.id); } }, 'Shared folder') : null, h('a', { class: 'btn sm', href: '#/report/' + doc.id, title: 'Post-production report and music cue sheets' }, 'Report & cue sheet'), App.canEdit('production') ? h('a', { class: 'btn sm' + (p.status === 'Completed' ? '' : ' primary'), href: '#/complete/' + doc.id, title: 'Rate the production, list its issues and see its report' }, p.status === 'Completed' ? 'Edit report' : 'Complete production') : null, App.canEdit('production') ? h('button', { class: 'sm', onclick: (e) => { e.preventDefault(); App.sendCallsheet(doc.id); } }, 'Send call sheet') : null)),
            warn.concat(clash.length ? ['Booked twice: ' + [...new Set(clash)].join(', ')] : []).map((w) => h('div', { class: 'pill warn', style: { marginBottom: '8px', marginRight: '6px' } }, w)),
            c.lines.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' },
              h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', { class: 'r' }, 'Qty'), h('th', { class: 'r' }, 'Days'), h('th', { class: 'r' }, 'Cost'), h('th', { class: 'r' }, 'Invoice'))),
              h('tbody', {}, c.lines.map((l) => h('tr', {}, h('td', {}, h('span', { class: 'dim small' }, l.group + ' · '), l.label), h('td', { class: 'r num' }, l.qty), h('td', { class: 'r num' }, l.days), h('td', { class: 'r num' }, UI.money(l.cost, cur())), h('td', { class: 'r num' }, UI.money(l.invoice, cur())))),
                h('tr', {}, h('td', { colspan: '3' }, h('b', {}, 'Total')), h('td', { class: 'r num' }, h('b', {}, UI.money(c.cost, cur()))), h('td', { class: 'r num' }, h('b', {}, UI.money(c.invoice, cur()))))))) : h('div', { class: 'dim' }, 'Add crew, equipment or other costs above to see the numbers.'),
            c.lines.length ? h('div', { class: 'cards', style: { marginTop: '12px' } },
              h('div', { class: 'tile' }, h('b', {}, UI.money(c.cost, cur())), h('span', {}, 'What it costs you')),
              h('div', { class: 'tile' }, h('b', {}, UI.money(c.invoice, cur())), h('span', {}, 'What you invoice')),
              h('div', { class: 'tile' }, h('b', { style: { color: c.profit < 0 ? 'var(--danger)' : 'var(--accent)' } }, UI.money(c.profit, cur())), h('span', {}, `Profit · ${c.margin}% margin`))) : null)].filter(Boolean));
      };
      paint();
      box.repaint = paint;
      return box;
    },
  };

  App.panels = PANELS;               // more panels are added by other pages (stream-pages.js: channel)

  App.pages.edit = (type, id) => {
    const e = E[type];
    if (!e) return App.pages.notfound();
    const isNew = id === 'new';
    const doc = isNew ? { id: App.newId(type), type, data: {} } : App.docs.get(id);
    if (!doc) return { el: h('div', { class: 'card' }, 'This record no longer exists. ', h('a', { href: '#/list/' + type }, 'Back to the list')) };
    const canEdit = App.canEdit(type) && (isNew || App.coachOwns(type, doc));
    const online = !App.editable(type);
    const pre = {};
    if (isNew && type === 'fixture') pre.startDate = UI.today();
    if (isNew && type === 'production') pre.date = UI.today();
    let panel = null, dirty = false;
    let form = null;
    const extra = type === 'production' && App.productionFormOpts ? App.productionFormOpts(doc, () => form, () => { dirty = true; }) : {};
    form = buildForm(type, isNew ? pre : doc.data, { ...extra, onChange: () => { dirty = true; if (panel && panel.repaint) panel.repaint(); } });
    panel = !isNew && PANELS[type] ? PANELS[type](doc, form) : (type === 'production' ? PANELS.production(doc, form) : null);
    // Panels built from other records (statistics, log, live score) follow those records as they change.
    if (panel && ['player', 'competition', 'fixture'].includes(type)) {
      const holder = h('div', {}, panel);
      holder.repaint = () => holder.replaceChildren(PANELS[type](App.docs.get(doc.id) || doc, form));
      panel = holder;
    }
    const back = App.role === 'Guest' ? '#/' : type === 'fixture' ? '#/fixtures' : type === 'vodvideo' ? '#/vod' : type === 'vodseries' ? '#/vod/series' : type === 'vodplaylist' ? '#/playlists/' + id : '#/list/' + type;
    const save = async () => {
      try {
        const keep = isNew ? {} : Object.fromEntries(Object.entries((App.docs.get(doc.id) || doc).data).filter(([k]) => !(k in form.data)));   // fields this form does not show (rundown, live score…)
        // a production: what is changed elsewhere while this page is open (the stream's audio tracks in the stream settings) is not overwritten
        if (type === 'production' && !isNew) { const now = (App.docs.get(doc.id) || doc).data; if ('streamAudio' in now) keep.streamAudio = now.streamAudio; delete form.data.streamAudio; }
        await App.save(type, doc.id, { ...keep, ...form.data });
        dirty = false;
        toast(e.label + ' saved');
        if (isNew) location.hash = `#/edit/${type}/${doc.id}`; else if (panel && panel.repaint) panel.repaint();
      } catch (err) { oops(err); }
    };
    const el = h('div', {}, pageHead(h('div', {}, h('a', { class: 'small', href: back }, '← ' + (App.role === 'Guest' ? 'My productions' : e.plural)), h('h1', {}, isNew ? 'New ' + e.label.toLowerCase() : e.title(doc.data, (x) => App.get(x)) || e.label)),
      type === 'production' && !isNew ? App.eventAirButton(doc) : null,
      // 1.49.0: a copy of a player (or crew member, venue …) to change what's different
      !isNew && canEdit && App.role !== 'Guest' && DUPLICABLE.has(type) ? h('button', { class: 'no-print', title: 'Make a copy of this ' + e.label.toLowerCase() + ' and open it', onclick: async () => {
        try {
          const src = { ...(App.docs.get(doc.id) || doc).data, ...(dirty ? form.data : {}) };
          delete src.addedAt; delete src.archived;
          const copy = await App.save(type, App.newId(type), src);
          toast('Copy made: change what is different and Save'); location.hash = `#/edit/${type}/${copy.id}`;
        } catch (err) { oops(err); } } }, 'Duplicate') : null,
      !isNew && canEdit && App.role !== 'Guest' ? h('button', { class: 'danger no-print', onclick: async () => { if (await confirmBox(deleteText(type, [doc.id]))) { try { const r = await App.remove(type, doc.id); toast((r && r.removed && r.removed.length) ? `Deleted, with ${r.removed.length} team${r.removed.length === 1 ? '' : 's'}` : 'Deleted'); location.hash = back; } catch (err) { oops(err); } } } }, 'Delete') : null,
      canEdit ? h('button', { class: 'primary no-print', onclick: save }, 'Save') : null),
    type !== 'production' || !canEdit || App.role === 'Guest' ? panel : null,
    App.limited() && type === 'fixture' ? null : h('div', { class: 'card' }, canEdit ? null : online ? h('div', { class: 'spread', style: { marginBottom: '10px' } }, h('p', { class: 'dim', style: { margin: 0 } }, `${e.plural} are managed on the website. This PC shows them and keeps a copy for when the internet is down.`), App.can('edit') && !isNew ? h('a', { class: 'btn sm', href: App.onlineUrl(`#/edit/${type}/${doc.id}`), target: '_blank', rel: 'noopener' }, 'Edit on the website ↗') : null) : h('p', { class: 'dim' }, 'You can view this but your role cannot change it.'), form.el),
    type === 'production' && canEdit && App.role !== 'Guest' ? panel : null);
    if (!canEdit) {
      el.querySelectorAll('.form input, .form select, .form textarea').forEach((x) => { x.disabled = true; });
      el.querySelectorAll('.form button').forEach((x) => { x.style.display = 'none'; });     // upload, add row … mean nothing when it cannot be saved
    }
    const onKey = (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); if (canEdit) save(); } };
    document.addEventListener('keydown', onKey);
    return { el, destroy: () => document.removeEventListener('keydown', onKey), onMessage: UI.debounce((m) => { if (m.type === 'doc' && panel && panel.repaint) panel.repaint(); }, 250) };
  };

  // ---- call sheet (print) ---------------------------------------------------------------------
  // Laid out like a broadcast call sheet: company header, event details, key contacts, crew by location with
  // call and TX times, additional information and emergency contacts.
  // Send call sheet: pick the crew, add a note, email it (the sheet in the email and as a PDF attachment)
  const csPdf = (id, dl) => `/api/productions/${encodeURIComponent(id)}/callsheet.pdf?team=${App.team}${dl ? '&download=1' : ''}`;
  // Shared folder (sharing.<website>): made the first time it is opened; on a production PC it opens on the website
  App.openShare = async (id) => {
    const w = window.open('about:blank', '_blank');
    try {
      if (App.cfg.mode === 'local') {
        const site = (App.cfg.sharingUrl || ((App.cfg.cloudUrl || '').replace(/\/+$/, '') + '/sharing'));
        if (!App.cfg.cloudUrl && !App.cfg.sharingUrl) throw new Error('Link this PC to the website first: shared folders live on the website');
        w.location = `${site.replace(/\/+$/, '')}/p/${encodeURIComponent(App.team)}/${encodeURIComponent(id)}`;
        return;
      }
      const r = await api('POST', `/api/share/production/${encodeURIComponent(id)}?team=${App.team}`, {});
      w.location = r.url;
    } catch (e) { if (w) w.close(); oops(e); }
  };
  App.sendCallsheet = async (id) => {
    let r;
    try { r = await api('GET', `/api/productions/${encodeURIComponent(id)}/callsheet/recipients?team=${App.team}`); } catch (e) { oops(e); return; }
    if (r.bridge) {
      UI.modal({ title: 'Send call sheet', body: h('p', {}, 'Call sheets are emailed from the website, not from this PC. ', r.site ? h('a', { href: r.site + '/app/#/callsheet/' + id, target: '_blank', rel: 'noopener' }, 'Open it on the website ↗') : null), actions: [{ label: 'Close' }] });
      return;
    }
    if (!r.mail) { UI.modal({ title: 'Send call sheet', body: h('p', {}, 'Email is not set up on this website yet. Settings → My account → "Send me a test email" shows what is missing.'), actions: [{ label: 'Close' }] }); return; }
    const boxes = new Map();
    const row = (x) => {
      const cb = h('input', { type: 'checkbox', checked: x.hasEmail, disabled: !x.hasEmail });
      if (x.hasEmail) boxes.set(x.crewMember, cb);
      return h('label', { class: 'cs-pick' + (x.hasEmail ? '' : ' dim') }, cb,
        h('span', { class: 'grow' }, h('b', {}, x.name || 'Unnamed'), ' ', h('span', { class: 'dim small' }, [x.roles.join(', '), x.call && 'call ' + x.call].filter(Boolean).join(' · ')),
          h('div', { class: 'small dim' }, x.hasEmail ? x.email : h('a', { href: '#/edit/crewMember/' + x.crewMember }, 'No email address – add one'))),
        x.confirmed ? h('span', { class: 'pill ok' }, 'Confirmed') : null);
    };
    const setAll = (fn) => { for (const [k, cb] of boxes) cb.checked = fn(r.list.find((x) => x.crewMember === k)); };
    const extra = h('input', { placeholder: 'other@example.com, client@example.com' });
    const note = h('textarea', { rows: 2, placeholder: 'Optional, e.g. "Please confirm you got this"' });
    const body = h('div', {},
      r.list.length ? [
        h('div', { class: 'row', style: { marginBottom: '6px' } }, h('button', { class: 'sm', onclick: () => setAll((x) => true) }, 'Everyone'), h('button', { class: 'sm', onclick: () => setAll((x) => x.confirmed) }, 'Confirmed only'), h('button', { class: 'sm', onclick: () => setAll(() => false) }, 'None')),
        h('div', { class: 'cs-picks' }, r.list.map(row))] : h('p', { class: 'dim' }, 'Nobody is on the crew yet. Add crew members on the production, or type addresses below.'),
      h('label', { class: 'f' }, h('span', {}, 'Also send to'), extra),
      h('label', { class: 'f' }, h('span', {}, 'Message'), note),
      h('p', { class: 'dim small' }, 'Everyone gets the whole call sheet in the email, with it attached as a PDF. ', h('a', { href: csPdf(id), target: '_blank', rel: 'noopener' }, 'Preview the PDF ↗')));
    UI.modal({ title: 'Send call sheet', wide: true, body, actions: [{ label: 'Cancel' }, { label: 'Send', primary: true, onClick: async () => {
      const to = [...boxes].filter(([, cb]) => cb.checked).map(([k]) => k);
      if (!to.length && !extra.value.trim()) { toast('Pick who gets it', 'error'); return false; }
      const res = await api('POST', `/api/productions/${encodeURIComponent(id)}/callsheet/send?team=${App.team}`, { to, extra: extra.value, note: note.value });
      const notes = [...res.skipped, ...res.failed].map((x) => `${x.name}: ${x.why}`);
      toast(`Call sheet sent to ${res.sent} ${res.sent === 1 ? 'person' : 'people'}${notes.length ? ' · not sent: ' + notes.join('; ') : ''}`, notes.length ? 'error' : '');
    } }] });
  };

  // The Call sheet page (1.42.0): the same sheet as the PDF – built on the server (lib/callsheet.js), drawn here in the
  // PDF's look: title and details with the logo, coloured section headings, tables with dark / blue / red header bars.
  App.pages.callsheet = (id) => {
    const p = App.get(id);
    if (!p) return App.pages.notfound();
    const org = App.org();
    const sheet = h('div', { class: 'csx' }, h('p', { class: 'csx-note' }, 'Putting the call sheet together…'));
    const H = (text, cls) => h('div', { class: 'csx-h' + (cls ? ' ' + cls : '') }, text);
    const table = (cols, rows, cls) => h('table', { class: 'csx-t' + (cls ? ' ' + cls : '') },
      h('thead', {}, h('tr', {}, cols.map((c) => h('th', { style: c.w ? { width: c.w } : {}, class: c.center ? 'c' : '' }, c.label)))), h('tbody', {}, rows));
    const td = (v, cls) => h('td', { class: cls || '' }, v);
    const sub = (t) => (t ? h('div', { class: 'csx-sub' }, t) : null);
    const ic = (name, size, deg) => { const sp = h('span', { class: 'csx-ic' }); if (window.WxIcons) sp.innerHTML = WxIcons.svg(name, size, deg); return sp; };   // our own shapes only
    const mapUrl = (x) => `https://www.google.com/maps/search/?api=1&query=${x.lat},${x.lon}`;
    const tel = (ph) => (ph ? h('a', { href: 'tel:' + ph.replace(/\s+/g, '') }, ph) : '');

    function paint(cs) {
      const n = cs.nearby || { categories: [] }, cat = (cid) => (n.categories || []).find((c) => c.id === cid) || { items: [], label: '' };
      const kids = [];
      // header
      kids.push(h('div', { class: 'csx-top' }, h('div', { class: 'grow' },
        h('div', { class: 'csx-title' }, `${String(cs.orgName || 'Production').toUpperCase()} CALL SHEET`),
        cs.details.map(([k, v]) => h('p', {}, h('b', {}, k + ': '), v)),
        cs.contacts.map((c) => h('p', {}, h('b', {}, c.title + ': '), [c.name, ''].join(''), c.phone ? [' ', tel(c.phone)] : null))),
        cs.hasLogo && App.img(org.image) ? h('img', { class: 'csx-logo', src: App.img(org.image), alt: org.name || '' }) : null));
      // weather
      if (cs.weather && cs.weather.rows.length) {
        kids.push(H('Weather forecast at the venue', 'blue'), table([{ label: '', w: '44px' }, { label: 'Day' }, { label: 'Sky' }, { label: 'Temp' }, { label: 'Rain' }, { label: 'Wind' }, { label: 'Sun' }],
          cs.weather.rows.map((w) => h('tr', {}, td(ic(w.kind || 'cloudy', 30), 'csx-wxi'), td(h('b', {}, w.day), 'nowrap'), td(w.sky), td(h('b', {}, w.temp), 'nowrap'),
            td(w.rainPct ? [ic('drop', 14), ' ', h('b', {}, w.rainPct), sub(w.rainMm)] : '', 'nowrap'),
            td(w.windShort ? [ic('wind', 14, w.windDeg), ' ', h('b', {}, w.windShort), sub(w.gust)] : '', 'nowrap'),
            td(w.sun ? [ic('sunrise', 14), ' ', w.sun.replace(/\s*–\s*/, '–')] : '', 'nowrap'))), 'blue zebra'),
        cs.weather.atText ? h('p', { class: 'csx-note' }, cs.weather.atText) : null);
      } else if (cs.weather && cs.weather.note) kids.push(h('p', { class: 'csx-note no-print' }, cs.weather.note));
      // crew
      kids.push(H('Crew', 'crew'));
      const crew = [];
      for (const g of cs.groups) {
        if (g.name || cs.groups.length > 1) crew.push(h('tr', { class: 'csx-group' }, h('td', { colspan: '5' }, h('b', {}, String(g.name || 'Crew').toUpperCase()), g.where ? `  (${g.where})` : '')));
        for (const r of g.rows) crew.push(h('tr', {}, td(h('b', {}, r.role)), td(r.name || 'To be confirmed'), td(tel(r.phone)), td(r.call, 'c'), td(r.tx, 'c')));
      }
      kids.push(crew.length ? table([{ label: 'Role', w: '27%' }, { label: 'Name', w: '27%' }, { label: 'Contact' }, { label: 'Call time', center: true }, { label: 'TX time', center: true }], crew, 'crew') : h('p', { class: 'csx-dim' }, 'No crew booked yet.'));
      // additional information
      if (cs.description || cs.info.length) kids.push(H('Additional information'), cs.description ? h('p', { class: 'csx-pre' }, cs.description) : null, cs.info.map(([k, v]) => h('p', {}, k ? h('b', {}, k + ': ') : null, v)));
      // own hospitals
      if (cs.hospitals.length) kids.push(H('Emergency: nearest hospitals', 'red'), table([{ label: 'Hospital', w: '43%' }, { label: 'Area' }, { label: 'Phone' }], cs.hospitals.map((x) => h('tr', {}, td(h('b', {}, x.name)), td(x.area), td(tel(x.phone)))), 'red'));
      // near the venue
      const nearRow = (x) => h('tr', {}, td(h('b', {}, String(x.n || '')), 'c'), td([h('a', { href: mapUrl(x), target: '_blank', rel: 'noopener' }, h('b', {}, x.name)), sub([x.kind, x.emergency ? '24h emergency' : '', x.open].filter(Boolean).join(' · '))]), td(x.km + ' km', 'c nowrap'), td(tel(x.phone), 'nowrap'), td(x.address));
      const nCols = [{ label: '#', w: '28px', center: true }, { label: 'Name', w: '34%' }, { label: 'Distance', center: true }, { label: 'Phone' }, { label: 'Address', w: '30%' }];
      const em = [...cat('hospital').items, ...cat('emergency').items], rest = ['fuel', 'atm', 'stay', 'food'].map(cat).filter((c) => c.items.length);
      if (em.length || (n.numbers && rest.length)) kids.push(H('Emergency near the venue', 'red'), n.numbers ? h('p', {}, h('b', {}, 'Emergency numbers: '), n.numbers) : null, em.length ? table(nCols, em.map(nearRow), 'red') : null);
      if (rest.length) kids.push(H(`Near the venue (within ${n.radius} km)`), table(nCols, rest.flatMap((c) => [h('tr', { class: 'csx-group' }, h('td', { colspan: '5' }, h('b', {}, c.label.toUpperCase()))), ...c.items.map(nearRow)])));
      if (em.length || rest.length) kids.push(h('p', { class: 'csx-note' }, `From OpenStreetMap${n.at ? ' (' + new Date(n.at).toISOString().slice(0, 10) + ')' : ''}. Distances are in a straight line from the venue${(n.categories || []).some((c) => c.wider) ? `; hospitals and emergency services up to ${n.wideKm} km away when none is closer` : ''}. Check opening hours before you go. Tap a name for the map.`,
        App.canEdit('production') ? h('button', { class: 'sm no-print csx-again', onclick: () => { toast('Looking again…'); load(true); } }, 'Look again') : null));
      else if (n.note) kids.push(h('p', { class: 'csx-note no-print' }, n.note));
      // equipment
      if (cs.equipment.length) kids.push(H('Equipment'), cs.equipment.map(([c, items]) => h('p', {}, h('b', {}, c + ': '), items.join(', '))));
      // map
      if (cs.map && cs.map.tiles.length && window.MapPlan) {
        const m = cs.map, W = m.w, Hh = m.h, svgNS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(svgNS, 'svg');
        const mk = (tag, at) => { const e = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
        svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`); svg.setAttribute('class', 'cs-map-svg');
        const sb = MapPlan.scaleBar(m.kmPerPx, W);
        svg.append(mk('rect', { x: 8, y: Hh - 30, width: sb.px + 16, height: 22, fill: '#fff', opacity: 0.85 }), mk('line', { x1: 16, x2: 16 + sb.px, y1: Hh - 13, y2: Hh - 13, stroke: '#111', 'stroke-width': 2.5 }));
        const st = mk('text', { x: 16, y: Hh - 17, 'font-size': 9, 'font-weight': 700, fill: '#111' }); st.textContent = sb.label; svg.append(st);
        const v = m.points[0];
        svg.append(mk('circle', { cx: v.x, cy: v.y, r: 10, fill: '#111', stroke: '#00ff82', 'stroke-width': 3.5 }), mk('rect', { x: v.x + 14, y: v.y - 22, width: 50, height: 16, fill: '#111' }));
        const vt = mk('text', { x: v.x + 19, y: v.y - 10, 'font-size': 10.5, 'font-weight': 700, fill: '#00ff82' }); vt.textContent = 'VENUE'; svg.append(vt);
        for (const q of m.points.slice(1).reverse()) {
          const g = mk('g', {});
          g.append(mk('circle', { cx: q.x, cy: q.y, r: 9, fill: MapPlan.COLORS[q.cat] || '#333', stroke: '#fff', 'stroke-width': 1.6 }));
          const tx = mk('text', { x: q.x, y: q.y + 3.6, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#fff' }); tx.textContent = q.n; g.append(tx);
          svg.append(g);
        }
        const legend = [['hospital', 'Hospital'], ['emergency', 'Emergency services'], ['fuel', 'Petrol'], ['atm', 'ATM'], ['stay', 'Accommodation'], ['food', 'Restaurant']].filter(([c]) => m.points.some((q) => q.cat === c));
        kids.push(H('Map'), h('div', { class: 'cs-map' }, m.tiles.map((t) => h('img', { alt: '', src: `https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`, style: { left: (t.left / W * 100) + '%', top: (t.top / Hh * 100) + '%', width: ((t.size + 0.5) / W * 100) + '%', height: ((t.size + 0.5) / Hh * 100) + '%' } })), svg,
          h('div', { class: 'cs-map-attr' }, '© ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, 'OpenStreetMap'), ' contributors')),
          h('div', { class: 'csx-legend' }, legend.map(([c, l]) => h('span', {}, h('i', { style: { background: MapPlan.COLORS[c] } }), l))),
          h('p', { class: 'csx-note' }, 'The numbers match the lists above.'));
      }
      // rundown
      if (cs.rundown.length) kids.push(H('Rundown'), table([{ label: '#', w: '28px', center: true }, { label: 'Time', center: true }, { label: 'Content', w: '36%' }, { label: 'Source' }, { label: 'Sound' }, { label: 'Graphics' }, { label: 'Duration', center: true }],
        cs.rundown.map((r) => h('tr', { style: /^#?[0-9a-f]{6}$/i.test(r.color || '') ? { background: r.color.startsWith('#') ? r.color : '#' + r.color } : {} }, td(String(r.n), 'c'), td(r.time, 'c nowrap'),
          td([h('b', {}, String(r.content || '').toUpperCase()), r.description ? h('div', {}, String(r.description).toUpperCase()) : null]), td(String(r.source || '').toUpperCase()), td(String(r.audio || '').toUpperCase()), td(String(r.graphics || '').toUpperCase()), td(r.duration, 'c'))), 'blue small'));
      kids.push(h('div', { class: 'csx-foot' }, [cs.orgName, cs.company].filter(Boolean).join('  ·  ')));
      sheet.replaceChildren(...kids.flat().filter(Boolean));
    }
    const load = (fresh) => api('GET', `/api/productions/${encodeURIComponent(id)}/callsheet?team=${App.team}${fresh ? '&fresh=1' : ''}`).then(paint).catch((e) => sheet.replaceChildren(h('p', { class: 'csx-note' }, 'The call sheet could not be put together: ' + e.message)));
    load(false);
    const contacts = (p.contacts || []).filter((c) => c.title || c.name || c.crewMember);
    const el = h('div', {}, h('div', { class: 'no-print' }, pageHead(h('div', {}, h('a', { class: 'small', href: '#/edit/production/' + id }, '← Production'), h('h1', {}, 'Call sheet')), h('a', { class: 'btn', href: csPdf(id, true) }, 'Download PDF'), h('button', { onclick: () => window.print() }, 'Print'), App.canEdit('production') ? h('button', { class: 'primary', onclick: () => App.sendCallsheet(id) }, 'Send call sheet') : null),
      contacts.length && (p.crew || []).length ? null : h('p', { class: 'dim' }, 'Fill in Key contacts, Crew (with a location for each), Additional information and Emergency hospitals on the production to complete this sheet. Your company name and logo come from Settings → Production team.')), sheet);
    return { el };
  };

  // ---- fixtures -------------------------------------------------------------------------------
  let fxTab = 'Upcoming';
  const fxF = { q: '', sport: '', competition: '', venue: '' };
  let fxSelect = false;
  App.pages.fixtures = () => {
    const body = h('div', {}), tabs = h('div', { class: 'tabs' }), filterRow = h('div', { class: 'row list-filters' });
    const can = App.canEdit('fixture') && App.editable('fixture');
    const picked = new Set();
    let shown = [];
    const bar = makeBulkBar('fixture', { picked, shown: () => shown, after: () => paint() });
    const selBtn = can ? h('button', { onclick: () => { fxSelect = !fxSelect; if (!fxSelect) picked.clear(); selBtn.textContent = fxSelect ? 'Done' : 'Select'; paint(); } }, fxSelect ? 'Done' : 'Select') : null;
    const paint = () => {
      const every = App.list('fixture');
      const words = fxF.q.toLowerCase().split(/\s+/).filter(Boolean);
      const all = every.filter((d) => {
        const f = d.data;
        if (fxF.sport && f.sport !== fxF.sport) return false;
        if (fxF.competition && f.competition !== fxF.competition) return false;
        if (fxF.venue && f.venue !== fxF.venue) return false;
        if (words.length) { const t = [App.fixtureName(f), f.sport, App.title('competition', f.competition), App.title('venue', f.venue), App.title('squad', f.team1), App.title('squad', f.team2), f.startDate, f.status].join(' ').toLowerCase(); if (!words.every((w) => t.includes(w))) return false; }
        return true;
      });
      const groups = { Upcoming: all.filter((d) => !['Live', 'Completed'].includes(d.data.status)), Live: all.filter((d) => d.data.status === 'Live'), Results: all.filter((d) => d.data.status === 'Completed'), All: all };
      tabs.replaceChildren(...Object.keys(groups).map((t) => h('button', { class: t === fxTab ? 'on' : '', onclick: () => { fxTab = t; paint(); } }, `${t} (${groups[t].length})`)));
      const opts = (ids, type) => [...new Set(ids.filter(Boolean))].map((id) => [id, App.title(type, id)]).sort((x, y) => String(x[1]).localeCompare(String(y[1])));
      const sel = (key, label, list) => (list.length > 1 || fxF[key] ? h('select', { class: fxF[key] ? 'on' : '', onchange: (ev) => { fxF[key] = ev.target.value; paint(); } }, h('option', { value: '' }, label), list.map(([v, t]) => h('option', { value: v, selected: fxF[key] === v }, t))) : null);
      filterRow.replaceChildren(
        sel('sport', 'Any sport', [...new Set(every.map((d) => d.data.sport).filter(Boolean))].sort().map((x) => [x, x])),
        sel('competition', 'Any competition', opts(every.map((d) => d.data.competition), 'competition')),
        sel('venue', 'Any venue', opts(every.map((d) => d.data.venue), 'venue')),
        fxF.sport || fxF.competition || fxF.venue || fxF.q ? h('span', { class: 'dim small' }, `${all.length} of ${every.length}`) : null,
        fxF.sport || fxF.competition || fxF.venue ? h('button', { class: 'sm ghost', onclick: () => { fxF.sport = fxF.competition = fxF.venue = ''; paint(); } }, '✕ Clear filters') : null);
      filterRow.style.display = filterRow.childElementCount ? '' : 'none';
      const desc = fxTab === 'Results';
      const list = groups[fxTab].sort((a, b) => String(a.data.startDate + a.data.startTime).localeCompare(String(b.data.startDate + b.data.startTime)) * (desc ? -1 : 1));
      shown = list;
      const days = [...new Set(list.map((d) => d.data.startDate || ''))];
      const row = (d) => (fxSelect ? h('div', { class: 'fx-pick' + (picked.has(d.id) ? ' picked' : '') }, h('input', { type: 'checkbox', checked: picked.has(d.id), 'aria-label': 'Select', onchange: (ev) => { if (ev.target.checked) picked.add(d.id); else picked.delete(d.id); ev.target.parentNode.classList.toggle('picked', ev.target.checked); bar.paint(); } }), matchBanner(d)) : matchBanner(d, { actions: true }));
      const dayHead = (day) => { const ids = list.filter((d) => (d.data.startDate || '') === day).map((d) => d.id);
        return h('div', { class: 'day' }, fxSelect ? h('input', { type: 'checkbox', title: 'Select the whole day', checked: ids.every((id) => picked.has(id)), onchange: (ev) => { for (const id of ids) { if (ev.target.checked) picked.add(id); else picked.delete(id); } paint(); }, style: { marginRight: '8px' } }) : null,
          day ? UI.fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'No date'); };
      body.replaceChildren(list.length ? h('div', { class: 'card' }, days.map((day) => [dayHead(day), h('div', { class: 'mb-grid' }, list.filter((d) => (d.data.startDate || '') === day).map(row))]))
        : h('div', { class: 'card empty' }, all.length < every.length ? 'Nothing matches the search and filters.' : fxTab === 'Results' ? 'Completed matches show up here.' : fxTab === 'Live' ? 'Nothing is live right now.' : 'No fixtures yet.'));
      bar.paint();
    };
    paint();
    return { el: h('div', {}, pageHead('Fixtures & Results', h('input', { type: 'search', placeholder: 'Search teams, competition, venue…', value: fxF.q, 'aria-label': 'Search', style: { width: '240px' }, oninput: UI.debounce((ev) => { fxF.q = ev.target.value; paint(); }, 150) }),
      selBtn, App.canEdit('fixture') ? h('a', { class: 'btn primary', href: '#/edit/fixture/new' }, '+ New match') : null), tabs, filterRow, bar, body), keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc') paint(); }, 200) };
  };

  // ---- images ---------------------------------------------------------------------------------
  App.pages.images = () => {
    const grid = h('div', {});
    const used = (id) => [...App.docs.values()].some((d) => d.type !== 'image' && JSON.stringify(d.data).includes(id));
    let q = '', shown = [];
    const picked = new Set();
    const bar = makeBulkBar('image', { picked, shown: () => shown, after: () => paint(), simple: true });
    const paint = () => {
      const every = App.list('image').sort((a, b) => b.updatedAt - a.updatedAt);
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const imgs = every.filter((d) => words.every((w) => (String(d.data.name || '') + ' ' + String(d.data.file || '')).toLowerCase().includes(w)));
      shown = imgs;
      const can = App.canEdit('image');
      const tick = (d) => (can ? h('input', { type: 'checkbox', class: 'g-pick', checked: picked.has(d.id), 'aria-label': 'Select', onchange: (ev) => { if (ev.target.checked) picked.add(d.id); else picked.delete(d.id); ev.target.closest('.g').classList.toggle('picked', ev.target.checked); bar.paint(); } }) : null);
      bar.paint();
      grid.replaceChildren(imgs.length ? h('div', { class: 'gallery' }, imgs.map((d) => h('div', { class: 'g' + (picked.has(d.id) ? ' picked' : ''), style: { cursor: 'default', position: 'relative' } }, tick(d), h('img', { src: '/media/' + d.id, alt: d.data.name, loading: 'lazy' }), h('div', { title: d.data.name }, h('b', {}, d.data.name)), h('div', { class: 'dim', title: d.data.file }, d.data.file), h('div', { class: 'dim' }, Math.max(1, Math.round(d.data.size / 1024)) + ' KB'),
        App.canEdit('image') ? h('button', { class: 'sm ghost danger', onclick: async () => { if (await confirmBox(used(d.id) ? 'This image is in use. Delete it anyway?' : 'Delete this image?')) { try { await App.remove('image', d.id); paint(); } catch (e) { oops(e); } } } }, 'Delete') : null)))
        : h('div', { class: 'card empty' }, every.length ? 'No image matches.' : 'No images yet. Upload logos, player photos and sponsor boards here, or from any record that has an image field.'));
    };
    const file = h('input', { type: 'file', multiple: true, accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml', class: 'hide', onchange: async () => {
      let n = 0;
      for (const f of file.files) { try { await App.uploadImage(f); n++; } catch (e) { oops(new Error(f.name + ': ' + e.message)); } }
      file.value = ''; if (n) toast(`${n} image${n === 1 ? '' : 's'} saved`); paint();
    } });
    paint();
    const local = App.cfg.mode === 'local';
    return { el: h('div', {}, pageHead('Images', h('input', { type: 'search', placeholder: 'Search names…', 'aria-label': 'Search', style: { width: '200px' }, oninput: UI.debounce((ev) => { q = ev.target.value; paint(); }, 150) }), file, App.canEdit('image') ? h('button', { class: 'primary', onclick: () => file.click() }, 'Upload images') : null),
      h('p', { class: 'dim', style: { marginTop: '-8px' } }, local ? 'Every image is saved as a file in this machine\'s image folder, so CasparCG can load it from disk. Images added on other machines or the website are downloaded here automatically. Change the folder in Settings → This machine.'
        : 'Images uploaded here are downloaded to every linked production PC, into the image folder chosen on that machine.'), bar, grid),
    keepScroll: true, onMessage: UI.debounce((m) => { if (m.type === 'doc' && m.doc.type === 'image') paint(); }, 300) };
  };
})();
