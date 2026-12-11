/* Live streaming: a production's stream (what to type into OBS / vMix, live or not, recordings), a channel's look and
 * page, and the website's "Server" settings tab that makes the one-line command to set up a streaming server. */
'use strict';
(() => {
  const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Copied')).catch(() => toast('Select it and copy by hand', 'error'));
  const field = (label, value, secret) => {
    const shown = h('code', { style: { wordBreak: 'break-all', flex: 1 } }, secret ? '•'.repeat(Math.min(28, value.length)) : value);
    let open = !secret;
    return h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--line)' } },
      h('span', { class: 'dim small', style: { width: '120px', flex: 'none' } }, label), shown,
      secret ? h('button', { class: 'sm ghost', onclick: (e) => { open = !open; shown.textContent = open ? value : '•'.repeat(Math.min(28, value.length)); e.target.textContent = open ? 'Hide' : 'Show'; } }, 'Show') : null,
      h('button', { class: 'sm', onclick: () => copy(value) }, 'Copy'));
  };
  const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`; };

  App.panels = App.panels || {};
  const liveTag = (on) => h('span', { class: 'pill', style: on ? { background: '#ff3b3b', color: '#fff' } : {} }, on ? 'LIVE' : 'Offline');

  // ---- a production's live stream: what to type into OBS / vMix, live or not, its videos
  function streamCard(doc) {
    const box = h('div', { class: 'card' }, h('div', { class: 'dim' }, 'Loading…'));
    let timer = null;
    const paint = async () => {
      if (!box.isConnected && timer) { clearInterval(timer); return; }
      const cur = App.docs.get(doc.id) || doc;
      if (!cur.data.streamChannel || !cur.data.streamSlug) { box.replaceChildren(h('h2', {}, 'Live stream'), h('p', { class: 'dim', style: { margin: 0 } }, 'Pick a channel under "Live stream on channel" below and save: this production gets its own stream key and watch page.')); return; }
      let r;
      try { r = await api('GET', '/api/streams?team=' + App.team); } catch (e) { box.replaceChildren(h('p', { class: 'dim' }, e.message)); return; }
      const s = r.list.find((x) => x.id === doc.id) || {};
      const watch = (r.base || location.origin) + '/watch/' + cur.data.streamSlug;
      const ch = App.docs.get(cur.data.streamChannel);
      const ing = s.ingest;
      box.replaceChildren(
        h('div', { class: 'spread' },
          h('div', {}, h('h2', { style: { margin: 0 } }, 'Live stream ', liveTag(s.live)),
            h('div', { class: 'dim small' }, [ch ? 'On ' + ch.data.name : '', s.live ? `live for ${ago(s.since)} · ${s.viewers} watching${s.kbps ? ` · ${(s.kbps / 1000).toFixed(1)} Mb/s in` : ''}${s.tracks && s.tracks.length ? ' · ' + s.tracks.join(', ') : ''}` : r.enabled ? 'nothing coming in right now' : '', s.videos ? `${s.videos} recording${s.videos === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · '))),
          h('div', { class: 'row' }, App.canEdit('production') && App.mcrPanel && r.enabled ? h('button', { class: 'sm', onclick: () => App.mcrPanel(s) }, 'Master control') : null,
            h('a', { class: 'btn sm', href: '/scopes?slug=' + encodeURIComponent(cur.data.streamSlug), target: '_blank', rel: 'noopener', title: 'Waveform, vectorscope, phase and loudness of what arrives: is it ready to go live?' }, 'Scopes ↗'),
            h('button', { class: 'sm', onclick: () => copy(watch) }, 'Copy watch link'), h('a', { class: 'btn sm primary', href: watch, target: '_blank', rel: 'noopener' }, 'Watch ↗'))),
        s.mcr && App.mcrStatus ? h('div', { class: 'mcr-pill ' + App.mcrStatus(s.mcr, Date.now()).cls, style: { marginTop: '8px' } }, App.mcrStatus(s.mcr, Date.now()).text) : null,
        restreamList(s),
        !r.enabled ? h('p', { class: 'dim', style: { marginBottom: 0 } }, 'This website has no streaming server yet. ', App.machine && App.machine.siteAdmin ? h('a', { href: '#/settings', onclick: () => { App.settingsTab = 'server'; } }, 'Set one up (Settings → Server)') : 'Ask whoever runs this website to set one up.', ' The stream key is kept and works as soon as the server is there.')
          : r.health && r.health.lastError ? h('p', { class: 'pill warn' }, 'The streaming server is not answering: ' + r.health.lastError) : null,
        ing ? [
          h('h3', { style: { marginTop: '16px' } }, 'OBS, vMix, Wirecast … over RTMP'),
          field('Server', ing.rtmpServer), field('Stream key', ing.rtmpKey, true),
          h('h3', { style: { marginTop: '16px' } }, 'SRT (vMix, OBS, encoders, Larix on a phone)'),
          field('Host', ing.srtHost), field('Port', String(ing.srtPort)), field('Stream ID', ing.srtStreamId, true), field('Full SRT URL', ing.srtUrl, true),
          h('p', { class: 'dim small' }, 'vMix: Settings → Outputs/NDI/SRT (or Streaming → SRT), type Caller, then the host, port and stream ID above. OBS: Settings → Stream → Custom, paste the full SRT URL as the server and leave the key empty. SRT copes better with poor internet than RTMP. Video H.264, audio AAC; 2–6 Mb/s, keyframe every 2 seconds.'),
          h('div', { class: 'card', style: { background: 'var(--panel2)', margin: '12px 0' } },
            h('div', { class: 'spread' }, h('h3', { style: { margin: 0 } }, (cur.data.streamAudio || []).length ? `Audio tracks (${cur.data.streamAudio.length})` : 'Audio tracks'),
              App.canEdit('production') ? h('button', { class: 'sm', onclick: () => App.streamSetup(doc.id, () => paint(), 'Audio tracks') }, (cur.data.streamAudio || []).length ? 'Change' : '+ Set up audio tracks') : null),
            !(cur.data.streamAudio || []).length ? h('p', { class: 'dim small', style: { margin: '6px 0 0' } }, 'One normal sound now. Add tracks to send several languages or mixes (one per stereo pair); viewers pick one under the video.') : [
            h('p', { class: 'small', style: { margin: '0 0 6px' } }, cur.data.streamAudio.map((r, i) => `${r.channels || ''} ${r.name || 'Track ' + (i + 1)}${r.audience && r.audience !== 'Everyone' ? ' (' + r.audience.toLowerCase() + ')' : ''}`).join('  ·  ')),
            h('div', { class: 'dim small', style: { margin: 0, whiteSpace: 'normal', lineHeight: 1.5 } }, 'Send them over SRT (RTMP carries one track only). OBS: Settings → Output → Output Mode Advanced → Recording → Type "Custom Output (FFmpeg)" → "Output to URL", paste the Full SRT URL above, Container format mpegts, video H.264, audio AAC, and tick audio tracks 1–', String(Math.min(6, cur.data.streamAudio.length)), ' (track 1 = 1+2, track 2 = 3+4 …). Then press Start Recording. vMix and hardware encoders: send an 8-channel (or multi-track) SRT stream; the pairs are split on the server. Viewers pick the track under the video, about 10 seconds after you start.')]),
          cur.data.streamClosed ? h('p', { class: 'pill warn', style: { marginTop: '12px' } }, 'This stream was ended and its key is closed: nothing can stream on it until you open it again.') : null,
          App.canEdit('production') ? h('div', { class: 'row', style: { gap: '8px', margin: '8px 0' } },
            cur.data.streamClosed ? h('button', { class: 'sm primary', onclick: async () => { if (await reopenStream(doc.id)) paint(); } }, 'Open the stream key again')
              : h('button', { class: 'sm danger', onclick: async () => { if (await endStream(doc.id, cur.data.streamTitle || cur.data.name)) paint(); } }, s.live ? 'End stream now' : 'Close the stream key')) : null,
          App.canEdit('production') ? h('button', { class: 'sm danger', onclick: async () => {
            if (!(await confirmBox('Make a new stream key? Anything still using the old key stops streaming until you paste the new one.'))) return;
            try { await api('POST', `/api/productions/${encodeURIComponent(doc.id)}/newkey?team=${App.team}`); toast('New stream key made'); paint(); } catch (e) { oops(e); }
          } }, 'New stream key') : null] : r.enabled ? h('p', { class: 'dim small' }, 'Producers and Admins see the stream key here.') : null,
        matchStreams(cur, r, paint));
    };
    paint();
    timer = setInterval(paint, 5000);
    box.repaint = paint;
    return box;
  }
  // restreams: where a copy of the stream goes (YouTube, Facebook …) and how it is doing
  const RS = { live: 'sending', retrying: 'trying again', starting: 'starting', waiting: 'starts when live', off: 'off', preparing: 'adding the graphics' };
  function restreamList(s) {
    if (!(s.restream || []).length) return null;
    return h('div', { style: { margin: '10px 0 0' } }, h('div', { class: 'dim small' }, 'Restreaming to'),
      h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap', marginTop: '4px' } }, s.restream.map((x) => h('span', { class: 'pill', title: (x.error ? x.error + ' · ' : '') + x.server,
        style: x.state === 'live' ? { background: '#1f6f3a', color: '#fff' } : x.state === 'retrying' ? { background: '#7a2020', color: '#fff' } : {} }, `${x.name}${x.with && !/^Clean/.test(x.with) ? ' (' + x.with.toLowerCase() + ')' : ''}: ${RS[x.state] || x.state}`))));
  }
  // one stream per match: each match's own key and watch page (several venues at once)
  const keysOpen = new Set();
  function matchStreams(cur, r, repaint) {
    const list = r.list.filter((x) => x.parent === cur.id);
    if (!cur.data.streamPerMatch && !list.length) return null;
    const can = App.canEdit('production');
    return h('div', { style: { marginTop: '18px' } },
      h('h3', {}, `Match streams (${list.length})`),
      !list.length ? h('p', { class: 'dim small' }, 'Add matches to this production (and save): each gets its own stream key and watch page here.') :
        list.map((m) => {
          const watch = (r.base || location.origin) + '/watch/' + m.slug, ing = m.ingest;
          const open = h('div', { style: { display: keysOpen.has(m.id) ? '' : 'none' } },
            ing ? [field('RTMP server', ing.rtmpServer), field('RTMP stream key', ing.rtmpKey, true), field('SRT URL', ing.srtUrl, true), field('SRT stream ID', ing.srtStreamId, true)] : null);
          return h('div', { class: 'card', style: { background: 'var(--panel2)', margin: '8px 0', padding: '10px 12px' } },
            h('div', { class: 'spread' },
              h('div', {}, h('b', {}, m.title), ' ', liveTag(m.live), m.closed ? h('span', { class: 'pill warn', style: { marginLeft: '6px' } }, 'key closed') : null,
                h('div', { class: 'dim small' }, m.live ? `live for ${ago(m.since)} · ${m.viewers} watching${m.source ? ' · ' + m.source : ''}` : '/watch/' + m.slug)),
              h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
                ing ? h('button', { class: 'sm ghost', onclick: (e) => { const o = open.style.display === 'none'; open.style.display = o ? '' : 'none'; if (o) keysOpen.add(m.id); else keysOpen.delete(m.id); e.target.textContent = o ? 'Hide keys' : 'Stream keys'; } }, keysOpen.has(m.id) ? 'Hide keys' : 'Stream keys') : null,
                can && App.mcrPanel ? h('button', { class: 'sm', onclick: () => App.mcrPanel(m) }, 'Master control') : null,
                h('button', { class: 'sm', onclick: () => copy(watch) }, 'Copy link'),
                h('a', { class: 'btn sm', href: watch, target: '_blank', rel: 'noopener' }, 'Watch ↗'),
                can ? (m.closed ? h('button', { class: 'sm', onclick: async () => { if (await reopenStream(m.id)) repaint(); } }, 'Open key') : h('button', { class: 'sm danger', onclick: async () => { if (await endStream(m.id, m.title)) repaint(); } }, m.live ? 'End' : 'Close key')) : null,
                can ? h('button', { class: 'sm ghost danger', onclick: async () => { if (!(await confirmBox('Make a new stream key for this match? Whatever uses the old one stops.', 'New key'))) return; try { await api('POST', `/api/productions/${encodeURIComponent(m.id)}/newkey?team=${App.team}`); toast('New key made'); repaint(); } catch (e) { oops(e); } } }, 'New key') : null)),
            m.mcr && App.mcrStatus ? h('div', { class: 'mcr-pill ' + App.mcrStatus(m.mcr, Date.now()).cls, style: { marginTop: '6px' } }, App.mcrStatus(m.mcr, Date.now()).text) : null,
            restreamList(m), open);
        }));
  }
  // ---- the matches in a production's stream: each one becomes its own video (a segment of the recording)
  const fxWhen = (f) => `${f.data.startDate || ''} ${f.data.startTime || ''}`.trim();
  async function changeMatches(prodId, body) {
    await api('POST', `/api/productions/${encodeURIComponent(prodId)}/matches?team=${App.team}`, body);
  }
  // pick matches to add to a stream: same day first, search, tick several
  function addMatchesBox(doc, onDone) {
    const cur = App.docs.get(doc.id) || doc, day = cur.data.date || '';
    const have = new Set((cur.data.fixtures || []).map((r) => r.fixture));
    const picked = new Set();
    let q = '', sameDay = !!day;
    const list = h('div', { style: { maxHeight: '52vh', overflow: 'auto', marginTop: '8px' } });
    const paint = () => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const rows = App.list('fixture').filter((f) => !have.has(f.id) && f.data.status !== 'Cancelled')
        .filter((f) => !sameDay || f.data.startDate === day)
        .filter((f) => { const t = `${App.fixtureName(f.data)} ${App.title('venue', f.data.venue) || ''} ${App.title('competition', f.data.competition) || ''}`.toLowerCase(); return words.every((w) => t.includes(w)); })
        .sort((x, y) => (fxWhen(x) < fxWhen(y) ? -1 : fxWhen(x) > fxWhen(y) ? 1 : 0)).slice(0, 200);
      list.replaceChildren(...(rows.length ? rows.map((f) => h('label', { class: 'row', style: { gap: '10px', padding: '8px 4px', borderTop: '1px solid var(--line)', cursor: 'pointer', alignItems: 'center' } },
        h('input', { type: 'checkbox', checked: picked.has(f.id), onchange: (e) => { if (e.target.checked) picked.add(f.id); else picked.delete(f.id); } }),
        h('span', { class: 'dim small nowrap', style: { width: '120px' } }, fxWhen(f) || 'no date'),
        h('span', { style: { flex: 1 } }, h('b', {}, App.fixtureName(f.data)), h('div', { class: 'dim small' }, [App.title('competition', f.data.competition), App.title('venue', f.data.venue)].filter(Boolean).join(' · ')))))
        : [h('p', { class: 'dim' }, sameDay ? `No other matches on ${day}. Untick "Only ${day}" to see every match.` : 'No matches found.')]));
    };
    const body = h('div', {},
      h('p', { class: 'dim', style: { marginTop: 0 } }, 'Tick the matches that are played on this stream. Each one becomes its own video, cut from the recording when it starts and ends.'),
      h('div', { class: 'row', style: { gap: '10px', alignItems: 'center', flexWrap: 'wrap' } },
        h('input', { type: 'search', placeholder: 'Search matches, teams, venues', style: { flex: 1, minWidth: '200px' }, oninput: (e) => { q = e.target.value; paint(); } }),
        day ? h('label', { class: 'row', style: { gap: '6px', alignItems: 'center' } }, h('input', { type: 'checkbox', checked: sameDay, onchange: (e) => { sameDay = e.target.checked; paint(); } }), `Only ${day}`) : null),
      list);
    paint();
    UI.modal({ title: 'Add matches to this stream', wide: true, body, actions: [{ label: 'Cancel' }, { label: 'Add matches', primary: true, onClick: async () => {
      if (!picked.size) { toast('Tick at least one match', 'error'); return false; }
      try { await changeMatches(doc.id, { add: [...picked] }); toast(picked.size === 1 ? 'Match added' : picked.size + ' matches added'); if (onDone) onDone(); } catch (e) { oops(e); return false; }
    } }] });
  }
  // from a match: put it on one of the productions that stream
  App.addToStreamButton = (fixtureId) => {
    if (!App.canEdit('production') || App.cfg.bridge) return null;
    const streams = () => App.list('production').filter((p) => p.data.streamSlug && p.data.streamChannel && !(p.data.fixtures || []).some((r) => r.fixture === fixtureId));
    if (!streams().length) return null;
    return h('button', { title: 'Add this match to a live stream: it gets its own video cut from that stream', onclick: () => {
      const f = App.get(fixtureId) || {}, day = f.startDate || '';
      const list = streams().sort((a, b) => ((b.data.date === day) - (a.data.date === day)) || String(b.data.date || '').localeCompare(String(a.data.date || '')));
      let target = list[0].id;
      UI.modal({ title: 'Add to a live stream', body: h('div', {},
        h('label', { class: 'f' }, h('span', {}, 'Live stream'), h('select', { onchange: (e) => { target = e.target.value; } }, list.map((p) => h('option', { value: p.id }, `${p.data.date || ''} ${p.data.streamTitle || p.data.name}${p.data.date === day ? '  (same day)' : ''}`)))),
        h('p', { class: 'dim small' }, 'The match gets its own video, cut from the stream when it starts and ends (from the scorer, or set by hand on the production).')),
        actions: [{ label: 'Cancel' }, { label: 'Add', primary: true, onClick: async () => { try { await changeMatches(target, { add: [fixtureId] }); toast('Added to the stream'); } catch (e) { oops(e); return false; } } }] });
    } }, 'Add to live stream');
  };
  function matchesCard(doc) {
    const box = h('div', { class: 'card' });
    const tm = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
    const local = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
    const paint = async () => {
      const cur = App.docs.get(doc.id) || doc;
      if (!cur.data.streamSlug) { box.replaceChildren(); box.style.display = 'none'; return; }
      box.style.display = '';
      let r = { clips: [] };
      const cloud = App.cfg.mode === 'cloud';
      if (cloud) { try { r = await api('GET', `/api/productions/${encodeURIComponent(doc.id)}/clips?team=${App.team}`); } catch (e) { /* show the matches anyway */ } }
      const byFx = new Map(r.clips.map((c) => [c.fixture, c]));
      const fx = (cur.data.fixtures || []).map((x) => App.docs.get(x.fixture)).filter(Boolean)
        .map((f) => [f, byFx.get(f.id) ? '0' + byFx.get(f.id).start : '1' + fxWhen(f)]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).map((x) => x[0]);   // marked first (by start), then by kick-off
      const send = async (fixture, body) => { try { await api('POST', `/api/productions/${encodeURIComponent(doc.id)}/clips?team=${App.team}`, { fixture, ...body }); paint(); } catch (e) { oops(e); } };
      const can = App.canEdit('production');
      const edit = can && cloud;
      const watchBase = location.origin + '/watch/' + cur.data.streamSlug;
      const running = fx.find((f) => { const c = byFx.get(f.id); return c && c.start && !c.end; });
      const next = fx.find((f) => !byFx.get(f.id));
      box.replaceChildren(
        h('div', { class: 'spread' }, h('h2', {}, `Matches in this stream (${fx.length})`),
          can ? h('button', { class: 'sm primary', onclick: () => addMatchesBox(doc, paint) }, '+ Add matches') : null),
        h('p', { class: 'dim', style: { marginTop: 0 } }, 'Several matches on one stream? Each becomes its own video, cut from the recording. A match is marked when its scorer starts it (Live) and ends it (Completed), with 30 seconds either side, or press Starts now / Ends now here. Starting a match ends the one still running.'),
        edit && (running || next) ? h('div', { class: 'row', style: { gap: '10px', alignItems: 'center', flexWrap: 'wrap', margin: '0 0 10px' } },
          running ? h('span', {}, h('span', { class: 'pill live' }, 'NOW'), ' ', h('b', {}, App.fixtureName(running.data))) : h('span', { class: 'dim' }, 'No match running'),
          next ? h('button', { class: 'sm primary', onclick: () => send(next.id, { start: 'now', end: '', endOthers: true }) }, (running ? 'Next match: ' : 'Start: ') + App.fixtureName(next.data) + ' ▸')
            : running ? h('button', { class: 'sm', onclick: () => send(running.id, { end: 'now' }) }, 'End ' + App.fixtureName(running.data)) : null) : null,
        !fx.length ? h('p', { class: 'dim' }, 'No matches in this stream yet. ', can ? 'Press "+ Add matches" to choose them.' : '') :
        h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Match'), cloud ? [h('th', {}, 'Starts'), h('th', {}, 'Ends'), h('th', {}, 'Video')] : null, can ? h('th', {}, '') : null),
          fx.map((f) => {
            const c = byFx.get(f.id), v = c && c.video;
            const timeBox = (k) => h('input', { type: 'datetime-local', step: 1, value: local(c && c[k]), style: { width: '190px' }, onchange: (e) => send(f.id, { [k]: e.target.value ? new Date(e.target.value).toISOString() : '' }) });
            const remove = async () => {
              if (!(await confirmBox(`Take "${App.fixtureName(f.data)}" out of this stream?${c ? ' Its video goes (the recording stays).' : ''}`))) return;
              try { await changeMatches(doc.id, { remove: [f.id] }); toast('Match taken out'); paint(); } catch (e) { oops(e); }
            };
            return h('tr', {}, h('td', {}, App.title('fixture', f.id), h('div', { class: 'dim small' }, fxWhen(f)), c && c.auto === false ? h('span', { class: 'pill', style: { marginTop: '4px' } }, 'set by hand') : null),
              cloud ? [h('td', {}, edit && c ? timeBox('start') : tm(c && c.start)), h('td', {}, edit && c && c.end ? timeBox('end') : c && c.start && !c.end ? h('span', { class: 'dim' }, 'running') : tm(c && c.end)),
                h('td', {}, v && v.duration ? h('a', { href: watchBase + '?m=' + encodeURIComponent(f.id), target: '_blank', rel: 'noopener' }, (v.live ? 'so far ' : '') + Math.round(v.duration / 60) + ' min ↗') : h('span', { class: 'dim' }, c ? 'not in a recording yet' : '—'))] : null,
              can ? h('td', { class: 'nowrap' },
                edit ? (!c || c.end ? h('button', { class: 'sm', onclick: () => send(f.id, { start: 'now', end: '', endOthers: true }) }, c ? 'Restart now' : 'Starts now') : h('button', { class: 'sm primary', onclick: () => send(f.id, { end: 'now' }) }, 'Ends now')) : null,
                edit && c ? h('button', { class: 'sm ghost', onclick: async () => { if (await confirmBox('Remove the marks of this match? Its video goes (the recording stays).')) send(f.id, { clear: true }); } }, 'Clear') : null,
                h('button', { class: 'sm ghost danger', title: 'Take this match out of the stream', onclick: remove }, '✕')) : null);
          }))));
    };
    paint();
    box.repaint = paint;
    return box;
  }
  const prodPanel = App.panels.production;
  App.panels.production = (doc, form) => {
    const base = prodPanel(doc, form);
    const stream = App.docs.has(doc.id) && (App.can('edit') || App.role === 'Guest') && !App.cfg.bridge ? streamCard(doc) : null;
    const matches = stream ? matchesCard(doc) : null;
    const recs = stream && App.role !== 'Guest' && App.recordingsCard && App.cfg.mode === 'cloud' ? App.recordingsCard(doc) : null;
    const box = h('div', {}, stream, matches, recs, base);
    box.repaint = () => { if (base && base.repaint) base.repaint(); if (stream) stream.repaint(); if (matches) matches.repaint(); if (recs) recs.repaint(); };
    return box;
  };

  // ---- a channel: how it looks, its page, and the productions streaming on it
  App.panels.channel = (doc) => {
    const box = h('div', { class: 'card' });
    const paint = async () => {
      const d = (App.docs.get(doc.id) || doc).data;
      let r = { list: [], base: '' };
      try { r = await api('GET', '/api/streams?team=' + App.team); } catch (e) { /* no streams */ }
      const club = d.owner === 'Club' ? App.docs.get(d.club) : d.owner === 'Team' && App.docs.get(d.squad) ? App.docs.get(App.docs.get(d.squad).data.club) : null;
      const logo = d.logo || (club && club.data.image) || App.org().image || '';
      const color = d.color || (club && club.data.primaryColor) || App.org().accentColor || '#00ff82';
      const prods = App.list('production').filter((p) => p.data.streamChannel === doc.id).sort((a, b) => String(b.data.date || '').localeCompare(String(a.data.date || '')));
      const page = (r.base || location.origin) + '/c/' + (d.slug || '');
      box.replaceChildren(
        h('div', { style: { borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--line)', marginBottom: '12px' } },
          h('div', { style: { height: '110px', background: d.banner && App.img(d.banner) ? `center / cover url(${App.img(d.banner)})` : `linear-gradient(120deg, ${color}, #151515)` } }),
          h('div', { class: 'row', style: { gap: '12px', padding: '10px 14px', alignItems: 'center' } },
            logo && App.img(logo) ? h('img', { src: App.img(logo), alt: '', style: { width: '56px', height: '56px', objectFit: 'contain', borderRadius: '50%', background: '#111', border: `3px solid ${color}` } }) : null,
            h('div', { style: { flex: 1 } }, h('b', { style: { fontSize: '18px' } }, d.name || 'Channel'), h('div', { class: 'dim small' }, [d.owner || 'Production company', (d.access || 'Public') === 'Public' ? 'on the public website' : d.access === 'Password' ? 'with a password' : 'team members only', d.disabled ? 'switched off' : ''].filter(Boolean).join(' · '))),
            h('button', { class: 'sm', onclick: () => copy(page) }, 'Copy channel link'), (d.access || 'Public') === 'Public' ? h('a', { class: 'btn sm primary', href: page, target: '_blank', rel: 'noopener' }, 'Channel page ↗') : null)),
        h('h3', {}, 'Productions streaming here'),
        prods.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('tbody', {}, prods.map((p) => {
          const s = r.list.find((x) => x.id === p.id) || {};
          return h('tr', { class: 'click', onclick: () => { location.hash = '#/edit/production/' + p.id; } }, h('td', { class: 'nowrap' }, UI.fmtDate(p.data.date)), h('td', {}, h('b', {}, p.data.streamTitle || p.data.name)), h('td', {}, liveTag(s.live)), h('td', { class: 'dim small' }, s.videos ? `${s.videos} video${s.videos === 1 ? '' : 's'}` : ''));
        })))) : h('p', { class: 'dim', style: { margin: 0 } }, 'None yet. On a production, pick this channel under "Live stream on channel": each production gets its own stream key.'));
    };
    paint();
    box.repaint = paint;
    return box;
  };

  // push notifications for the apps: the two Firebase files (the site admin uploads them once)
  function pushCard() {
    const box = h('div', { class: 'card' }, h('h2', {}, 'Push notifications (Android app)'), h('div', { class: 'dim' }, 'Loading…'));
    const read = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsText(f); });
    const pick = (key, label) => {
      const inp = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' }, onchange: async () => {
        if (!inp.files[0]) return;
        try { await api('POST', '/api/push/config', { [key]: await read(inp.files[0]) }); toast('Saved'); paint(); } catch (e) { oops(e); }
      } });
      return [h('button', { class: 'sm', onclick: () => inp.click() }, label), inp];
    };
    const paint = async () => {
      let c;
      try { c = await api('GET', '/api/push/config'); } catch (e) { box.replaceChildren(h('h2', {}, 'Push notifications'), h('p', { class: 'dim' }, e.message)); return; }
      box.replaceChildren(h('h2', {}, 'Push notifications (Android app)'),
        h('p', {}, h('span', { class: 'led ' + (c.fcm && c.android ? 'ok' : 'bad') }), ' ', c.fcm && c.android ? `On, with the Firebase project ${c.project}.` : 'Not set up yet: the Android app works, without push notifications.',
          c.windows ? ` ${c.windows} production PC${c.windows === 1 ? '' : 's'} connected for Windows notifications.` : ''),
        h('ol', { style: { margin: '0 0 10px 18px', padding: 0, lineHeight: 1.7 } },
          h('li', {}, 'console.firebase.google.com → Add project (free; Google Analytics not needed).'),
          h('li', {}, 'Add app → Android, package name ', h('code', {}, 'com.regemarkfp.rfpmanager'), ' → Register → Download google-services.json → upload it below.'),
          h('li', {}, 'Project settings → Service accounts → Generate new private key → upload that file below. Keep it secret: it lets this website send notifications.')),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          pick('googleServices', c.android ? '✓ google-services.json (replace)' : 'Upload google-services.json'),
          pick('serviceAccount', c.fcm ? '✓ Service account key (replace)' : 'Upload the service account key')),
        h('p', { class: 'dim small', style: { marginBottom: 0 } }, 'Windows notifications need nothing here: production PCs linked to this website get them while RFP Manager runs.'));
    };
    paint();
    return box;
  }
  // ---- YouTube Live (site admin): the Google OAuth client secret that lets teams connect their YouTube channel
  function ytliveServerCard() {
    const box = h('div', { class: 'card' }, h('h2', {}, 'YouTube Live'), h('div', { class: 'dim' }, 'Loading…'));
    (async () => {
      let c; try { c = await api('GET', '/api/ytlive/server'); } catch (e) { box.replaceChildren(h('h2', {}, 'YouTube Live'), h('p', { class: 'dim' }, e.message)); return; }
      const inp = h('input', { type: 'password', autocomplete: 'off', placeholder: c.hasSecret ? '•••••• saved (type a new one to replace it)' : 'Client secret (GOCSPX-…)' });
      box.replaceChildren(h('h2', {}, 'YouTube Live'),
        h('p', {}, h('span', { class: 'led ' + (c.hasSecret && c.clientId ? 'ok' : 'bad') }), ' ', c.hasSecret && c.clientId ? 'Ready: teams connect their YouTube channel under Streaming → YouTube Live and schedule broadcasts there.' : 'Not set up: teams cannot schedule YouTube broadcasts yet.'),
        h('details', { open: c.hasSecret ? null : '' }, h('summary', {}, 'How to set it up (once, about 10 minutes)'),
          h('ol', { style: { margin: '8px 0 10px 18px', padding: 0, lineHeight: 1.7 } },
            h('li', {}, 'console.cloud.google.com → the project of your Google sign-in → APIs & Services → Library → "YouTube Data API v3" → Enable.'),
            h('li', {}, 'APIs & Services → OAuth consent screen (Google Auth Platform) → Data access → Add scope ".../auth/youtube". While the app is in Testing, add your own Google account under Audience → Test users.'),
            h('li', {}, ['Credentials → the OAuth client used for sign-in → Authorised redirect URIs → add ', h('code', {}, c.redirectUri), ' → Save.']),
            h('li', {}, 'On the same page copy the Client secret and paste it below. It stays on the server.'))),
        h('label', { class: 'fld', style: { display: 'block', marginBottom: '10px' } }, h('div', { class: 'dim small' }, 'Client secret'), inp),
        !c.clientId ? h('p', { class: 'dim small' }, 'Google sign-in (the client ID) is not set up on this website yet.') : null,
        h('div', { class: 'row', style: { gap: '8px' } }, h('button', { class: 'primary', onclick: async () => { if (!inp.value.trim()) return toast('Paste the client secret first', 'error'); try { await api('PUT', '/api/ytlive/server', { secret: inp.value }); toast('Saved'); box.replaceWith(ytliveServerCard()); } catch (e) { oops(e); } } }, 'Save'),
          c.hasSecret ? h('button', { class: 'sm ghost', onclick: async () => { if (!(await confirmBox('Remove the client secret? Teams can no longer schedule YouTube broadcasts until it is added again.', 'Remove'))) return; try { await api('PUT', '/api/ytlive/server', { secret: '' }); box.replaceWith(ytliveServerCard()); } catch (e) { oops(e); } } }, 'Remove') : null));
    })();
    return box;
  }

  // ---- YouTube Live (Streaming → YouTube Live): the team's channel, its scheduled broadcasts, scheduling a new one
  App.pages.youtube = (word, msg) => {
    const box = h('div', {}, h('div', { class: 'card dim' }, 'Loading…'));
    const T = () => 'team=' + App.team;
    const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
    const localInput = (iso) => { const d = iso ? new Date(iso) : new Date(Date.now() + 3600e3); d.setSeconds(0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
    if (word === 'connected') setTimeout(() => toast('YouTube channel connected'), 300);
    if (word === 'error' && msg) setTimeout(() => toast(msg, 'error'), 300);
    function keyBox(k) {
      return h('div', {}, h('p', { class: 'dim small', style: { margin: '6px 0 0' } }, 'For vMix, OBS or a hardware encoder: Custom RTMP with'), field('Server', k.server), field('Stream key', k.key, true));
    }
    function editor(b, done) {
      const f = { title: b ? b.title : '', description: b ? b.description : '', start: localInput(b && b.start), privacy: b ? b.privacy : 'public', production: '', kids: false };
      const prods = App.sorted('production').filter((p) => !p.data.ytLive && (!p.data.date || p.data.date >= new Date(Date.now() - 86400e3).toISOString().slice(0, 10)));
      const pick = h('select', { onchange: (e) => { f.production = e.target.value; const p = App.docs.get ? App.docs.get(f.production) : null; const pd = p && p.data; if (pd) { if (!t.value) { t.value = f.title = (pd.streamTitle || pd.name || '').slice(0, 100); } if (pd.date) { s.value = f.start = `${pd.date}T${(pd.txTime || pd.productionTime || pd.callTime || '12:00').slice(0, 5)}`; } } } },
        h('option', { value: '' }, 'None: I stream to YouTube myself (vMix, OBS …)'), prods.map((p) => h('option', { value: p.id }, `${p.data.name}${p.data.date ? ' · ' + p.data.date : ''}`)));
      const t = h('input', { value: f.title, maxlength: 100, oninput: (e) => { f.title = e.target.value; } });
      const s = h('input', { type: 'datetime-local', value: f.start, oninput: (e) => { f.start = e.target.value; } });
      const fld = (l, el, help) => h('label', { class: 'f wide' }, h('span', {}, l), el, help ? h('small', { class: 'dim' }, help) : null);
      modal({ title: b ? 'Change the YouTube broadcast' : 'Schedule on YouTube', wide: true, body: h('div', { class: 'form' },
        b ? null : fld('For production', pick, 'With a production that streams through this website, the website sends the stream to YouTube while it is live (a restream destination is added). YouTube starts and ends the broadcast by itself.'),
        fld('Title (shown on YouTube)', t), fld('Starts', s, 'Your local time. Subscribers see it as Upcoming on your channel.'),
        fld('Description', h('textarea', { rows: 4, oninput: (e) => { f.description = e.target.value; } }, f.description)),
        fld('Who can watch', h('select', { onchange: (e) => { f.privacy = e.target.value; } }, [['public', 'Public'], ['unlisted', 'Unlisted (only with the link)'], ['private', 'Private']].map(([v, l]) => h('option', { value: v, selected: f.privacy === v ? '' : null }, l)))),
        b ? null : h('label', { class: 'row wide', style: { gap: '8px' } }, h('input', { type: 'checkbox', onchange: (e) => { f.kids = e.target.checked; } }), 'Made for kids (YouTube\'s rule: switches comments and some features off)')),
        actions: [{ label: 'Cancel' }, { label: b ? 'Save' : 'Schedule', primary: true, onClick: async () => {
          const body = { ...f, start: f.start ? new Date(f.start).toISOString() : '' };
          const r = b ? await api('PUT', `/api/ytlive/broadcasts/${encodeURIComponent(b.id)}?${T()}`, body) : await api('POST', `/api/ytlive/broadcasts?${T()}`, body);
          toast(b ? 'Saved on YouTube' : 'Scheduled on YouTube'); done(b ? null : r);
        } }] });
    }
    async function paint() {
      let st;
      try { st = await api('GET', `/api/ytlive?${T()}`); } catch (e) { box.replaceChildren(h('div', { class: 'card' }, e.message)); return; }
      const admin = App.can('admin');
      if (!st.server.hasSecret || !st.server.clientId) {
        box.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Not set up on this website yet'), h('p', {}, 'A site admin first adds the Google client secret: Settings → Server → YouTube Live. It takes about 10 minutes, once.')));
        return;
      }
      if (!st.connected) {
        box.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Connect your YouTube channel'),
          h('p', {}, 'Sign in with the Google account that owns (or manages) the YouTube channel and allow RegemarkFP to manage its live streams. You do this once; the website then schedules broadcasts and makes their stream keys.'),
          h('p', { class: 'dim small' }, 'Live streaming must be switched on for the channel (YouTube Studio → Create → Go live; the first time takes up to 24 hours).'),
          admin ? h('button', { class: 'primary', onclick: async () => { try { location.href = (await api('POST', `/api/ytlive/connect?${T()}`, { back: '#/youtube' })).url; } catch (e) { oops(e); } } }, 'Connect YouTube') : h('p', { class: 'dim' }, 'An Admin of your team connects it.')));
        return;
      }
      const head = h('div', { class: 'card row', style: { gap: '12px', alignItems: 'center', flexWrap: 'wrap' } },
        st.channel.image ? h('img', { src: st.channel.image, alt: '', referrerpolicy: 'no-referrer', style: { width: '40px', height: '40px', borderRadius: '50%' } }) : null,
        h('div', { class: 'grow' }, h('b', {}, st.channel.title), h('div', { class: 'dim small' }, `Connected by ${st.by}`)),
        h('button', { class: 'primary', onclick: () => editor(null, (r) => { paint(); if (r && !r.production) modal({ title: 'Scheduled: ' + r.title, body: h('div', {}, h('p', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.url)), keyBox(r)), actions: [{ label: 'Done', primary: true }] }); }) }, '+ Schedule on YouTube'),
        admin ? h('button', { class: 'ghost sm', onclick: async () => { if (!(await confirmBox('Disconnect the YouTube channel? Broadcasts already scheduled stay on YouTube.', 'Disconnect'))) return; try { await api('DELETE', `/api/ytlive/connect?${T()}`); paint(); } catch (e) { oops(e); } } }, 'Disconnect') : null);
      const list = h('div', {}, h('div', { class: 'card dim' }, 'Asking YouTube…'));
      box.replaceChildren(head, h('h2', { class: 'sec' }, 'Scheduled and live'), list);
      let r;
      try { r = await api('GET', `/api/ytlive/broadcasts?${T()}`); } catch (e) { list.replaceChildren(h('div', { class: 'card' }, e.message)); return; }
      const STATE = { created: 'Scheduled', ready: 'Scheduled', testing: 'Testing', live: '● LIVE', liveStarting: 'Starting', complete: 'Ended' };
      list.replaceChildren(r.list.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['', 'Broadcast', 'Starts', 'Production', 'Status', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, r.list.map((b) => h('tr', {},
          h('td', {}, b.thumb ? h('img', { src: b.thumb, alt: '', referrerpolicy: 'no-referrer', style: { width: '96px', borderRadius: '4px', display: 'block' } }) : null),
          h('td', {}, h('a', { href: b.url, target: '_blank', rel: 'noopener' }, h('b', {}, b.title)), h('div', { class: 'dim small' }, b.privacy)),
          h('td', { class: 'nowrap small' }, when(b.start)),
          h('td', { class: 'small' }, b.production ? h('a', { href: '#/edit/production/' + b.production.id }, b.production.name) : h('span', { class: 'dim' }, '—')),
          h('td', {}, h('span', { class: 'pill ' + (b.state === 'live' ? 'bad' : b.state === 'complete' ? '' : 'ok') }, STATE[b.state] || b.state)),
          h('td', { class: 'r nowrap' },
            h('button', { class: 'sm', onclick: async () => { try { const k = await api('GET', `/api/ytlive/broadcasts/${encodeURIComponent(b.id)}/key?${T()}`); modal({ title: 'Stream key: ' + b.title, body: keyBox(k), actions: [{ label: 'Done', primary: true }] }); } catch (e) { oops(e); } } }, 'Key'), ' ',
            b.state !== 'live' ? h('button', { class: 'sm', onclick: () => editor(b, () => paint()) }, 'Change') : null, ' ',
            b.state !== 'live' ? h('button', { class: 'sm ghost danger', onclick: async () => { if (!(await confirmBox(`Cancel "${b.title}"? It is deleted from YouTube${b.production ? ' and its restream destination is removed from the production' : ''}.`, 'Cancel broadcast'))) return; try { await api('DELETE', `/api/ytlive/broadcasts/${encodeURIComponent(b.id)}?${T()}`); toast('Cancelled'); paint(); } catch (e) { oops(e); } } }, '✕') : null))))))
        : h('div', { class: 'card empty' }, 'Nothing scheduled on YouTube. Press + Schedule on YouTube.'));
    }
    paint();
    return { el: h('div', {}, pageHead('YouTube Live'), h('p', { class: 'dim', style: { marginTop: '-8px' } }, 'Schedule live broadcasts on your YouTube channel. With a production, the website sends its stream to YouTube while it is live.'), box) };
  };

  // ---- licences for the apps sold on the website (CG Motion): the beta switch, plan prices, keys issued by hand
  function licencesCard(slug = 'cg-motion') {
    const box = h('div', { class: 'card' }, h('h2', {}, 'Licences'), h('div', { class: 'dim' }, 'Loading…'));
    const day = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
    const paint = async () => {
      let d;
      try { d = await api('GET', '/api/licenses/admin/' + slug); } catch (e) { box.replaceChildren(h('h2', {}, 'Licences'), h('p', { class: 'dim' }, e.message)); return; }
      const st = d.status, plans = d.plans.map((x) => ({ ...x }));
      const enforce = h('input', { type: 'checkbox', checked: st.enforce });
      const rows = plans.map((x) => h('tr', {}, h('td', {}, x.name), h('td', { class: 'dim small' }, x.kind),
        h('td', {}, h('input', { type: 'number', min: 0, step: 1, value: x.price, style: { width: '90px' }, oninput: (e) => { x.price = Number(e.target.value); } })),
        h('td', {}, h('input', { type: 'number', min: 0, max: 50, value: x.seats, style: { width: '60px' }, oninput: (e) => { x.seats = Number(e.target.value); } })),
        h('td', {}, h('label', { class: 'row small', style: { gap: '4px' } }, h('input', { type: 'checkbox', checked: !x.hidden, onchange: (e) => { x.hidden = !e.target.checked; } }), 'Shown'))));
      const save = async (body, msg) => { try { await api('PUT', '/api/licenses/settings', { slug, ...body }); toast(msg); paint(); } catch (e) { oops(e); } };
      const issueBox = () => {
        const f = { email: h('input', { type: 'email', placeholder: 'their@email.com' }), plan: h('select', {}, plans.filter((x) => !x.forOnce).map((x) => h('option', { value: x.id }, x.name))),
          days: h('input', { type: 'number', min: 0, value: 0, style: { width: '80px' } }), note: h('input', { placeholder: 'Why (e.g. beta tester, sponsor)' }), send: h('input', { type: 'checkbox', checked: true }) };
        modal({ title: 'Give a licence', body: h('div', {},
          h('label', { class: 'fld' }, h('div', { class: 'dim small' }, 'Email'), f.email), h('label', { class: 'fld' }, h('div', { class: 'dim small' }, 'Plan'), f.plan),
          h('label', { class: 'fld' }, h('div', { class: 'dim small' }, 'Days it works (0 = keeps working, with a year of updates)'), f.days), h('label', { class: 'fld' }, h('div', { class: 'dim small' }, 'Note'), f.note),
          h('label', { class: 'row', style: { gap: '8px' } }, f.send, 'Email them the key')),
          actions: [{ label: 'Cancel' }, { label: 'Give licence', primary: true, onClick: async () => { const l = await api('POST', '/api/licenses/admin/issue', { product: slug, email: f.email.value, plan: f.plan.value, days: Number(f.days.value), note: f.note.value, send: f.send.checked }); toast('Licence ' + l.key + ' made'); paint(); } }] });
      };
      // approximate prices on the website: today's ECB rates, or a rate typed here ("1 USD = 18.40 ZAR"; empty = automatic)
      const fxBox = (fx) => {
        if (!fx) return null;
        const ins = {};
        const rows = fx.currencies.concat(['USD', 'EUR', 'GBP', 'AUD', 'NZD', 'CAD', 'INR'].filter((c) => !fx.currencies.includes(c))).map((c) => {
          ins[c] = h('input', { type: 'number', min: 0, step: 0.01, style: { width: '90px' }, value: fx.manual.includes(c) ? Math.round(100 / fx.rates[c]) / 100 : '', placeholder: fx.rates[c] ? (1 / fx.rates[c]).toFixed(2) : '—' });
          return h('label', { class: 'row small', style: { gap: '6px' } }, `1 ${c} =`, ins[c], 'ZAR');
        });
        const put = async (extra) => { try { const body = { ...extra }; for (const c in ins) body[c] = ins[c].value; await api('PUT', '/api/fx', body); toast('Rates saved'); paint(); } catch (e) { oops(e); } };
        return h('div', {}, h('h3', {}, 'Approximate prices in other currencies'),
          h('p', { class: 'dim small' }, 'The website shows "≈ $11" under each price in the visitor\'s currency (people charge in rand through PayFast). ', fx.date ? `Automatic rates: European Central Bank, ${fx.date}.` : 'No automatic rates yet (the server could not reach the rates service).', ' Type a rate to use your own; leave it empty for the automatic one.'),
          h('div', { class: 'row', style: { gap: '14px', flexWrap: 'wrap', margin: '6px 0 8px' } }, rows),
          h('div', { class: 'row', style: { gap: '8px', marginBottom: '16px' } }, h('button', { onclick: () => put({}) }, 'Save rates'), h('button', { class: 'ghost sm', onclick: () => put({ refresh: true }) }, 'Get today\'s rates')));
      };
      box.replaceChildren(h('h2', {}, 'Licences – CG Motion'),
        h('p', {}, h('span', { class: 'led ' + (st.enforce ? 'ok' : 'warn') }), ' ', st.enforce ? 'Plans are switched on: CG Motion without a licence exports with a watermark.' : 'Beta: everything in CG Motion is unlocked for everyone. People can still buy plans; their licences are ready when you switch plans on.'),
        h('div', { class: 'row', style: { gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '16px' } }, h('label', { class: 'row', style: { gap: '8px' } }, enforce, 'Plans switched on (no licence = free version with watermark)'),
          h('button', { onclick: () => save({ enforce: enforce.checked }, enforce.checked ? 'Plans are on' : 'Back to beta: everything unlocked') }, 'Save switch')),
        h('h3', {}, 'Plans and prices (Rand)'),
        h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Plan'), h('th', {}, 'Kind'), h('th', {}, 'Price'), h('th', {}, 'Computers'), h('th', {}, ''))), h('tbody', {}, rows))),
        h('div', { class: 'row', style: { gap: '8px', margin: '8px 0 14px' } }, h('button', { class: 'primary', onclick: () => save({ plans }, 'Prices saved') }, 'Save prices'),
          h('button', { class: 'ghost sm', onclick: async () => { if (await UI.confirmBox('Put the plans back to the standard prices?', 'Yes')) save({ plans: null }, 'Standard prices'); } }, 'Standard prices')),
        fxBox(st.fx),
        h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h3', {}, `Licences (${d.list.length})`), h('button', { onclick: issueBox }, '+ Give a licence')),
        d.list.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'Who'), h('th', {}, 'Plan'), h('th', {}, 'Key'), h('th', {}, 'Until'), h('th', {}, 'Computers'), h('th', {}, ''))),
          h('tbody', {}, d.list.map((l) => h('tr', {}, h('td', { class: 'small' }, l.email), h('td', { class: 'small' }, l.planName, ' ', h('span', { class: 'pill ' + (l.status === 'active' ? 'ok' : l.status === 'cancelled' ? '' : 'bad') }, l.status)),
            h('td', {}, h('code', { class: 'small' }, l.key)), h('td', { class: 'small nowrap' }, l.validUntil ? day(l.validUntil) : 'Keeps', l.updatesUntil ? h('div', { class: 'dim' }, 'updates ' + day(l.updatesUntil)) : null),
            h('td', { class: 'small' }, `${l.activations.length} / ${l.seats}`), h('td', { class: 'r nowrap' },
              l.activations.length ? h('button', { class: 'sm ghost', onclick: async () => { try { await api('POST', '/api/licenses/admin/change/' + l.id, { clearActivations: true }); toast('Computers cleared'); paint(); } catch (e) { oops(e); } } }, 'Clear computers') : null, ' ',
              l.status !== 'revoked' ? h('button', { class: 'sm ghost danger', onclick: async () => { if (!(await UI.confirmBox(`Revoke ${l.key} (${l.email})? CG Motion stops accepting it at its next check.`, 'Revoke'))) return; try { await api('POST', '/api/licenses/admin/change/' + l.id, { status: 'revoked' }); paint(); } catch (e) { oops(e); } } }, 'Revoke')
                : h('button', { class: 'sm', onclick: async () => { try { await api('POST', '/api/licenses/admin/change/' + l.id, { status: 'active' }); paint(); } catch (e) { oops(e); } } }, 'Restore'))))))) : h('p', { class: 'dim' }, 'No licences yet.'));
    };
    paint();
    return box;
  }

  // ---- PayFast: one merchant account for the website (tickets and passes, invoices, booking deposits, software)
  function payfastCard() {
    const box = h('div', { class: 'card' }, h('h2', {}, 'PayFast (payments)'), h('div', { class: 'dim' }, 'Loading…'));
    const paint = async () => {
      let c;
      try { c = await api('GET', '/api/pay/config'); } catch (e) { box.replaceChildren(h('h2', {}, 'PayFast'), h('p', { class: 'dim' }, e.message)); return; }
      const inp = (v, attrs = {}) => h('input', { value: v || '', ...attrs });
      const f = { merchantId: inp(c.merchantId, { placeholder: 'e.g. 10000100', inputmode: 'numeric' }), merchantKey: inp('', { type: 'password', autocomplete: 'off', placeholder: c.hasKey ? '•••••• saved (type a new one to replace it)' : 'Merchant key' }),
        passphrase: inp('', { type: 'password', autocomplete: 'off', placeholder: c.hasPassphrase ? '•••••• saved' : 'The passphrase you set on PayFast (Security)' }), sandbox: h('input', { type: 'checkbox', checked: c.sandbox }) };
      const field = (label, el, help) => h('label', { class: 'fld', style: { display: 'block', marginBottom: '10px' } }, h('div', { class: 'dim small' }, label), el, help ? h('div', { class: 'dim small' }, help) : null);
      const result = h('div', { style: { marginTop: '10px' } });
      // the server sends PayFast a test payment form and shows what PayFast said, with what to change
      async function testPay(btn) {
        btn.disabled = true; result.replaceChildren(h('p', { class: 'dim' }, 'Asking PayFast…'));
        try {
          const r = await api('POST', '/api/pay/test', {});
          const hint = (r.reasons || []).concat(r.message).join(' ');
          const tips = [];
          if (/signature/i.test(hint)) tips.push(c.hasPassphrase ? 'The passphrase saved here does not match the one on PayFast (Settings → Developer settings → Security). Type it again exactly, or press Remove passphrase if PayFast has none.' : 'PayFast has a passphrase set: type the same passphrase here and save.');
          if (/merchant/i.test(hint)) tips.push(r.sandbox ? 'Sandbox is ticked, so the ID and key must be your SANDBOX ones (sandbox.payfast.co.za → Settings → Developer settings), not your real account\'s.' : 'Check the merchant ID and key on PayFast → Settings → Developer settings. If they are sandbox details, tick Sandbox.');
          if (/email/i.test(hint)) tips.push('PayFast may refuse a buyer with the same email as the merchant account: pay with another email address.');
          result.replaceChildren(h('div', { class: 'card ' + (r.ok ? '' : 'warn') },
            h('b', {}, r.ok ? '✓ PayFast is happy' : `✗ PayFast refused the payment form (${r.status || 'no answer'})`), h('p', {}, r.message),
            (r.reasons || []).filter((x) => x !== r.message).length ? h('ul', {}, r.reasons.filter((x) => x !== r.message).map((x) => h('li', { class: 'small' }, x))) : null,
            tips.length ? h('ul', {}, tips.map((x) => h('li', {}, x))) : null,
            h('p', { class: 'dim small' }, (r.sandbox ? 'Sandbox' : 'Live') + ': ' + r.url)));
        } catch (e) { result.replaceChildren(h('p', { class: 'dim' }, e.message)); }
        btn.disabled = false;
      }
      box.replaceChildren(h('h2', {}, 'PayFast (payments)'),
        h('p', {}, h('span', { class: 'led ' + (c.on ? 'ok' : 'bad') }), ' ', c.on ? `On${c.sandbox ? ' – SANDBOX (test payments, no real money)' : ''}. Tickets and passes, invoices (Pay now), booking deposits and paid software are paid through PayFast.` : 'Not set up: nothing can be paid online yet.'),
        h('details', { open: !c.on ? '' : null }, h('summary', {}, 'How to set it up'),
          h('ol', { style: { margin: '8px 0 10px 18px', padding: 0, lineHeight: 1.7 } },
            h('li', {}, 'payfast.io → sign up for a business account (RegemarkFP (Pty) Ltd) and finish its verification: company documents and the bank account money is paid into.'),
            h('li', {}, 'PayFast → Settings → Developer settings: copy the Merchant ID and Merchant Key below.'),
            h('li', {}, 'On the same page, set a Passphrase (Security) and type the same one below. Paste the key and passphrase yourself: they are secrets.'),
            h('li', {}, 'To try it first: a sandbox account at sandbox.payfast.co.za, its own ID and key, and tick Sandbox below. Untick it with your real details to take real money.'))),
        field('Merchant ID', f.merchantId), field('Merchant key', f.merchantKey), field('Passphrase', f.passphrase),
        h('label', { class: 'row', style: { gap: '8px', marginBottom: '10px' } }, f.sandbox, 'Sandbox (test payments only)'),
        h('p', { class: 'dim small' }, 'PayFast confirms each payment to ', h('code', {}, c.notifyUrl), '; nothing to set for that on PayFast.'),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          h('button', { class: 'primary', onclick: async () => { try { const r = await api('POST', '/api/pay/config', { merchantId: f.merchantId.value, merchantKey: f.merchantKey.value, passphrase: f.passphrase.value, sandbox: f.sandbox.checked }); App.cfg.payments = r.on; toast('Saved'); paint(); } catch (e) { oops(e); } } }, 'Save'),
          c.on ? h('button', { onclick: (e) => testPay(e.target) }, 'Test PayFast') : null,
          c.hasPassphrase ? h('button', { class: 'sm ghost', onclick: async () => { if (!(await UI.confirmBox('Remove the saved passphrase? Do this when your PayFast account (or sandbox account) has no passphrase set.', 'Yes'))) return; try { await api('POST', '/api/pay/config', { clearPassphrase: true }); toast('Passphrase removed'); paint(); } catch (e) { oops(e); } } }, 'Remove passphrase') : null,
          c.on ? h('button', { class: 'danger sm', onclick: async () => { if (!(await UI.confirmBox('Switch payments off? The merchant details are removed from this website.', 'Yes'))) return; try { await api('POST', '/api/pay/config', { off: true }); App.cfg.payments = false; paint(); } catch (e) { oops(e); } } }, 'Switch off') : null), result);
    };
    paint();
    return box;
  }
  // ---- WhatsApp for booking messages: the business's own WhatsApp linked like WhatsApp Web, or Meta's Cloud API
  function whatsappCard() {
    const box = h('div', { class: 'card' }, h('h2', {}, 'WhatsApp (booking messages)'), h('div', { class: 'dim' }, 'Loading…'));
    let timer = null;
    const paint = async () => {
      clearTimeout(timer);
      if (!document.body.contains(box) && box.dataset.shown) return;
      box.dataset.shown = '1';
      let c;
      try { c = await api('GET', '/api/whatsapp/config'); } catch (e) { box.replaceChildren(h('h2', {}, 'WhatsApp'), h('p', { class: 'dim' }, e.message)); return; }
      const mode = box.dataset.mode || (c.mode === 'cloud' && !c.hasToken ? 'linked' : c.mode);
      const L = c.linked || {};
      const setMode = async (m) => { box.dataset.mode = m; try { await api('POST', '/api/whatsapp/config', { mode: m }); App.cfg.whatsapp = m === 'linked' ? L.state === 'open' : !!c.hasToken; } catch (e) { oops(e); } paint(); };
      const tab = (m, label) => h('button', { class: 'sm' + (mode === m ? ' primary' : ''), onclick: () => setMode(m) }, label);
      const on = mode === 'linked' ? L.state === 'open' : c.on && c.mode === 'cloud';
      box.replaceChildren(h('h2', {}, 'WhatsApp (booking messages)'),
        h('p', {}, h('span', { class: 'led ' + (on ? 'ok' : 'bad') }), ' ', on ? (mode === 'linked' ? `On – sending from your WhatsApp +${L.me}${L.name ? ' (' + L.name + ')' : ''}.` : `On${c.number ? ' – sending from ' + c.number : ''} (Meta Business API).`) + ' Replies on booking requests and their step updates go by WhatsApp as well as email.' : 'Not set up yet: booking messages go by email only.'),
        h('div', { class: 'row', style: { gap: '6px', marginBottom: '12px' } }, tab('linked', 'Link my WhatsApp (phone)'), tab('cloud', 'Meta Business API')),
        ...(mode === 'linked' ? linkedPart(c, L, paint) : metaPart(c, paint)));
      if (mode === 'linked' && ['installing', 'connecting', 'waiting'].includes(L.state)) timer = setTimeout(paint, 2500);
    };
    function linkedPart(c, L, paint) {
      const phone = h('input', { type: 'tel', placeholder: 'Your WhatsApp number, e.g. 082 …', style: { maxWidth: '260px' } });
      const go = async (withCode) => { try { if (withCode && !phone.value.trim()) return toast('Type the WhatsApp number first'); await api('POST', '/api/whatsapp/link', { phone: withCode ? phone.value : '' }); paint(); } catch (e) { oops(e); } };
      const warn = h('div', { class: 'dim small', style: { border: '1px solid var(--warn, #b8860b)', borderRadius: '8px', padding: '8px 10px', margin: '0 0 12px' } },
        h('b', {}, 'Unofficial. '), 'This links your WhatsApp the way WhatsApp Web does, so messages go from your own number by themselves. WhatsApp does not allow it in its terms and can ban a number that uses it. To keep the risk low the website only writes to people who sent a booking request, one message at a time with a pause between them, at most 60 an hour. Use a WhatsApp Business number you can afford to lose rather than your personal one.');
      const s = L.state;
      if (s === 'open') return [warn,
        h('p', {}, `Linked as +${L.me}. It shows on your phone under WhatsApp → Settings → Linked devices. Keep the phone on the internet now and then (WhatsApp unlinks devices after about two weeks without the phone).`),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, testRow(), h('button', { class: 'danger sm', onclick: async () => { if (!(await UI.confirmBox('Unlink WhatsApp from this website?', 'Yes'))) return; try { await api('DELETE', '/api/whatsapp/link'); App.cfg.whatsapp = false; paint(); } catch (e) { oops(e); } } }, 'Unlink'))];
      if (s === 'installing') return [warn, h('p', {}, '⏳ Installing WhatsApp support on the server (the first time only, up to a few minutes)…')];
      if (s === 'connecting') return [warn, h('p', {}, '⏳ Connecting to WhatsApp…'), h('button', { class: 'sm', onclick: async () => { try { await api('DELETE', '/api/whatsapp/link'); paint(); } catch (e) { oops(e); } } }, 'Cancel')];
      if (s === 'waiting') return [warn,
        L.code ? h('div', {}, h('p', {}, 'On your phone: WhatsApp → Settings (or ⋮) → Linked devices → Link a device → ', h('b', {}, 'Link with phone number instead'), ', and type this code:'),
          h('div', { style: { fontSize: '34px', fontWeight: 800, letterSpacing: '6px', fontFamily: 'monospace', margin: '6px 0 10px' } }, String(L.code).replace(/^(.{4})(.{4})$/, '$1-$2')))
          : h('div', {}, h('p', {}, 'On your phone: WhatsApp → Settings (or ⋮) → Linked devices → Link a device, and scan this:'),
            L.qr ? h('img', { src: L.qr, alt: 'QR code', style: { width: '260px', height: '260px', background: '#fff', padding: '8px', borderRadius: '8px' } }) : h('p', { class: 'dim' }, L.qrText ? 'The QR picture could not be made: use "Link with a code" instead.' : 'Waiting for the code…'),
            h('p', { class: 'dim small' }, 'The code changes every 20 seconds or so; this page follows it.')),
        h('button', { class: 'sm', onclick: async () => { try { await api('DELETE', '/api/whatsapp/link'); paint(); } catch (e) { oops(e); } } }, 'Cancel')];
      return [warn, L.error ? h('p', { class: 'err' }, L.error) : null,
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', alignItems: 'center' } }, h('button', { class: 'primary', onclick: () => go(false) }, 'Link with a QR code')),
        h('p', { class: 'dim small', style: { margin: '10px 0 4px' } }, 'On this phone itself (can\'t scan your own screen)? Link with a code instead:'),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'nowrap' } }, phone, h('button', { onclick: () => go(true) }, 'Link with a code'))];
    }
    function testRow() {
      const testTo = h('input', { type: 'tel', placeholder: 'Send a test to, e.g. 082 …', style: { maxWidth: '220px' } });
      return h('div', { class: 'row', style: { gap: '8px', flexWrap: 'nowrap' } }, testTo, h('button', { onclick: async () => {
        try { const r = await api('POST', '/api/whatsapp/test', { phone: testTo.value }); if (r.ok) toast(r.kind === 'template' ? 'Sent with the template – check WhatsApp' : 'Sent – check WhatsApp'); else UI.modal({ title: 'WhatsApp did not send it', body: h('p', {}, r.error || 'Unknown error'), actions: [{ label: 'OK', primary: true }] }); } catch (e) { oops(e); }
      } }, 'Send a test'));
    }
    function metaPart(c, paint) {
      const inp = (v, attrs = {}) => h('input', { value: v || '', ...attrs });
      const f = { phoneNumberId: inp(c.phoneNumberId, { placeholder: 'e.g. 123456789012345', inputmode: 'numeric' }), token: inp('', { type: 'password', placeholder: c.hasToken ? '•••••• saved (type a new one to replace it)' : 'Paste the permanent access token', autocomplete: 'off' }),
        appSecret: inp('', { type: 'password', placeholder: c.hasSecret ? '•••••• saved' : 'Optional: checks that messages really come from Meta', autocomplete: 'off' }),
        template: inp(c.template, { placeholder: 'booking_update' }), lang: inp(c.lang, { placeholder: 'en', style: { width: '80px' } }), country: inp(c.country, { placeholder: '27', style: { width: '80px' } }), number: inp(c.number, { placeholder: '+27 …' }) };
      const field = (label, el, help) => h('label', { class: 'fld', style: { display: 'block', marginBottom: '10px' } }, h('div', { class: 'dim small' }, label), el, help ? h('div', { class: 'dim small' }, help) : null);
      const copyable = (v) => h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('input', { readonly: true, value: v, onfocus: (e) => e.target.select(), style: { flex: 1, minWidth: 0 } }), h('button', { class: 'sm', onclick: () => navigator.clipboard.writeText(v).then(() => toast('Copied')).catch(() => {}) }, 'Copy'));
      const testTo = inp('', { type: 'tel', placeholder: 'Your own number, e.g. 082 …' });
      return [h('details', { open: !c.on ? '' : null }, h('summary', {}, 'How to set it up (Meta, once)'),
          h('ol', { style: { margin: '8px 0 10px 18px', padding: 0, lineHeight: 1.7 } },
            h('li', {}, 'developers.facebook.com → My apps → Create app → type Business → add the product WhatsApp. Link it to your Meta Business account (RegemarkFP).'),
            h('li', {}, 'WhatsApp → API setup: add your business phone number (a number not already on the WhatsApp app) and verify it. Copy its Phone number ID below.'),
            h('li', {}, 'business.facebook.com → Settings → Users → System users → Add (Admin) → Assign assets: the app and the WhatsApp account (full control) → Generate token with whatsapp_business_messaging and whatsapp_business_management, never expires. Paste it below yourself. It is a secret.'),
            h('li', {}, 'WhatsApp Manager → Message templates → Create: category Utility, name ', h('code', {}, c.template || 'booking_update'), ', language English, body:', h('br'),
              h('code', {}, 'Hi {{1}}, there is an update on {{2}}: {{3}} Follow your booking here: {{4}}'), h('br'), 'WhatsApp only lets us start a conversation with an approved template; once the client answers, replies go as normal messages for 24 hours.'),
            h('li', {}, 'WhatsApp → Configuration → Webhook: Callback URL and Verify token below → Verify and save → subscribe to ', h('code', {}, 'messages'), '. Then the clients\' answers and the delivery ticks come back to the booking.'),
            h('li', {}, 'Add a payment method in WhatsApp Manager: Meta charges per conversation (service replies to a client who wrote first are free).'))),
        field('Phone number ID', f.phoneNumberId), field('Access token', f.token), field('Message template name and language', h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, f.template, f.lang)),
        field('Country code for numbers starting with 0', f.country, 'Clients type 068 …; WhatsApp needs 2768 ….'), field('Your WhatsApp business number (shown here only)', f.number),
        field('App secret (App settings → Basic)', f.appSecret),
        field('Webhook callback URL', copyable(c.webhook)), field('Webhook verify token', copyable(c.verifyToken)),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          h('button', { class: 'primary', onclick: async () => { try { await api('POST', '/api/whatsapp/config', { phoneNumberId: f.phoneNumberId.value, token: f.token.value, appSecret: f.appSecret.value, template: f.template.value, lang: f.lang.value, country: f.country.value, number: f.number.value }); toast('Saved'); App.cfg.whatsapp = true; paint(); } catch (e) { oops(e); } } }, 'Save'),
          c.hasToken ? h('button', { class: 'danger sm', onclick: async () => { try { await api('POST', '/api/whatsapp/config', { clearToken: true }); toast('Token removed: WhatsApp is off'); App.cfg.whatsapp = false; paint(); } catch (e) { oops(e); } } }, 'Remove the token') : null),
        c.on ? h('div', { class: 'row', style: { gap: '8px', marginTop: '12px', flexWrap: 'nowrap' } }, testTo, h('button', { onclick: async () => {
          try { const r = await api('POST', '/api/whatsapp/test', { phone: testTo.value }); if (r.ok) toast(r.kind === 'template' ? 'Sent with the template – check your WhatsApp' : 'Sent – check your WhatsApp'); else UI.modal({ title: 'WhatsApp did not send it', body: h('p', {}, r.error || 'Unknown error'), actions: [{ label: 'OK', primary: true }] }); } catch (e) { oops(e); }
        } }, 'Send a test')) : null];
    }
    paint();
    return box;
  }
  // ---- Settings → Server (the online website, for its site admins) -------------------------------
  App.serverTab = () => {
    const box = h('div', {}, h('div', { class: 'card dim' }, 'Loading…'));
    const paint = async (made) => {
      let s;
      try { s = await api('GET', '/api/server/setup'); } catch (e) { box.replaceChildren(h('div', { class: 'card' }, e.message)); return; }
      if (!s.allowed) {
        const me = (App.user && App.user.email) || 'your email';
        box.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Streaming server'),
          h('p', {}, s.streaming ? 'This website runs with a streaming server at ' + s.host + '.' : 'This website has no streaming server yet.'),
          h('p', {}, 'Only a site admin can set one up. ', s.siteAdmins ? 'You are not one of them.' : 'This website has no site admins yet.'),
          h('p', { class: 'dim' }, 'Where this website runs (Render → your service → Environment), add ', h('code', {}, 'SITE_ADMINS'), ' = ', h('code', {}, me), ' (several emails: comma between them), save, wait for the restart, then open this tab again.')));
        return;
      }
      box.replaceChildren(
        h('div', { class: 'card' }, h('h2', {}, 'Streaming server'),
          s.streaming ? h('p', {}, h('span', { class: 'led ' + (s.health.lastError ? 'bad' : 'ok') }), ' This website runs with a streaming server at ', h('b', {}, s.host), s.health.lastError ? ' — not answering: ' + s.health.lastError : '.') :
            h('p', {}, 'This website has no streaming server yet. Channels (Streaming → Channels) need one: it takes SRT and RTMP from OBS / vMix and plays to viewers on /watch pages.'),
          h('p', { class: 'dim' }, 'Set up a server: an Ubuntu 22.04 or 24.04 virtual machine (Oracle Cloud, Hetzner …). Running the command below on it installs this website, the streaming server and https on it, using the same database and Google sign-in as this website. Run it again later to update the server.')),
        h('div', { class: 'card' }, h('h2', {}, 'Setup command'),
          made ? h('div', {}, field('Command', made.command), h('p', { class: 'dim small' }, `Works until ${new Date(made.expires).toLocaleString('en-GB')}. Run it on the server (SSH, or paste it as the "cloud-init script" when you create the VM). It contains a link that hands out this website's database settings, so do not share it.`)) :
            s.expires ? h('p', { class: 'dim' }, `A setup link made by ${s.by} works until ${new Date(s.expires).toLocaleString('en-GB')}. Make a new one to see the command again (the old one stops working).`) : null,
          h('div', { class: 'row' }, h('button', { class: 'primary', onclick: async () => { try { paint(await api('POST', '/api/server/setup')); } catch (e) { oops(e); } } }, made || s.expires ? 'Make a new setup command' : 'Make the setup command'),
            s.expires ? h('button', { class: 'ghost', onclick: async () => { try { await api('DELETE', '/api/server/setup'); toast('Setup link stopped'); paint(); } catch (e) { oops(e); } } }, 'Stop the setup link') : null)),
        pushCard(),
        whatsappCard(),
        payfastCard(),
        licencesCard(),
        ytliveServerCard(),
        h('div', { class: 'card' }, h('h2', {}, 'After it has run'),
          h('ol', { style: { margin: '0 0 0 18px', padding: 0, lineHeight: 1.8 } },
            h('li', {}, 'Open the server\'s firewall in the cloud console: TCP 80, 443, 1935, 8189 and UDP 443, 8189, 8890.'),
            h('li', {}, 'Google sign-in: add the server\'s https address to "Authorised JavaScript origins" of the OAuth client.'),
            h('li', {}, 'Use the server\'s address from then on, and link production PCs to it.'))));
    };
    paint();
    return box;
  };

  // ---- Streaming → Live streams: every stream of the team at a glance; end one (its key closes) or open it again
  const endStream = async (id, title) => {
    if (!(await confirmBox(`End "${title}" now? The camera or encoder is cut off, viewers see that the stream has ended, and its stream key stays closed until you open it again.`, 'End stream'))) return false;
    try { const r = await api('POST', `/api/productions/${encodeURIComponent(id)}/stream/end?team=${App.team}`); if (r.doc) App.docs.set(r.doc.id, r.doc); toast(r.kicked ? 'Stream ended and the key closed' : 'Key closed (nothing was streaming)'); return true; } catch (e) { oops(e); return false; }
  };
  const reopenStream = async (id) => {
    try { const r = await api('POST', `/api/productions/${encodeURIComponent(id)}/stream/reopen?team=${App.team}`); if (r.doc) App.docs.set(r.doc.id, r.doc); toast('Stream key open: you can stream again'); return true; } catch (e) { oops(e); return false; }
  };
  App.endStream = endStream; App.reopenStream = reopenStream;
  // ---- setting up a stream: on an existing production, or a new production made for it (with a match if picked).
  // The stream lives on the production, so whatever is set here shows on the production and the other way round.
  // the stream settings, in three tabs: the stream itself, its audio tracks, and restreams (1.8.1)
  const STREAM_TAB = { streamAudio: 'Audio tracks', streamRestream: 'Restream' };
  const streamFields = () => Schema.fieldsFor('production', App.org()).filter((f) => f.group === 'Live stream' && !f.hidden).map((f) => ({ ...f, group: STREAM_TAB[f.k] || 'Stream' }));
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const showKeys = (doc) => UI.modal({ title: `Stream key: ${doc.data.streamTitle || doc.data.name}`, wide: true, body: streamCard(doc), actions: [{ label: 'Done' }] });
  App.streamSetup = (prodId, onDone, openTab) => {
    const cur = prodId ? App.docs.get(prodId) : null;
    const prods = App.list('production').filter((d) => !d.data.streamChannel).sort((a, b) => String(b.data.date || '').localeCompare(String(a.data.date || '')));
    const fixtures = App.list('fixture').filter((d) => !d.data.startDate || d.data.startDate >= todayIso()).sort((a, b) => String(a.data.startDate || '').localeCompare(String(b.data.startDate || '')));
    const channels = App.sorted('channel');
    let mode = cur ? 'edit' : 'new', target = '', match = '';
    const top = h('div', {}), formBox = h('div', {});
    const base = [{ k: 'name', l: 'Production name', t: 'text', ph: 'From the match if you pick one' }, { k: 'date', l: 'Date', t: 'date' }, { k: 'txTime', l: 'TX / start time', t: 'time' }, { k: 'venue', l: 'Venue', t: 'ref', ref: 'venue' }];
    let form = null;
    const build = () => {
      const fields = mode === 'new' ? [...base, ...streamFields()] : streamFields();
      const init = mode === 'edit' ? cur.data : mode === 'existing' && target ? App.docs.get(target).data : {};
      const start = { ...init };
      if (!start.streamChannel && channels.length === 1) start.streamChannel = channels[0].id;
      form = buildForm('production', start, { fields, noPhases: true });
      if (openTab && mode === 'edit') form.show(openTab);
      formBox.replaceChildren(form.el);
    };
    const pick = (m) => { mode = m; paintTop(); build(); };
    function paintTop() {
      if (cur) { top.replaceChildren(h('p', { class: 'dim', style: { marginTop: 0 } }, 'These are the stream settings of the production "', h('b', {}, cur.data.name), '": changing them here changes the production.')); return; }
      top.replaceChildren(
        h('div', { class: 'tabs', style: { marginBottom: '10px' } }, h('button', { class: mode === 'new' ? 'on' : '', onclick: () => pick('new') }, 'New production'), h('button', { class: mode === 'existing' ? 'on' : '', disabled: !prods.length, onclick: () => pick('existing') }, `Existing production (${prods.length})`)),
        mode === 'new' ? h('label', { class: 'f' }, h('span', {}, 'Match (optional)'), h('select', { onchange: (e) => {
          match = e.target.value; const f = match && App.get(match);
          if (f && form) { const d = form.data; if (!d.name) d.name = App.fixtureName(f); if (!d.date) d.date = f.startDate || ''; if (!d.txTime) d.txTime = f.startTime || ''; if (!d.venue) d.venue = f.venue || ''; form.repaint(); }
        } }, h('option', { value: '' }, '– no match: an event, a service, a concert … –'), fixtures.map((d) => h('option', { value: d.id, selected: d.id === match }, `${d.data.startDate || ''} ${App.fixtureName(d.data)}`))),
        h('div', { class: 'help' }, 'Makes the production with this match in it, so the scorer, graphics and the report know it.'))
          : h('label', { class: 'f' }, h('span', {}, 'Production'), h('select', { onchange: (e) => { target = e.target.value; build(); } }, h('option', { value: '' }, '– pick a production –'), prods.map((d) => h('option', { value: d.id, selected: d.id === target }, `${d.data.date || ''} ${d.data.name}`)))));
    }
    paintTop(); build();
    if (!channels.length) formBox.prepend(h('p', { class: 'pill warn', style: { whiteSpace: 'normal' } }, 'You have no channel yet: make one under Streaming → Channels first (a stream always plays on a channel).'));
    UI.modal({ title: cur ? 'Stream settings' : 'New live stream', wide: true, body: h('div', {}, top, formBox), actions: [{ label: 'Cancel' }, { label: cur ? 'Save' : 'Create stream', primary: true, onClick: async () => {
      const d = form.data;
      if (!d.streamChannel) { toast('Pick the channel it streams on', 'error'); return false; }
      let doc;
      if (mode === 'edit') doc = await App.save('production', cur.id, { ...App.docs.get(cur.id).data, ...d });
      else if (mode === 'existing') { if (!target) { toast('Pick a production', 'error'); return false; } doc = await App.save('production', target, { ...App.docs.get(target).data, ...d }); }
      else {
        const f = match && App.get(match);
        const name = d.name || (f ? App.fixtureName(f) : '') || d.streamTitle;
        if (!name) { toast('Give the production a name (or pick a match)', 'error'); return false; }
        doc = await App.save('production', App.newId('production'), { type: f ? 'Sport' : 'Other', ...d, name, date: d.date || todayIso(), fixtures: f ? [{ fixture: match }] : [] });
      }
      toast(cur ? 'Stream settings saved' : 'Stream ready: here is what to put in OBS / vMix');
      if (onDone) onDone(doc);
      if (!cur) setTimeout(() => showKeys(doc), 50);
    } }] });
  };
  let liveFilter = 'Live';
  App.pages.streams = () => {
    const tabs = h('div', { class: 'tabs' }), body = h('div', {}, h('div', { class: 'card dim' }, 'Loading…'));
    let timer = null, first = true;
    const paint = async () => {
      if (!body.isConnected && timer) { clearInterval(timer); return; }
      let r;
      try { r = await api('GET', '/api/streams?team=' + App.team); } catch (e) { body.replaceChildren(h('div', { class: 'card' }, e.message)); return; }
      const rows = r.list.map((s) => ({ ...s, doc: App.docs.get(s.parent || s.id) })).filter((s) => s.doc);
      const today = todayIso();
      const groups = { Live: rows.filter((s) => s.live), Upcoming: rows.filter((s) => !s.live && !s.closed && (s.doc.data.date || '') >= today), Closed: rows.filter((s) => s.closed && !s.live), All: rows };
      if (first) { first = false; if (!groups.Live.length && liveFilter === 'Live' && groups.Upcoming.length) liveFilter = 'Upcoming'; }
      tabs.replaceChildren(...Object.keys(groups).map((t) => h('button', { class: t === liveFilter ? 'on' : '', onclick: () => { liveFilter = t; paint(); } }, `${t} (${groups[t].length})`)));
      const list = groups[liveFilter].sort((a, b) => (b.live - a.live) || (liveFilter === 'Upcoming' ? -1 : 1) * String(b.doc.data.date || '').localeCompare(String(a.doc.data.date || '')));
      const can = App.canEdit('production');
      const card = (s) => {
        const d = s.doc.data, ch = App.docs.get(d.streamChannel);
        const watch = (r.base || location.origin) + '/watch/' + s.slug;
        const name = s.title || d.streamTitle || d.name;
        const ms = App.mcrStatus ? App.mcrStatus(s.mcr, Date.now()) : null;
        const state = s.live ? h('span', { class: 'pill', style: { background: '#ff3b3b', color: '#fff' } }, 'LIVE') : s.closed ? h('span', { class: 'pill warn' }, 'Ended · key closed') : h('span', { class: 'pill' }, 'Offline');
        const poster = App.img(d.streamPoster) || (ch && App.img(ch.data.banner)) || '';
        return h('div', { class: 'card', style: { margin: 0, display: 'flex', flexDirection: 'column', gap: '10px' } },
          h('div', { style: { aspectRatio: '16 / 9', borderRadius: '8px', background: poster ? `center / cover url(${poster})` : 'linear-gradient(135deg, #222, #111)', position: 'relative', overflow: 'hidden' } },
            h('div', { style: { position: 'absolute', left: '8px', top: '8px' } }, state),
            s.live ? h('div', { class: 'small', style: { position: 'absolute', right: '8px', bottom: '8px', background: 'rgba(0,0,0,.7)', padding: '3px 8px', borderRadius: '6px' } }, `${ago(s.since)} · ${s.viewers || 0} watching`) : null),
          h('div', {}, h('b', {}, name), h('div', { class: 'dim small' }, [s.parent ? (d.streamTitle || d.name) : '', ch ? ch.data.name : '', UI.fmtDate(d.date)].filter(Boolean).join(' · '))),
          ms ? h('div', { class: 'mcr-pill ' + ms.cls }, ms.text) : null,
          (s.restream || []).length ? h('div', { class: 'small' }, s.restream.map((x) => h('span', { class: 'pill', title: x.error || x.server, style: { marginRight: '4px', ...(x.state === 'live' ? { background: '#1f6f3a', color: '#fff' } : x.state === 'retrying' ? { background: '#7a2020', color: '#fff' } : {}) } }, `${x.name}${x.with && !/^Clean/.test(x.with) ? ' · ' + x.with.toLowerCase() : ''}: ${{ live: 'sending', retrying: 'trying again', starting: 'starting', waiting: 'when live', off: 'off', preparing: 'adding graphics' }[x.state] || x.state}`))) : null,
          s.live ? h('div', { class: 'dim small' }, [s.source && 'In: ' + s.source, s.kbps ? (s.kbps / 1000).toFixed(1) + ' Mb/s' : '', (s.tracks || []).join(', '), s.audioTracks ? s.audioTracks + ' audio tracks' : ''].filter(Boolean).join(' · ')) : s.closed && s.endedAt ? h('div', { class: 'dim small' }, 'Ended ' + new Date(s.endedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : null,
          h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap', marginTop: 'auto' } },
            h('a', { class: 'btn sm' + (s.live ? ' primary' : ''), href: '#/monitor/' + encodeURIComponent(s.slug), title: 'The picture, the signal, the matches – and when it is safe to end' }, 'Monitor'),
            h('a', { class: 'btn sm', href: watch, target: '_blank', rel: 'noopener' }, 'Watch ↗'),
            h('a', { class: 'btn sm', href: '/scopes?slug=' + encodeURIComponent(s.slug), target: '_blank', rel: 'noopener', title: 'Waveform, vectorscope, phase and loudness' }, 'Scopes ↗'),
            h('a', { class: 'btn sm', href: '#/edit/production/' + (s.parent || s.id) }, 'Production'),
            can ? h('button', { class: 'sm', onclick: () => App.streamSetup(s.parent || s.id, () => paint()) }, 'Settings') : null,
            can && !s.parent ? h('button', { class: 'sm', onclick: () => showKeys(App.docs.get(s.id)) }, 'Stream key') : null,
            can && App.mcrPanel ? h('button', { class: 'sm primary', onclick: () => App.mcrPanel(s) }, 'Master control') : null,
            can && (s.live || !s.closed) ? h('button', { class: 'sm danger', onclick: async () => { if (await endStream(s.id, name)) paint(); } }, 'End stream') : null,
            can && s.closed ? h('button', { class: 'sm', onclick: async () => { if (await reopenStream(s.id)) paint(); } }, 'Open key again') : null));
      };
      body.replaceChildren(list.length ? h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '14px' } }, list.map(card))
        : h('div', { class: 'card empty' }, liveFilter === 'Live' ? 'Nothing is live right now. Streams show up here the moment a camera or encoder connects.' : liveFilter === 'Upcoming' ? 'No streams coming up. Set one up with "New stream".' : 'None.'),
        !r.enabled ? h('p', { class: 'dim' }, 'This website has no streaming server yet.') : r.health && r.health.lastError ? h('p', { class: 'pill warn' }, 'The streaming server is not answering: ' + r.health.lastError) : null);
    };
    paint();
    timer = setInterval(paint, 5000);
    return { el: h('div', {}, pageHead('Live streams', App.canEdit('production') ? h('button', { class: 'primary', onclick: () => App.streamSetup('', () => { liveFilter = 'Upcoming'; paint(); }) }, '+ New stream') : null), App.contentNav ? App.contentNav('streams') : null, h('p', { class: 'dim', style: { marginTop: '-8px' } }, 'Every stream of your production team, matches streaming on their own included. New stream sets one up on a new or existing production (the stream settings live on the production, so changes show in both places). Master control puts slates, ad breaks and graphics on what viewers see in the app (the stream and recording stay clean). End stream cuts the camera off, shows viewers that it has ended and closes the stream key until you open it again.'), tabs, body), keepScroll: true, destroy: () => clearInterval(timer) };
  };


  // ---- Streaming → Live streams → Monitor (1.21.7): the picture, how the signal is doing, where the matches are, and the
  // buttons to start / end a match or end the stream – so the producer knows when it is safe to end
  App.pages.monitor = (slug) => {
    const page = h('div', {}), hist = [];        // hist: [time, kb/s] for the last 3 minutes
    let timer = null, frame = null, scopes = null, lineup = null, lineAt = 0, lastStream = null;
    const clock = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    const spark = () => {
      const W = 300, H = 60, now = Date.now(), pts = hist.filter(([t]) => now - t < 180e3);
      const max = Math.max(1000, ...pts.map(([, k]) => k));
      const xy = pts.map(([t, k]) => `${(W - ((now - t) / 180e3) * W).toFixed(1)},${(H - (k / max) * (H - 4)).toFixed(1)}`).join(' ');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', '100%'); svg.setAttribute('height', String(H)); svg.style.display = 'block';
      svg.innerHTML = `<rect width="${W}" height="${H}" fill="rgba(255,255,255,.04)"/>` + (pts.length > 1 ? `<polyline points="${xy}" fill="none" stroke="var(--accent)" stroke-width="2"/>` : '');
      return svg;
    };
    const tile = (label, value, cls) => h('div', { class: 'mon-tile ' + (cls || '') }, h('span', {}, label), h('b', {}, value));
    // when is it safe to end: a match still on, matches still to come, or all done
    const verdict = (s) => {
      if (!lineup || !lineup.length) return s.live ? { cls: '', text: 'No matches on this stream: end it when the programme is over.' } : null;
      const now = lineup.find((m) => m.current && !m.done), ahead = lineup.filter((m) => !m.done), done = lineup.filter((m) => m.done);
      if (now && (now.status === 'Live' || s.live)) return { cls: 'warn', text: `Match on: ${now.name || now.teams.map((t) => t.name).join(' v ')}${now.score ? ' · ' + now.score : ''}. Do not end the stream yet.` };
      if (ahead.length) { const n = ahead[0]; return { cls: 'warn', text: `${ahead.length} match${ahead.length === 1 ? '' : 'es'} still to come – next: ${n.name || n.teams.map((t) => t.name).join(' v ')}${n.time ? ' at ' + String(n.time).slice(0, 5) : ''}.` }; }
      return { cls: 'ok', text: `All ${done.length} match${done.length === 1 ? ' is' : 'es are'} finished: it is safe to end the stream.` };
    };
    const paint = async () => {
      if (!page.isConnected && timer) { clearInterval(timer); return; }
      let r;
      try { r = await api('GET', '/api/streams?team=' + App.team); } catch (e) { page.replaceChildren(pageHead('Stream monitor'), h('div', { class: 'card' }, e.message)); return; }
      const s = r.list.find((x) => x.slug === slug);
      if (!s) { page.replaceChildren(pageHead('Stream monitor'), h('div', { class: 'card' }, 'That stream is not in this team.')); return; }
      const now = Date.now();
      hist.push([now, s.live ? s.kbps || 0 : 0]); while (hist.length && now - hist[0][0] > 200e3) hist.shift();
      if (now - lineAt > 5000) { lineAt = now; try { const w = await api('GET', '/api/watch/' + encodeURIComponent(slug)); lineup = w.lineup || []; } catch (e) { /* keep the last one */ } }
      const d = (App.docs.get(s.parent || s.id) || { data: {} }).data, name = s.title || d.streamTitle || d.name;
      const can = App.canEdit('production'), prodId = s.parent || s.id;
      const weak = s.live && s.kbps > 0 && s.kbps < 800, none = s.live && !s.kbps;
      const v = verdict(s);
      const health = s.live ? (none ? ['bad', 'NO DATA COMING IN'] : weak ? ['warn', 'SIGNAL WEAK'] : ['ok', 'HEALTHY']) : s.closed ? ['', 'ENDED'] : ['bad', 'NO SIGNAL'];
      // the picture: made once, it plays by itself (sound off until you unmute it in the player)
      if (!frame) frame = h('iframe', { src: '/watch/' + encodeURIComponent(slug) + '?embed=1&monitor=1', title: 'Stream picture', allow: 'autoplay; fullscreen', style: { width: '100%', aspectRatio: '16 / 9', border: 0, borderRadius: '8px', background: '#000', display: 'block' } });
      // the scopes and loudness under it (1.21.8): made once too
      if (!scopes) scopes = h('iframe', { class: 'mon-scopes', src: '/scopes?embed=1&slug=' + encodeURIComponent(slug), title: 'Scopes and loudness', allow: 'autoplay' });
      const mark = (fx, on) => async () => {
        try { await api('POST', `/api/productions/${encodeURIComponent(prodId)}/clips?team=${App.team}`, on ? { fixture: fx.id, start: 'now', endOthers: true } : { fixture: fx.id, end: 'now' }); toast(on ? 'Match started in the stream' : 'Match ended in the stream'); lineAt = 0; paint(); } catch (e) { oops(e); }
      };
      const cur = (lineup || []).find((m) => m.current && !m.done), next = (lineup || []).find((m) => !m.done && m !== cur);
      // the picture stays put (moving an iframe reloads it): only the bar and the side are drawn again
      if (!page.querySelector('.mon')) page.replaceChildren(pageHead('Stream monitor', h('a', { class: 'btn', href: '#/streams' }, '← Live streams')),
        h('div', { class: 'mon' }, h('div', { class: 'mon-main' }, frame, h('div', { class: 'mon-bar' }), h('h2', { class: 'mon-h' }, 'Scopes & loudness'), scopes), h('div', { class: 'mon-side' })));
      page.querySelector('.mon-bar').replaceChildren( h('span', { class: 'pill', style: s.live ? { background: '#ff3b3b', color: '#fff' } : {} }, s.live ? 'LIVE' : s.closed ? 'ENDED' : 'OFFLINE'),
              h('b', { class: 'grow' }, name), h('span', { class: 'mon-clock', 'data-since': s.live ? String(s.since) : '' }, s.live ? clock(now - s.since) : '–:––:––'));
      page.querySelector('.mon-side').replaceChildren(
            h('div', { class: 'card mon-health ' + health[0] }, h('div', { class: 'spread' }, h('h2', { style: { margin: 0 } }, 'Signal'), h('span', { class: 'pill ' + health[0] }, health[1])),
              h('div', { class: 'mon-tiles' }, tile('Bitrate', s.live ? (s.kbps / 1000).toFixed(1) + ' Mb/s' : '–', none ? 'bad' : weak ? 'warn' : ''), tile('Watching', String(s.viewers || 0)), tile('Input', s.source || '–'), tile('Drops', String(s.drops || 0), s.drops ? 'warn' : '')),
              spark(), h('div', { class: 'dim small' }, 'Bitrate over the last 3 minutes' + (s.droppedAt ? ` · last drop ${new Date(s.droppedAt).toLocaleTimeString('en-GB')}` : '') + ((s.tracks || []).length ? ' · ' + s.tracks.join(', ') : '')),
              (s.restream || []).length ? h('div', { class: 'small', style: { marginTop: '6px' } }, s.restream.map((x) => h('span', { class: 'pill ' + (x.state === 'live' ? 'ok' : 'warn'), style: { marginRight: '4px' }, title: x.error || x.server }, (x.name || x.server || 'Restream') + ' · ' + (x.state || '')))) : null),
            v ? h('div', { class: 'card mon-verdict ' + v.cls }, h('b', {}, v.cls === 'ok' ? '✓ ' : v.cls === 'warn' ? '● ' : ''), v.text) : null,
            (lineup || []).length ? h('div', { class: 'card' }, h('h2', {}, 'Matches'),
              h('div', { class: 'mon-matches' }, lineup.map((m) => h('div', { class: 'mon-m' + (m === cur ? ' on' : '') + (m.done ? ' done' : '') },
                h('span', { class: 'grow' }, h('b', {}, m.teams.map((t) => t.short || t.name).join(' v ')), h('div', { class: 'dim small' }, m.done ? 'Finished' + (m.score ? ' · ' + m.score : '') : m === cur ? (m.status === 'Live' ? 'On now' : 'Up next') + (m.score ? ' · ' + m.score : '') : [m.date, m.time && String(m.time).slice(0, 5)].filter(Boolean).join(' '))),
                can && !m.done && s.live ? (m === cur && cur.status === 'Live' ? h('button', { class: 'sm', onclick: mark(m, false) }, '■ Match ends') : h('button', { class: 'sm', onclick: mark(m, true) }, '▶ Match starts')) : null)))) : null,
            h('div', { class: 'card' }, h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
              h('a', { class: 'btn sm', href: '/watch/' + encodeURIComponent(slug), target: '_blank', rel: 'noopener' }, 'Watch page ↗'),
              h('a', { class: 'btn sm', href: '/scopes?slug=' + encodeURIComponent(slug), target: '_blank', rel: 'noopener' }, 'Scopes in a window ↗'),
              can && App.mcrPanel ? h('button', { class: 'sm', onclick: () => App.mcrPanel(s) }, 'Master control') : null,
              can && (s.live || !s.closed) ? h('button', { class: 'sm danger', onclick: async () => { if (await endStream(s.id, name)) paint(); } }, 'End stream') : null,
              can && s.closed ? h('button', { class: 'sm', onclick: async () => { if (await reopenStream(s.id)) paint(); } }, 'Open key again') : null)));
    };
    paint();
    timer = setInterval(paint, 2000);
    // the on-air clock ticks between refreshes
    const tick = setInterval(() => { if (!page.isConnected) return clearInterval(tick); const c = page.querySelector('.mon-clock'); if (c && c.dataset.since) c.textContent = clock(Date.now() - Number(c.dataset.since)); }, 500);
    return { el: page };
  };

  // ---- Streaming → Ticket sales (Producers and Admins)
  App.pages.sales = () => {
    const box = h('div', {}, pageHead('Ticket sales'), h('div', { class: 'card dim' }, 'Loading…'));
    const zar = (n) => 'ZAR ' + (Number(n) || 0).toFixed(2);
    api('GET', '/api/sales?team=' + App.team).then((r) => {
      const byItem = new Map();
      for (const x of r.list.filter((y) => y.status === 'Paid')) { const k = x.item; const o = byItem.get(k) || { item: k, n: 0, total: 0 }; o.n++; o.total += Number(x.amount) || 0; byItem.set(k, o); }
      box.replaceChildren(pageHead('Ticket sales'),
        !r.payments ? h('div', { class: 'card' }, h('h2', {}, 'Payments are not switched on'), h('p', { class: 'dim', style: { margin: 0 } }, 'Whoever runs this website adds the PayFast merchant details where it runs (PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY, PAYFAST_PASSPHRASE). Then set a ticket price on a production (Live stream) and optionally a pass on its channel.')) : null,
        r.sandbox ? h('div', { class: 'card' }, h('span', { class: 'pill warn' }, 'PayFast sandbox'), ' Test payments only: no real money moves.') : null,
        h('div', { class: 'card' }, h('div', { style: { display: 'flex', gap: '40px', flexWrap: 'wrap' } },
          h('div', {}, h('div', { class: 'dim small' }, 'Tickets and passes sold'), h('b', { style: { fontSize: '22px' } }, String(r.count))),
          h('div', {}, h('div', { class: 'dim small' }, 'Paid'), h('b', { style: { fontSize: '22px' } }, zar(r.total))),
          h('div', {}, h('div', { class: 'dim small' }, 'PayFast fees'), h('b', { style: { fontSize: '22px' } }, zar(Math.abs(r.fees)))))),
        byItem.size ? h('div', { class: 'card' }, h('h2', {}, 'Per stream / pass'), h('table', { class: 't' }, h('tr', {}, h('th', {}, 'What'), h('th', {}, 'Sold'), h('th', {}, 'Total')),
          [...byItem.values()].map((o) => h('tr', {}, h('td', {}, o.item), h('td', {}, String(o.n)), h('td', {}, zar(o.total)))))) : null,
        h('div', { class: 'card' }, h('h2', {}, 'All payments'), r.list.length ? h('table', { class: 't' }, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'What'), h('th', {}, 'Who'), h('th', {}, 'Amount'), h('th', {}, 'Status')),
          r.list.map((x) => h('tr', {}, h('td', { class: 'nowrap' }, new Date(x.paidAt || x.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })), h('td', {}, x.item),
            h('td', {}, [x.name, x.email].filter(Boolean).join(' · ')), h('td', { class: 'nowrap' }, zar(x.amount)), h('td', {}, h('span', { class: 'pill ' + (x.status === 'Paid' ? 'ok' : x.status === 'Pending' ? '' : 'warn') }, x.status))))) : h('p', { class: 'dim', style: { margin: 0 } }, 'Nothing sold yet.')));
    }).catch((e) => box.replaceChildren(pageHead('Ticket sales'), h('div', { class: 'card' }, e.message)));
    return { el: box };
  };
})();
