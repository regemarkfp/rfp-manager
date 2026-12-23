/* Settings: production team, members, account, this machine, machine keys, save file. */
'use strict';
(() => {
  let tab = 'team';
  const CUSTOM_FIELDS = { k: 'customFields', l: 'Custom fields', t: 'list', fields: [
    { k: 'entity', l: 'Add to', t: 'select', opts: Object.keys(Schema.ENTITIES) }, { k: 'label', l: 'Field name', t: 'text' }, { k: 'type', l: 'Kind', t: 'select', opts: ['text', 'number', 'date', 'textarea', 'bool', 'color', 'image'] }] };
  const TEAM_FIELDS = [
    { k: 'name', l: 'Production company / team name', t: 'text', req: true, help: 'Printed on call sheets, e.g. "REGEMARKFP CALL SHEET".' }, { k: 'accentColor', l: 'Accent colour', t: 'color', ph: '#00ff82', solid: true }, { k: 'currency', l: 'Currency', t: 'combo', opts: ['ZAR', 'USD', 'EUR', 'GBP', 'AUD', 'NZD', 'BWP', 'NAD', 'KES', 'NGN'] },
    { k: 'image', l: 'Logo (dashboard and call sheets)', t: 'image' }, { k: 'address', l: 'Company address', t: 'text' }, { k: 'phone', l: 'Company phone', t: 'text' }, { k: 'email', l: 'Company email', t: 'text' }, { k: 'website', l: 'Website', t: 'text' },
    { k: 'defaultTheme', l: 'Default theme', t: 'ref', ref: 'theme', help: 'Used for every match unless its competition has its own theme, or another is chosen in Graphics control.' },
    { k: 'templateFolder', l: 'Default CasparCG template folder', t: 'text', ph: 'rfp', help: 'Used when a competition has no theme. Themes can point at their own folder.' },
    { k: 'builtInGraphics', l: 'Show the graphics that come with RFP Manager', t: 'bool', help: 'Off: Graphics control only lists the graphics of your themes (Live & graphics → Templates). On: the built-in score bugs, lower thirds and full frames are listed too.' },
    { k: 'sportIcons', l: 'Sport icons on the website', t: 'list', help: 'Your own icon per sport on the website\'s match cards (for example a game\'s logo you may use). Without one a simple built-in icon shows.', fields: [{ k: 'sport', l: 'Sport', t: 'combo', opts: 'sports', w: 220 }, { k: 'icon', l: 'Icon', t: 'image' }] },
    { k: 'publicMatches', l: 'Show our matches on the public website', t: 'bool', help: 'Fixtures, live scores and results of this team appear on the website\'s front page. Public channels and their streams always do.' }, { k: 'publicPlayers', l: 'Show player profiles on the public website', t: 'bool', help: 'A page per player with their teams and season numbers from completed matches. Off for school sport unless the school agrees.' },
    CUSTOM_FIELDS];

  function teamTab() {
    const admin = App.can('admin') && App.editable('org');
    const form = buildForm('org', App.org(), { fields: TEAM_FIELDS });
    const el = h('div', { class: 'stack' }, h('div', { class: 'card' }, h('h2', {}, 'Production team'), form.el,
      h('p', { class: 'help' }, 'Custom fields appear on that record\'s form. Sports rules are built in and follow each federation; choose the format or variant in the scorer\'s Setup tab.'),
      admin ? h('div', { style: { marginTop: '14px' } }, UI.autosave(form.el, async () => { await App.save('org', App.team, { ...App.org(), ...form.data }); applyTheme(); await App.loadMe(); })) : h('p', { class: 'dim' }, 'Only an Admin can change team settings.')));
    if (!admin) el.querySelectorAll('input, select, textarea, button').forEach((x) => { x.disabled = true; });
    const others = App.teams.filter((t) => t.id !== App.team && t.role === 'Admin');
    if (admin && others.length && !App.cfg.bridge) el.append(mergeCard(others));
    if (admin && !App.cfg.bridge && App.cfg.mode !== 'local') el.append(weatherCard());
    return el;
  }

  // weather at the venue (1.25.0): the team's OpenWeatherMap key (kept on the server only) and a quick look at a venue
  function weatherCard() {
    const status = h('p', { class: 'dim' }, 'Checking…'), out = h('div', {});
    const inp = h('input', { type: 'password', placeholder: 'OpenWeatherMap API key', autocomplete: 'off', style: { maxWidth: '360px' } });
    const venues = App.list('venue').sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)));
    const pick = h('select', { style: { maxWidth: '300px' } }, h('option', { value: '' }, 'Choose a venue…'), venues.map((v) => h('option', { value: v.id }, v.data.name + (v.data.city ? ' · ' + v.data.city : ''))));
    const refresh = async () => { try { const r = await api('GET', '/api/weather/key?team=' + App.team); status.textContent = r.set ? 'A key is set. Graphics, Graphics control and the vMix data get the weather at the venue of the match on air.' : 'No key yet.'; } catch (e) { status.textContent = e.message; } };
    const look = async () => {
      if (!pick.value) return;
      out.replaceChildren(h('p', { class: 'dim' }, 'Asking OpenWeatherMap…'));
      try {
        const w = (await api('GET', `/api/weather?team=${App.team}&venue=${pick.value}&fresh=1`)).weather, n = w.now;
        const hh = (t) => new Date(t + w.tz * 1000).toISOString().slice(11, 16);
        out.replaceChildren(h('div', { class: 'wx-card' },
          n.icon ? h('img', { src: `https://openweathermap.org/img/wn/${n.icon}@2x.png`, alt: '' }) : null,
          h('div', {}, h('b', { style: { fontSize: '26px' } }, n.temp + '°'), ' ', n.desc, h('div', { class: 'dim small' }, [`Feels like ${n.feels}°`, n.windKmh !== null ? `wind ${n.windKmh} km/h` + (n.gustKmh ? ` (gusts ${n.gustKmh})` : '') : '', n.humidity !== null ? `humidity ${n.humidity}%` : '', n.pop !== null ? `rain ${n.pop}%` : '', w.sunset ? 'sunset ' + hh(w.sunset) : ''].filter(Boolean).join(' · ')),
            h('div', { class: 'dim small' }, (w.venue.how === 'city' ? `Place found from the city${w.venue.found ? ' (' + w.venue.found + ')' : ''}: add the venue's latitude and longitude for the exact spot. ` : '') + (w.source === 'basic' ? 'Basic data (no One Call subscription on this key: no UV index or weather warnings, forecast in 3-hour steps).' : '')),
            (w.alerts || []).length ? h('div', { class: 'small', style: { color: '#ffb000' } }, 'Warning: ' + w.alerts.map((a) => a.event).join(', ')) : null)));
      } catch (e) { out.replaceChildren(h('p', { class: 'dim' }, e.message)); }
    };
    refresh();
    return h('div', { class: 'card' }, h('h2', {}, 'Weather'),
      h('p', { class: 'dim', style: { marginTop: 0 } }, 'The weather at the venue for graphics (Weather lower third and full frame, {weather_…} values in your templates and vMix) and Graphics control. It comes from OpenWeatherMap: make a free account at openweathermap.org, copy the API key from "My API keys" and paste it here. Subscribing the key to "One Call API 3.0" (1,000 free calls a day) adds hourly forecasts, the UV index and weather warnings.'),
      status,
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, inp,
        h('button', { onclick: async (e) => { e.target.disabled = true; try { const r = await api('PUT', '/api/weather/key?team=' + App.team, { key: inp.value }); inp.value = ''; toast(r.set ? 'Weather key saved' : 'Weather key removed'); refresh(); } catch (err) { oops(err); } e.target.disabled = false; } }, 'Save key')),
      h('p', { class: 'help' }, 'Kept on the server only; nobody sees it again here. Empty and Save removes it. Production PCs ask the website, so the key never sits on a PC.'),
      venues.length ? h('div', { class: 'row', style: { gap: '8px', marginTop: '10px' } }, pick, h('button', { class: 'sm', onclick: look }, 'Weather now')) : h('p', { class: 'dim' }, 'Add a venue (with its city) to see its weather.'),
      out, lightningBox(pick));
  }
  // lightning (1.25.0): the team's Xweather client ID + secret, the distances and how often the watch looks
  function lightningBox(pick) {
    const status = h('p', { class: 'dim' }, 'Checking…'), out = h('div', {});
    const id = h('input', { type: 'password', placeholder: 'Xweather client ID', autocomplete: 'off', style: { maxWidth: '260px' } });
    const secret = h('input', { type: 'password', placeholder: 'Xweather client secret', autocomplete: 'off', style: { maxWidth: '320px' } });
    const nums = {}, nf = (k, label, min, max) => { nums[k] = h('input', { type: 'number', min, max, style: { width: '70px' } }); return h('label', { class: 'row', style: { gap: '6px' } }, label, nums[k]); };
    const refresh = async () => {
      try {
        const r = await api('GET', '/api/lightning/settings?team=' + App.team);
        for (const k of Object.keys(nums)) nums[k].value = r.cfg[k];
        status.textContent = (r.set ? 'Xweather is connected.' : 'No Xweather key yet.') + ` Lightning requests this month: ${r.used} (each counts 10× on Xweather's allowance).`;
      } catch (e) { status.textContent = e.message; }
    };
    const look = async () => {
      if (!pick.value) return toast('Choose a venue above first', 'error');
      out.replaceChildren(h('p', { class: 'dim' }, 'Asking Xweather…'));
      try {
        const l = (await api('GET', `/api/lightning?team=${App.team}&venue=${pick.value}`)).lightning, n = l.nearest;
        out.replaceChildren(h('p', {}, n ? `⚡ Nearest strike ${n.km} km ${n.bearing} (${n.type === 'IC' ? 'in the cloud' : 'cloud to ground'}), ${l.count} strike${l.count === 1 ? '' : 's'} within 100 km in the past 5 minutes.` : 'No lightning within 100 km in the past 5 minutes.'));
        refresh();
      } catch (e) { out.replaceChildren(h('p', { class: 'dim' }, e.message)); }
    };
    refresh();
    return h('div', { style: { marginTop: '18px', borderTop: '1px solid var(--line)', paddingTop: '12px' } }, h('h3', {}, 'Lightning'),
      h('p', { class: 'dim', style: { marginTop: 0 } }, 'Lightning near the venue from Xweather: Graphics control gets a lightning watch (a button in its header) that checks the strikes of the past 5 minutes within 100 km, warns with a banner and a beep, counts down to the all clear, and feeds the Lightning lower third and {lightning_…} values. Make an Xweather account, add an app (its namespace: this website\'s address) and paste the client ID and secret here.'),
      status,
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, id, secret,
        h('button', { onclick: async (e) => { e.target.disabled = true; try { const r = await api('PUT', '/api/lightning/key?team=' + App.team, { id: id.value, secret: secret.value }); id.value = ''; secret.value = ''; toast(r.set ? 'Xweather connected' : 'Xweather key removed'); refresh(); } catch (err) { oops(err); } e.target.disabled = false; } }, 'Save key')),
      h('p', { class: 'help' }, 'Kept on the server only. Both empty and Save removes it. The key is checked with Xweather before it is kept.'),
      h('div', { class: 'row', style: { gap: '14px', flexWrap: 'wrap', marginTop: '8px' } }, nf('warnKm', 'Warning within (km)', 1, 100), nf('dangerKm', 'Danger within (km)', 1, 100), nf('clearMin', 'All clear after (min)', 5, 120), nf('everyMin', 'Check every (min)', 1, 15),
        h('button', { class: 'sm', onclick: async () => { try { const b = {}; for (const k of Object.keys(nums)) b[k] = Number(nums[k].value); await api('PUT', '/api/lightning/settings?team=' + App.team, b); toast('Lightning settings saved'); refresh(); } catch (e) { oops(e); } } }, 'Save')),
      h('p', { class: 'help' }, 'Xweather\'s standard access sees the past 5 minutes, so checking every 5 minutes misses nothing; checking more often uses more of the allowance. The watch stops by itself after 8 hours.'),
      h('div', { class: 'row', style: { gap: '8px', marginTop: '8px' } }, h('button', { class: 'sm', onclick: look }, 'Lightning now (venue above)')), out);
  }

  // two teams that should be one: move everything of another team (you are Admin of both) into this one
  function mergeCard(others) {
    const info = h('div', { class: 'dim small', style: { margin: '8px 0' } });
    const sel = h('select', { style: { maxWidth: '360px' }, onchange: () => describe() }, h('option', { value: '' }, 'Choose a team…'), others.map((t) => h('option', { value: t.id }, t.name)));
    const describe = async () => {
      info.replaceChildren();
      if (!sel.value) return;
      try {
        const docs = (await api('GET', '/api/docs?team=' + sel.value)).docs;
        const n = (type) => docs.filter((d) => d.type === type).length;
        const comps = docs.filter((d) => d.type === 'competition').map((d) => d.data.name).slice(0, 5).join(', ');
        info.textContent = `It holds ${docs.length} records: ${n('fixture')} matches, ${n('competition')} competitions${comps ? ' (' + comps + ')' : ''}, ${n('club')} clubs, ${n('production')} productions, ${n('member')} members.`;
      } catch (e) { info.textContent = e.message; }
    };
    return h('div', { class: 'card' }, h('h2', {}, 'Merge another production team into this one'),
      h('p', { class: 'dim', style: { marginTop: 0 } }, `Everything in the other team (clubs, matches, productions, graphics, members …) moves into ${App.org().name || 'this team'}, and the other team is removed. Linked production PCs follow by themselves.`),
      sel, info,
      h('button', { class: 'danger', onclick: async () => {
        const t = others.find((x) => x.id === sel.value);
        if (!t) return toast('Choose the team to merge in', 'error');
        if (!(await confirmBox(`Move everything from "${t.name}" into "${App.org().name}" and remove "${t.name}"? This cannot be undone.`, 'Merge'))) return;
        try { const r = await api('POST', `/api/orgs/${encodeURIComponent(App.team)}/merge`, { from: t.id }); toast(`Merged: ${r.moved} records moved`); await App.loadMe(); await App.loadDocs(); route(); } catch (e) { oops(e); }
      } }, 'Merge into this team'));
  }

  function membersTab() {
    if (App.cfg.bridge) return bridgeMembers();
    const admin = App.can('admin'), local = App.cfg.mode === 'local';
    const list = h('div', {});
    const paint = () => {
      const ms = App.list('member').sort((a, b) => String(a.data.email).localeCompare(String(b.data.email)));
      list.replaceChildren(h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Email'), h('th', {}, 'Name'), h('th', {}, 'Role'), h('th', {}, ''), h('th', {}))),
        h('tbody', {}, ms.map((m) => h('tr', {}, h('td', {}, App.avatar(m.data.image, m.data.name || m.data.email, 24), ' ', m.data.email, m.data.email === App.me.email ? h('span', { class: 'pill', style: { marginLeft: '6px' } }, 'you') : null), h('td', {}, m.data.name || ''),
          h('td', {}, admin ? h('select', { style: { width: '140px' }, onchange: async (e) => { if (['Coach', 'Official'].includes(e.target.value)) return roleDetails({ ...m, data: { ...m.data, role: e.target.value } }, paint); try { await api('POST', '/api/members?team=' + App.team, { email: m.data.email, name: m.data.name, role: e.target.value }); toast('Role changed'); } catch (err) { oops(err); paint(); } } }, Schema.ROLES.map((r) => h('option', { selected: r === m.data.role }, r))) : m.data.role),
          h('td', { class: 'nowrap small' }, m.data.role === 'Coach' ? (m.data.clubs || []).map((c) => App.title('club', c)).join(', ') || h('span', { class: 'pill warn' }, 'no club yet') : m.data.role === 'Official' ? 'Named as: ' + (m.data.officialName || m.data.name || '—') : '',
            admin && ['Coach', 'Official'].includes(m.data.role) ? h('button', { class: 'sm ghost', style: { marginLeft: '6px' }, onclick: () => roleDetails(m, paint) }, 'Change') : null),
          h('td', { class: 'r nowrap' }, admin && !local && m.data.email !== App.me.email ? h('button', { class: 'sm ghost', title: 'Email them a new invitation link (14 days): they set a password or use Google', onclick: async (e) => { e.target.disabled = true; try { const r = await api('POST', `/api/members/${m.id}/invite?team=${App.team}`, {}); toast('Invitation sent to ' + r.sent); } catch (err) { oops(err); } e.target.disabled = false; } }, 'Send invite') : null,
            admin ? h('button', { class: 'sm ghost danger', onclick: async () => { if (await confirmBox(`Remove ${m.data.email} from this production team?`, 'Remove')) { try { await api('DELETE', `/api/members/${m.id}?team=${App.team}`); App.docs.delete(m.id); paint(); } catch (err) { oops(err); } } } }, 'Remove') : null)))))));
    };
    paint();
    const f = { email: '', name: '', role: 'Scorer', password: '' };
    return h('div', { class: 'stack' }, h('div', { class: 'card' }, h('h2', {}, 'Members'), list,
      h('p', { class: 'help' }, 'Admin: everything, including members and settings. Producer: productions, crew, bookings, costing and every record. Scorer: score matches and control graphics. Crew: view, and add their expenses with receipts. Coach: their own clubs, teams, players and team sheets. Official: the matches they are named on, and confirming results.')),
    admin ? h('div', { class: 'card' }, h('h2', {}, 'Add someone'), h('div', { class: 'form' },
      h('label', { class: 'f' }, h('span', {}, local ? 'Email (their Google account)' : 'Email'), h('input', { type: 'email', oninput: (e) => { f.email = e.target.value; } })),
      h('label', { class: 'f' }, h('span', {}, 'Name'), h('input', { oninput: (e) => { f.name = e.target.value; } })),
      h('label', { class: 'f' }, h('span', {}, 'Role'), h('select', { onchange: (e) => { f.role = e.target.value; } }, Schema.ROLES.map((r) => h('option', { selected: r === f.role }, r)))),
      local ? h('label', { class: 'f' }, h('span', {}, 'Password (optional, for signing in without internet)'), h('input', { type: 'password', autocomplete: 'new-password', oninput: (e) => { f.password = e.target.value; } })) : null),
    h('p', { class: 'help' }, local ? 'They can sign in with Google using this email, or with the password you set here.' : 'They get an email invitation: Accept sets their own password (no Google account needed), or they sign in with Google using this email. Send invite on their row sends a new link.'),
    h('button', { class: 'primary', style: { marginTop: '10px' }, onclick: async () => {
      if (['Coach', 'Official'].includes(f.role)) return roleDetails({ data: { email: f.email, name: f.name, role: f.role } }, () => route());
      try { const r = await api('POST', '/api/members?team=' + App.team, f); App.docs.set(r.doc.id, r.doc); toast(local || !App.cfg.mail ? 'Member added' : 'Member added and invited by email'); route(); } catch (e) { oops(e); }
    } }, 'Add member')) : null);
  }

  // the production PC: members and roles come from the website; an Admin can give someone a password for this PC
  function bridgeMembers() {
    const ms = App.list('member').sort((a, b) => String(a.data.email).localeCompare(String(b.data.email)));
    const f = { email: (ms[0] && ms[0].data.email) || '', password: '' };
    return h('div', { class: 'stack' }, h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', {}, 'Members'), App.can('admin') ? h('a', { class: 'btn sm', href: App.onlineUrl('#/settings'), target: '_blank', rel: 'noopener' }, 'Manage on the website ↗') : null),
      h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Email'), h('th', {}, 'Name'), h('th', {}, 'Role'))),
        h('tbody', {}, ms.map((m) => h('tr', {}, h('td', {}, m.data.email), h('td', {}, m.data.name || ''), h('td', {}, m.data.role)))))),
      h('p', { class: 'help' }, 'Members and roles are managed on the website and come down to this PC. Everyone signs in here with the same Google account.')),
    App.can('admin') ? h('div', { class: 'card' }, h('h2', {}, 'Password for this PC (no internet at the venue)'),
      h('p', { class: 'dim', style: { marginTop: 0 } }, 'Google sign-in needs the internet. Give a member a password that works on this PC only, for venues without it.'),
      h('div', { class: 'form' },
        h('label', { class: 'f' }, h('span', {}, 'Member'), h('select', { onchange: (e) => { f.email = e.target.value; } }, ms.map((m) => h('option', { value: m.data.email }, `${m.data.name || m.data.email} (${m.data.role})`)))),
        h('label', { class: 'f' }, h('span', {}, 'Password (8+ characters)'), h('input', { type: 'password', autocomplete: 'new-password', oninput: (e) => { f.password = e.target.value; } }))),
      h('button', { class: 'primary', style: { marginTop: '10px' }, onclick: async () => {
        const m = ms.find((x) => x.data.email === f.email);
        try { await api('POST', '/api/members?team=' + App.team, { email: f.email, role: m && m.data.role, password: f.password }); toast('Password set for this PC'); } catch (e) { oops(e); }
      } }, 'Set password')) : null);
  }

  // a coach's clubs, an official's name as written on match sheets
  function roleDetails(m, done) {
    const d = m.data, v = { clubs: new Set(d.clubs || []), officialName: d.officialName || d.name || '' };
    const clubs = App.list('club').sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)));
    const body = d.role === 'Coach'
      ? h('div', {}, h('p', { class: 'dim', style: { marginTop: 0 } }, `${d.email} can change these clubs, their teams and players, and pick team sheets for their matches.`),
        clubs.length ? h('div', { class: 'stack', style: { maxHeight: '50vh', overflow: 'auto' } }, clubs.map((c) => h('label', { class: 'row', style: { gap: '8px' } }, h('input', { type: 'checkbox', checked: v.clubs.has(c.id), onchange: (e) => { if (e.target.checked) v.clubs.add(c.id); else v.clubs.delete(c.id); } }), c.data.name)))
          : h('p', {}, 'Add the club first (Sport → Clubs).'))
      : h('div', {}, h('p', { class: 'dim', style: { marginTop: 0 } }, `${d.email} sees the matches where this name is listed under Match officials (as "Role: Name"), and can confirm their results.`),
        h('label', { class: 'f' }, h('span', {}, 'Name as written on the match sheets'), h('input', { value: v.officialName, oninput: (e) => { v.officialName = e.target.value; } })));
    modal({ title: `${d.role}: ${d.name || d.email}`, body, actions: [{ label: 'Cancel', onClick: () => { done(); } }, { label: 'Save', primary: true, onClick: async () => {
      try {
        const r = await api('POST', '/api/members?team=' + App.team, { email: d.email, name: d.name, role: d.role, clubs: [...v.clubs], officialName: v.officialName });
        App.docs.set(r.doc.id, r.doc); toast('Saved'); done(); return true;
      } catch (e) { oops(e); return false; }
    } }] });
  }

  function accountTab() {
    const linked = App.machine.linked;
    const f = { name: App.me.name, phone: App.me.phone || '', emailOff: !!App.me.emailOff, emailNoNew: !!App.me.emailNoNew, marketingOptOut: !!App.me.marketingOptOut, password: '', currentPassword: '' };
    const anyAdmin = App.cfg.mode === 'cloud' && (App.teams || []).some((t) => t.role === 'Admin');
    let accForm = null;
    return h('div', { class: 'card' }, h('h2', {}, 'My account'), h('p', {}, h('b', {}, App.me.email), App.me.google ? h('span', { class: 'pill ok', style: { marginLeft: '8px' } }, 'Google') : null, App.me.hasPassword ? h('span', { class: 'pill', style: { marginLeft: '8px' } }, 'Password set') : null),
      linked ? h('p', { class: 'dim' }, 'This machine is linked to the website, so your name and sign-in are managed there and synced down.') : h('div', {}, (accForm = h('div', { class: 'form' },
        h('label', { class: 'f' }, h('span', {}, 'Name'), h('input', { value: f.name, oninput: (e) => { f.name = e.target.value; } })),
        h('label', { class: 'f' }, h('span', {}, 'Phone'), Phone.input(f.phone, (v) => { f.phone = v; }, { make: h, dial: App.cfg.dial })),
        App.cfg.mail ? h('label', { class: 'row', style: { gap: '8px', gridColumn: '1 / -1' } }, h('input', { type: 'checkbox', checked: !f.emailOff, onchange: (e) => { f.emailOff = !e.target.checked; } }), 'Email me: when I am hired (with the call sheet), matches I officiate, results of my teams, expenses') : null,
        App.cfg.mail ? h('label', { class: 'row', style: { gap: '8px', gridColumn: '1 / -1' } }, h('input', { type: 'checkbox', checked: !f.emailNoNew, onchange: (e) => { f.emailNoNew = !e.target.checked; } }), 'Email me when a new production is added to my team\'s calendar') : null,
        anyAdmin ? h('label', { class: 'row', style: { gap: '8px', gridColumn: '1 / -1' } }, h('input', { type: 'checkbox', checked: !f.marketingOptOut, onchange: (e) => { f.marketingOptOut = !e.target.checked; } }), 'Occasional news and offers from RegemarkFP by email (you can switch this off any time)') : null,
        anyAdmin ? h('p', { class: 'dim small', style: { gridColumn: '1 / -1', margin: 0 } }, App.me.superTerms ? `You accepted the Admin terms on ${new Date(App.me.superTerms.at).toLocaleDateString('en-GB')}: your name and email are shared with RegemarkFP only, to contact you about your team.` : 'You have not accepted the Admin terms yet.', ' ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); App.termsGate(true); } }, 'Read the terms')) : null,
        h('div', { class: 'f' }, h('span', { class: 'flabel' }, 'Picture'), h('div', { class: 'row', style: { gap: '10px' } }, App.avatar(App.me.image, App.me.name || App.me.email, 48), h('span', { class: 'dim small' }, App.me.google ? 'Your Google profile picture. Change it in your Google account; it updates here the next time you sign in.' : 'Sign in with Google to use your Google profile picture.'))),
        App.me.hasPassword ? h('label', { class: 'f' }, h('span', {}, 'Current password'), h('input', { type: 'password', autocomplete: 'current-password', oninput: (e) => { f.currentPassword = e.target.value; } })) : null,
        h('label', { class: 'f' }, h('span', {}, App.me.hasPassword ? 'New password (8+ characters)' : 'Set a password (8+ characters)'), h('input', { type: 'password', autocomplete: 'new-password', oninput: (e) => { f.password = e.target.value; } }),
          App.cfg.mode === 'cloud' ? h('div', { class: 'help' }, 'Your email and this password sign you in to the RFP Manager app on a production PC (Google works there too).') : null))),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        // name, phone and the email choices save by themselves; a new password only with its own button
        accForm && UI.autosave(accForm, async () => { const { password, currentPassword, ...rest } = f; await api('POST', '/api/me', rest); await App.loadMe(); }, { skip: (el) => el.type === 'password' }),
        linked ? null : h('button', { onclick: async () => { if (!f.password) { toast('Type the new password first', 'error'); return; } try { await api('POST', '/api/me', { password: f.password, currentPassword: f.currentPassword }); await App.loadMe(); toast('Password changed'); route(); } catch (e) { oops(e); } } }, App.me.hasPassword ? 'Change password' : 'Set password'),
        App.cfg.mode === 'cloud' ? h('button', { onclick: async (e) => { const b = e.target; b.disabled = true; try { const r = await api('POST', '/api/mail/test'); if (r.ok) toast('Test email sent to ' + App.me.email + ' – check your inbox (and spam)'); else oops(new Error('Email did not go out: ' + r.error)); } catch (x) { oops(x); } b.disabled = false; } }, 'Send me a test email') : null)));
  }

  // verse of the day: on or off, the translation (language), and when the day turns over on this computer
  function verseCard() {
    const p = { on: true, translation: '', time: '00:00', ...(App.me.versePrefs || {}) };
    const sel = h('select', { disabled: !p.on || null }, h('option', { value: '' }, 'Default (a Bible on this machine, else the King James Version)'));
    const time = h('input', { type: 'time', value: p.time, disabled: !p.on || null });
    const save = async () => {
      try { await api('POST', '/api/me', { versePrefs: p }); App.me.versePrefs = { ...p }; if (App.verseClear) App.verseClear(); toast('Verse of the day saved'); } catch (e) { oops(e); }
    };
    api('GET', '/api/verse/translations').then((r) => {
      const langs = [...new Set(r.list.map((t) => t.language || 'Other'))];
      for (const l of langs) sel.append(h('optgroup', { label: l }, r.list.filter((t) => (t.language || 'Other') === l).map((t) => h('option', { value: t.id, selected: t.id === p.translation }, `${t.name}${t.where === 'this machine' ? ' (on this machine)' : t.where === 'online' ? ' (bible-api.com)' : ''}`))));
    }).catch(() => {});
    sel.onchange = () => { p.translation = sel.value; save(); };
    time.onchange = () => { if (/^\d\d:\d\d$/.test(time.value)) { p.time = time.value; save(); } };
    return h('div', { class: 'card' }, h('h2', {}, 'Verse of the day'),
      App.machine.linked ? h('p', { class: 'dim' }, 'This machine is linked to the website: change this there and it syncs down.') : null,
      h('label', { class: 'row', style: { gap: '8px' } }, h('input', { type: 'checkbox', checked: p.on, disabled: App.machine.linked || null, onchange: (e) => { p.on = e.target.checked; sel.disabled = time.disabled = !p.on; save(); } }), h('span', {}, 'Show the verse of the day on my home page')),
      h('div', { class: 'form', style: { marginTop: '10px' } },
        h('label', { class: 'f' }, h('span', {}, 'Translation / language'), sel, h('div', { class: 'help' }, 'The website\'s Bibles first (a site admin adds them under Settings → Website), then Bibles imported on this machine, then free ones from bible-api.com.')),
        h('label', { class: 'f' }, h('span', {}, 'New verse at'), time, h('div', { class: 'help' }, 'Your computer\'s time. Midnight (00:00) unless you choose another time, for example 05:00 for your morning.'))));
  }

  function machineTab() {
    const el = h('div', { class: 'stack' }, h('div', { class: 'card dim' }, 'Loading…'));
    api('GET', '/api/machine').then((m) => {
      const f = { mediaFolder: m.mediaFolderSetting, caspar: { ...m.caspar }, cloud: { url: m.cloud.url, key: '' }, syncSeconds: m.syncSeconds, access: m.access, googleClientId: m.googleClientId, machineName: m.machineName };
      const inp = (obj, k, attrs = {}) => h('input', { value: obj[k] === undefined || obj[k] === null ? '' : obj[k], ...attrs, oninput: (e) => { obj[k] = attrs.type === 'number' ? Number(e.target.value) : e.target.value; } });
      const pick = (obj, k, opts) => h('select', { onchange: (e) => { obj[k] = e.target.value; } }, opts.map(([v, l]) => h('option', { value: v, selected: String(obj[k]) === v }, l)));
      const lab = (t, input, help) => h('label', { class: 'f' }, h('span', {}, t), input, help ? h('div', { class: 'help' }, help) : null);
      const save = async (patch, msg) => { try { const r = await api('PUT', '/api/machine', patch); toast(msg + (r.media && r.media.downloaded ? ` · ${r.media.downloaded} images downloaded` : '') + (r.media && r.media.missing ? ` · ${r.media.missing} images still missing` : '')); await App.loadMe(); App.cfg = await api('GET', '/api/config'); route(); } catch (e) { oops(e); } };
      const s = m.sync, c = m.casparStatus;
      const out = `${location.origin}/live/output.html?key=${m.outputKey}`;
      el.replaceChildren(
        h('div', { class: 'card' }, h('h2', {}, 'Image folder on this machine'),
          h('p', { class: 'dim', style: { marginTop: 0 } }, 'Every image (logos, photos, sponsor boards) is downloaded into this folder as a normal file. It is set per machine, so each production PC can use its own drive. Putting it inside your CasparCG folder keeps everything together.'),
          lab('Folder', inp(f, 'mediaFolder', { placeholder: m.mediaFolder }), `Currently: ${m.mediaFolder} · ${m.images} image${m.images === 1 ? '' : 's'} known. Leave empty for the default.`),
          h('button', { class: 'primary', style: { marginTop: '12px' }, onclick: () => save({ mediaFolder: f.mediaFolder }, 'Image folder saved') }, 'Save folder')),
        h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', {}, 'CasparCG and other devices'), h('div', { class: 'row' }, h('span', { class: 'led ' + (!c.enabled ? '' : c.connected ? 'ok' : 'bad') }), h('span', { class: 'dim' }, !c.enabled ? 'Off' : c.connected ? 'Connected ' + (c.version || '') : 'Not connected'))),
          h('p', { class: 'dim', style: { margin: 0 } }, 'CasparCG, vMix, ATEM, HyperDeck, OBS, Companion, OSC, Art-Net, MIDI, X-keys and the Pi GPIO box are set up under ', h('a', { href: '#/settings', onclick: (e) => { e.preventDefault(); tab = 'connections'; route(); } }, 'Settings → Connections'), '.')),
        h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', {}, 'Website link (online sync)'), h('div', { class: 'row' }, h('span', { class: 'led ' + (!s.linked ? '' : s.lastError ? 'warn' : 'ok') }), h('span', { class: 'dim' }, !s.linked ? 'Not linked' : s.lastError ? 'Offline: ' + s.lastError : `Synced ${s.lastSync ? new Date(s.lastSync).toLocaleTimeString('en-GB') : ''} · ${s.pending} to upload`))),
          s.linked ? h('p', { class: 'dim', style: { marginTop: 0 } }, 'Linked to ', h('b', {}, m.cloud.url), '. Records and images sync both ways; changes go straight away.')
            : (App.googleLink({ url: m.cloud.url || (App.cfg && App.cfg.cloudUrl) || '', onDone: () => setTimeout(() => route(), 2500) })
              || App.linkFlow({ url: m.cloud.url || (App.cfg && App.cfg.cloudUrl) || '', onDone: () => setTimeout(() => route(), 2500) })),
          s.linked && App.cfg.mode === 'local' && s.lastError ? h('details', { style: { marginTop: '8px' } }, h('summary', { class: 'small' }, 'Not syncing? Link again with Google'),
            h('div', { style: { marginTop: '8px' } }, App.googleLink({ url: m.cloud.url, relink: true, onDone: () => setTimeout(() => route(), 2500) }) || h('p', { class: 'dim small' }, 'Open RFP Manager on this PC itself (http://localhost) to use Google here.'))) : null,
          !s.linked && App.cfg.mode === 'local' && App.canGoogleLink() ? h('details', { style: { marginTop: '8px' } }, h('summary', { class: 'dim small' }, 'Link with a code on the website instead'),
            h('div', { style: { marginTop: '8px' } }, App.linkFlow({ url: m.cloud.url || (App.cfg && App.cfg.cloudUrl) || '', onDone: () => setTimeout(() => route(), 2500) }))) : null,
          s.linked ? h('div', { class: 'form' }, lab('Sync every (seconds)', inp(f, 'syncSeconds', { type: 'number' }), 'Changes also go straight away; this is the catch-up interval.')) : null,
          h('div', { class: 'row', style: { marginTop: '12px' } },
            s.linked ? h('button', { class: 'primary', onclick: () => save({ syncSeconds: f.syncSeconds }, 'Saved') }, 'Save') : null,
            s.linked ? h('button', { onclick: async () => { try { const r = await api('POST', '/api/machine/sync'); toast(r.sync.lastError ? 'Sync failed: ' + r.sync.lastError : `Synced${r.media.downloaded ? ' · ' + r.media.downloaded + ' images downloaded' : ''}`, r.sync.lastError ? 'error' : ''); route(); } catch (e) { oops(e); } } }, 'Sync now') : null,
            s.linked && App.cfg.mode === 'local' ? h('button', { class: 'ghost danger', onclick: async () => { if (await confirmBox('Unlink this machine from the website? Data stays on both sides, and its screens are no longer reachable through the website.', 'Unlink')) save({ cloud: { url: '', key: '' } }, 'Unlinked'); } }, 'Unlink') : null),
          App.cfg.mode === 'local' ? h('details', { style: { marginTop: '12px' } }, h('summary', { class: 'dim small' }, 'Link with a machine key instead'),
            h('div', { class: 'form', style: { marginTop: '8px' } }, lab('Website address', inp(f.cloud, 'url', { placeholder: 'https://your-site.onrender.com' })), lab('Machine key', inp(f.cloud, 'key', { type: 'password', autocomplete: 'off', placeholder: m.cloud.hasKey ? 'saved – leave empty to keep' : 'mk_…' }), 'Create one on the website: Settings → Machine keys.')),
            h('button', { style: { marginTop: '8px' }, onclick: () => save({ cloud: f.cloud }, 'Link saved') }, 'Save link')) : null),
        h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', {}, 'Remote access through the website'), (() => { const ra = m.remoteAccess || {}; return h('div', { class: 'row' }, h('span', { class: 'led ' + (!m.remote || !s.linked ? '' : ra.connected ? 'ok' : 'warn') }), h('span', { class: 'dim' }, !m.remote ? 'Off' : !s.linked ? 'Needs the website link' : ra.connected ? 'Online' : 'Connecting' + (ra.lastError ? ': ' + ra.lastError : ''))); })()),
          h('p', { class: 'dim', style: { marginTop: 0 } }, 'Team members signed in on the website can use this PC\'s live screens from anywhere: Graphics control, dashboards, Timeline, Worship, monitors, Connections and Templates. Scoring stays on this PC and devices on its network. Nothing needs to be opened on your router: the PC keeps one outgoing link to the website. Graphics still play out from this PC.'),
          h('label', { class: 'row', style: { gap: '8px' } }, h('input', { type: 'checkbox', checked: m.remote !== false, onchange: (e) => save({ remote: e.target.checked }, e.target.checked ? 'Remote access on' : 'Remote access off') }), 'Allow use through the website'),
          s.linked && m.remote !== false ? h('p', { class: 'dim small' }, 'On the website choose this PC (', h('b', {}, m.machineName || 'this PC'), ') under PC at the top of the menu. Browser output for OBS / vMix from anywhere: ', h('code', {}, (m.cloud.url || '') + '/output?key=' + m.outputKey + '&pc=…'), ' (the website shows the full link under Monitors).') : null),
        h('div', { class: 'card' }, h('h2', {}, 'Access & sign-in'), h('div', { class: 'form' },
          lab('Who can reach this app', pick(f, 'access', [['tailnet', 'This PC and Tailscale only'], ['lan', 'This PC, Tailscale and the local network'], ['any', 'Any address']])),
          lab('Google client ID', inp(f, 'googleClientId', { placeholder: '….apps.googleusercontent.com' }), 'Filled in automatically when linked. Google sign-in on this machine works at http://localhost:' + m.port + '.'),
          lab('Machine name', inp(f, 'machineName'))),
        h('button', { class: 'primary', style: { marginTop: '12px' }, onclick: () => save({ access: f.access, googleClientId: f.googleClientId, machineName: f.machineName }, 'Saved') }, 'Save'),
        h('div', { class: 'flabel', style: { marginTop: '16px' } }, 'Browser output address (OBS / vMix browser source)'), h('input', { readonly: true, value: out, onfocus: (e) => e.target.select() }),
        h('div', { class: 'help' }, 'Commentary and rundown monitor links are under ', h('a', { href: '#/monitors' }, 'Monitors'), '.'),
        h('div', { class: 'help' }, 'Database file: ' + m.database)));
    }).catch((e) => el.replaceChildren(h('div', { class: 'card' }, e.message)));
    return el;
  }

  function keysTab() {
    const el = h('div', { class: 'stack' });
    const load = async (fresh) => {
      const r = await api('GET', '/api/keys');
      el.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Machine keys'),
        h('p', { class: 'dim', style: { marginTop: 0 } }, 'A machine key links a production PC to this site so it can sync every production team you are an Admin of. On the PC: Settings → This machine → Website link.'),
        fresh ? h('div', { class: 'card', style: { borderColor: 'var(--accent)', marginBottom: '14px' } }, h('b', {}, 'Copy this key now. It is shown only once.'), h('input', { readonly: true, value: fresh, style: { marginTop: '8px', fontFamily: 'monospace' }, onfocus: (e) => e.target.select() }),
          h('div', { class: 'help' }, 'Website address to enter on the PC: ' + location.origin)) : null,
        r.keys.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tbody', {}, r.keys.map((k) => h('tr', {}, h('td', {}, h('b', {}, k.name)), h('td', { class: 'dim' }, 'Created ' + new Date(k.createdAt).toLocaleDateString('en-GB')),
          h('td', { class: 'r' }, h('button', { class: 'sm ghost danger', onclick: async () => { if (await confirmBox(`Revoke "${k.name}"? That machine stops syncing.`, 'Revoke')) { await api('DELETE', '/api/keys/' + k.id).catch(oops); load(); } } }, 'Revoke'))))))) : h('div', { class: 'dim' }, 'No keys yet.'),
        h('button', { class: 'primary', style: { marginTop: '12px' }, onclick: async () => { const name = await promptBox('New machine key', 'Which machine is it for?', 'OB truck graphics PC'); if (!name) return; try { const k = await api('POST', '/api/keys', { name }); load(k.key); } catch (e) { oops(e); } } }, 'Create machine key')));
    };
    load().catch((e) => el.replaceChildren(h('div', { class: 'card' }, e.message)));
    return el;
  }

  function fileTab() {
    const file = h('input', { type: 'file', accept: '.xml,.txt,text/xml,application/xml,text/plain', class: 'hide', onchange: async () => {
      if (!file.files[0]) return;
      try {
        const r = await api('POST', '/api/import.xml?team=' + App.team, await file.files[0].text(), { 'content-type': 'application/xml' });
        await App.loadDocs(); applyTheme();
        const n = Object.entries(r.counts).map(([k, v]) => `${v} ${(Schema.ENTITIES[k] || { plural: k }).plural.toLowerCase()}`).join(', ');
        toast(n ? 'Imported ' + n : 'Nothing to import in that file'); route();
      } catch (e) { oops(e); }
      file.value = '';
    } });
    return h('div', { class: 'card' }, h('h2', {}, 'Save file (XML)'), h('p', { class: 'dim', style: { marginTop: 0 } }, 'Export this production team in the RFP Manager save file layout, or load a save file into it. Importing adds and updates records; it never deletes anything.'), file,
      h('div', { class: 'row' }, App.can('edit') ? h('a', { class: 'btn', href: '/api/export.xml?team=' + App.team }, 'Export save file') : null, App.can('admin') && !App.cfg.bridge ? h('button', { onclick: () => file.click() }, 'Import save file…') : null));
  }

  // ---- the public website's home page (site admins): about us, services, contact, who gets booking requests
  // the website's Bibles: from the Beblia collection (1000+ translations, 200+ languages) or a file; for everyone's verse
  function siteBiblesCard() {
    const box = h('div', { class: 'card' }, h('h2', {}, 'Bibles on the website'), h('p', { class: 'dim' }, 'Loading…'));
    let q = '', cat = null, picked = null, ok = false;
    const sizeMb = (n) => (n / 1048576).toFixed(1) + ' MB';
    async function paint() {
      let mine = [];
      try { mine = (await api('GET', '/api/bibles/site')).list; } catch (e) { box.replaceChildren(h('h2', {}, 'Bibles on the website'), h('p', { class: 'dim' }, e.message)); return; }
      const have = new Set(mine.map((b) => b.source));
      const results = h('div', { class: 'bible-results' });
      const showResults = () => {
        if (!cat) { results.replaceChildren(h('p', { class: 'dim small' }, 'Search a language, e.g. Afrikaans, Zulu, Xhosa, Sesotho, English.')); return; }
        const w = q.trim().toLowerCase();
        const list = w.length < 2 ? [] : cat.filter((c) => `${c.language} ${c.version} ${c.file}`.toLowerCase().includes(w)).slice(0, 60);
        results.replaceChildren(w.length < 2 ? h('p', { class: 'dim small' }, `${cat.length} Bibles in the collection. Type at least two letters.`) : !list.length ? h('p', { class: 'dim small' }, 'Nothing found.')
          : h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tbody', {}, list.map((c) => h('tr', { class: picked === c.file ? 'sel' : '' },
            h('td', {}, h('b', {}, c.language), c.version ? ' ' + c.version : '', h('div', { class: 'dim small' }, c.file)), h('td', { class: 'dim small nowrap' }, sizeMb(c.size)),
            h('td', { class: 'right' }, [...have].some((x) => x.includes(`(${c.file})`)) ? h('span', { class: 'pill ok' }, 'Added') : h('button', { class: 'sm' + (picked === c.file ? ' primary' : ''), onclick: () => { picked = c.file; ok = false; showResults(); paintAdd(); } }, picked === c.file ? 'Picked' : 'Pick'))))))));
      };
      const add = h('div', {});
      const paintAdd = () => add.replaceChildren(!picked ? null : h('div', { class: 'card', style: { background: 'var(--panel2)', margin: '10px 0 0' } },
        h('p', { style: { marginTop: 0 } }, 'Add ', h('b', {}, picked), ' to the website?'),
        h('label', { class: 'row', style: { gap: '8px', alignItems: 'flex-start' } }, h('input', { type: 'checkbox', checked: ok, onchange: (e) => { ok = e.target.checked; btn.disabled = !ok; } }),
          h('span', {}, 'This translation is in the public domain, or we have permission to use it. Most modern translations are under copyright (for example by the Bible Society); its copyright line is shown with every verse.')),
        h('div', { class: 'row', style: { marginTop: '8px' } }, btn, h('button', { onclick: () => { picked = null; paintAdd(); showResults(); } }, 'Cancel'))));
      const btn = h('button', { class: 'primary', disabled: true, onclick: async () => {
        btn.disabled = true; btn.textContent = 'Downloading…';
        try { const r = await api('POST', '/api/bibles/site', { file: picked, confirm: true }); toast(`${r.bible.name} added (${r.bible.verses} verses)`); picked = null; paint(); } catch (e) { oops(e); btn.disabled = false; btn.textContent = 'Add to the website'; }
      } }, 'Add to the website');
      const search = h('input', { type: 'search', placeholder: 'Search the collection: language or version', value: q, oninput: async (e) => {
        q = e.target.value;
        if (!cat) { try { cat = (await api('GET', '/api/bibles/catalog')).list; } catch (err) { oops(err); return; } }
        showResults();
      } });
      box.replaceChildren(h('h2', {}, 'Bibles on the website'),
        h('p', { class: 'dim', style: { marginTop: 0 } }, 'Kept by the website (database and NAS), so everyone can pick them for their verse of the day, on the website and on production PCs.'),
        mine.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tbody', {}, mine.map((b) => h('tr', {},
          h('td', {}, h('b', {}, b.name), h('div', { class: 'dim small' }, [b.language, `${b.books} books`, `${b.verses} verses`].filter(Boolean).join(' · ')), b.copyright ? h('div', { class: 'dim small' }, b.copyright) : null),
          h('td', { class: 'dim small' }, b.source), h('td', { class: 'right' }, h('button', { class: 'sm ghost danger', onclick: async () => { if (await confirmBox(`Remove ${b.name} from the website? People who picked it get the default verse.`, 'Remove')) { try { await api('DELETE', '/api/bibles/site/' + b.id); paint(); } catch (e) { oops(e); } } } }, 'Remove')))))))
          : h('p', { class: 'dim' }, 'None yet.'),
        h('h3', {}, 'Add from the Beblia collection'), h('p', { class: 'dim small', style: { marginTop: 0 } }, 'github.com/Beblia/Holy-Bible-XML-Format: 1000+ translations in 200+ languages.'),
        search, results, add);
      showResults(); paintAdd();
    }
    paint();
    return box;
  }

  // RegemarkFP's apps on the website: each names its GitHub repository; releases are copied to this server
  function softwareCard() {
    const box = h('div', { class: 'card' }, h('h2', {}, 'Software on the website'), h('p', { class: 'dim' }, 'Loading…'));
    const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'never');
    const mbs = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.max(0.1, n / 1048576).toFixed(1) + ' MB');
    const iconOf = (p, size = 40) => (p.icon ? h('img', { src: p.icon, alt: '', style: { width: size + 'px', height: size + 'px', borderRadius: '9px', objectFit: 'contain', display: 'block', background: 'var(--panel2)' } })
      : h('span', { style: { width: size + 'px', height: size + 'px', borderRadius: '9px', background: 'var(--accent)', color: '#111', display: 'grid', placeItems: 'center', fontWeight: 700 } }, String(p.name || '?').slice(0, 1)));
    // send files to the website in 32 MB pieces (Cloudflare stops anything over 100 MB); returns the upload ids
    async function sendFiles(slug, files, bar) {
      const total = files.reduce((a, f) => a + f.size, 0) || 1; let done = 0; const ids = [];
      for (const file of files) {
        const st = await api('POST', `/api/software/${slug}/upload`, { name: file.name, size: file.size });
        let at = st.received;
        while (at < file.size) {
          const part = file.slice(at, at + st.chunk);
          const r = await fetch(`/api/software/${slug}/upload/${st.upload}?offset=${at}`, { method: 'PUT', headers: { 'x-rfp': '1', 'content-type': 'application/octet-stream' }, body: part, credentials: 'same-origin' });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'The upload stopped: try again (it carries on where it stopped)');
          done += j.received - at; at = j.received;
          if (bar) bar(done / total, file.name);
        }
        ids.push(st.upload);
      }
      return ids;
    }
    const progress = () => { const fill = h('div', { class: 'sw-bar-fill' }), txt = h('div', { class: 'dim small' }), wrap = h('div', { hidden: true }, h('div', { class: 'sw-bar' }, fill), txt); return { el: wrap, set: (f, name) => { wrap.hidden = false; fill.style.width = Math.round(f * 100) + '%'; txt.textContent = `${Math.round(f * 100)}% · ${name}`; } }; };
    const picker = (accept, multiple, onPick, label) => { const inp = h('input', { type: 'file', accept, multiple, hidden: true, onchange: () => { onPick([...inp.files]); inp.value = ''; } }); return h('span', {}, inp, h('button', { class: 'sm', type: 'button', onclick: () => inp.click() }, label)); };

    function edit(p) {
      const f = { name: '', slug: '', tagline: '', repo: '', iconPath: '', description: '', price: 0, visible: true, prerelease: false, access: [], ...(p || {}) };
      const PRICES = [0, 99, 199, 299, 499, 999, 1499, 2499];
      const priceSel = pickOrType(PRICES.map(String), String(Number(f.price) || 0), (v) => { f.price = Math.max(0, Number(String(v).replace(/[^\d.]/g, '')) || 0); }, 'rand, 0 = free');
      const form = h('div', { class: 'form' },
        ...[['name', 'Name', 'Regemark Replay'], ['slug', 'Web address (/software/…)', 'regemark-replay'], ['tagline', 'One line (empty = the GitHub description)', 'Replay and ISO recording for live sport'], ['repo', 'GitHub repository (owner/name) – optional', 'regemarkfp/regemark-replay']]
          .map(([k, l, ph]) => h('label', { class: 'f' }, h('span', {}, l), h('input', { value: f[k] || '', placeholder: ph, oninput: (e) => { f[k] = e.target.value; } }))),
        h('div', { class: 'f' }, h('div', { class: 'flabel' }, 'App icon'), p && p.iconFrom === 'github' ? h('div', { class: 'row', style: { gap: '8px', margin: '4px 0' } }, iconOf(p, 32), h('span', { class: 'dim small' }, 'Now: from GitHub. Upload one here to use that instead.')) : null,
          imageField(f.logo || '', (v) => { f.logo = v; }, 'logo'), h('div', { class: 'help' }, 'Empty = taken from GitHub: the repository\'s icon.png / logo.png (or the path below), else the owner\'s picture.')),
        h('label', { class: 'f' }, h('span', {}, 'Icon file in the repository (optional)'), h('input', { value: f.iconPath || '', placeholder: 'e.g. assets/icon.png', oninput: (e) => { f.iconPath = e.target.value; } })),
        h('label', { class: 'f wide' }, h('span', {}, 'Description'), h('textarea', { rows: 5, oninput: (e) => { f.description = e.target.value; } }, f.description || '')),
        h('label', { class: 'f' }, h('span', {}, 'Price (rand, 0 = free)'), priceSel, h('div', { class: 'help' }, 'Paid apps cannot be downloaded until buying is switched on, except by the emails below.')),
        h('label', { class: 'f' }, h('span', {}, 'Who may download a paid app now (emails)'), h('textarea', { rows: 2, oninput: (e) => { f.access = e.target.value.split(/[\s,;]+/).filter(Boolean); } }, (f.access || []).join('\n'))),
        h('label', { class: 'row', style: { gap: '8px' } }, h('input', { type: 'checkbox', checked: f.visible !== false, onchange: (e) => { f.visible = e.target.checked; } }), 'Show on the website'),
        h('label', { class: 'row', style: { gap: '8px' } }, h('input', { type: 'checkbox', checked: !!f.prerelease, onchange: (e) => { f.prerelease = e.target.checked; } }), 'Include pre-releases (betas)'));
      UI.modal({ title: p ? 'Edit ' + p.name : 'Add an app', wide: true, body: form, actions: [{ label: 'Cancel' }, { label: 'Save', primary: true, onClick: async () => { const b = { ...f }; delete b.releases; delete b.releasesAll; delete b.media; await api('POST', '/api/software', b); toast(f.repo ? 'Saved: its GitHub releases, icon and screenshots are being copied' : 'Saved'); paint(); } }] });
    }

    // screenshots and videos: uploaded here, or found on GitHub (those can be hidden)
    function mediaWin(p) {
      const body = h('div', {});
      const draw = async () => {
        const r = await api('GET', '/api/software').catch(oops); if (!r) return;
        const cur = r.list.find((x) => x.slug === p.slug) || p, list = cur.media || [];
        const bar = progress();
        body.replaceChildren(
          h('p', { class: 'dim', style: { marginTop: 0 } }, 'Shown on the app\'s page as a strip to flick through. Pictures (PNG, JPG, WebP, GIF) and short videos (MP4, WebM). GitHub ones come from the repository\'s screenshots folder and the pictures in its README.'),
          h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, picker('image/*,video/mp4,video/webm', true, async (files) => {
            if (!files.length) return; body.append(bar.el);
            try { const ups = await sendFiles(p.slug, files, bar.set); await api('POST', `/api/software/${p.slug}/media`, { uploads: ups }); toast(`${files.length} added`); draw(); paint(); } catch (e) { oops(e); }
          }, '+ Add screenshots or videos'), cur.repo ? h('button', { class: 'sm', onclick: async (e) => { e.target.disabled = true; try { await api('POST', `/api/software/${p.slug}/sync`); toast('Fetched from GitHub'); draw(); paint(); } catch (x) { oops(x); e.target.disabled = false; } } }, '⟳ Fetch from GitHub again') : null),
          list.length ? h('div', { class: 'sw-media' }, list.map((m) => h('div', { class: 'sw-m' + (m.hidden ? ' off' : '') },
            m.kind === 'video' ? h('video', { src: m.url + '#t=0.5', muted: true, preload: 'metadata' }) : h('img', { src: m.url, alt: '' }),
            h('div', { class: 'small' }, h('span', { class: 'pill' }, m.source === 'github' ? 'GitHub' : 'Uploaded'), m.hidden ? h('span', { class: 'pill', style: { marginLeft: '4px' } }, 'hidden') : null),
            m.source === 'github' ? h('div', { class: 'dim small' }, m.caption || '') : h('input', { value: m.caption || '', placeholder: 'Caption (optional)', onchange: async (e) => { const media = (cur.media || []).filter((x) => x.source !== 'github').map((x) => (x.file === m.file ? { ...x, caption: e.target.value } : x)); const b = { ...cur, media }; delete b.releases; delete b.releasesAll; await api('POST', '/api/software', { ...b, id: cur.id }).catch(oops); toast('Caption saved'); } }),
            m.source === 'github' ? h('button', { class: 'sm', onclick: async () => { await api('POST', `/api/software/${p.slug}/media-remove`, { file: m.file, hide: !m.hidden }).catch(oops); draw(); } }, m.hidden ? 'Show' : 'Hide')
              : h('button', { class: 'sm ghost danger', onclick: async () => { if (await confirmBox('Remove this from the app\'s page?', 'Remove')) { await api('POST', `/api/software/${p.slug}/media-remove`, { file: m.file }).catch(oops); draw(); paint(); } } }, '✕ Remove')))) : h('p', { class: 'dim' }, 'Nothing yet.'));
      };
      UI.modal({ title: 'Screenshots & videos · ' + p.name, wide: true, body, actions: [{ label: 'Done' }] });
      draw();
    }

    // versions: GitHub's (synced) and the ones loaded straight here
    // downloads per day (1.44.0): a bar per day, stacked by platform, for one app or all of them
    const PLAT = [['windows', 'Windows', '#3b82f6'], ['mac', 'Mac', '#a3a3a3'], ['linux', 'Linux', '#f59e0b'], ['other', 'Other', '#8b5cf6']];
    function downloadsWin(list, slug = '') {
      const body = h('div', { class: 'dlstats' });
      const pick = h('select', {}, h('option', { value: '' }, 'All apps'), list.map((p) => h('option', { value: p.slug }, p.name)));
      const span = h('select', {}, [[14, 'Last 14 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']].map(([v, t]) => h('option', { value: v }, t)));
      pick.value = slug; span.value = '30';
      const out = h('div', {}, h('p', { class: 'dim' }, 'Loading…'));
      const tile = (n, label) => h('div', { class: 'dltile' }, h('b', {}, String(n)), h('span', { class: 'dim small' }, label));
      const fmtDay = (d, o = { day: 'numeric', month: 'short' }) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', o);
      function chart(days) {
        const W = 760, H = 230, L = 34, B = 26, T = 10, max = Math.max(4, ...days.map((d) => d.n));
        const step = Math.pow(10, Math.floor(Math.log10(max))) * (max / Math.pow(10, Math.floor(Math.log10(max))) > 5 ? 2 : max / Math.pow(10, Math.floor(Math.log10(max))) > 2 ? 1 : 0.5);
        const top = Math.max(step, Math.ceil(max / step) * step), cw = (W - L - 4) / days.length, y = (v) => T + (H - T - B) * (1 - v / top);
        const ns = 'http://www.w3.org/2000/svg', el = (t, a = {}, ...kids) => { const e = document.createElementNS(ns, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); kids.forEach((c) => e.append(c)); return e; };
        const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': 'Downloads per day' });
        for (let v = 0; v <= top + 1e-9; v += step) { svg.append(el('line', { x1: L, x2: W - 4, y1: y(v), y2: y(v), stroke: 'currentColor', 'stroke-opacity': v ? 0.1 : 0.3 }), el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'currentColor', 'fill-opacity': 0.6 }, String(Math.round(v * 10) / 10))); }
        const every = Math.ceil(days.length / 10);
        days.forEach((d, i) => {
          const x = L + i * cw, bw = Math.max(2, cw * 0.72), g = el('g', {});
          let acc = 0;
          for (const [k, , c] of PLAT) { const v = (d.p || {})[k] || 0; if (!v) continue; const y0 = y(acc), y1 = y(acc + v); g.append(el('rect', { x: x + (cw - bw) / 2, y: y1, width: bw, height: Math.max(0, y0 - y1 - (acc ? 0 : 0)), fill: c, rx: Math.min(2, bw / 4) })); acc += v; }
          const parts = PLAT.filter(([k]) => (d.p || {})[k]).map(([k, t]) => `${t} ${d.p[k]}`).join(' · ');
          g.append(el('rect', { x, y: T, width: cw, height: H - T - B, fill: 'transparent' }), el('title', {}, `${fmtDay(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.n} download${d.n === 1 ? '' : 's'}${parts ? '\n' + parts : ''}${d.app ? `\n${d.app} from the app's own update` : ''}`));
          if (d.n && cw > 16) g.append(el('text', { x: x + cw / 2, y: y(d.n) - 4, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor', 'fill-opacity': 0.8 }, String(d.n)));
          if (i % every === 0 || i === days.length - 1) g.append(el('text', { x: x + cw / 2, y: H - 8, 'text-anchor': 'middle', 'font-size': 11, fill: 'currentColor', 'fill-opacity': 0.6 }, fmtDay(d.date)));
          svg.append(g);
        });
        return svg;
      }
      const draw = async () => {
        let r; try { r = await api('GET', `/api/software/downloads?slug=${encodeURIComponent(pick.value)}&days=${span.value}`); } catch (e) { out.replaceChildren(h('p', { class: 'dim' }, e.message)); return; }
        const vers = Object.entries(r.versions).sort((a, b) => b[1] - a[1]), avg = r.total / r.days.length;
        out.replaceChildren(
          h('div', { class: 'dltiles' }, tile(r.today, 'today'), tile(r.total, 'in this period'), tile(avg >= 10 ? Math.round(avg) : avg.toFixed(1), 'a day on average'),
            tile(r.best ? r.best.n : 0, r.best ? 'best day · ' + fmtDay(r.best.date) : 'best day'), tile(r.allTime, 'all time')),
          h('div', { class: 'dlchart' }, chart(r.days)),
          h('div', { class: 'row', style: { gap: '14px', flexWrap: 'wrap', margin: '4px 0 10px' } }, PLAT.filter(([k]) => k !== 'other' || r.platforms.other).map(([k, t, c]) => h('span', { class: 'small' }, h('i', { style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '2px', background: c, marginRight: '6px' } }), `${t} ${r.platforms[k] || 0}`)),
            r.app ? h('span', { class: 'small dim' }, `${r.app} came from the app's own update check`) : null),
          vers.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Version'), h('th', { class: 'right' }, 'Downloads'))), h('tbody', {}, vers.slice(0, 12).map(([v, n]) => h('tr', {}, h('td', {}, v === '?' ? 'unknown' : (pick.value ? 'v' : '') + v), h('td', { class: 'right' }, String(n))))))) : null,
          h('p', { class: 'dim small' }, r.since ? `Counted per day since ${fmtDay(r.since, { day: 'numeric', month: 'long', year: 'numeric' })}. Downloads before that are only in the all-time total.` : 'Downloads are counted per day from this update on; earlier ones are only in the all-time total.'));
      };
      pick.onchange = draw; span.onchange = draw;
      for (const x of [pick, span]) x.style.flex = '1 1 200px';
      body.append(h('div', { class: 'row', style: { gap: '8px', marginBottom: '10px', flexWrap: 'wrap' } }, pick, span), out);
      UI.modal({ title: 'Downloads per day', wide: true, body, actions: [{ label: 'Done' }] });
      draw();
    }
    function versionsWin(p) {
      const body = h('div', {});
      const draw = async () => {
        const r = await api('GET', '/api/software').catch(oops); if (!r) return;
        const cur = r.list.find((x) => x.slug === p.slug) || p, list = cur.releasesAll || [];
        body.replaceChildren(h('div', { class: 'spread' }, h('p', { class: 'dim', style: { margin: 0 } }, cur.repo ? 'GitHub releases arrive by themselves; you can also load a version straight here.' : 'No GitHub repository: load each version here.'), h('button', { class: 'primary', onclick: () => uploadWin(cur, draw) }, '⬆ Upload a version')),
          list.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tbody', {}, list.map((x) => h('tr', {},
            h('td', {}, h('b', {}, 'v' + x.version), x.prerelease ? h('span', { class: 'pill', style: { marginLeft: '6px' } }, 'beta') : null, h('div', { class: 'dim small' }, new Date(x.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))),
            h('td', { class: 'small' }, x.assets.map((a) => h('div', {}, `${a.name} · ${mbs(a.size)}`))),
            h('td', { class: 'small' }, h('span', { class: 'pill' }, x.manual ? 'Uploaded here' : 'GitHub')),
            h('td', { class: 'right' }, x.manual ? h('button', { class: 'sm ghost danger', onclick: async () => { if (await confirmBox(`Remove version ${x.version} and its files from the website?`, 'Remove')) { await api('DELETE', `/api/software/${p.slug}/release/${encodeURIComponent(x.tag)}`).catch(oops); draw(); paint(); } } }, '✕') : null)))))) : h('p', { class: 'dim' }, 'No versions yet.'));
      };
      UI.modal({ title: 'Versions · ' + p.name, wide: true, body, actions: [{ label: 'Done' }] });
      draw();
    }
    function uploadWin(p, after) {
      const last = (p.releasesAll || [])[0], bump = last ? String(last.version).replace(/(\d+)(?!.*\d)/, (n) => String(Number(n) + 1)) : '1.0.0';
      const f = { version: bump, notes: '', prerelease: false, files: [] };
      const list = h('div', { class: 'small' }), bar = progress();
      const showFiles = () => list.replaceChildren(...(f.files.length ? f.files.map((x, i) => h('div', { class: 'row', style: { gap: '8px' } }, `📦 ${x.name} · ${mbs(x.size)}`, h('button', { class: 'sm ghost', type: 'button', onclick: () => { f.files.splice(i, 1); showFiles(); } }, '✕'))) : [h('span', { class: 'dim' }, 'No files yet: add the installer for each system (.exe, .msi, .dmg, .pkg, .AppImage, .deb, .zip …).')]));
      const verSel = pickOrType([bump, last ? String(last.version).replace(/(\d+)\.(\d+)\.\d+.*$|(\d+)\.(\d+)$/, (m, a, b, c, d) => `${a || c}.${Number(b || d) + 1}${a ? '.0' : ''}`) : '', last ? `${Number(String(last.version).split('.')[0]) + 1}.0.0` : ''].filter((v) => v && v !== String(last && last.version)), bump, (v) => { f.version = String(v).trim().replace(/^v/i, ''); }, 'version');
      const form = h('div', { class: 'form' },
        h('label', { class: 'f' }, h('span', {}, 'Version'), verSel, last ? h('div', { class: 'help' }, `The last one is v${last.version}.`) : null),
        h('div', { class: 'f wide' }, h('div', { class: 'flabel' }, 'Installer files'), list, picker('', true, (files) => { f.files.push(...files); showFiles(); }, '+ Add files')),
        h('label', { class: 'f wide' }, h('span', {}, "What's new (optional)"), h('textarea', { rows: 4, placeholder: '· Faster start-up\n· Fixed …', oninput: (e) => { f.notes = e.target.value; } })),
        h('label', { class: 'row', style: { gap: '8px', gridColumn: '1 / -1' } }, h('input', { type: 'checkbox', onchange: (e) => { f.prerelease = e.target.checked; } }), 'This is a beta (only shown when betas are included)'), h('div', { style: { gridColumn: '1 / -1' } }, bar.el));
      showFiles();
      UI.modal({ title: 'Upload a version · ' + p.name, wide: true, body: form, actions: [{ label: 'Cancel' }, { label: 'Upload', primary: true, onClick: async () => {
        if (!f.files.length) throw new Error('Add the installer file(s) first');
        const ups = await sendFiles(p.slug, f.files, bar.set);
        await api('POST', `/api/software/${p.slug}/release`, { version: f.version, notes: f.notes, prerelease: f.prerelease, uploads: ups });
        toast(`v${f.version} is on the website`); if (after) after(); paint();
      } }] });
    }

    async function paint() {
      let r; try { r = await api('GET', '/api/software'); } catch (e) { box.replaceChildren(h('h2', {}, 'Software on the website'), h('p', { class: 'dim' }, e.message)); return; }
      box.replaceChildren(h('div', { class: 'spread' }, h('h2', {}, 'Software on the website'), h('div', { class: 'row', style: { gap: '8px' } }, r.list.length ? h('button', { onclick: () => downloadsWin(r.list) }, '📈 Downloads') : null, h('button', { class: 'primary', onclick: () => edit(null) }, '+ Add an app'))),
        h('p', { class: 'dim', style: { marginTop: 0 } }, `Publish a release on GitHub as usual: the website copies its installers (.exe, .msi, .dmg, .pkg, .AppImage, .deb, .rpm …), the app's icon and its screenshots to ${r.folder} every 6 hours (or now, with Sync). Or upload a version straight here with Versions.`),
        r.list.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tbody', {}, r.list.map((p) => { const rel = (p.releasesAll || p.releases)[0], nm = (p.media || []).length; return h('tr', {},
          h('td', { style: { width: '48px' } }, iconOf(p)),
          h('td', {}, h('b', {}, p.name), p.visible === false ? h('span', { class: 'pill', style: { marginLeft: '6px' } }, 'hidden') : null, h('div', { class: 'dim small' }, p.repo || 'no GitHub repository'), h('div', { class: 'dim small' }, `/software/${p.slug}`)),
          h('td', { class: 'small' }, rel ? `v${rel.version} · ${rel.assets.length} file${rel.assets.length === 1 ? '' : 's'}${rel.manual ? ' · uploaded' : ''}` : 'no version yet', h('div', { class: 'dim small' }, `${p.repo ? 'synced ' + when(p.synced) + ' · ' : ''}${p.downloads} download${p.downloads === 1 ? '' : 's'} · ${nm} screenshot${nm === 1 ? '' : 's'}`)),
          h('td', { class: 'small' }, p.price ? 'R ' + p.price : 'Free'),
          h('td', { class: 'right nowrap' }, p.repo ? h('button', { class: 'sm', title: 'Copy the newest releases, icon and screenshots from GitHub now', onclick: async (e) => { e.target.disabled = true; try { const x = await api('POST', `/api/software/${p.slug}/sync`); toast(`${x.releases} release${x.releases === 1 ? '' : 's'}, ${x.copied} new file${x.copied === 1 ? '' : 's'}`); paint(); } catch (err) { oops(err); e.target.disabled = false; } } }, 'Sync') : null,
            ' ', h('button', { class: 'sm', title: 'Downloads per day', onclick: () => downloadsWin(r.list, p.slug) }, 'Downloads'), ' ', h('button', { class: 'sm', onclick: () => versionsWin(p) }, 'Versions'), ' ', h('button', { class: 'sm', onclick: () => mediaWin(p) }, 'Screenshots'),
            ' ', h('button', { class: 'sm', onclick: () => edit(p) }, 'Edit'), ' ', h('a', { class: 'btn sm', href: (App.cfg.siteUrl || '') + '/software/' + p.slug, target: '_blank', rel: 'noopener' }, 'View ↗'),
            ' ', h('button', { class: 'sm ghost danger', onclick: async () => { if (await confirmBox(`Take ${p.name} off the website? The copied files stay until the next clean-up.`, 'Remove')) { await api('DELETE', '/api/software/' + p.id).catch(oops); paint(); } } }, '✕'))); })))) : h('p', { class: 'dim' }, 'No apps yet.'));
    }
    paint();
    return box;
  }

  // ---- the booking form editor (Settings → Website): every field, the kinds of event, sections and questions
  function bookingFormCard() {
    const box = h('div', { class: 'card dim' }, 'Loading…');
    const TYPE_NAMES = { text: 'Short text', long: 'Long text', number: 'Number', date: 'Date', one: 'Pick one', many: 'Tick any' };
    let F = null, meta = null;
    const lines = (a) => (a || []).join('\n');
    const toList = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
    const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; paint(); };
    const sm = (label, onclick, cls = '') => h('button', { class: 'sm ' + cls, type: 'button', onclick }, label);
    const chipsOf = (all, chosen, onChange) => h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, all.map((x) => {
      const b = h('button', { type: 'button', class: 'sm' + (chosen.includes(x) ? ' primary' : ''), onclick: () => { const i = chosen.indexOf(x); if (i >= 0) chosen.splice(i, 1); else chosen.push(x); onChange(); b.className = 'sm' + (chosen.includes(x) ? ' primary' : ''); } }, x);
      return b;
    }));
    const opener = new Set();        // sections open in the editor
    function questionRow(g, x, i) {
      const opts = h('textarea', { rows: Math.min(8, Math.max(2, (x.opts || []).length)), placeholder: 'One choice per line', style: { width: '100%', display: x.type === 'one' || x.type === 'many' ? '' : 'none' }, oninput: (e) => { x.opts = toList(e.target.value); } }, lines(x.opts));
      return h('div', { style: { border: '1px solid var(--line, #3a3a3a)', borderRadius: '8px', padding: '8px 10px', display: 'grid', gap: '6px' } },
        h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
          h('input', { value: x.label, placeholder: 'Question', style: { flex: '2 1 220px' }, oninput: (e) => { x.label = e.target.value; } }),
          h('select', { style: { flex: '0 1 130px' }, onchange: (e) => { x.type = e.target.value; opts.style.display = x.type === 'one' || x.type === 'many' ? '' : 'none'; } }, meta.types.map((t) => h('option', { value: t, selected: t === x.type }, TYPE_NAMES[t] || t))),
          h('label', { class: 'row', style: { gap: '4px' } }, h('input', { type: 'checkbox', checked: x.req, onchange: (e) => { x.req = e.target.checked; } }), 'Required'),
          h('label', { class: 'row', style: { gap: '4px' } }, h('input', { type: 'checkbox', checked: x.wide, onchange: (e) => { x.wide = e.target.checked; } }), 'Full width'),
          h('span', { style: { flex: 1 } }), sm('↑', () => move(g.questions, i, -1)), sm('↓', () => move(g.questions, i, 1)), sm('✕', () => { g.questions.splice(i, 1); paint(); }, 'danger')),
        h('input', { value: x.ph || '', placeholder: 'Hint inside the box (optional)', oninput: (e) => { x.ph = e.target.value; } }), opts);
    }
    function groupCard(g, i) {
      const open = opener.has(g.id);
      const when = h('div', { class: 'dim small' }, g.when.length ? 'Shows for: ' + g.when.join(', ') : 'Shows for every service');
      return h('div', { class: 'card', style: { margin: '8px 0', padding: '10px 12px', background: 'var(--panel2, #262626)' } },
        h('div', { class: 'row', style: { gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
          sm(open ? '▾' : '▸', () => { if (open) opener.delete(g.id); else opener.add(g.id); paint(); }),
          h('b', { style: { flex: 1, minWidth: '140px' } }, g.title || 'Section', h('span', { class: 'dim small' }, ` · ${g.questions.length} question${g.questions.length === 1 ? '' : 's'}`)),
          sm('↑', () => move(F.groups, i, -1)), sm('↓', () => move(F.groups, i, 1)), sm('Remove', async () => { if (await UI.confirmBox(`Remove the section "${g.title}"?`, 'Remove')) { F.groups.splice(i, 1); paint(); } }, 'danger')),
        open ? h('div', { style: { display: 'grid', gap: '8px', marginTop: '8px' } },
          h('label', { class: 'f' }, h('span', {}, 'Heading'), h('input', { value: g.title, oninput: (e) => { g.title = e.target.value; } })),
          h('label', { class: 'f' }, h('span', {}, 'Line under the heading (optional)'), h('input', { value: g.sub || '', oninput: (e) => { g.sub = e.target.value; } })),
          h('div', {}, h('div', { class: 'dim small', style: { marginBottom: '4px' } }, 'Show this section for (none chosen = every service):'),
            chipsOf([...meta.services, ...F.kinds.list.filter((k) => !meta.services.includes(k))], g.when, () => { when.textContent = g.when.length ? 'Shows for: ' + g.when.join(', ') : 'Shows for every service'; }), when),
          ...g.questions.map((x, j) => questionRow(g, x, j)),
          h('div', {}, sm('+ Add a question', () => { g.questions.push({ label: '', type: 'text', opts: [], ph: '', req: false, wide: false }); paint(); }))) : null);
    }
    function paint() {
      box.className = 'card';
      const C = F.core;
      box.replaceChildren(h('h2', {}, 'Booking form'),
        h('p', { class: 'dim', style: { marginTop: 0 } }, 'Everything on regemarkfp.com/book: switch fields on or off, rename them, make them required, and add your own sections of questions that show for certain services or kinds of event. Name and service are always asked; people give an email or a phone number.'),
        h('label', { class: 'f' }, h('span', {}, 'Line under "Book services"'), h('textarea', { rows: 2, oninput: (e) => { F.intro = e.target.value; } }, F.intro || '')),
        h('h3', {}, 'Standard fields'),
        h('div', { style: { display: 'grid', gap: '6px' } }, meta.fields.map(({ k, l }) => {
          const c = C[k];
          return h('div', { class: 'row', style: { gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
            h('label', { class: 'row', style: { gap: '4px', minWidth: '90px' } }, h('input', { type: 'checkbox', checked: c.on, onchange: (e) => { c.on = e.target.checked; } }), 'Show'),
            h('label', { class: 'row', style: { gap: '4px', minWidth: '100px' } }, h('input', { type: 'checkbox', checked: c.req, onchange: (e) => { c.req = e.target.checked; } }), 'Required'),
            h('input', { value: c.label || '', placeholder: l, style: { flex: '1 1 220px' }, oninput: (e) => { c.label = e.target.value; } }),
            c.opts ? h('details', { style: { flex: '1 1 100%' } }, h('summary', { class: 'dim small' }, `Choices (${c.opts.length})`), h('textarea', { rows: Math.max(3, c.opts.length), style: { width: '100%' }, placeholder: 'One per line', oninput: (e) => { c.opts = toList(e.target.value); } }, lines(c.opts))) : null);
        })),
        h('h3', {}, 'Kind of event'),
        h('label', { class: 'row', style: { gap: '6px' } }, h('input', { type: 'checkbox', checked: F.kinds.on, onchange: (e) => { F.kinds.on = e.target.checked; } }), 'Ask the kind of event (sections can show for a kind)'),
        h('label', { class: 'f' }, h('span', {}, 'Question'), h('input', { value: F.kinds.label, oninput: (e) => { F.kinds.label = e.target.value; } })),
        h('label', { class: 'f' }, h('span', {}, 'Kinds (one per line)'), h('textarea', { rows: Math.max(4, F.kinds.list.length), oninput: (e) => { F.kinds.list = toList(e.target.value); } }, lines(F.kinds.list))),
        h('div', {}, h('div', { class: 'dim small', style: { marginBottom: '4px' } }, 'Do not ask it for these services:'), chipsOf(meta.services, F.kinds.skip, () => {})),
        h('h3', {}, 'Sections of questions'),
        h('p', { class: 'dim small', style: { margin: '0 0 4px' } }, 'They show in this order, after the event details, once someone picks a service.'),
        ...F.groups.map(groupCard),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, sm('+ Add a section', () => { const id = 'new-' + Date.now().toString(36); F.groups.push({ id, title: 'New section', sub: '', when: [], questions: [{ label: '', type: 'text', opts: [], ph: '', req: false, wide: false }] }); opener.add(id); paint(); })),
        h('div', { class: 'row', style: { marginTop: '16px', gap: '8px', flexWrap: 'wrap' } },
          bfSaved,
          h('a', { class: 'btn', href: (App.cfg.siteUrl || '') + '/book', target: '_blank', rel: 'noopener' }, 'Open the form ↗'),
          h('button', { class: 'danger sm', onclick: async () => { if (!(await UI.confirmBox('Put the booking form back to the standard one? Your changes to it are lost.', 'Yes'))) return; try { const r = await api('PUT', '/api/site/booking-form', { reset: true }); F = r.form; toast('Back to the standard form'); paint(); } catch (e) { oops(e); } } }, 'Back to the standard form')));
    }
    // saves by itself: typing and choices, and the buttons that add, move or remove sections and questions
    const bfSaved = UI.autosave(box, async () => { await api('PUT', '/api/site/booking-form', { form: F }); });
    box.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button[type=button]'); if (b && F) bfSaved.kick(); });
    api('GET', '/api/site/booking-form').then((r) => { F = r.form; meta = r; paint(); }).catch((e) => { box.textContent = e.message; });
    return box;
  }

  // the website's legal pages (/legal, /terms, /privacy): company information (ECTA s43), terms, privacy (POPIA)
  function legalCard() {
    const box = h('div', { class: 'card dim' }, 'Loading…');
    api('GET', '/api/site/legal').then((r) => {
      const f = { ...r.saved };
      const text = (k, label, ph, wide) => h('label', { class: 'f', style: wide ? { gridColumn: '1 / -1' } : null }, h('span', {}, label), h('input', { value: f[k] || '', placeholder: ph || '', oninput: (e) => { f[k] = e.target.value; } }));
      const area = (k, label, ph, rows, help) => h('label', { class: 'f', style: { gridColumn: '1 / -1' } }, h('span', {}, label), h('textarea', { rows, placeholder: ph || '', oninput: (e) => { f[k] = e.target.value; } }, f[k] || ''), help ? h('span', { class: 'dim small' }, help) : null);
      box.className = 'card';
      box.replaceChildren(h('h2', {}, 'Legal & company'),
        h('p', { class: 'dim', style: { marginTop: 0 } }, 'Shown on the website under Company information, Terms and Privacy (linked at the bottom of every page), as the law asks of a business that sells online (ECTA section 43, CPA, POPIA). The copyright line uses the registered name.'),
        h('div', { class: 'form' },
          text('company', 'Registered name', r.shown.company), text('tradingAs', 'Trading as', 'Regemark Films+Photography'), text('regNo', 'Registration number', '2026/123456/07'), text('vatNo', 'VAT number (if registered)'),
          text('directors', 'Directors', 'Full names', true), area('address', 'Physical address (for legal notices)', 'Street, suburb, city, code', 3),
          text('email', 'Email', r.shown.email), text('phone', 'Phone', r.shown.phone), text('infoOfficer', 'Information officer (POPIA)', 'Name and email', true),
          area('complaints', 'How complaints are handled', 'Empty: contact us first; then the Consumer Goods and Services Ombud or the National Consumer Commission.', 3),
          area('terms', 'Terms and conditions', 'Empty: the terms and conditions from the booking team\'s Billing details (the same as on quotes).', 6, 'Leave empty to keep one copy: the one under Quotes & invoices → Billing details.'),
          area('privacy', 'Privacy policy', 'Empty: the standard POPIA privacy policy with your details.', 6, r.shown.privacyStandard ? 'Now showing the standard policy. Type your own here to replace it.' : ''),
          text('copyrightAgent', 'Agent for copyright notices (optional)', 'Name, address and email of the person who receives take-down notices; your DMCA registration number if you have one', true),
          area('copyright', 'Copyright & take-down page', 'Empty: the standard page (how to send a take-down notice) with your details.', 5, r.shown.copyrightStandard ? 'Now showing the standard page at /copyright.' : '')),
        h('div', { class: 'row', style: { marginTop: '14px' } }, UI.autosave(box, async () => { await api('PUT', '/api/site/legal', f); App.cfg = await api('GET', '/api/config'); }),
          h('a', { class: 'btn', href: (App.cfg.siteUrl || '') + '/legal', target: '_blank', rel: 'noopener' }, 'View ↗')));
    }).catch((e) => { box.textContent = e.message; });
    return box;
  }

  // the Trust centre (1.54.0): the dates of the last weekly security and legal checks, shown on regemarkfp.com/trust
  function trustCard() {
    const box = h('div', { class: 'card dim' }, 'Loading…');
    api('GET', '/api/site/trust').then((t) => {
      const f = { securityCheck: t.securityCheck || '', legalCheck: t.legalCheck || '', securityNote: t.securityNote || '', legalNote: t.legalNote || '' };
      const today = new Date().toISOString().slice(0, 10);
      const date = (k, label) => h('label', { class: 'f' }, h('span', {}, label), h('div', { class: 'row' }, h('input', { type: 'date', value: f[k], max: today, oninput: (e) => { f[k] = e.target.value; } }), h('button', { type: 'button', class: 'sm', onclick: (e) => { f[k] = today; e.target.previousSibling.value = today; e.target.previousSibling.dispatchEvent(new Event('input', { bubbles: true })); } }, 'Today')));
      const note = (k, label) => h('label', { class: 'f', style: { gridColumn: '1 / -1' } }, h('span', {}, label), h('input', { value: f[k], maxlength: 300, placeholder: 'Empty: the standard sentence', oninput: (e) => { f[k] = e.target.value; } }));
      box.className = 'card';
      box.replaceChildren(h('h2', {}, 'Trust centre'),
        h('p', { class: 'dim', style: { marginTop: 0 } }, 'A status board on the website (/trust, linked at the bottom of every page): encryption, sign-in protection, payments, privacy, children, filming releases, the weekly checks. Most lamps light up by themselves; set the dates of the last weekly checks here (from the check reports). Older than 14 days shows "CHECK".'),
        h('div', { class: 'form' }, date('securityCheck', 'Last security check'), date('legalCheck', 'Last legal & accessibility check'), note('securityNote', 'Security check: a line for visitors (optional)'), note('legalNote', 'Legal check: a line for visitors (optional)')),
        h('div', { class: 'row', style: { marginTop: '14px' } }, UI.autosave(box, async () => { await api('PUT', '/api/site/trust', f); }), h('a', { class: 'btn', href: (App.cfg.siteUrl || '') + '/trust', target: '_blank', rel: 'noopener' }, 'View ↗')));
    }).catch((e) => { box.textContent = e.message; });
    return box;
  }

  function websiteTab() {
    const box = h('div', { class: 'card dim' }, 'Loading…');
    api('GET', '/api/site/landing').then((l) => {
      const f = { ...l, services: (l.services || []).map((x) => ({ ...x })), slides: (l.slides || []).map((x) => ({ image: x })) };
      // the opening band's video (1.30.0): uploaded to the website, or the address of one
      const vidNote = h('span', { class: 'dim small' });
      const vidIn = h('input', { value: f.video || '', placeholder: 'https://…/loop.mp4  (or upload one)', oninput: (e) => { f.video = e.target.value.trim(); vidIn.dispatchEvent(new Event('change', { bubbles: true })); } });
      const vidFile = h('input', { type: 'file', accept: 'video/mp4,video/webm', class: 'hide', onchange: async () => {
        const file = vidFile.files[0]; vidFile.value = ''; if (!file) return;
        if (file.size > 95 * 1024 * 1024) { oops(new Error('The video can be up to 95 MB (a short loop of 10–30 seconds is best)')); return; }
        vidNote.textContent = 'Uploading ' + Math.round(file.size / 1048576) + ' MB …';
        try { const r = await api('POST', '/api/site/hero-video', file, { 'content-type': file.type || 'video/mp4' }); f.video = r.url; vidIn.value = r.url; vidIn.dispatchEvent(new Event('change', { bubbles: true })); vidNote.textContent = 'Uploaded.'; toast('Video saved'); }
        catch (e) { vidNote.textContent = ''; oops(e); }
      } });
      const text = (k, label, ph) => h('label', { class: 'f' }, h('span', {}, label), h('input', { value: f[k] || '', placeholder: ph || '', oninput: (e) => { f[k] = e.target.value; } }));
      box.className = 'card';
      box.replaceChildren(h('h2', {}, 'Home page'),
        h('p', { class: 'dim', style: { marginTop: 0 } }, 'What everyone sees first on the website: about us, the Browse content and Book services buttons, and "Sign in as production team".'),
        h('div', { class: 'form' },
          h('label', { class: 'f', style: { gridColumn: '1 / -1' } }, h('span', {}, 'Heading'), h('input', { value: f.title || '', oninput: (e) => { f.title = e.target.value; } })),
          h('label', { class: 'f', style: { gridColumn: '1 / -1' } }, h('span', {}, 'About us'), h('textarea', { rows: 5, oninput: (e) => { f.about = e.target.value; } }, f.about || '')),
          h('div', { class: 'f' }, h('span', { class: 'flabel' }, 'Background picture'), fieldInput({ k: 'image', t: 'image' }, f.image, (v) => { f.image = v; })),
          h('div', { class: 'f', style: { gridColumn: '1 / -1' } }, h('span', { class: 'flabel' }, 'More pictures (a slideshow after the background picture)'),
            fieldInput({ k: 'slides', t: 'list', fields: [{ k: 'image', l: 'Picture', t: 'image' }] }, f.slides, (v) => { f.slides = v; }),
            h('span', { class: 'dim small' }, 'They fade from one to the next with a slow zoom. Wide pictures (16:9 or wider) look best.')),
          h('label', { class: 'f' }, h('span', {}, 'Seconds per picture'), h('input', { type: 'number', min: 3, max: 20, value: f.slideSeconds || 6, oninput: (e) => { f.slideSeconds = Number(e.target.value) || 6; } })),
          h('div', { class: 'f', style: { gridColumn: '1 / -1' } }, h('span', { class: 'flabel' }, 'Background video (instead of the pictures)'),
            h('div', { class: 'row' }, vidIn, vidFile, h('button', { type: 'button', class: 'sm', onclick: () => vidFile.click() }, 'Upload'), h('button', { type: 'button', class: 'sm ghost', onclick: () => { f.video = ''; vidIn.value = ''; vidIn.dispatchEvent(new Event('change', { bubbles: true })); } }, 'Clear')),
            h('span', { class: 'dim small' }, 'A short muted loop (MP4 H.264 or WebM, up to 95 MB; 10–30 s, 1080p, about 5 Mbit/s keeps it quick). It plays without sound behind the text; the first picture shows while it loads and on phones that save data.'), vidNote),
          text('email', 'Contact email', 'info@…'), text('phone', 'Contact phone'),
          h('label', { class: 'f', style: { gridColumn: '1 / -1' } }, h('span', {}, 'Google review link (or Place ID)'), h('input', { value: f.googleReview || '', placeholder: 'https://g.page/r/…/review  or  ChIJ…', oninput: (e) => { f.googleReview = e.target.value; } }),
            h('span', { class: 'dim small' }, 'Google Business Profile → Ask for reviews → copy the link. After rating a booking, clients get a button to post it on Google too, and the home page links to your reviews.')),
          h('label', { class: 'f' }, h('span', {}, 'Client reviews on the home page'), h('select', { onchange: (e) => { f.showReviews = e.target.value === 'yes'; } }, h('option', { value: 'yes', selected: f.showReviews !== false }, 'Show the ones clients allowed'), h('option', { value: 'no', selected: f.showReviews === false }, 'Hide them'))),
          h('label', { class: 'f' }, h('span', {}, 'Booking requests go to'), h('select', { onchange: (e) => { f.bookingTeam = e.target.value; } }, l.teams.map((t) => h('option', { value: t.id, selected: t.id === f.bookingTeam }, t.name))))),
        h('h3', { style: { marginTop: '16px' } }, 'Services'),
        fieldInput({ k: 'services', t: 'list', fields: [{ k: 'title', l: 'Service', t: 'text' }, { k: 'text', l: 'Short description', t: 'text' }, { k: 'image', l: 'Photo', t: 'image' }, { k: 'image2', l: 'Second photo (optional)', t: 'image' }] }, f.services, (v) => { f.services = v; }),
        h('p', { class: 'dim small' }, 'One photo fills the top of the card; with two they share it, split by a 20° slant.'),
        h('div', { class: 'row', style: { marginTop: '14px' } }, UI.autosave(box, async () => { await api('PUT', '/api/site/landing', f); }),
          h('a', { class: 'btn', href: (App.cfg.siteUrl || '') + '/', target: '_blank', rel: 'noopener' }, 'View the home page ↗')));
    }).catch((e) => { box.textContent = e.message; });
    return box;
  }

  // ---- the inbox (on the website); the number of unread ones in the menu
  App.pages.notifications = () => {
    const box = h('div', { class: 'card' });
    if (window.RFPNotifyUI) window.RFPNotifyUI.inbox(box);
    return { el: h('div', {}, pageHead('Notifications', h('button', { class: 'sm', onclick: () => { App.settingsTab = 'notifications'; location.hash = '#/settings'; } }, 'Choose what you get')), box) };
  };
  window.rfpUnread = (n) => {
    App.unread = n;
    const a = document.querySelector('.nav a[href="#/notifications"]');
    if (a) a.textContent = 'Notifications' + (n ? ` (${n})` : '');
    const bell = document.querySelector('.appbar a[href="#/notifications"]');      // the Android app's bell
    if (bell) { const b = bell.querySelector('.badge'); if (b) b.remove(); if (n) bell.append(h('span', { class: 'badge' }, n > 99 ? '99+' : String(n))); }
  };
  setInterval(() => { if (App.cfg && App.cfg.mode === 'cloud' && App.me && !document.hidden && window.RFPNotifyUI) window.RFPNotifyUI.unread().then(window.rfpUnread); }, 60000);
  setTimeout(() => { if (App.cfg && App.cfg.mode === 'cloud' && App.me && window.RFPNotifyUI) window.RFPNotifyUI.unread().then(window.rfpUnread); }, 3000);

  App.pages.settings = () => {
    const local = App.cfg.mode === 'local';
    const tabs = (App.cfg.bridge ? [] : [['team', 'Production team']]).concat([['members', 'Members'], ['account', 'My account'], ['notifications', 'Notifications']]);   // team settings are made on the website
    if ((local || App.machine.remote) && App.machine.admin) tabs.push(['connections', 'Connections'], ['machine', local ? 'This machine' : 'Production PC']);
    if (!App.cfg.bridge && App.teams.some((t) => t.role === 'Admin')) tabs.push(['keys', 'Machine keys']);   // keys are made on the website
    if (!local && App.machine.siteAdmin) tabs.push(['website', 'Website']);
    if (!local) tabs.push(['server', 'Server']);
    if (App.settingsTab) { tab = App.settingsTab; App.settingsTab = null; }
    if (!App.cfg.bridge) tabs.push(['file', 'Save file']);
    if (App.cfg.bridge) tabs.sort((a, b) => ['connections', 'machine', 'members', 'account'].indexOf(a[0]) - ['connections', 'machine', 'members', 'account'].indexOf(b[0]));   // the PC: CasparCG and devices first
    if (!tabs.some(([k]) => k === tab)) tab = tabs.some(([k]) => k === 'connections') && App.cfg.bridge ? 'connections' : tabs[0][0];
    // notifications are chosen on the website (on a production PC: a link there)
    const notificationsTab = () => {
      const box = h('div', { class: 'card' });
      if (local) { const site = String(App.cfg.cloudUrl || '').replace(/\/+$/, ''); box.append(h('h2', {}, 'Notifications'), h('p', { class: 'dim' }, 'Notifications on this PC come from the website: choose them there. People who sign in on this PC get theirs as Windows notifications while RFP Manager runs.'), site ? h('a', { class: 'btn primary', href: site + '/app/#/settings', target: '_blank', rel: 'noopener', onclick: () => { App.settingsTab = 'notifications'; } }, 'Open the website') : null); return box; }
      box.append(h('h2', {}, 'Notifications'));
      const inner = h('div', {}); box.append(inner);
      if (window.RFPNotifyUI) window.RFPNotifyUI.settings(inner);
      return box;
    };
    const body = { notifications: notificationsTab, team: teamTab, members: membersTab, account: () => [accountTab(), verseCard()], connections: App.connectionsTab, machine: machineTab, keys: keysTab, file: fileTab, server: App.serverTab, website: () => [websiteTab(), legalCard(), trustCard(), bookingFormCard(), softwareCard(), siteBiblesCard()] }[tab]();
    return { el: h('div', {}, pageHead('Settings'), h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; route(); } }, l))), body) };
  };
})();
