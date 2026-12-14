'use strict';
// Weather at the venue (1.25.0): current conditions, the next hours and the day, for graphics ({weather_…} values, the
// Weather lower third / full frame), Graphics control and the match and production pages.
// Data: OpenWeatherMap. The team's API key is kept on the website only (kv "weather:key:<team>", set by an Admin in
// Settings → Production team → Weather) and never sent back to the app. The website asks OpenWeatherMap; a production
// PC asks the website (with its machine key), so the key never sits on a PC.
// One Call 3.0 (needs the free "One Call by Call" subscription on the key) gives hourly data, the UV index and weather
// warnings; any key also works with the basic current weather + 3-hourly forecast, used when One Call is not open to it.
// A venue's place: its own latitude/longitude, else its city and country looked up once (OpenWeatherMap geocoding).
// Answers are kept 10 minutes per venue, so a match day costs a few hundred calls at most.
const { fail, log } = require('./util');

const KEEP_MS = 10 * 60 * 1000;
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const dirOf = (deg) => (deg === undefined || deg === null || isNaN(deg) ? '' : DIRS[Math.round(((Number(deg) % 360) + 360) % 360 / 22.5) % 16]);
const kmh = (ms) => (ms === undefined || ms === null || isNaN(ms) ? null : Math.round(Number(ms) * 3.6));
const r0 = (v) => (v === undefined || v === null || isNaN(v) ? null : Math.round(Number(v)));
const cap = (s) => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const ISO = { 'south africa': 'ZA', namibia: 'NA', botswana: 'BW', zimbabwe: 'ZW', lesotho: 'LS', eswatini: 'SZ', swaziland: 'SZ', mozambique: 'MZ', kenya: 'KE', zambia: 'ZM',
  'united kingdom': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', ireland: 'IE', australia: 'AU', 'new zealand': 'NZ', india: 'IN', pakistan: 'PK', 'sri lanka': 'LK', bangladesh: 'BD',
  'united states': 'US', usa: 'US', canada: 'CA', 'united arab emirates': 'AE', uae: 'AE', netherlands: 'NL', germany: 'DE', france: 'FR' };

