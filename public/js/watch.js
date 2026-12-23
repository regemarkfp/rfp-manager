/* The viewer page: /watch/<stream> (a production's live stream on a channel), and its recordings with ?v=<start>.
 * Live: WebRTC (WHEP) from the streaming server, HLS where WebRTC cannot play. Videos: MP4 from the recordings. */
'use strict';
(() => {
  // replaceChildren / append skip empty parts (null, undefined, false)
  for (const P of [Element.prototype, DocumentFragment.prototype]) for (const name of ['replaceChildren', 'append']) { const orig = P[name]; P[name] = function (...kids) { return orig.apply(this, kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false)); }; }
  // inside the match centre (1.18.0): only the picture
  if (new URLSearchParams(location.search).get('embed') === '1') document.documentElement.classList.add('embed');
  // a match with a stream (1.20.15): /match/<id> is this page, the server says which stream and whether it plays the
  // match's video (a finished match) or the stream itself
  const MP = (() => { try { return JSON.parse((document.querySelector('meta[name="rfp-watch"]') || {}).content || 'null'); } catch (e) { return null; } })();
  const slug = MP ? MP.slug : decodeURIComponent(location.pathname.split('/')[2] || '');
  const matchId = (MP ? MP.m : new URLSearchParams(location.search).get('m')) || '';
  const pageMatch = MP ? MP.match : '';
  const liveHref = (m) => (m && m.page) || '/watch/' + encodeURIComponent(slug);
  const vodStart = new URLSearchParams(location.search).get('v') || (matchId ? 'match' : '');
  let pub = null;
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) e.setAttribute(k, v); }
    for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k);
    return e;
  };
  let info = null, pc = null, playing = false, password = null, retry = null, statsBox = null, statsFor = '';

  // tickets bought without signing in: kept in this browser (and in the ticket email)
  const TKEY = 'rfp-tickets';
  const tickets = () => { try { return JSON.parse(localStorage.getItem(TKEY) || '[]').filter((t) => /^tk_/.test(t)); } catch (e) { return []; } };
  const keepTicket = (t) => { if (!/^tk_/.test(t || '')) return; try { localStorage.setItem(TKEY, JSON.stringify([t, ...tickets().filter((x) => x !== t)].slice(0, 30))); } catch (e) { /* private window */ } };
  const params = new URLSearchParams(location.search);
  if (params.get('ticket')) { keepTicket(params.get('ticket')); params.delete('ticket'); history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : '')); }
  let paidId = params.get('paid') || '';

  const api = async (method, body) => {
    const hd = body ? { 'content-type': 'application/json', 'x-rfp': '1' } : {};
    if (tickets().length) hd['x-rfp-tickets'] = tickets().join(',');
    const r = await fetch('/api/watch/' + encodeURIComponent(slug) + (matchId ? '?m=' + encodeURIComponent(matchId) : vodStart ? '?v=' + encodeURIComponent(vodStart) : ''), { method, credentials: 'same-origin', headers: hd, body: body ? JSON.stringify(body) : undefined });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(out.error || 'Something went wrong'), { status: r.status });
    return out;
  };

  function message(title, text, ...extra) {
    stop();
    const poster = info && info.poster ? el('img', { class: 'poster', src: '/media/' + encodeURIComponent(info.poster), alt: '' }) : null;
    $('stage').replaceChildren(...[poster, el('div', { class: 'msg' }, el('b', {}, title), text ? el('p', {}, text) : null, ...extra)].filter(Boolean));
    $('ctrl').replaceChildren(); $('player').classList.remove('has-bar');
  }
  // the slate: "Technical difficulties" when the signal goes away, "This stream has ended" when it was ended
  let slateKind = '';
  function slateEl(kind) {
    const ch = (info && info.channel) || {}, ended = kind === 'ended';
    if (kind === 'countdown') {                                   // before the stream starts: a countdown to its start time
      const when = new Date(info.startsAt);
      return el('div', { class: 'slate countdown' },
        ch.logo ? el('img', { class: 'slogo', src: imgUrl(ch.logo), alt: ch.name || '' }) : el('img', { class: 'slogo brand', src: '/brand/rfp-logo.png', alt: (info && info.site) || '' }),
        el('b', {}, info.title || 'Starting soon'),
        el('div', { class: 'scount', 'data-count-to': info.startsAt }),
        el('p', {}, when.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })),
        el('p', { class: 'small' }, 'This page starts playing by itself when the stream begins.'));
    }
    return el('div', { class: 'slate' + (ended ? ' ended' : '') },
      ch.logo ? el('img', { class: 'slogo', src: imgUrl(ch.logo), alt: ch.name || '' }) : el('img', { class: 'slogo brand', src: '/brand/rfp-logo.png', alt: (info && info.site) || '' }),
      el('b', {}, ended ? 'This stream has ended' : 'Technical difficulties'),
      el('p', {}, ended ? 'Thank you for watching.' + ((info && (info.videos || []).length) ? ' The recording is below.' : '') : 'We are currently experiencing technical issues. Our technicians are working to resolve the problem – please stay with us, the stream continues here by itself.'),
      ended ? null : el('div', { class: 'sbars' }, el('i'), el('i'), el('i')));
  }
  function showSlate(kind) {
    if (slateKind === kind && $('stage').querySelector(':scope > .slate')) return;      // already up (its music keeps playing)
    const put = () => {
      stop();
      slateKind = kind;
      $('ctrl').replaceChildren(); $('player').classList.remove('has-bar');
      $('stage').replaceChildren(withMusic(slateEl(kind), kind));
    };
    // the picture (or the holding card) was on: the card closes over it and opens on the slate (1.19.0)
    if (cardOn() && !W.busy && ((W.el && W.el.isConnected) || $('stage').querySelector('video'))) { slateKind = kind; wipe(put); } else put();
  }
  // the stream's slate music under the slates this page shows by itself (countdown, technical difficulties); not when it has ended
  function withMusic(slate, kind) {
    if (!info || !info.slateMusic || kind === 'ended') return slate;
    const audio = mediaFor('audio', info.slateMusic, { loop: '', preload: 'auto', src: info.slateMusic });
    const snd = el('button', { class: 'slatesnd', title: 'Music on', 'aria-label': 'Music on', onclick: (e) => { e.stopPropagation(); audio.muted = false; window.RFPPlayer.saveSound(audio); audio.play().catch(() => {}); snd.remove(); } }, '🔈');
    slate.append(audio);
    startAd(audio, window.RFPPlayer.sound().muted, snd, slate);
    // stops when the slate goes
    new MutationObserver((m, o) => { if (!slate.isConnected) { audio.pause(); o.disconnect(); } }).observe(document.getElementById('stage'), { childList: true });
    return slate;
  }

  // the control bar under the picture (player.js); prev / next walk the matches and recordings
  function bar(video, opts) {
    const items = [...(info.matches || []).map((m) => '?m=' + encodeURIComponent(m.fixture)), ...(info.videos || []).map((v) => '?v=' + encodeURIComponent(v.start))];
    const here = matchId ? '?m=' + encodeURIComponent(matchId) : vodStart ? '?v=' + encodeURIComponent(vodStart) : '';
    const i = items.indexOf(here);
    const go = (q) => () => { location.href = '/watch/' + encodeURIComponent(slug) + q; };
    const live = !!opts.live;
    const b = window.RFPPlayer.mount(video, { player: $('player'), live, vod: opts.vod || null, color: (info.channel || {}).color || '', since: live ? info.since : 0, tracks: opts.tracks || null, onUnmute: opts.onUnmute,
      prev: live ? null : i > 0 ? go(items[i - 1]) : null, next: live ? (items.length ? go(items[0]) : null) : i >= 0 && i < items.length - 1 ? go(items[i + 1]) : null,
      prevLabel: 'Previous video', nextLabel: live ? 'Recordings' : 'Next video',
      onList: (items.length || (info.matches || []).length) ? () => $('vids').scrollIntoView({ behavior: 'smooth' }) : null });
    $('ctrl').replaceChildren(b.el); $('player').classList.add('has-bar');
    return b;
  }
  const imgUrl = (id) => (!id ? '' : /^https?:/.test(id) ? id : '/media/' + encodeURIComponent(id));
  const dur = (sec) => { sec = Math.round(sec || 0); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  function header() {
    if (!info) return;
    const vod = vodStart && info.vod;
    document.title = info.title + (info.live && !vod ? ' · LIVE' : '') + (info.site ? ' · ' + info.site : '');
    if (info.site) $('site').textContent = info.site;
    const cc = String((info.channel || {}).color || '');
    if (/^#[0-9a-f]{6}$/i.test(cc)) document.documentElement.style.setProperty('--accent', cc);         // the channel's colour across the page
    $('title').textContent = vod && info.vod.title ? info.vod.title : info.title;
    if (vod && info.vod.title) document.title = info.vod.title + (info.site ? ' · ' + info.site : '');
    $('badge').textContent = vod ? 'VIDEO' : info.live ? 'LIVE' : info.ended ? 'ENDED' : 'OFFLINE';
    $('badge').className = 'badge' + (info.live && !vod ? ' on' : '');
    $('viewers').textContent = vod ? new Date(info.vod.start).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : info.live && info.viewers ? `${info.viewers} watching` : '';
    $('desc').textContent = info.description || '';
    const ch = info.channel || {};
    const subOn = pub && pub.subscribed;
    $('chrow').replaceChildren(el('a', { href: '/c/' + ch.slug }, ch.logo ? el('img', { class: 'logo', src: imgUrl(ch.logo), alt: '' }) : null, el('div', {}, el('b', {}, ch.name || ''), el('div', { class: 'dim small' }, pub ? `${pub.subscribers} subscriber${pub.subscribers === 1 ? '' : 's'}` : ''))),
      el('span', { class: 'sp' }), shareBtn(vod), pub ? el('button', { class: 'sub' + (subOn ? ' on' : ''), onclick: subscribe }, subOn ? 'Subscribed ✓' : 'Subscribe') : null);
    const vids = info.videos || [], mts = info.matches || [];
    const mList = mts.length && !hasLineup() ? [el('h3', {}, 'Matches'), el('div', { class: 'vids' }, mts.map((m) => el('a', { href: '?m=' + encodeURIComponent(m.fixture), class: m.fixture === matchId ? 'on' : '' }, el('b', {}, m.title), el('small', {}, (m.live ? 'so far · ' : '') + dur(m.duration)))))] : [];
    // the match being streamed: live score and stats under the picture (the picture covers them in full screen)
    // the match's own live page: this stream with its stats, the fan vote and comments (1.19.1)
    const mp = '';   // 1.20.15: the match's page is this page (/match/<id>), so no button to it
    let mpl = document.getElementById('mclink');
    if (mp) { if (!mpl) { mpl = el('a', { id: 'mclink', class: 'btn primary mclink' }); $('mstats').before(mpl); } mpl.href = mp; mpl.textContent = (info.card.name || 'Match') + ': match page – stats, squads & comments ›'; } else if (mpl) mpl.remove();
    lineup();
    const sm = !info.needs && window.MatchStats ? pickStats || (!vodStart && info.card && info.card.id) || info.statsMatch || '' : '';
    fans(sm);   // the fan vote for that match, on this page too (1.20.12)
    if (sm !== statsFor) { if (statsBox) statsBox.stop(); statsBox = null; statsFor = sm; $('mstats').replaceChildren(); if (sm) statsBox = window.MatchStats.mount($('mstats'), sm, { noBoard: true, onMissing: () => { $('mstats').replaceChildren(); }, onData: (x) => placeStats(x && x.status === 'Live') }); }
    // 1.20.17: a stream with a match list has no Full stream section – Finished matches replaces it (Ruan)
    $('vids').replaceChildren(...mList, ...(vids.length && !hasLineup() ? [el('h3', {}, mts.length ? 'Full stream' : 'Recordings'), el('div', { class: 'vids' }, info.live ? el('a', { href: liveHref((info.lineup || []).find((m) => m.current)), class: vodStart ? '' : 'on' }, el('b', {}, '● Live now'), el('small', {}, `${info.viewers || 0} watching`)) : null,
      vids.map((v) => el('a', { href: '/watch/' + encodeURIComponent(slug) + '?v=' + encodeURIComponent(v.start), class: v.start === vodStart ? 'on' : '' }, el('b', {}, v.title || new Date(v.start).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })), el('small', {}, (v.title ? new Date(v.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' : '') + dur(v.duration)))))] : []));
  }
  // a live match's numbers sit right under the picture and its channel; otherwise under the fans' vote (1.20.18)
  function placeStats(live) {
    const ms = $('mstats'), fb = document.getElementById('wfans');
    if (live) { if (ms.previousElementSibling !== $('desc')) $('desc').after(ms); }
    else if (fb && fb.nextElementSibling !== ms) fb.after(ms);
  }
  // ---- the fans' corner (1.20.12): who wins (until kick-off) and player of the match, like the match page
  let fansFor = '', fansTimer = null;
  function fans(id) {
    if (id === fansFor) return;
    fansFor = id; clearInterval(fansTimer);
    let box = document.getElementById('wfans');
    if (!id) { if (box) box.remove(); return; }
    if (!box) { box = el('div', { id: 'wfans', class: 'wfans' }); $('mstats').before(box); }
    const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
    const url = '/api/public/match/' + encodeURIComponent(id) + '/fans';
    const paint = (f) => {
      const P = f.predict, Q = f.potm;
      const opt = (k, label) => el('button', { class: 'vote' + (P.mine === k ? ' on' : ''), disabled: P.open ? null : '', onclick: () => vote({ predict: k }) }, el('b', {}, label), P.total ? el('span', { class: 'dim' }, ` ${pct(P.counts[k], P.total)}%`) : null);
      box.replaceChildren(el('h3', {}, 'Fans'),
        el('div', { class: 'dim small' }, P.open ? 'Who wins? (closes at kick-off)' : `Fans predicted (${P.total})`), el('div', { class: 'votes' }, opt('A', f.teams[0] || 'Home'), opt('D', 'Draw'), opt('B', f.teams[1] || 'Away')),
        Q.open || Q.total ? el('div', { class: 'potm' }, el('div', { class: 'dim small' }, Q.open ? `Player of the match: your vote${Q.total ? ` · ${Q.total} so far` : ''}` : `Fans' player of the match (${Q.total} votes)`),
          Q.leader ? el('p', {}, '🏅 ', el('b', {}, (Q.options.find((o) => o.key === Q.leader[0]) || {}).name || ''), ` · ${pct(Q.leader[1], Q.total)}%`) : null,
          Q.open ? el('select', { onchange: (e) => { if (e.target.value) vote({ potm: e.target.value }); } }, el('option', { value: '' }, Q.mine ? 'Change your vote…' : 'Pick a player…'), Q.options.map((o) => el('option', { value: o.key, selected: o.key === Q.mine ? '' : null }, `${o.name} (${o.team})`))) : null) : null);
    };
    const load = () => fetch(url, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((f) => { if (f) paint(f); else box.replaceChildren(); }).catch(() => {});
    const vote = async (b) => {
      const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify(b) });
      if (r.status === 401) { location.href = '/?signin=1&next=' + encodeURIComponent(location.pathname + location.search); return; }
      if (r.ok) paint(await r.json());
    };
    load(); fansTimer = setInterval(load, 30000);
  }
  async function loadPublic() {
    if (!info || !info.channel || info.access !== 'Public') return;
    try { const r = await fetch('/api/public/c/' + encodeURIComponent(info.channel.slug)); if (r.ok) { pub = await r.json(); header(); } } catch (e) { /* no channel page */ }
  }
  // share this stream, replay or match with friends (1.39.0)
  function shareBtn(vod) {
    if (!window.RFPShare) return null;
    const t = vod && info.vod && info.vod.title ? info.vod.title : info.title || '', site = info.site || 'RegemarkFP';
    return window.RFPShare.button({ title: t, text: info.live && !vod ? `Watch ${t} live on ${site}` : `Watch ${t} on ${site}`, url: () => location.href,
      time: () => { const v = !info.live || vod ? document.querySelector('#stage video') : null; return v ? v.currentTime : 0; } });
  }
  async function subscribe() {
    if (!pub.signedIn) { location.href = '/?signin=1&next=' + encodeURIComponent(location.pathname + location.search); return; }
    const r = await fetch('/api/public/subscribe', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify({ channel: info.channel.id, on: !pub.subscribed }) });
    if (r.ok) { pub.subscribed = (await r.json()).subscribed; pub.subscribers += pub.subscribed ? 1 : -1; header(); }
  }
  function playVod() {
    stop();
    const video = el('video', { playsinline: '', preload: 'auto', src: info.vod.url, poster: info.poster ? '/media/' + encodeURIComponent(info.poster) : null });
    const unmute = el('button', { class: 'unmute', onclick: (e) => { e.stopPropagation(); video.muted = false; window.RFPPlayer.saveSound(video); video.play().catch(() => {}); unmute.remove(); } }, '🔊 Tap for sound');
    $('stage').replaceChildren(video);
    const pb = bar(video, { live: false, vod: { url: info.vod.url, duration: info.vod.duration }, onUnmute: () => unmute.remove() });
    playing = true;
    // with the viewer's sound settings; muted only when the browser will not start it with sound (then: tap for sound)
    // a replay of one moment (?at=<seconds>, from the match centre): start there
    const at = Number(new URLSearchParams(location.search).get('at')) || 0;
    if (at > 0) pb.seek(at);
    window.RFPPlayer.playWithSound(video, () => blocked(video));
    beats(video, matchId ? { kind: 'match', match: matchId, title: info.vod.title || '' } : { kind: 'vod', start: info.vod.start });
  }

  // video analytics: every 30 s while the video plays, the website hears that someone is watching (no personal data)
  const SID = (() => { try { let x = sessionStorage.getItem('rfp-sid'); if (!x) { x = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, ''); sessionStorage.setItem('rfp-sid', x); } return x; } catch (e) { return 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36); } })();
  let beatTimer = null;
  function beats(video, what) {
    clearInterval(beatTimer);
    if (new URLSearchParams(location.search).get('monitor') === '1') return;      // the Studio's stream monitor is not a viewer (1.21.7)
    const send = () => {
      if (!video.isConnected) { clearInterval(beatTimer); return; }
      if (video.paused || video.readyState < 2) return;
      fetch('/api/watch/' + encodeURIComponent(slug) + '/beat', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify({ sid: SID, ...what }) }).catch(() => {});
    };
    setTimeout(send, 4000);
    beatTimer = setInterval(send, 30000);
  }

  function stop() { if (pc) { try { pc.close(); } catch (e) { /* closed */ } } pc = null; if (hls) { try { hls.destroy(); } catch (e) { /* gone */ } hls = null; } playing = false; }

  async function playWebRTC() {
    const video = el('video', { autoplay: '', playsinline: '' });
    pc = new RTCPeerConnection({ bundlePolicy: 'max-bundle' });
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });
    const stream = new MediaStream();
    pc.ontrack = (e) => { stream.addTrack(e.track); video.srcObject = stream; };
    const mine = pc;
    pc.onconnectionstatechange = () => { if (mine === pc && ['failed', 'disconnected', 'closed'].includes(pc.connectionState)) again(3000); };
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((resolve) => {                      // the whole offer in one go (no trickle ICE)
      if (pc.iceGatheringState === 'complete') return resolve();
      const t = setTimeout(resolve, 2500);
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); } };
    });
    const headers = { 'content-type': 'application/sdp' };
    if (info.token) headers.authorization = 'Basic ' + btoa('viewer:' + info.token);
    const r = await fetch(info.whep, { method: 'POST', headers, body: pc.localDescription.sdp });
    if (r.status !== 201 && r.status !== 200) throw new Error('WebRTC ' + r.status);
    await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
    show(video);
    // no picture after a few seconds (a blocked network, or video WebRTC cannot show): play HLS instead
    setTimeout(() => { if (mine === pc && !video.videoWidth) { stop(); hlsOnly = true; playHLS(); } }, 7000);
  }

  let hls = null, hlsOnly = false, withTracks = false, tracksBroken = false;
  function playHLS() {
    const video = el('video', { autoplay: '', playsinline: '' });
    const useTracks = !!info.audio && !tracksBroken;
    const src = useTracks ? info.audio.hls : info.hls;
    withTracks = useTracks;
    if (info.poster) video.poster = '/media/' + encodeURIComponent(info.poster);
    // the audio tracks do not play (yet): carry on with the plain stream
    const giveUp = () => { if (!useTracks || tracksBroken) return false; tracksBroken = true; stop(); playHLS(); return true; };
    if (useTracks) setTimeout(() => { if (withTracks && video.isConnected && !video.videoWidth) giveUp(); }, 15000);
    const tok = (u) => (info.token ? u + (u.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(info.token) : u);
    let tracks = null;
    // Safari (Mac, iPhone, iPad) plays HLS itself; everything else through hls.js (Android Chrome's own HLS is unreliable)
    const apple = /Apple/.test(navigator.vendor || '') && canHLS();
    if (apple || (canHLS() && !(window.Hls && window.Hls.isSupported()))) {
      video.src = tok(src); video.onerror = () => { if (!giveUp()) again(4000); };
      if (info.audio && video.audioTracks) tracks = { list: () => [...video.audioTracks].map((t, i) => ({ name: t.label || (info.audio.tracks[i] || {}).name || 'Track ' + (i + 1) })), current: () => [...video.audioTracks].findIndex((t) => t.enabled), pick: (i) => { [...video.audioTracks].forEach((t, j) => { t.enabled = j === i; }); } };
    }
    else if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ enableWorker: false, lowLatencyMode: true, liveSyncDurationCount: 3, manifestLoadingMaxRetry: 20, manifestLoadingRetryDelay: 1500,
        xhrSetup: (xhr, url) => { if (info.token && !/[?&]token=/.test(url)) xhr.open('GET', tok(url), true); } });
      hls.on(window.Hls.Events.ERROR, (ev, d) => { if (d && d.fatal && !giveUp()) again(4000); });
      hls.loadSource(tok(src));
      hls.attachMedia(video);
      const h0 = hls;
      if (info.audio) tracks = { list: () => (h0.audioTracks || []).map((t) => ({ name: t.name, note: (info.audio.tracks.find((x) => x.name === t.name) || {}).team ? 'team' : '' })), current: () => h0.audioTrack, pick: (i) => { h0.audioTrack = i; } };
    } else { message('This browser cannot play the stream', 'Try Chrome, Edge, Firefox or Safari.'); return; }
    show(video, tracks);
    if (tracks && hls) hls.on(window.Hls.Events.AUDIO_TRACKS_UPDATED, () => current && current.paint());
    if (tracks && video.audioTracks) video.audioTracks.addEventListener && video.audioTracks.addEventListener('addtrack', () => current && current.paint());
  }

  // ---- the match card as the holding slide and the wipe between scenes (1.19.0). Before the stream: the card, open, with a
  // countdown. When the picture comes: it closes (the two teams' colours meet at the 20° slant), then the two halves
  // slide away to show the picture. When something comes in (a slate, an advert break, technical difficulties, the
  // end): the halves slide in and close over the picture, then open again on what comes next.
  const W = { el: null, state: 'none', busy: false, key: '' };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const cardOn = () => !!(info && info.card && !vodStart);
  const colour = (v, d) => (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(String(v || '').trim()) ? String(v).trim() : d);
  const UP = (x) => String(x || '').toUpperCase();
  function cardParts(m) {
    const A = m.teams[0] || { name: 'Home' }, B = m.teams[1] || { name: 'Away' }, comp = m.competition || {};
    const tname = (t) => UP(t.long || t.name);
    const side = (t, k) => el('div', { class: 'wc-side ' + k },
      t.logo ? el('img', { class: 'wm', src: imgUrl(t.logo), alt: '' }) : null,
      t.logo ? el('img', { class: 'wc-logo', src: imgUrl(t.logo), alt: t.name || '' }) : m.sportIcon ? el('img', { class: 'wc-logo ph', src: imgUrl(m.sportIcon), alt: '' }) : el('span', { class: 'wc-logo txt' }, UP(t.short || t.name || '').slice(0, 4)));
    const team = (t, k) => el('div', { class: 'wc-team ' + k }, t.ageGroup ? el('span', { class: 'wc-age' }, UP(t.ageGroup)) : null, el('b', { class: tname(t).length > 16 ? 'long' : '' }, tname(t)));
    const at = m.startsAt || (info && info.startsAt) || '';
    const when = m.date ? new Date((m.date || '') + 'T' + (m.time || '12:00')).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(m.time ? { hour: '2-digit', minute: '2-digit' } : {}) }) : '';
    const soon = at && Date.parse(at) > Date.now() - 60e3;
    return [side(A, 'a'), side(B, 'b'),
      el('div', { class: 'wc-mid' },
        comp.logo ? el('img', { class: 'wc-cwm', src: imgUrl(comp.logo), alt: '' }) : null,
        el('div', { class: 'wc-title' }, UP(m.name || comp.title || comp.name || m.sport || 'Match')),
        el('div', { class: 'wc-when' }, [UP(when).replace(',', ' ·'), UP(m.venue)].filter(Boolean).join('  ·  ')),
        el('div', { class: 'wc-names' }, team(A, 'a'), el('i', {}, m.score || 'v'), team(B, 'b')),
        soon ? el('div', { class: 'wc-count' }, el('span', {}, 'STARTS IN'), el('b', { 'data-count-to': at })) : el('div', { class: 'wc-count' }, el('span', {}, m.status === 'Live' ? 'LIVE' : 'STARTING SOON'), el('b', { class: 'sport' }, UP(m.sport))),
        comp.title || comp.name ? el('div', { class: 'wc-comp' }, UP(comp.title || comp.name)) : null)];
  }
  // ---- the matches on this stream (1.20.14): one stream, a video per match. Above the stats: the match on now and the
  // ones still to come (a click shows that match's stats); below them: the finished ones, last finished first, with
  // their length – a click plays that match here, behind a stinger (the two teams' slanted wipe).
  let pickStats = pageMatch && !matchId ? pageMatch : '';
  const more = { ahead: false, done: false };   // 1.20.15: three at a time, MORE shows the rest
  const moreBtn = (k, n) => (n > 0 ? el('button', { type: 'button', class: 'lu-more', onclick: () => { more[k] = !more[k]; lineup(); } }, more[k] ? 'LESS ▴' : `MORE (${n}) ▾`) : null);
  const hasLineup = () => !!(info && !info.needs && (info.lineup || []).length > 1);
  const hm = (m) => (m.time ? String(m.time).slice(0, 5) : '');
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => ymd(new Date());
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); };
  // beside the picture on a computer, under the channel on a phone (Ruan's Updated_Watch, 1.20.16)
  const narrow = window.matchMedia('(max-width: 1000px)');
  if (narrow.addEventListener) narrow.addEventListener('change', () => header());
  function luRow(m, label, extra = {}) {
    const A = m.teams[0] || { name: 'Home' }, B = m.teams[1] || { name: 'Away' };
    const side = (t, k) => el('div', { class: 'lu-t ' + k, style: `--c:${colour(t.color, '#e9e9ea')}` },
      t.logo ? el('img', { src: imgUrl(t.logo), alt: t.name || '' }) : el('span', {}, UP(t.short || t.name || '').slice(0, 3)));
    const nm = (t) => UP(t.long || t.name);
    const long = (nm(A) + nm(B)).length > 26;
    const sh = (t) => UP(t.short || String(t.name || '').split(/\s+/)[0].slice(0, 4));
    return el('button', { type: 'button', class: 'lu' + (extra.cmp ? ' cmp' : '') + (extra.on ? ' on' : '') + (m.current ? ' now' : ''), onclick: extra.onclick, title: extra.title || '' },
      side(A, 'a'),
      el('div', { class: 'lu-m' + (long ? ' long' : '') }, (extra.cmp ? el('div', { class: 'lu-n stack' }, el('b', {}, sh(A)), el('i', {}, 'VS'), el('b', {}, sh(B))) : el('div', { class: 'lu-n' }, el('b', {}, nm(A)), el('i', {}, 'VS'), el('b', {}, nm(B)))), el('div', { class: 'lu-s' }, label, extra.dur ? el('span', { class: 'lu-sd' }, ' · ' + extra.dur) : null)),
      side(B, 'b'));
  }
  function lineup() {
    let top = document.getElementById('wlu'), bot = document.getElementById('wdone');
    if (!hasLineup()) { if (top) top.replaceChildren(); if (bot) bot.replaceChildren(); const c = document.querySelector('.wcol'); if (c) c.classList.remove('has-lu'); return; }
    if (!top) top = el('div', { id: 'wlu', class: 'wlu' });
    const col = document.querySelector('.wcol'), side = !!col && !narrow.matches;
    if (side) { if (top.parentNode !== col) col.append(top); }
    else { const at = document.getElementById('wfans') || $('mstats'); if (top.nextSibling !== at) at.before(top); }
    if (col) col.classList.add('has-lu');
    if (!bot) { bot = el('div', { id: 'wdone', class: 'wlu' }); $('mstats').after(bot); }
    const lu = info.lineup, vid = new Map((info.matches || []).map((v) => [v.fixture, v]));
    const shown = pickStats || (vodStart ? matchId || info.statsMatch : (info.card && info.card.id) || info.statsMatch);
    const pick = (m) => () => { pickStats = m.id; if (pageMatch && m.page && !vodStart) history.replaceState(null, '', m.page); header(); };
    const ahead = lu.filter((m) => !m.done);
    let nextSeen = false;
    const rows = ahead.map((m) => {
      let label;
      const day = !m.date || m.date === today() ? '' : m.date === tomorrow() ? 'TOMORROW ' : new Date(m.date + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase() + ' ';
      if (m.current && (m.status === 'Live' || info.live || (info.card && info.card.running))) label = (m.status === 'Live' || info.live ? 'CURRENT MATCH' : 'UP NEXT') + (m.score && m.status === 'Live' && !side ? ' · ' + m.score : '');
      else if (!nextSeen) { nextSeen = true; label = 'NEXT MATCH' + (hm(m) ? ' - ' + day + hm(m) : ''); }
      else label = day ? day.trim() + (hm(m) ? ' - ' + hm(m) : '') : 'LATER' + (hm(m) ? ' - ' + hm(m) : '');
      if (m.current && label.startsWith('NEXT')) nextSeen = true;
      // watching a finished match: the one on now takes you back to the live stream
      const back = vodStart && m.current && info.live;
      return luRow(m, label, { cmp: side, on: m.id === shown, onclick: back ? () => sting(m, liveHref(m)) : pick(m), title: back ? 'Back to the live stream' : 'Show this match’s stats' });
    });
    // the match on now (or the one picked) and the next three
    const keep = ahead.map((m, i) => i).filter((i) => ahead[i].current || ahead[i].id === shown);
    const nxt = ahead.map((m, i) => i).filter((i) => !keep.includes(i)).slice(0, 3);
    const vis = more.ahead ? rows : rows.filter((r, i) => keep.includes(i) || nxt.includes(i));
    top.replaceChildren(rows.length ? el('h3', {}, 'Matches on this stream') : null, vis, moreBtn('ahead', more.ahead ? 1 : rows.length - vis.length));
    const done = lu.filter((m) => m.done).map((m, i) => ({ m, i, at: Date.parse(m.endedAt || '') || 0 }))
      .sort((x, y) => y.at - x.at || y.i - x.i).map((x) => x.m);
    const doneVis = more.done ? done : done.filter((m, i) => i < 3 || m.id === matchId || m.id === shown);
    bot.replaceChildren(done.length ? el('h3', {}, 'Finished matches') : null, doneVis.map((m) => {
      const v = vid.get(m.id);
      const label = ['FULL TIME', m.score].filter(Boolean).join(' · ');
      const play = v && v.duration > 0 ? () => (m.id === matchId ? pick(m)() : sting(m, m.page || '?m=' + encodeURIComponent(m.id))) : pick(m);
      return el('div', { class: 'lu-done' + (m.id === matchId ? ' playing' : '') }, luRow(m, label, { on: m.id === shown, onclick: play, title: v ? 'Watch this match' : 'Show this match’s stats', dur: v && v.duration > 0 ? (m.id === matchId ? '● NOW ' : '▶ ') + dur(v.duration) : '' }),
        el('button', { type: 'button', class: 'lu-dur', onclick: play, disabled: v && v.duration > 0 ? null : '' }, el('span', {}, m.id === matchId ? '● NOW' : '▶'), el('b', {}, v && v.duration > 0 ? dur(v.duration) : '–:––')));
    }), moreBtn('done', more.done ? 1 : done.length - doneVis.length));
  }
  // the stinger: the two teams wipe in over the picture, the next page opens them again once its video plays
  const SKEY = 'rfp-sting';
  function stingEl(m) {
    const A = m.teams[0] || {}, B = m.teams[1] || {}, comp = m.competition || {};
    return el('div', { class: 'wcard sting gone', 'aria-hidden': 'true', style: `--a:${colour(A.color, '#3a3a3a')};--b:${colour(B.color, '#2a2a2a')};--m:${colour(comp.color, '#1d1d1d')};--mt:${colour(comp.text, '#ffffff')}` }, ...cardParts(m));
  }
  async function sting(m, href) {
    if (document.querySelector('.wcard.sting')) return;
    const s = stingEl(m);
    $('stage').append(s);
    $('player').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    void s.offsetWidth;
    s.className = 'wcard sting';
    try { sessionStorage.setItem(SKEY, JSON.stringify({ m, at: Date.now() })); } catch (e) { /* private window: no stinger on arrival */ }
    await sleep(800);
    location.href = href;
  }
  // arriving behind a stinger: it stays closed until the picture moves, then opens
  let arrived = null;
  try { const x = JSON.parse(sessionStorage.getItem(SKEY) || 'null'); sessionStorage.removeItem(SKEY); if (x && x.m && Date.now() - x.at < 20000) arrived = x.m; } catch (e) { /* none */ }
  function stingIn() {
    if (!arrived) return null;
    const s = stingEl(arrived);
    s.className = 'wcard sting';
    $('stage').append(s);
    let open = false;
    const go = async () => { if (open) return; open = true; await sleep(250); s.className = 'wcard sting gone'; await sleep(900); s.remove(); };
    setTimeout(go, 9000);
    // the player swaps what is on the stage: the stinger stays on top, and opens once a picture moves
    const ob = new MutationObserver(() => {
      if (open) { ob.disconnect(); return; }
      if (!s.isConnected) $('stage').append(s);
      const v = $('stage').querySelector('video');
      if (v && !v.dataset.stung) { v.dataset.stung = '1'; moving(v).then(go); }
    });
    ob.observe($('stage'), { childList: true });
    return { el: s, go };
  }
  let STING = null;
  function cardKey(m) { return JSON.stringify([m.id, m.name, m.score, m.status, m.startsAt, m.teams, m.competition]); }
  // the card on the stage (made when first needed), its content kept up to date
  function ensureCard(first = 'gone') {
    if (!cardOn()) return null;
    const m = info.card;
    if (!W.el) {
      W.el = el('div', { class: 'wcard ' + first, 'aria-hidden': 'true' });
      W.state = first;
    }
    const k = cardKey(m);
    if (k !== W.key) {
      W.key = k;
      const A = m.teams[0] || {}, B = m.teams[1] || {}, comp = m.competition || {};
      W.el.setAttribute('style', `--a:${colour(A.color, '#3a3a3a')};--b:${colour(B.color, '#2a2a2a')};--m:${colour(comp.color, '#1d1d1d')};--mt:${colour(comp.text, '#ffffff')}`);
      W.el.replaceChildren(...cardParts(m));
    }
    if (!W.el.isConnected) $('stage').append(W.el);
    return W.el;
  }
  function wSet(state) { W.state = state; if (W.el) W.el.className = 'wcard ' + state; }
  // the picture is moving (or gave up waiting)
  const moving = (video, max = 8000) => new Promise((res) => {
    if (!video || (!video.paused && video.readyState >= 3)) return res();
    video.addEventListener('playing', () => res(), { once: true });
    setTimeout(res, max);
  });
  // close the card over what is on, change it underneath, open again (to nothing: 'gone', or to the card: 'hold')
  async function wipe(swap, { to = 'gone', ready = null } = {}) {
    if (!ensureCard()) { await swap(); return; }
    if (W.busy) { await swap(); ensureCard(); return; }
    W.busy = true;
    try {
      void W.el.offsetWidth;                                       // from where it is now
      if (W.state !== 'closed') { wSet('closed'); await sleep(700); }
      await swap();
      ensureCard();
      if (ready) await ready();
      await sleep(450);
      wSet(to);
      await sleep(800);
    } finally { W.busy = false; }
  }
  // before the stream (or between): the open card with its countdown, and the stream's slate music under it
  function holdOn() {
    if (!ensureCard('hold')) return false;
    if (W.busy) return true;
    if (W.state === 'hold' && !$('stage').querySelector('video')) return true;
    const clear = () => {
      stop(); slateKind = 'hold';
      $('ctrl').replaceChildren(); $('player').classList.remove('has-bar');
      $('stage').replaceChildren(withMusic(el('div', { class: 'slate wc-hold' }), 'countdown'));
    };
    if (W.state === 'hold' || W.state === 'none') { clear(); wSet('hold'); ensureCard(); return true; }
    wipe(clear, { to: 'hold' });
    return true;
  }
  const canHLS = () => !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
  // WebRTC is quickest, but carries no AAC sound (what OBS and vMix send): then the stream plays as HLS
  const webrtcFits = () => !hlsOnly && !info.audio && typeof RTCPeerConnection === 'function' && !(info.tracks || []).some((t) => /MPEG-4 Audio|AAC/i.test(t));

  let current = null;
  // warp to live (1.54.0): the first time the picture comes up, speed lines rush in and a LIVE tag slams on the 20° slant
  function warp(stage) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = el('div', { class: 'warp', 'aria-hidden': 'true' }, el('i', { class: 'warp-lines' }), el('b', { class: 'warp-tag' }, 'LIVE'));
    stage.append(w);
    setTimeout(() => w.remove(), 1500);
  }
  function show(video, tracks) {
    const first = !playing;
    playing = true;
    if (first) setTimeout(() => { const st = $('stage'); if (st) warp(st); }, 60);
    const unmute = el('button', { class: 'unmute', onclick: (e) => { e.stopPropagation(); video.muted = false; window.RFPPlayer.saveSound(video); video.play().catch(() => {}); unmute.remove(); } }, '🔊 Tap for sound');
    const stage = $('stage'), held = W.el && W.el.isConnected && (W.state === 'hold' || W.state === 'closed') && cardOn();
    const covered = !held && cardOn() && W.state !== 'hold' && stage.querySelector(':scope > .slate, :scope > .msg');
    if (held) {                                                   // the holding card: closes, then opens on the picture
      stage.replaceChildren(video, W.el);
      if (!W.busy) {
        W.busy = true;
        (async () => { try { wSet('closed'); await sleep(700); await moving(video); await sleep(450); wSet('gone'); await sleep(800); } finally { W.busy = false; } })();
      }
    } else if (covered) {                                         // a slate was up: the card closes over it, opens on the picture
      stage.prepend(video);
      wipe(() => { for (const k of [...stage.children]) if (k !== video && k !== W.el && !(M.layer && k === M.layer)) k.remove(); }, { ready: () => moving(video) });
    } else stage.replaceChildren(video, W.el && cardOn() && W.state === 'gone' ? W.el : null);   // kept, ready for the next wipe
    current = bar(video, { live: true, tracks, onUnmute: () => unmute.remove() });
    window.RFPPlayer.playWithSound(video, () => blocked(video));
    slateKind = '';
    // the picture stops coming for a while: the slate over it, gone again as soon as it plays
    let stallT = null, over = null;
    const stalled = () => { clearTimeout(stallT); stallT = setTimeout(() => { if (video.isConnected && !over) { const o = over = withMusic(slateEl('difficulties'), 'difficulties'); wipe(() => { $('stage').insertBefore(o, W.el && W.el.isConnected ? W.el : null); }); } }, 8000); };
    const fine = () => { clearTimeout(stallT); if (over) { const o = over; over = null; wipe(() => o.remove()); } };
    for (const ev of ['waiting', 'stalled']) video.addEventListener(ev, stalled);
    for (const ev of ['playing', 'timeupdate']) video.addEventListener(ev, () => { if (!video.paused && video.readyState >= 3) fine(); });
    beats(video, { kind: 'live' });
  }

  function again(ms) { stop(); clearTimeout(retry); retry = setTimeout(load, ms); }

  async function load() {
    clearTimeout(retry);
    try { info = await api(password === null ? 'GET' : 'POST', password === null ? null : { password }); }
    catch (e) {
      if (e.status === 404) { document.title = 'Not found'; return message('There is no stream at this address.', 'Check the link you were given.'); }
      if (e.status === 403 && password !== null) { password = null; return askPassword(e.message); }
      return message('Cannot reach the website', e.message, el('p', {}, el('button', { onclick: load }, 'Try again')));
    }
    header();
    if (!pub) loadPublic();
    if (chatKey !== chatQuery() + ':' + !!info.needs) { chatKey = chatQuery() + ':' + !!info.needs; loadChat(); }
    if (info.needs === 'password') return askPassword();
    if ((info.needs === 'signin' || info.needs === 'team') && info.expired) return message('This video is no longer public', 'It was open to watch for a limited time after the stream. Members of the production team can still watch it when signed in.', info.needs === 'signin' ? el('p', {}, el('a', { class: 'btn primary', href: '/?signin=1&next=' + encodeURIComponent(location.pathname + location.search) }, 'Sign in')) : null);
    if (info.needs === 'signin') return message('Sign in to watch', 'This stream is for members of the production team.', el('p', {}, el('a', { class: 'btn primary', href: '/?signin=1&next=' + encodeURIComponent(location.pathname + location.search) }, 'Sign in')));
    if (info.needs === 'team') return message('This stream is for its production team', 'Ask the team to add you, or for a link you can use.');
    if (info.needs === 'ticket') { if (paidId) return waitForPayment(); return buy(); }
    if (vodStart) { if (info.vod) { if (!playing) playVod(); return; } return message(matchId ? 'This match video is not ready yet' : 'This recording is no longer here', '', el('p', {}, el('a', { class: 'btn', href: location.pathname }, 'Back to the stream'))); }
    if (!info.streaming) return message('Streaming is not set up on this website yet', '');
    if (!info.live && info.ended) { showSlate('ended'); return; }
    if (!info.live && (info.dropped || slateKind === 'difficulties')) { showSlate('difficulties'); return again(5000); }
    if (!info.live && cardOn() && !info.dropped && holdOn()) return again(5000);     // the match card, open, counting down
    if (!info.live && info.startsAt && Date.parse(info.startsAt) > Date.now() - 30 * 60e3) {
      showSlate('countdown');
      return again(5000);
    }
    if (!info.live) { message('Not live yet', (info.videos || []).length ? 'Watch a recording below, or stay here: it starts playing by itself when the stream begins.' : 'This page starts playing by itself when the stream begins.'); return again(5000); }
    if (playing) { if (W.el && !W.busy && W.state === 'gone') ensureCard(); if (!vodStart && info.audio && !withTracks && !tracksBroken) { stop(); playHLS(); } return; }   // the audio tracks became ready: switch to them
    if (!webrtcFits()) return playHLS();
    try { await playWebRTC(); }
    catch (e) { stop(); playHLS(); }
  }

  // ---- paid streams
  const zar = (n) => 'R ' + Number(n || 0).toFixed(2).replace(/\.00$/, '');
  function buy(problem) {
    const pr = info.price || {};
    if (!info.payments) return message('This stream needs a ticket', 'Tickets are not on sale yet. Try again later.');
    const email = el('input', { type: 'email', placeholder: 'Your email address (the ticket is sent there)', autocomplete: 'email', value: info.email || '' });
    const name = el('input', { type: 'text', placeholder: 'Your name', autocomplete: 'name' });
    const adult = el('input', { type: 'checkbox' });     // 1.45.0: buying without an account: 18 or older
    const giftTo = el('input', { type: 'email', placeholder: 'Their email address (the ticket is sent to them)', style: 'display:none' });
    const gift = el('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center;justify-content:center' }, el('input', { type: 'checkbox', onchange: (e) => { giftTo.style.display = e.target.checked ? '' : 'none'; if (!e.target.checked) giftTo.value = ''; } }), 'Buy it as a gift for someone else');
    const go = async (kind, btn) => {
      btn.disabled = true;
      try {
        const r = await fetch('/api/pay/start', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify({ slug, kind, giftTo: giftTo.value, email: email.value, name: name.value, adult: adult.checked }) });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || 'Could not start the payment');
        const f = el('form', { method: 'POST', action: out.url, style: 'display:none' });
        for (const [k, v] of out.fields) f.append(el('input', { type: 'hidden', name: k, value: v }));
        document.body.append(f); f.submit();
      } catch (e) { btn.disabled = false; buy(e.message); }
    };
    const tBtn = el('button', { class: 'primary', onclick: () => go('ticket', tBtn) }, `Buy a ticket · ${zar(pr.ticket)}`);
    const pBtn = pr.pass ? el('button', { onclick: () => go('pass', pBtn) }, `${(info.channel || {}).name || 'Channel'} pass · ${zar(pr.pass.amount)} for ${pr.pass.days} days`) : null;
    message('This stream needs a ticket', pr.pass ? 'A ticket is for this stream, live and its recordings. A pass covers every paid stream on this channel.' : 'Your ticket is for this stream, live and its recordings afterwards.',
      problem ? el('p', { class: 'err' }, problem) : null,
      info.signedIn ? el('p', { class: 'dim small' }, 'Signed in as ' + info.email + ': the ticket is kept on your account.') : el('div', { class: 'col' }, name, email, el('p', { class: 'dim small' }, el('a', { href: '/?signin=1&next=' + encodeURIComponent(location.pathname) }, 'Sign in'), ' to keep it on your account instead.')),
      info.signedIn ? null : el('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center;justify-content:center' }, adult, "I'm 18 or older"),
      el('div', { class: 'col' }, gift, giftTo),
      el('div', { class: 'row' }, tBtn, pBtn), el('p', { class: 'dim small' }, 'Paid safely with PayFast (card, Instant EFT, SnapScan and more).'));
  }
  async function waitForPayment(tries = 0) {
    message('Checking your payment…', 'This takes a few seconds after PayFast.');
    try {
      const r = await fetch('/api/pay/status/' + encodeURIComponent(paidId));
      const s = await r.json();
      if (s.status === 'Paid') { keepTicket(s.ticket); paidId = ''; history.replaceState(null, '', location.pathname); return load(); }
      if (s.status === 'Failed' || s.status === 'Cancelled') { paidId = ''; return buy('The payment did not go through (' + s.status.toLowerCase() + ').'); }
    } catch (e) { /* try again */ }
    if (tries > 40) { paidId = ''; return message('Your payment is still being processed', 'You get an email with your ticket as soon as PayFast confirms it. You can close this page.'); }
    setTimeout(() => waitForPayment(tries + 1), 3000);
  }

  // ---- comments: a live chat while live, comments on each video. Reading is open; writing needs a sign-in.
  let chatTimer = null, chatKey = '', chatForm = null;
  const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + ' min' : s < 86400 ? Math.floor(s / 3600) + ' h' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  const chatQuery = () => (matchId ? '?m=' + encodeURIComponent(matchId) : vodStart && vodStart !== 'match' ? '?v=' + encodeURIComponent(vodStart) : '');
  async function loadChat() {
    if (!info || info.needs) { $('chat').replaceChildren(); chatForm = null; return; }
    const key = chatQuery(), liveChat = !vodStart;
    let r;
    try { const x = await fetch('/api/watch/' + encodeURIComponent(slug) + '/comments' + key, { credentials: 'same-origin' }); r = await x.json(); if (!x.ok) throw new Error(r.error); } catch (e) { return; }
    const list = el('div', { class: 'clist' }, r.comments.length ? r.comments.map((c) => el('div', { class: 'cm' },
      c.image ? el('img', { class: 'av', src: c.image, alt: '', referrerpolicy: 'no-referrer' }) : el('span', { class: 'av' }, (c.name || '?').slice(0, 1).toUpperCase()),
      el('div', {}, el('b', {}, c.name), el('span', { class: 'when' }, ago(c.at)), (c.mine || r.canModerate) ? el('button', { class: 'rm', title: 'Remove', onclick: async () => { await fetch('/api/comments/' + c.id, { method: 'DELETE', credentials: 'same-origin', headers: { 'x-rfp': '1' } }); loadChat(); } }, '✕') : null,
        el('div', { class: 't' }, c.text)))) : el('p', { class: 'dim small' }, liveChat ? 'No messages yet. Say hello!' : 'No comments yet.'));
    // the form is made once per thread, so typing is not disturbed while the chat refreshes
    if (!chatForm || chatForm.key !== key + ':' + r.signedIn) {
      const input = el('input', { type: 'text', maxlength: 500, placeholder: liveChat ? 'Say something…' : 'Add a comment…' });
      const err = el('p', { class: 'err small' });
      const send = async () => {
        const text = input.value.trim(); if (!text) return;
        const x = await fetch('/api/watch/' + encodeURIComponent(slug) + '/comments' + key, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-rfp': '1' }, body: JSON.stringify({ text }) });
        const o = await x.json().catch(() => ({}));
        if (x.status === 428 && window.RFPAge) { if (await RFPAge.ensure()) send(); return; }
        if (!x.ok) { err.textContent = o.error || 'Could not send'; return; }
        err.textContent = ''; input.value = ''; loadChat();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      chatForm = { key: key + ':' + r.signedIn, el: [r.signedIn ? el('div', { class: 'cform' }, input, el('button', { class: 'primary', onclick: send }, 'Send')) : el('p', { class: 'dim small' }, el('a', { href: '/?signin=1&next=' + encodeURIComponent(location.pathname + location.search) }, 'Sign in'), liveChat ? ' to chat.' : ' to comment.'), err] };
    }
    const prev = $('chat').querySelector('.clist');
    const atEnd = !prev || prev.scrollHeight - prev.scrollTop - prev.clientHeight < 40, top = prev ? prev.scrollTop : 0;
    const title = liveChat ? (info.live ? 'Live chat' : 'Chat') : 'Comments' + (r.comments.length ? ' (' + r.comments.length + ')' : '');
    if (!chatForm.shown || !prev) { chatForm.shown = true; $('chat').replaceChildren(el('h3', {}, title), list, ...chatForm.el); }
    else { $('chat').querySelector('h3').textContent = title; prev.replaceWith(list); }      // the form stays put while typing
    list.scrollTop = atEnd ? list.scrollHeight : top;
    clearTimeout(chatTimer);
    if (liveChat) chatTimer = setTimeout(loadChat, 4000);
  }

  function askPassword(problem) {
    const input = el('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
    const go = () => { password = input.value; load(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    message('This channel needs a password', '', problem ? el('p', { class: 'err' }, problem) : null, input, el('button', { class: 'primary', onclick: go }, 'Watch'));
    setTimeout(() => input.focus(), 50);
  }

  // live badge and viewer count, and noticing when the stream stops or starts
  setInterval(async () => {
    if (!info || info.needs || vodStart) return;
    try {
      const now = await api(password === null ? 'GET' : 'POST', password === null ? null : { password });
      const was = info.live; info = { ...info, ...now }; header();
      if (!was && info.live && !playing) load();
      else if (info.live && playing && info.audio && !withTracks && !tracksBroken) { stop(); playHLS(); }                  // audio tracks ready: switch to them
      else if (!info.live && was) showSlate(info.ended ? 'ended' : 'difficulties');
    } catch (e) { /* next time */ }
  }, 5000);

  // ---- master control (the production's MCR): slates, ad breaks and graphics over the live picture, in this player only.
  // The stream itself (and its recording) stays clean. Times come from the website's clock.
  const M = { state: null, skew: 0, layer: null, slate: null, ad: null, adKey: '', ov: null, ovKey: '', muted: null, aud: null, sq: null, sqKey: '' };
  const srvNow = () => Date.now() + M.skew;
  const liveVideo = () => $('stage').querySelector('video:not(.advid)');
  // the picture's frame inside the player: the incoming video's shape, as big as fits (letterboxed in a portrait
  // full screen). Slates, adverts, graphics and squeeze-backs all sit inside it.
  function fitFrame() {
    const stage = $('stage'), v = liveVideo();
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    const ar = v && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    let w = W, h = W / ar;
    if (h > H) { h = H; w = H * ar; }
    const x = (W - w) / 2, y = (H - h) / 2, set = (k, n) => stage.style.setProperty(k, Math.round(n) + 'px');
    set('--fx', x); set('--fy', y); set('--fw', w); set('--fh', h);
  }
  window.addEventListener('resize', fitFrame);
  document.addEventListener('fullscreenchange', () => setTimeout(fitFrame, 50));
  // a slate with the sound off: the live sound goes, and comes back as it was
  // a smooth change of volume (sound coming back after a slate or an advert, music going)
  function fade(m, to, ms, done) {
    clearInterval(m._fade);
    const from = m.volume, t0 = Date.now();
    m._fade = setInterval(() => { const k = Math.min(1, (Date.now() - t0) / ms); try { m.volume = from + (to - from) * k; } catch (e) { /* read-only (iPhone) */ } if (k >= 1) { clearInterval(m._fade); if (done) done(); } }, 40);
  }
  // may this page play sound yet (the viewer tapped or pressed a key on it)?
  const mayPlaySound = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
  // the live sound back: faded in to the viewer's volume, unless they muted it (or the browser does not allow sound yet)
  function liveSoundBack(v, muted, volume) {
    if (muted) { v.muted = true; return; }
    if (!mayPlaySound()) { v.muted = true; blocked(v); return; }
    clearInterval(v._fade); v.volume = 0; v.muted = false; v.play().catch(() => {});
    fade(v, volume, 1500);
  }
  function muteLive(on) {
    const v = liveVideo();
    if (!v) return;
    if (on && M.muted === null) { M.muted = v.muted; M.mutedVol = v.volume; v.muted = true; }
    else if (!on && M.muted !== null) { liveSoundBack(v, window.RFPPlayer.sound().muted, window.RFPPlayer.sound().volume); M.muted = null; }
  }
  // an advert plays instead of the live sound: the player's volume and mute work on the advert, and whatever the viewer
  // chose there carries back to the live sound afterwards
  // what the viewer hears now (their own choice; a browser that blocked sound counts as no sound yet)
  const soundOn = () => { const v = liveVideo(); return M.aud ? !M.aud.muted : M.muted !== null ? !M.muted : v ? !v.muted : !window.RFPPlayer.sound().muted; };
  function audioTo(target) {
    const v = liveVideo();
    if (target === M.aud) return;
    if (M.aud && v) {
      // the viewer's choice while the advert / music played carries over (muted there = muted here)
      const userMuted = M.aud.muted && !M.aud.dataset.blocked;
      liveSoundBack(v, userMuted || window.RFPPlayer.sound().muted, window.RFPPlayer.sound().volume);
    }
    if (target && v) { clearInterval(v._fade); target.volume = window.RFPPlayer.sound().volume; v.muted = true; }
    M.aud = target || null;
    if (current && current.setAudio) current.setAudio(M.aud);
  }
  function startAd(video, muted, snd, box) {
    video.volume = window.RFPPlayer.sound().volume;
    video.muted = muted;
    video.play().catch(() => { video.muted = true; blocked(video); video.play().catch(() => {}); if (snd && !snd.isConnected) box.append(snd); });
  }
  // the browser would not start it with sound (no tap on the page yet): no button over the picture; the viewer's first
  // tap or key anywhere on the page brings the sound (unless they muted it themselves)
  function blocked(m) { m.dataset.blocked = '1'; }
  function unlock() {
    if (window.RFPPlayer.sound().muted) return;
    for (const m of document.querySelectorAll('video[data-blocked], audio[data-blocked]')) {
      delete m.dataset.blocked;
      if (m === liveVideo() && M.aud) continue;                       // an advert / music has the sound now
      m.muted = false; m.play().catch(() => {});
    }
    for (const b of document.querySelectorAll('.slatesnd')) b.remove();
  }
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);
  // plays a list of adverts on one video element, in step with the website's clock
  function sequence(video, items, startedAt, onStart) {
    let idx = -1;
    const playAt = () => {
      const t = srvNow() - Date.parse(startedAt);
      let acc = 0, p = null;
      for (let i = 0; i < items.length; i++) { const d = items[i].duration * 1000; if (t < acc + d) { p = { i, off: Math.max(0, (t - acc) / 1000) }; break; } acc += d; }
      if (!p || p.i === idx || !video.isConnected && idx >= 0) return;
      const first = idx < 0;
      idx = p.i;
      const seek = () => { if (p.off > 0.5) { try { video.currentTime = p.off; } catch (e) { /* not yet */ } } };
      if (video.getAttribute('src') !== items[p.i].url) { video.src = items[p.i].url; video.addEventListener('loadedmetadata', seek, { once: true }); }
      else if (video.readyState >= 1) seek(); else video.addEventListener('loadedmetadata', seek, { once: true });
      if (first) onStart(); else video.play().catch(() => {});
    };
    video.addEventListener('ended', playAt);
    // a stuck advert (slow connection): try again from where the clock is
    video.addEventListener('error', () => { idx = -2; setTimeout(playAt, 1500); });
    playAt();
  }
  // media loaded ahead (squeeze-back videos and boards, slate music), so they start at once when called
  M.pre = new Map();
  const preBox = el('div', { style: 'position:absolute;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-9px;top:-9px', 'aria-hidden': 'true' });
  function preload(list) {
    if (!preBox.isConnected) document.body.append(preBox);
    const want = new Set((list || []).map((x) => x.url));
    for (const [u, e] of M.pre) if (!want.has(u)) { if (e.removeAttribute) { try { e.removeAttribute('src'); e.load && e.load(); } catch (er) { /* gone */ } } if (e.remove) e.remove(); M.pre.delete(u); }
    for (const x of list || []) {
      if (M.pre.has(x.url)) continue;
      if (x.kind === 'image') { const im = new Image(); im.src = x.url; M.pre.set(x.url, im); continue; }
      const m = el(x.kind === 'audio' ? 'audio' : 'video', { preload: 'auto', playsinline: '', muted: '', src: x.url });
      m.muted = true; preBox.append(m); m.load(); M.pre.set(x.url, m);
    }
  }
  // a loaded-ahead element for this address (taken out of the cache), else a new one
  function mediaFor(tag, url, attrs) {
    const m = M.pre.get(url);
    if (m && m.tagName === tag.toUpperCase()) { M.pre.delete(url); m.remove(); m.muted = false; for (const [k, v] of Object.entries(attrs)) m.setAttribute(k, v); return m; }
    return el(tag, attrs);
  }
  function mcrLayer() {
    if (!M.layer) M.layer = el('div', { class: 'mcr' });
    if (!M.layer.isConnected) $('stage').append(M.layer);
    return M.layer;
  }
  function mcrSlate(sl) {
    const key = sl ? [sl.kind, sl.title, sl.text, sl.mute, sl.music || ''].join('|') : '';
    if (M.slate && M.slate.dataset.key === key) return;
    if (M.slate) { const a = M.slate.audio; if (a) fade(a, 0, 1200, () => { a.pause(); a.removeAttribute('src'); }); M.slate.remove(); M.slate = null; }
    if (!sl) return;
    const ch = (info && info.channel) || {};
    M.slate = el('div', { class: 'slate mslate k-' + sl.kind, 'data-key': key },
      ch.logo ? el('img', { class: 'slogo', src: imgUrl(ch.logo), alt: ch.name || '' }) : el('img', { class: 'slogo brand', src: '/brand/rfp-logo.png', alt: (info && info.site) || '' }),
      el('b', {}, sl.title || 'Please stand by'), sl.text ? el('p', {}, sl.text) : null,
      sl.countTo ? el('div', { class: 'scount', 'data-count-to': sl.countTo }) : el('div', { class: 'sbars' }, el('i'), el('i'), el('i')));
    // music under the slate: a loop, with the viewer's sound settings; the live sound stays off while it plays
    if (sl.music) {
      const audio = mediaFor('audio', sl.music, { loop: '', preload: 'auto', src: sl.music });
      M.slate.audio = audio;
      M.slate.append(audio);
      startAd(audio, !soundOn(), null, null);
    }
    mcrLayer().append(M.slate);
  }
  function mcrAd(ad) {
    const key = ad ? ad.startedAt + '|' + ad.items.map((i) => i.url).join(',') : '';
    if (key === M.adKey) return;
    M.adKey = key;
    if (M.ad) { try { M.ad.video.pause(); } catch (e) { /* gone */ } M.ad.box.remove(); M.ad = null; }
    if (!ad) return;
    const video = el('video', { class: 'advid', playsinline: '', preload: 'auto' });
    const box = el('div', { class: 'adbox' }, video);
    const muted = !soundOn();
    M.ad = { box, video, ad };
    mcrLayer().append(box);
    sequence(video, ad.items, ad.startedAt, () => startAd(video, muted, null, null));
  }
  // squeeze-back: the live picture at three quarters in a corner of the frame; adverts (or a sponsor board) behind it
  function mcrSqueeze(sq) {
    const key = sq ? [sq.startedAt, sq.image, sq.pos, sq.items.map((i) => i.url).join(',')].join('|') : '';
    const stage = $('stage');
    if (key === M.sqKey && (!M.sq || M.sq.bg.isConnected)) return;
    M.sqKey = key;
    // the move in and out is animated (slowly); resizing the window is not
    const anim = () => { stage.classList.add('sqanim'); clearTimeout(M.sqAnimT); M.sqAnimT = setTimeout(() => stage.classList.remove('sqanim'), 1600); };
    if (M.sq) {
      const old = M.sq; M.sq = null; anim();
      // the board stays behind while the picture grows back, then fades
      try { if (old.video) { old.video.muted = true; old.video.pause(); } } catch (e) { /* gone */ }
      setTimeout(() => old.bg.remove(), sq ? 0 : 1400);
    }
    stage.classList.remove('squeeze', 'sq-tl', 'sq-tr', 'sq-bl', 'sq-br');
    if (!sq) return;
    anim();
    stage.classList.add('squeeze', 'sq-' + (sq.pos || 'tr'));
    const bg = el('div', { class: 'sqbg' });
    if (sq.image) bg.append(el('img', { src: imgUrl(sq.image), alt: '' }));
    let video = null;
    if (sq.items.length) {
      video = mediaFor('video', sq.items[0].url, { class: 'advid', playsinline: '', preload: 'auto' });
      bg.append(video);
      const muted = sq.sound === 'live' ? true : !soundOn();
      sequence(video, sq.items, sq.startedAt, () => startAd(video, muted, null, null));
    }
    if (sq.text) bg.append(el('div', { class: 'sqtext' }, sq.text));
    M.sq = { bg, video, sq };
    stage.prepend(bg);
  }
  function mcrOverlays(list) {
    const key = JSON.stringify(list || []);
    if (key === M.ovKey) return;
    M.ovKey = key;
    if (M.ov) M.ov.remove();
    M.ov = el('div', { class: 'ovl' });
    for (const o of list || []) {
      if (o.kind === 'bug') {
        const logos = [o.image, ...(o.images || [])].filter(Boolean);
        // several logos: a rotation, in step for every viewer (by the website's clock)
        const pic = logos.length > 1 ? el('div', { class: 'rot t-' + (o.transition || 'fade'), 'data-every': String(o.every || 10), style: `--rs:${o.speed || 0.8}s` }, logos.map((id) => el('img', { src: imgUrl(id), alt: '' })))
          : logos.length ? el('img', { src: imgUrl(logos[0]), alt: '' }) : null;
        M.ov.append(el('div', { class: 'ov bug ' + o.pos }, pic, o.text ? el('span', {}, o.text) : null));
      }
      else if (o.kind === 'lower') M.ov.append(el('div', { class: 'ov lower ' + (o.pos === 'br' || o.pos === 'tr' ? 'right' : '') }, el('b', {}, o.text), o.sub ? el('span', {}, o.sub) : null));
      else if (o.kind === 'ticker') M.ov.append(el('div', { class: 'ov ticker' }, el('div', { class: 'tk' }, el('span', {}, o.text + (o.sub ? '   •   ' + o.sub : '')))));
      else if (o.kind === 'image' && o.image) M.ov.append(el('img', { class: 'ov image ' + o.pos, src: imgUrl(o.image), alt: o.text || '' }));
    }
    mcrLayer().append(M.ov);
  }
  // every half second: what is on, the frame, the sound. (No countdowns for viewers: those are for the production.)
  function mcrTick() {
    fitFrame();
    const st = M.state, now = srvNow();
    const ad = st && st.ad && Date.parse(st.ad.endsAt) > now ? st.ad : null;
    const sl = st && st.slate && (!st.slate.until || Date.parse(st.slate.until) > now) ? st.slate : null;
    const sq = st && st.squeeze && Date.parse(st.squeeze.endsAt) > now ? st.squeeze : null;
    const on = !!(info && info.live && !info.needs) && !vodStart && !!liveVideo();
    if (on && M.layer && !M.layer.isConnected) $('stage').append(M.layer);        // the picture was started again
    // a slate or an advert break coming or going: the card closes over the picture and opens on the next thing (1.19.0)
    const scene = (on && ad ? 'ad:' + ad.startedAt : '') + '|' + (on && !ad && sl ? [sl.kind, sl.title, sl.text].join('/') : '');
    if (M.scene === undefined || !on) M.scene = scene;
    if (scene !== M.scene && cardOn()) {
      if (!W.busy) { M.scene = scene; const a = on ? ad : null, s = on && !ad ? sl : null; wipe(() => { mcrAd(a); mcrSlate(s); }); }
    } else if (!W.busy || scene === M.scene) { mcrAd(on ? ad : null); mcrSlate(on && !ad ? sl : null); }
    mcrSqueeze(on && !ad && !sl ? sq : null);
    const squeezing = !!(sq && !sl && !ad);
    if (M.wasSq && !squeezing) M.ovHold = Date.now() + 1400 + 3000;
    M.wasSq = squeezing;
    mcrOverlays(on && !ad && !squeezing && Date.now() > (M.ovHold || 0) ? (st && st.overlays) || [] : []);
    const target = M.ad ? M.ad.video : M.slate && M.slate.audio ? M.slate.audio : M.sq && M.sq.video && M.sq.sq.sound !== 'live' ? M.sq.video : null;
    muteLive(on && !target && !!(sl && sl.mute));
    for (const r of document.querySelectorAll('.mcr .rot')) {
      const imgs = r.children, n = imgs.length, every = Number(r.dataset.every) * 1000 || 10000;
      const i = Math.floor(srvNow() / every) % n;
      if (r._i === i) continue;
      for (let k = 0; k < n; k++) { imgs[k].classList.toggle('on', k === i); imgs[k].classList.toggle('out', k === r._i); }
      r._i = i;
    }
    audioTo(on ? target : null);

  }
  async function mcrPoll() {
    if (!info || info.needs || vodStart || !info.live) { M.state = null; return; }
    try {
      const t0 = Date.now();
      const r = await fetch('/api/watch/' + encodeURIComponent(slug) + '/mcr', { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) return;
      const x = await r.json();
      M.skew = x.now - Math.round((t0 + Date.now()) / 2);
      M.state = x;
      preload(x.preload);
    } catch (e) { /* next time */ }
  }
  // countdown slates tick: days, hours, minutes, seconds to their time (by the website's clock when known)
  setInterval(() => {
    for (const c of document.querySelectorAll('[data-count-to]')) {
      const left = Math.ceil((Date.parse(c.dataset.countTo) - (Date.now() + M.skew)) / 1000);
      if (left <= 0) { c.textContent = 'Starting any moment…'; c.classList.add('zero'); continue; }
      const d = Math.floor(left / 86400), hh = Math.floor((left % 86400) / 3600), mm = Math.floor((left % 3600) / 60), ss = left % 60, p2 = (n) => String(n).padStart(2, '0');
      c.textContent = (d ? d + (d === 1 ? ' day ' : ' days ') : '') + (d || hh ? p2(hh) + ':' : '') + p2(mm) + ':' + p2(ss);
      c.classList.remove('zero');
    }
  }, 250);
  // while the picture plays: which match the card shows (the next one once a match ends)
  if (!vodStart) setInterval(async () => { if (!playing || password !== null || !info || !info.card) return; try { const x = await api('GET'); if (x && x.card) info.card = x.card; if (x && x.lineup) info.lineup = x.lineup; } catch (e) { /* next time */ } }, 30000);
  if (!vodStart) { setInterval(mcrPoll, 3000); setInterval(mcrTick, 500); setTimeout(mcrPoll, 800); }

  STING = stingIn();
  load();
})();
