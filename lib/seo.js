'use strict';
// 1.24.0: search engines and link previews. The website's pages are drawn in the browser, so before 1.24.0 every
// address answered the same empty page titled with the site's name: WhatsApp, Facebook, LinkedIn and X showed a bare
// link, and Google had to run the scripts to learn anything. Now the server writes each public page's own title,
// description, picture (Open Graph + Twitter card), canonical address and structured data (schema.org JSON-LD:
// the company, sports events, teams, apps with their prices, videos) into the page before sending it, and answers
// /robots.txt and /sitemap.xml. Private pages (client portals, riders, …) say noindex.
//
// src (from api.js, only public data): site(), legal(), matches(), catalog(), item(id), channels(), channel(slug),
// streams(), software(), product(slug), plans(slug), plansOn(slug), video(id), series(id), videos()

const NOINDEX = /^\/(client|rider|portal|release|track|account|following|subscriptions|notifications)(\/|$)/;
const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
const LS = new RegExp(String.fromCharCode(0x2028), 'g'), PS = new RegExp(String.fromCharCode(0x2029), 'g');
const ld = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');

function makeSeo(app, src) {
  const cfg = app.config;
  const cache = new Map();
  const cached = async (key, ms, fn) => {
    const c = cache.get(key);
    if (c && Date.now() - c.at < ms) return c.v;
    if (cache.size > 500) cache.clear();
    const v = await fn();
    cache.set(key, { at: Date.now(), v });
    return v;
  };
  const baseOf = (req) => String(cfg.publicUrl || '').replace(/\/+$/, '') || `https://${String((req && req.headers.host) || 'localhost').replace(/[^\w.:-]/g, '')}`;
  const abs = (base, u) => (!u ? '' : /^https?:\/\//.test(u) ? u : base + (u.startsWith('/') ? u : '/media/' + encodeURIComponent(u)));
  const siteName = () => cfg.publicName || cfg.name || 'RFP Manager';
  const defaultDesc = () => (cfg.seo && cfg.seo.description) || `${siteName()}: live sport streams, fixtures and results, teams, videos and broadcast production.`;
  const defaultImage = () => (cfg.seo && cfg.seo.image) || '/brand/rfp-logo.png';

  // the company, for the home page (Google's knowledge panel) and as publisher elsewhere
  async function organization(base) {
    const L = (await src.legal().catch(() => null)) || {};
    const S = cfg.seo || {}, rfp = /^regemarkfp$/i.test(siteName());
    // 1.28.0: a local business (Google's map pack and knowledge panel): where, what it is also called, its other pages
    const o = { '@type': ['Organization', 'LocalBusiness'], '@id': base + '/#org', name: L.tradingAs || siteName(), url: base + '/', logo: abs(base, defaultImage()), image: abs(base, defaultImage()) };
    const alt = S.alternateName || (rfp ? 'Regemark Films + Photography' : ''); if (alt) o.alternateName = alt;
    const same = Array.isArray(S.sameAs) ? S.sameAs : rfp ? ['https://www.youtube.com/@RegemarkFP', 'https://www.instagram.com/regemarkfp/'] : [];
    if (same.length) o.sameAs = same;
    const city = S.city || (rfp ? 'Bloemfontein' : ''), region = S.region || (rfp ? 'Free State' : '');
    if (city) o.areaServed = [{ '@type': 'City', name: city }, { '@type': 'Country', name: 'South Africa' }];
    o.description = S.description || defaultDesc();
    if (L.company && L.company !== o.name) o.legalName = L.company;
    if (L.email) o.email = L.email;
    if (L.phone) o.telephone = L.phone;
    if (L.address) o.address = { '@type': 'PostalAddress', streetAddress: clip(L.address, 200), addressLocality: city || undefined, addressRegion: region || undefined, addressCountry: 'ZA' };
    else if (city) o.address = { '@type': 'PostalAddress', addressLocality: city, addressRegion: region || undefined, addressCountry: 'ZA' };
    if (L.vatNo) o.vatID = L.vatNo;
    return o;
  }
  const crumbs = (base, list) => ({ '@type': 'BreadcrumbList', itemListElement: list.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: base + p })) });

  // what a page is: { title, description, image, type, jsonld[], noindex }
  async function describe(pathname, req) {
    const base = baseOf(req), p = pathname.replace(/\/+$/, '') || '/', seg = p.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    const site = siteName();
    const page = { title: site, description: defaultDesc(), image: defaultImage(), type: 'website', jsonld: [] };
    if (NOINDEX.test(p)) return { ...page, noindex: true };
    if (p === '/') {
      const S = cfg.seo || {}, rfp = /^regemarkfp$/i.test(site);
      page.title = S.homeTitle || (rfp ? `${site} – live streaming & broadcast production in Bloemfontein, South Africa` : `${site} – live sport, streams and production`);
      if (S.homeDescription || rfp) page.description = S.homeDescription || 'Live streaming, multi-camera video production and broadcast graphics for sport, church services, concerts, conferences and corporate events – in Bloemfontein, the Free State and across South Africa. Book RegemarkFP for your next event.';
      page.jsonld.push(await organization(base), { '@type': 'WebSite', '@id': base + '/#site', name: site, url: base + '/', publisher: { '@id': base + '/#org' },
        potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: base + '/browse?q={search_term_string}' }, 'query-input': 'required name=search_term_string' } });
      return page;
    }
    const fixed = { browse: ['Browse', 'Live streams, videos, series and matches on ' + site + '.'], search: ['Search', ''], videos: ['Videos', 'Match videos, highlights and shows on ' + site + '.'],
      matches: ['Matches', 'Fixtures, live scores and results on ' + site + '.'], teams: ['Teams & clubs', 'Teams, clubs and competitions on ' + site + ': fixtures, results and players.'],
      channels: ['Channels', 'Live and on-demand channels on ' + site + '.'], software: ['Software', 'Broadcast and production software by ' + site + ': downloads, plans and updates.'],
      book: ['Book services', 'Book live streaming, video and broadcast production with ' + site + '.'], legal: ['Company information', ''], terms: ['Terms and conditions', ''], privacy: ['Privacy policy', ''], copyright: ['Copyright & take-down notices', ''] };
    if (seg.length === 1 && fixed[seg[0]]) {
      page.title = `${fixed[seg[0]][0]} – ${site}`;
      if (fixed[seg[0]][1]) page.description = fixed[seg[0]][1];
      if (seg[0] === 'search') page.noindex = true;
      return page;
    }
    if (seg[0] === 'match' && seg[1]) {
      const m = (await src.matches().catch(() => [])).find((x) => x.id === seg[1]);
      if (!m) return { ...page, noindex: true };
      if (/\btest(ing)?\s+(purposes|only|match)\b|\bnot a real\b/i.test([m.description, m.name].join(' '))) return { ...page, noindex: true };   // test fixtures stay out of search results (1.28.0)
      const names = (m.teams || []).map((t) => t.long || t.name).filter(Boolean);
      const vs = names.length === 2 ? `${names[0]} vs ${names[1]}` : m.name || 'Match';
      const when = m.date ? new Date(m.date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
      const state = m.status === 'Live' ? 'LIVE' + (m.score ? ': ' + m.score : '') : m.status === 'Completed' ? (m.score ? 'Result: ' + m.score : 'Result') : m.status === 'Cancelled' ? 'Cancelled' : [when, m.time].filter(Boolean).join(', ');
      page.title = `${vs}${m.competition ? ' – ' + m.competition.name : ''} | ${site}`;
      page.description = clip([state, m.venue, m.sport, m.description || (m.watch ? 'Watch it live, with live stats, fan vote and comments.' : 'Live score, stats and fan vote.')].filter(Boolean).join(' · '), 300);
      page.image = (m.competition && m.competition.logo) || ((m.teams || []).find((t) => t.logo) || {}).logo || page.image;
      const start = m.date ? m.date + (m.time ? `T${m.time}:00+02:00` : '') : '';
      const ev = { '@type': 'SportsEvent', name: vs, url: base + p, sport: m.sport || undefined, description: m.description || undefined, image: [abs(base, page.image)],
        eventStatus: 'https://schema.org/' + (m.status === 'Cancelled' ? 'EventCancelled' : m.status === 'Postponed' ? 'EventPostponed' : 'EventScheduled'),
        eventAttendanceMode: 'https://schema.org/' + (m.watch ? 'MixedEventAttendanceMode' : 'OfflineEventAttendanceMode') };
      if (start) ev.startDate = start;
      if (m.venue) ev.location = { '@type': 'Place', name: m.venue, address: m.venue };
      const teams = (m.teams || []).filter((t) => !t.tbc && t.name).map((t) => ({ '@type': 'SportsTeam', name: t.long || t.name, logo: t.logo ? abs(base, t.logo) : undefined }));
      if (teams.length === 2) { ev.homeTeam = teams[0]; ev.awayTeam = teams[1]; ev.competitor = teams; }
      if (m.competition) ev.superEvent = { '@type': 'SportsEvent', name: m.competition.name };
      ev.organizer = { '@id': base + '/#org' };
      if (m.watch) ev.isAccessibleForFree = true;
      page.type = 'article';
      page.jsonld.push(ev, crumbs(base, [['Matches', '/matches'], [vs, p]]));
      return page;
    }
    if (seg[0] === 'team' && seg[1]) {
      const it = await src.item(seg[1]).catch(() => null);
      if (!it) return { ...page, noindex: true };
      const kind = it.kind === 'competition' ? 'competition' : it.kind === 'club' ? 'club' : 'team';
      page.title = `${it.long || it.name} – fixtures, results${kind === 'competition' ? ' and log' : ' and players'} | ${site}`;
      page.description = clip(it.description || `${it.long || it.name}${it.sport ? ' (' + it.sport + ')' : ''} on ${site}: fixtures, live scores, results${kind === 'competition' ? ', the log and teams' : ' and players'}. Follow to get match updates.`, 300);
      page.image = it.logo || page.image;
      page.jsonld.push(kind === 'competition' ? { '@type': 'SportsOrganization', name: it.name, url: base + p, sport: it.sport || undefined, logo: it.logo ? abs(base, it.logo) : undefined }
        : { '@type': kind === 'club' ? 'SportsOrganization' : 'SportsTeam', name: it.long || it.name, url: base + p, sport: it.sport || undefined, logo: it.logo ? abs(base, it.logo) : undefined },
      crumbs(base, [['Teams & clubs', '/teams'], [it.name, p]]));
      return page;
    }
    if (seg[0] === 'c' && seg[1]) {
      const ch = await src.channel(seg[1]).catch(() => null);
      if (!ch) return { ...page, noindex: true };
      page.title = `${ch.name} – live and on demand | ${site}`;
      page.description = clip(ch.description || `Watch ${ch.name} live and on demand on ${site}${ch.category ? ' (' + ch.category + ')' : ''}.`, 300);
      page.image = ch.banner || ch.logo || page.image;
      page.jsonld.push({ '@type': 'Organization', name: ch.name, url: base + p, logo: ch.logo ? abs(base, ch.logo) : undefined, description: ch.description || undefined });
      return page;
    }
    if (seg[0] === 'watch' && seg[1]) {
      const s = (await src.streams().catch(() => [])).find((x) => x.slug === seg[1]);
      if (!s) return page;
      page.title = `${s.live ? '🔴 LIVE: ' : ''}${s.title} | ${site}`;
      page.description = clip(s.description || `${s.live ? 'Live now' : [s.date, s.time].filter(Boolean).join(' ')} on ${(s.channel && s.channel.name) || site}.`, 300);
      page.image = s.poster || (s.channel && (s.channel.banner || s.channel.logo)) || page.image;
      page.type = 'video.other';
      return page;
    }
    if (seg[0] === 'v' && seg[1]) {
      const v = await src.video(seg[1]).catch(() => null);
      if (!v) return { ...page, noindex: true };
      page.title = `${v.title}${v.series ? ' – ' + v.series.title : ''} | ${site}`;
      page.description = clip(v.description || `Watch ${v.title}${v.channel ? ' from ' + v.channel.name : ''} on ${site}.`, 300);
      page.image = v.poster || (v.channel && (v.channel.banner || v.channel.logo)) || page.image;
      page.type = 'video.other';
      const vo = { '@type': 'VideoObject', name: v.title, description: page.description, thumbnailUrl: [abs(base, page.image)], url: base + p };
      if (v.duration > 0) vo.duration = `PT${Math.floor(v.duration / 60)}M${Math.round(v.duration % 60)}S`;
      if (v.uploadDate) vo.uploadDate = v.uploadDate;
      if (v.youtube) vo.embedUrl = 'https://www.youtube.com/embed/' + v.youtube;
      if (vo.uploadDate) page.jsonld.push(vo);   // Google needs the upload date for a video result
      return page;
    }
    if (seg[0] === 's' && seg[1]) {
      const s = await src.series(seg[1]).catch(() => null);
      if (!s) return { ...page, noindex: true };
      page.title = `${s.title} | ${site}`;
      page.description = clip(s.description || `Watch every episode of ${s.title} on ${site}.`, 300);
      page.image = s.poster || page.image;
      return page;
    }
    // 1.61.0: /cg-motion is CG Motion's own page; its prices are shown (and so listed here) once its plans are switched on
    const own = seg[0] === 'cg-motion' && seg.length === 1;
    if ((seg[0] === 'software' && seg[1]) || own) {
      const a = await src.product(own ? 'cg-motion' : seg[1]).catch(() => null);
      if (!a) return { ...page, noindex: true };
      const plans = own && !(await src.plansOn(a.slug).catch(() => false)) ? [] : await src.plans(a.slug).catch(() => []);
      const r = (a.releases || [])[0];
      page.title = `${a.name}${a.tagline ? ' – ' + a.tagline : ''} | ${site}`;
      page.description = clip(a.description || a.tagline || a.ghDescription || `Download ${a.name} by ${site}.`, 300);
      page.image = ((a.media || []).find((m) => !m.hidden) || {}).url || a.icon || page.image;
      const os = [...new Set(((r && r.assets) || []).map((x) => ({ win32: 'Windows', darwin: 'macOS', linux: 'Linux', android: 'Android' })[x.platform] || '').filter(Boolean))];
      const offers = [{ '@type': 'Offer', name: 'Free', price: String(Number(a.price) || 0), priceCurrency: 'ZAR' }]
        .concat(plans.filter((x) => x.price > 0 && !x.hidden && !x.forOnce).map((x) => ({ '@type': 'Offer', name: x.name, price: String(x.price), priceCurrency: 'ZAR', url: base + p })));
      page.jsonld.push({ '@type': 'SoftwareApplication', name: a.name, description: page.description, url: base + p, image: abs(base, page.image), applicationCategory: 'MultimediaApplication',
        operatingSystem: os.join(', ') || undefined, softwareVersion: r ? r.version : undefined, offers, publisher: { '@id': base + '/#org' } }, crumbs(base, own ? [[a.name, p]] : [['Software', '/software'], [a.name, p]]));
      return page;
    }
    if (seg[0] === 'player' && seg[1]) return page;   // the player's own page is fine with the site description; its name comes with the page
    return page;
  }

  function render(html, req, pathname, page) {
    const base = baseOf(req), url = base + (pathname.replace(/\/+$/, '') || '/');
    const image = abs(base, page.image), site = siteName();
    const graph = page.jsonld.filter(Boolean).map((x) => ({ '@context': 'https://schema.org', ...x }));
    const tags = [
      `<meta name="description" content="${esc(page.description)}">`,
      page.noindex ? '<meta name="robots" content="noindex, nofollow">' : `<link rel="canonical" href="${esc(url)}">`,
      `<meta property="og:site_name" content="${esc(site)}">`, `<meta property="og:type" content="${esc(page.type)}">`, `<meta property="og:title" content="${esc(page.title)}">`,
      `<meta property="og:description" content="${esc(page.description)}">`, `<meta property="og:url" content="${esc(url)}">`, `<meta property="og:locale" content="en_ZA">`,
      image ? `<meta property="og:image" content="${esc(image)}">` : '', image ? `<meta property="og:image:alt" content="${esc(page.title)}">` : '',
      `<meta name="twitter:card" content="${image && !/logo/.test(image) ? 'summary_large_image' : 'summary'}">`, `<meta name="twitter:title" content="${esc(page.title)}">`,
      `<meta name="twitter:description" content="${esc(page.description)}">`, image ? `<meta name="twitter:image" content="${esc(image)}">` : '',
      ...graph.map((g) => `<script type="application/ld+json">${ld(g)}</script>`),
    ].filter(Boolean).map((t) => '  ' + t).join('\n');
    const titled = /<title>[^<]*<\/title>/.test(html) ? html.replace(/<title>[^<]*<\/title>/, `<title>${esc(page.title)}</title>`) : html.replace('<head>', `<head>\n  <title>${esc(page.title)}</title>`);
    return titled.replace(/<\/title>/, `</title>\n${tags}`);
  }

  // the page with its tags; a slow lookup never holds the page up (site tags after 1.5 s)
  async function page(html, req, pathname) {
    const key = 'p:' + pathname;
    let pg = null;
    try {
      pg = await Promise.race([cached(key, 60000, () => describe(pathname, req)), new Promise((r) => setTimeout(() => r(null), 1500))]);
    } catch (e) { pg = null; }
    if (!pg) pg = { title: siteName(), description: defaultDesc(), image: defaultImage(), type: 'website', jsonld: [], noindex: NOINDEX.test(pathname) };
    return render(html, req, pathname, pg);
  }

  // robots.txt: the website open to search engines, the Studio / admin / sharing / universe addresses closed
  function robots(req) {
    const host = String((req && req.headers.host) || '').toLowerCase().replace(/:\d+$/, '');
    const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
    const pub = hostOf(cfg.publicUrl);
    if (pub && host && host !== pub && host !== 'www.' + pub) return 'User-agent: *\nDisallow: /\n';
    return ['User-agent: *', 'Allow: /',
      ...['/api/', '/app', '/live/', '/rl/', '/ograf', '/client/', '/rider/', '/portal/', '/release/', '/track/', '/account/', '/following', '/subscriptions', '/notifications', '/search', '/super', '/sharing', '/vodfiles/', '/themefiles/']
        .map((x) => 'Disallow: ' + x), '', `Sitemap: ${baseOf(req)}/sitemap.xml`, ''].join('\n');
  }

  // sitemap.xml: every public page (made at most every 10 minutes)
  async function sitemap(req) {
    const base = baseOf(req);
    return cached('sitemap:' + base, 600000, async () => {
      const urls = [];
      const add = (p, lastmod, freq, prio) => { if (urls.length < 45000) urls.push({ loc: base + p, lastmod, freq, prio }); };
      for (const [p, f, pr] of [['/', 'hourly', '1.0'], ['/matches', 'hourly', '0.9'], ['/browse', 'hourly', '0.8'], ['/teams', 'daily', '0.7'], ['/channels', 'daily', '0.6'], ['/software', 'weekly', '0.6'], ['/book', 'monthly', '0.6'], ['/legal', 'yearly', '0.2'], ['/terms', 'yearly', '0.2'], ['/privacy', 'yearly', '0.2'], ['/copyright', 'yearly', '0.1']]) add(p, '', f, pr);
      const today = new Date().toISOString().slice(0, 10);
      for (const m of await src.matches().catch(() => [])) if (!/\btest(ing)?\s+(purposes|only|match)\b|\bnot a real\b/i.test([m.description, m.name].join(' '))) add('/match/' + encodeURIComponent(m.id), m.date && m.date <= today ? m.date : '', m.status === 'Completed' ? 'monthly' : 'hourly', m.status === 'Live' || (m.date || '') >= today ? '0.8' : '0.5');
      const cat = await src.catalog().catch(() => null);
      if (cat) for (const it of [...(cat.competitions || []), ...(cat.clubs || []), ...(cat.teams || [])]) add('/team/' + encodeURIComponent(it.id), '', 'daily', it.kind === 'competition' ? '0.7' : '0.6');
      for (const c of await src.channels().catch(() => [])) if (c && c.slug) add('/c/' + encodeURIComponent(c.slug), '', 'daily', '0.6');
      for (const v of await src.videos().catch(() => [])) if (v && v.id) add('/v/' + encodeURIComponent(v.id), String(v.start || '').slice(0, 10), 'monthly', '0.5');
      for (const a of await src.software().catch(() => [])) if (a && a.slug) add(a.slug === 'cg-motion' ? '/cg-motion' : '/software/' + encodeURIComponent(a.slug), '', 'weekly', a.slug === 'cg-motion' ? '0.8' : '0.6');
      const x = (s) => esc(s);
      return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls.map((u) => `  <url><loc>${x(u.loc)}</loc>${/^\d{4}-\d\d-\d\d$/.test(u.lastmod) ? `<lastmod>${u.lastmod}</lastmod>` : ''}<changefreq>${u.freq}</changefreq><priority>${u.prio}</priority></url>`).join('\n') + '\n</urlset>\n';
    });
  }

  return { describe, render, page, robots, sitemap, NOINDEX };
}

module.exports = { makeSeo, esc, clip };