// OpenWeatherMap answers → one shape. tz = seconds from UTC at the venue.
function fromOneCall(j) {
  const c = j.current || {}, w = (c.weather || [])[0] || {}, d0 = (j.daily || [])[0] || {}, h0 = (j.hourly || [])[0] || {};
  return {
    source: 'onecall', tz: Number(j.timezone_offset) || 0,
    now: { temp: r0(c.temp), feels: r0(c.feels_like), desc: cap(w.description), main: w.main || '', code: w.id || 0, icon: w.icon || '', humidity: r0(c.humidity), pressure: r0(c.pressure),
      windKmh: kmh(c.wind_speed), windDeg: r0(c.wind_deg), gustKmh: kmh(c.wind_gust), clouds: r0(c.clouds), uvi: c.uvi === undefined ? null : Math.round(c.uvi * 10) / 10,
      rainMm: c.rain && c.rain['1h'] !== undefined ? Math.round(c.rain['1h'] * 10) / 10 : 0, visibilityKm: c.visibility === undefined ? null : Math.round(c.visibility / 100) / 10,
      pop: h0.pop === undefined ? null : Math.round(h0.pop * 100) },
    sunrise: c.sunrise ? c.sunrise * 1000 : null, sunset: c.sunset ? c.sunset * 1000 : null,
    today: { min: r0(d0.temp && d0.temp.min), max: r0(d0.temp && d0.temp.max), pop: d0.pop === undefined ? null : Math.round(d0.pop * 100), summary: d0.summary || '' },
    next: (j.hourly || []).slice(1, 13).map((x) => ({ t: x.dt * 1000, temp: r0(x.temp), pop: Math.round((x.pop || 0) * 100), desc: cap(((x.weather || [])[0] || {}).description), icon: ((x.weather || [])[0] || {}).icon || '', windKmh: kmh(x.wind_speed) })),
    step: 1,
    // the days ahead (1.26.1, call sheets): date at the venue, low / high, sky, rain chance and amount, wind
    days: (j.daily || []).filter((x) => x && x.dt).slice(0, 8).map((x) => { const wx = (x.weather || [])[0] || {}; return { date: new Date((x.dt + (Number(j.timezone_offset) || 0)) * 1000).toISOString().slice(0, 10),
      min: r0(x.temp && x.temp.min), max: r0(x.temp && x.temp.max), desc: cap(wx.description), main: wx.main || '', icon: wx.icon || '', pop: x.pop === undefined ? null : Math.round(x.pop * 100),
      rainMm: x.rain ? Math.round(x.rain * 10) / 10 : 0, windKmh: kmh(x.wind_speed), windDeg: r0(x.wind_deg), gustKmh: kmh(x.wind_gust), uvi: x.uvi === undefined ? null : Math.round(x.uvi * 10) / 10,
      sunrise: x.sunrise ? x.sunrise * 1000 : null, sunset: x.sunset ? x.sunset * 1000 : null, summary: x.summary || '' }; }),
    alerts: (j.alerts || []).map((a) => ({ event: a.event || '', sender: a.sender_name || '', start: a.start ? a.start * 1000 : null, end: a.end ? a.end * 1000 : null, text: String(a.description || '').slice(0, 600) }))
  };
}
function fromBasic(cur, fc) {
  const w = (cur.weather || [])[0] || {}, m = cur.main || {}, list = (fc && fc.list) || [], tz = Number(cur.timezone) || 0;
  // today's low/high and rain chance from the 3-hourly forecast for the rest of the venue's day
  const day = (t) => new Date(t + tz * 1000).toISOString().slice(0, 10), today = day(Date.now());
  const rest = list.filter((x) => day(x.dt * 1000) === today);
  const temps = rest.map((x) => x.main && x.main.temp).filter((v) => v !== undefined).concat(m.temp === undefined ? [] : [m.temp]);
  return {
    source: 'basic', tz,
    now: { temp: r0(m.temp), feels: r0(m.feels_like), desc: cap(w.description), main: w.main || '', code: w.id || 0, icon: w.icon || '', humidity: r0(m.humidity), pressure: r0(m.pressure),
      windKmh: kmh(cur.wind && cur.wind.speed), windDeg: r0(cur.wind && cur.wind.deg), gustKmh: kmh(cur.wind && cur.wind.gust), clouds: r0(cur.clouds && cur.clouds.all), uvi: null,
      rainMm: cur.rain && cur.rain['1h'] !== undefined ? Math.round(cur.rain['1h'] * 10) / 10 : 0, visibilityKm: cur.visibility === undefined ? null : Math.round(cur.visibility / 100) / 10,
      pop: list[0] && list[0].pop !== undefined ? Math.round(list[0].pop * 100) : null },
    sunrise: cur.sys && cur.sys.sunrise ? cur.sys.sunrise * 1000 : null, sunset: cur.sys && cur.sys.sunset ? cur.sys.sunset * 1000 : null,
    today: { min: temps.length ? r0(Math.min(...temps)) : null, max: temps.length ? r0(Math.max(...temps)) : null, pop: rest.length ? Math.round(Math.max(...rest.map((x) => x.pop || 0)) * 100) : null, summary: '' },
    next: list.slice(0, 8).map((x) => ({ t: x.dt * 1000, temp: r0(x.main && x.main.temp), pop: Math.round((x.pop || 0) * 100), desc: cap(((x.weather || [])[0] || {}).description), icon: ((x.weather || [])[0] || {}).icon || '', windKmh: kmh(x.wind && x.wind.speed) })),
    step: 3, alerts: [], days: daysOf(list, tz)
  };
}
// the 3-hourly forecast (5 days) as days at the venue: low / high, the sky around midday, the highest rain chance, the strongest wind
function daysOf(list, tz) {
  const by = new Map();
  for (const x of list) { const d = new Date((x.dt + tz) * 1000).toISOString().slice(0, 10); if (!by.has(d)) by.set(d, []); by.get(d).push(x); }
  return [...by].map(([date, xs]) => {
    const temps = xs.map((x) => x.main && x.main.temp).filter((v) => v !== undefined);
    const noon = xs.reduce((a, x) => (Math.abs(new Date((x.dt + tz) * 1000).getUTCHours() - 13) < Math.abs(new Date((a.dt + tz) * 1000).getUTCHours() - 13) ? x : a), xs[0]);
    const wx = (noon.weather || [])[0] || {}, windy = xs.reduce((a, x) => ((x.wind && x.wind.speed) > ((a.wind && a.wind.speed) || 0) ? x : a), xs[0]);
    return { date, min: temps.length ? r0(Math.min(...temps)) : null, max: temps.length ? r0(Math.max(...temps)) : null, desc: cap(wx.description), main: wx.main || '', icon: wx.icon || '',
      pop: Math.round(Math.max(...xs.map((x) => x.pop || 0)) * 100), rainMm: Math.round(xs.reduce((a, x) => a + ((x.rain && x.rain['3h']) || 0), 0) * 10) / 10,
      windKmh: kmh(windy.wind && windy.wind.speed), windDeg: r0(windy.wind && windy.wind.deg), gustKmh: kmh(windy.wind && windy.wind.gust), uvi: null, sunrise: null, sunset: null, summary: '', partial: xs.length < 8 };
  });
}
// HH:MM at the venue
const clock = (ms, tz) => (ms ? new Date(ms + (tz || 0) * 1000).toISOString().slice(11, 16) : '');
const iconUrl = (code) => (code ? `https://openweathermap.org/img/wn/${code}@2x.png` : '');

// the {weather_…} values for graphics from one answer (empty strings when there is none)
const KEYS = ['venue', 'city', 'conditions', 'temp', 'temp_c', 'feels', 'desc', 'main', 'icon', 'icon_code', 'humidity', 'wind', 'wind_kmh', 'wind_dir', 'gust_kmh', 'rain_chance', 'rain_mm', 'clouds', 'uv',
  'sunrise', 'sunset', 'min', 'max', 'today', 'alert', 'updated', 'line', 'on'];
function values(w) {
  const o = {};
  for (const k of KEYS) o['weather_' + k] = '';
  for (let i = 1; i <= 6; i++) for (const k of ['time', 'temp', 'rain', 'desc', 'icon', 'wind']) o[`weather_h${i}_${k}`] = '';
  if (!w || !w.now) { o.weather_on = '0'; return o; }
  const n = w.now, deg = (v) => (v === null || v === undefined ? '' : v + '°');
  o.weather_on = '1';
  o.weather_venue = w.venue ? String(w.venue.name || '').toUpperCase() : '';
  o.weather_city = w.venue ? String(w.venue.city || '').toUpperCase() : '';
  o.weather_conditions = String(n.main || n.desc || '').toUpperCase();   // one word for graphics: CLEAR, CLOUDS, RAIN, THUNDERSTORM …
  o.weather_temp = deg(n.temp); o.weather_temp_c = n.temp === null ? '' : String(n.temp); o.weather_feels = deg(n.feels);
  o.weather_desc = n.desc; o.weather_main = n.main; o.weather_icon = iconUrl(n.icon); o.weather_icon_code = n.icon;
  o.weather_humidity = n.humidity === null ? '' : n.humidity + '%';
  o.weather_wind = n.windKmh === null ? '' : `${n.windKmh} km/h ${dirOf(n.windDeg)}`.trim();
  o.weather_wind_kmh = n.windKmh === null ? '' : String(n.windKmh); o.weather_wind_dir = dirOf(n.windDeg); o.weather_gust_kmh = n.gustKmh === null ? '' : String(n.gustKmh);
  o.weather_rain_chance = n.pop === null ? '' : n.pop + '%'; o.weather_rain_mm = n.rainMm ? n.rainMm + ' mm' : '0 mm';
  o.weather_clouds = n.clouds === null ? '' : n.clouds + '%'; o.weather_uv = n.uvi === null ? '' : String(n.uvi);
  o.weather_sunrise = clock(w.sunrise, w.tz); o.weather_sunset = clock(w.sunset, w.tz);
  o.weather_min = deg(w.today.min); o.weather_max = deg(w.today.max);
  o.weather_today = [w.today.min !== null ? `Low ${w.today.min}°` : '', w.today.max !== null ? `High ${w.today.max}°` : '', w.today.pop !== null ? `Rain ${w.today.pop}%` : ''].filter(Boolean).join(' · ');
  o.weather_alert = w.alerts && w.alerts[0] ? w.alerts[0].event : '';
  o.weather_updated = clock(w.at, w.tz);
  o.weather_line = [deg(n.temp), n.desc, o.weather_wind ? 'Wind ' + o.weather_wind : '', n.pop !== null ? `Rain ${n.pop}%` : ''].filter(Boolean).join(' · ');
  (w.next || []).slice(0, 6).forEach((x, i) => {
    o[`weather_h${i + 1}_time`] = clock(x.t, w.tz); o[`weather_h${i + 1}_temp`] = deg(x.temp); o[`weather_h${i + 1}_rain`] = x.pop + '%';
    o[`weather_h${i + 1}_desc`] = x.desc; o[`weather_h${i + 1}_icon`] = iconUrl(x.icon); o[`weather_h${i + 1}_wind`] = x.windKmh === null || x.windKmh === undefined ? '' : x.windKmh + ' km/h';
  });
  return o;
}

function makeWeather(app) {
  const cfg = () => app.config.weather || {};
  const apiBase = () => String(cfg().api || 'https://api.openweathermap.org').replace(/\/+$/, '');
  const keyOf = async (team) => String((await app.store.kvGet('weather:key:' + team)) || '');
  const cache = new Map();      // venue id → { at, data } (answers), or { at, error }
  const busy = new Map();       // venue id → the request in flight
  const get = (id) => { const d = id && app.cache && app.cache.get(id); return d && !d.deleted ? d : null; };
  let onChange = null;

  async function owm(path, key) {
    const r = await fetch(apiBase() + path + (path.includes('?') ? '&' : '?') + 'appid=' + encodeURIComponent(key), { signal: AbortSignal.timeout(15000) });
    let j = null; try { j = await r.json(); } catch { /* not JSON */ }
    if (!r.ok) throw Object.assign(new Error((j && j.message) || ('OpenWeatherMap answered ' + r.status)), { status: 424, upstream: r.status });   // 424 not 502 (Cloudflare swaps a 502 for its own Bad Gateway page and the message is lost); not OpenWeatherMap's 401 to the app
    return j;
  }
  // a venue's place: its own lat/lon, else found from city + country (kept in kv so it is looked up once)
  async function placeOf(venue, key) {
    const v = venue.data || {};
    const lat = parseFloat(v.lat), lon = parseFloat(v.lon);
    if (!isNaN(lat) && !isNaN(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon, how: 'venue' };
    const city = String(v.city || '').trim(), country = String(v.country || '').trim();
    const cc = ISO[country.toLowerCase()] || (country.length === 2 ? country.toUpperCase() : '');
    const queries = [city && [city, cc].filter(Boolean).join(','), city, [v.name, cc].filter(Boolean).join(',')].filter(Boolean);
    if (!queries.length) fail(400, 'Give the venue a city (or its latitude and longitude) for its weather');
    const ck = 'weather:geo:' + queries[0].toLowerCase();
    const known = await app.store.kvGet(ck);
    if (known && known.lat !== undefined) return Object.assign({ how: 'city' }, known);
    for (const q of queries) {
      const r = await owm('/geo/1.0/direct?limit=1&q=' + encodeURIComponent(q), key);
      if (Array.isArray(r) && r[0]) { const p = { lat: r[0].lat, lon: r[0].lon, found: [r[0].name, r[0].state, r[0].country].filter(Boolean).join(', ') }; await app.store.kvSet(ck, p); return Object.assign({ how: 'city' }, p); }
    }
    fail(404, `OpenWeatherMap does not know "${queries[0]}": add the venue's latitude and longitude`);
  }
  // on the website: ask OpenWeatherMap (One Call first, the basic API when the key has no One Call)
  async function fetchDirect(team, venue) {
    const key = await keyOf(team);
    if (!key) fail(409, 'No weather key yet: an Admin adds the OpenWeatherMap key in Settings → Production team → Weather');
    const p = await placeOf(venue, key), ll = `lat=${p.lat}&lon=${p.lon}&units=metric`;
    let data;
    try { data = fromOneCall(await owm('/data/3.0/onecall?exclude=minutely&' + ll, key)); } catch (e) {
      if (e.upstream !== 401 && e.upstream !== 403) throw e;
      const [cur, fc] = await Promise.all([owm('/data/2.5/weather?' + ll, key), owm('/data/2.5/forecast?' + ll, key).catch(() => null)]);
      data = fromBasic(cur, fc);
    }
    data.venue = { id: venue.id, name: venue.data.graphicName || venue.data.name || '', city: venue.data.city || '', lat: p.lat, lon: p.lon, how: p.how, found: p.found || '' };
    data.at = Date.now();
    return data;
  }
  // on a production PC: ask the website
  async function fetchViaSite(team, venue) {
    if (!app.sync || !app.sync.linked || !app.sync.linked()) fail(409, 'This PC is not linked to the website: weather comes from there');
    const r = await app.sync.call('GET', `/api/weather?team=${encodeURIComponent(team)}&venue=${encodeURIComponent(venue.id)}`);
    return (await r.json()).weather;
  }
  // the weather at a venue: kept 10 minutes; fresh = true asks again now
  async function forVenue(team, venueId, fresh) {
    const venue = get(venueId) || (app.store && await app.store.get(venueId));
    if (!venue || venue.deleted || venue.type !== 'venue') fail(404, 'Venue not found');
    if (venue.team && team && venue.team !== team) fail(404, 'Venue not found');
    const k = venue.id, had = cache.get(k);
    if (!fresh && had && had.data && Date.now() - had.at < KEEP_MS) return had.data;
    if (busy.has(k)) return busy.get(k);
    const job = (app.isLocal ? fetchViaSite : fetchDirect)(team || venue.team, venue).then((data) => {
      cache.set(k, { at: Date.now(), data }); busy.delete(k);
      if (onChange) onChange(k);
      return data;
    }, (e) => {
      busy.delete(k);
      cache.set(k, { at: Date.now(), data: had && had.data, error: e.message });
      if (had && had.data) return had.data;       // the last answer is better than nothing on air
      throw e;
    });
    busy.set(k, job);
    return job;
  }
  // the venue of a match: its own, else the home team's ground
  function venueOfFixture(fx) {
    if (!fx) return '';
    const f = fx.data || {};
    if (f.venue && get(f.venue)) return f.venue;
    const t1 = get(f.team1), club = t1 && (t1.type === 'club' ? t1 : get(t1.data.club));
    return club && club.data && club.data.defaultVenue && get(club.data.defaultVenue) ? club.data.defaultVenue : '';
  }
  // the same for a page on the website, where the records are in the database rather than the PC's cache
  async function venueOfFixtureAsync(fx) {
    if (!fx) return '';
    const g = async (id) => { if (!id) return null; const d = get(id) || (app.store ? await app.store.get(id) : null); return d && !d.deleted ? d : null; };
    const f = fx.data || {};
    if (f.venue && await g(f.venue)) return f.venue;
    const t1 = await g(f.team1), club = t1 && (t1.type === 'club' ? t1 : await g(t1.data.club));
    return club && club.data && club.data.defaultVenue && await g(club.data.defaultVenue) ? club.data.defaultVenue : '';
  }
  // graphics: the {weather_…} values for the match on air, from what is kept (asks again in the background when older than 10 minutes)
  function vars(fx) {
    const id = venueOfFixture(fx);
    if (!id) return values(null);
    const had = cache.get(id);
    if ((!had || Date.now() - had.at >= KEEP_MS) && !busy.has(id)) forVenue(fx.team, id).catch((e) => log('Weather:', e.message));
    return values(had && had.data);
  }
  // the state for Graphics control and pages: { venue, weather, error }
  function stateFor(fx) {
    const id = venueOfFixture(fx), had = id ? cache.get(id) : null;
    return { venue: id, weather: had && had.data ? had.data : null, error: had && had.error ? had.error : '' };
  }
  async function hasKey(team) { return !!(await keyOf(team)); }
  async function setKey(team, key, test) {
    key = String(key || '').trim();
    if (key && !/^[A-Za-z0-9]{16,64}$/.test(key)) fail(400, 'That does not look like an OpenWeatherMap API key (letters and numbers)');
    if (key && test !== false) {
      // a key that OpenWeatherMap refuses is not kept (new keys can take a little while to start working)
      try { await owm('/data/2.5/weather?q=London&units=metric', key); } catch (e) { fail(400, e.upstream === 401 ? 'OpenWeatherMap does not accept this key (yet): new keys can take up to two hours to work' : e.message); }
    }
    if (key) await app.store.kvSet('weather:key:' + team, key); else await app.store.kvSet('weather:key:' + team, '');
    for (const [k] of cache) cache.delete(k);
    return { set: !!key };
  }
  // a venue's place for other services (lightning): its lat/lon, else the city looked up with the team's OpenWeatherMap key
  async function place(team, venue) {
    const v = venue.data || {}, lat = parseFloat(v.lat), lon = parseFloat(v.lon);
    if (!isNaN(lat) && !isNaN(lon)) return { lat, lon, how: 'venue' };
    const key = await keyOf(team);
    if (!key) fail(409, 'Give the venue its latitude and longitude (Venue → Location), or add the OpenWeatherMap key so it can be found from the city');
    return placeOf(venue, key);
  }
  // the forecast for a day at a venue (1.26.1, call sheets): { day } or { reason } – OpenWeatherMap forecasts about a week ahead
  async function forecast(team, venueId, date) {
    if (!venueId || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { reason: 'no venue or date' };
    let data;
    try { data = await me.forVenue(team, venueId); } catch (e) { return { reason: e.message }; }
    const days = (data && data.days) || [], day = days.find((d) => d.date === date);
    if (day) return { day, tz: data.tz || 0, venue: data.venue };
    const last = days.length ? days[days.length - 1].date : '';
    return { reason: last && date > last ? 'too far ahead' : 'past', last };
  }
  // weather map tiles (1.28.0): OpenWeatherMap's map layers through the website (the key stays there), kept 10 minutes
  const TILE_LAYERS = new Set(['precipitation_new', 'clouds_new', 'wind_new', 'temp_new', 'pressure_new']);
  const tiles = new Map();
  async function tile(team, layer, z, x, y) {
    z = Number(z); x = Number(x); y = Number(y);
    if (!TILE_LAYERS.has(layer) || !Number.isInteger(z) || z < 0 || z > 12 || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) fail(400, 'Not a weather map tile');
    const k = `${team}|${layer}|${z}|${x}|${y}`, had = tiles.get(k);
    if (had && Date.now() - had.at < 10 * 60000) return had.buf;
    let buf;
    if (app.isLocal) {
      if (!app.sync || !app.sync.linked || !app.sync.linked()) fail(409, 'This PC is not linked to the website: the weather map comes from there');
      buf = Buffer.from(await (await app.sync.call('GET', `/api/weather/tile/${layer}/${z}/${x}/${y}?team=${encodeURIComponent(team)}`)).arrayBuffer());
    } else {
      const key = await keyOf(team);
      if (!key) fail(409, 'No weather key yet: an Admin adds the OpenWeatherMap key in Settings → Production team → Weather');
      const base = String((app.config.weather || {}).tiles || 'https://tile.openweathermap.org').replace(/\/+$/, '');
      const r = await fetch(`${base}/map/${layer}/${z}/${x}/${y}.png?appid=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw Object.assign(new Error('OpenWeatherMap map answered ' + r.status), { status: 424, upstream: r.status });
      buf = Buffer.from(await r.arrayBuffer());
    }
    tiles.set(k, { at: Date.now(), buf });
    if (tiles.size > 600) tiles.delete(tiles.keys().next().value);
    return buf;
  }
  const me = { tile, forecast, forVenue, vars, stateFor, venueOfFixture, venueOfFixtureAsync, place, hasKey, setKey, values, on: (fn) => { onChange = fn; } };
  return me;
}

module.exports = { makeWeather, values, fromOneCall, fromBasic, dirOf, clock };
