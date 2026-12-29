/* Players from a spreadsheet (1.47.0): the team page's "Import players (CSV)". The template's columns:
 *   Name, Surname, Position, Number, Age/date of birth, Team, Headshot URL
 * parse(text)          → { header, rows: [{ line, name, surname, position, number, dob, age, team, headshot }], errors }
 * plan(rows, ctx)      → what happens per row: a new player or an update of one, which team, and problems (no name, a
 *                        date or age that can't be read, a team not found, a bad picture link).
 *   ctx = { players: [{ id, name, surname, sports, dob, teams }], teams: [{ id, names: [lower-case names it goes by], sport }], thisTeam, sport }
 *   1.62.0: a player with the same name is only taken as the same person when it is sure (the Player ID column, already
 *   in this team, or the same date of birth). Otherwise the row asks (ask: true, choices: the players with that name):
 *   the same sport → "update" picked, another sport or another birthday → "new" picked (a cricket squad no longer
 *   overwrites a rugby player who has the same name).
 * grid(rows)           → the same as parse(), for rows already split into cells (an Excel file, read by the server).
 * Commas, semicolons or tabs between columns (Excel in South Africa saves either); quotes as Excel writes them.
 * Rows whose name starts with "Example" are the template's examples and are skipped. UMD: browser and Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlayerCsv = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // 1.49.0: + Nationality, Height, Weight, Graphic name / surname, Batting / Bowling style (cricket)
  const COLUMNS = ['Name', 'Surname', 'Position', 'Number', 'Age/date of birth', 'Team', 'Headshot URL', 'Nationality', 'Height (cm)', 'Weight (kg)', 'Name on graphics', 'Surname on graphics', 'Batting style', 'Bowling style', 'Player ID'];   // 1.62.0: + Player ID (filled in when you download a team)
  const KEYS = { name: /^(first ?name|name|first)$/, surname: /^(surname|last ?name|family ?name|last)$/, position: /^(position|pos)$/,
    number: /^(number|no\.?|#|shirt( number)?|jersey( number)?)$/, dob: /^(age ?\/ ?date of birth|age|date of birth|dob|birthday|born|age or date of birth)$/,
    team: /^(team|squad|side)$/, headshot: /^(headshot( url)?|photo( url)?|picture( url)?|image( url)?|headshot link)$/,
    nationality: /^(nationality|country)$/, height: /^height( ?\(cm\))?$/, weight: /^weight( ?\(kg\))?$/, gfirst: /^(graphic (first )?name|tv name|graphic first|(first )?name on graphics)$/, glast: /^(graphic (sur|last ?)name|tv surname|(sur|last ?)name on graphics)$/,
    bat: /^(batting( style)?|bats)$/, bowl: /^(bowling( style)?|bowls)$/, id: /^(player ?id|id)$/ };

  // one CSV text → rows of cells (RFC 4180 quotes; the separator is guessed from the first line)
  function cells(text) {
    text = String(text || '').replace(/^\uFEFF/, '').replace(/^sep=.?\r?\n/i, '');   // Excel's "sep=," line
    const first = text.split(/\r?\n/)[0] || '';
    const count = (c) => first.split(c).length - 1;
    const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
    const out = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"' && cell === '') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); out.push(row); }
    return out.filter((r) => r.some((c) => String(c).trim() !== ''));
  }

  // "2008-03-14", "14/03/2008", "14-3-2008", "14.03.2008", "14 March 2008", or an age ("17") → { dob } / { age } / null
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const iso = (y, m, d) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 1900 || dt > new Date()) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  function ageOrDob(v) {
    const s = String(v || '').trim();
    if (!s) return {};
    let m;
    if (/^\d{1,2}$/.test(s)) { const a = Number(s); return a >= 3 && a <= 99 ? { age: a } : null; }
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) { const d = iso(+m[1], +m[2], +m[3]); return d ? { dob: d } : null; }
    if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) { const d = iso(+m[3], +m[2], +m[1]); return d ? { dob: d } : null; }   // day first (South Africa)
    if ((m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})$/i.exec(s))) { const mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; const d = mo ? iso(+m[3], mo, +m[1]) : null; return d ? { dob: d } : null; }
    return null;
  }

  function parse(text) { return fromGrid(cells(text)); }
  function fromGrid(grid) {
    grid = (grid || []).map((r) => (r || []).map((c) => (c == null ? '' : String(c)))).filter((r) => r.some((c) => c.trim() !== ''));
    if (!grid.length) return { header: [], rows: [], errors: ['The file is empty'] };
    const head = grid[0].map((c) => String(c).trim().toLowerCase().replace(/\s+/g, ' '));
    const at = {};
    head.forEach((hd, i) => { for (const [k, re] of Object.entries(KEYS)) if (at[k] === undefined && re.test(hd)) at[k] = i; });
    if (at.name === undefined) return { header: grid[0], rows: [], errors: ['No "Name" column: use the template (Download the template)'] };
    const get = (r, k) => (at[k] === undefined ? '' : String(r[at[k]] === undefined ? '' : r[at[k]]).trim());
    const rows = grid.slice(1).map((r, i) => {
      let name = get(r, 'name'), surname = get(r, 'surname');
      if (name && !surname && at.surname === undefined && /\s/.test(name)) { const p = name.split(/\s+/); surname = p.pop(); name = p.join(' '); }
      const ad = ageOrDob(get(r, 'dob'));
      return { line: i + 2, name, surname, position: get(r, 'position'), number: get(r, 'number').replace(/^#/, ''), ageText: get(r, 'dob'),
        dob: ad && ad.dob ? ad.dob : '', age: ad && ad.age ? ad.age : '', badAge: ad === null, team: get(r, 'team'), headshot: get(r, 'headshot'),
        nationality: get(r, 'nationality'), height: get(r, 'height').replace(/\s*cm$/i, ''), weight: get(r, 'weight').replace(/\s*kg$/i, ''), graphicFirstName: get(r, 'gfirst'), graphicLastName: get(r, 'glast'),
        battingStyle: get(r, 'bat'), bowlingStyle: get(r, 'bowl'), id: get(r, 'id') };
    }).filter((r) => !/^example\b/i.test(r.name));
    return { header: grid[0], rows, errors: [] };
  }

  const low = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  function plan(rows, ctx) {
    const seen = new Set();
    return rows.map((r) => {
      const problems = [];
      if (!r.name) problems.push('No name');
      if (r.badAge) problems.push(`"${r.ageText}" is not an age or a date of birth`);
      if (r.headshot && !/^https?:\/\/\S+$/i.test(r.headshot)) problems.push('The headshot is not a web address (https://…)');
      if (r.height && !(Number(r.height) > 50 && Number(r.height) < 260)) problems.push(`Height "${r.height}" is not in cm`);
      if (r.weight && !(Number(r.weight) > 15 && Number(r.weight) < 250)) problems.push(`Weight "${r.weight}" is not in kg`);
      let team = ctx.thisTeam || '', teamFound = true;
      if (r.team) {
        const t = low(r.team);
        const hits = (ctx.teams || []).filter((x) => x.names.includes(t));
        const pick = hits.find((x) => x.id === ctx.thisTeam) || hits.find((x) => ctx.sport && x.sport === ctx.sport) || hits[0];
        if (pick) team = pick.id; else { teamFound = false; problems.push(`No team called "${r.team}"`); }
      }
      if (!team) problems.push('Save the team first, or name a team');
      // 1.62.0: who this row is – sure (Player ID, already in the team, same birthday), likely (same sport) or ask
      const all = ctx.players || [];
      const byId = r.id ? all.find((x) => x.id === r.id) : null;
      const same = all.filter((x) => low(x.name) === low(r.name) && low(x.surname) === low(r.surname));
      const sports = (x) => (x.sports || []).map(low);
      const sure = byId || same.find((x) => team && (x.teams || []).includes(team)) || (r.dob ? same.find((x) => x.dob && x.dob === r.dob) : null);
      const likely = same.filter((x) => !(r.dob && x.dob && x.dob !== r.dob) && (!ctx.sport || !sports(x).length || sports(x).includes(low(ctx.sport))));
      const p = sure || likely[0] || null;
      const ask = !sure && same.length > 0;
      const why = sure ? '' : !same.length ? '' : likely.length ? 'A player with this name is already in the list: the same person?' : 'A player with this name plays another sport or has another birthday: a new player unless you choose them';
      const key = (p ? p.id : low(r.name) + '|' + low(r.surname)) + '|' + team;
      if (!problems.length && seen.has(key)) problems.push('In the file twice');
      seen.add(key);
      return { ...r, teamText: r.team, teamFound, team, player: p ? p.id : '', action: problems.length ? 'skip' : p ? 'update' : 'new', problems, ask: ask && !problems.length, why, choices: (byId ? [byId] : same).map((x) => x.id) };
    });
  }
  // the template: the columns and two example rows (skipped when the file comes back); with a team's players
  // (1.62.0, the Excel download) their rows instead, Player ID filled in so they update the same people
  function sheet(teamName, players) {
    if (players && players.length) return [COLUMNS, ...players.map((p) => COLUMNS.map((c, i) => String([p.name, p.surname, p.position, p.number, p.dob || p.age, teamName, '', p.nationality, p.height, p.weight, p.graphicFirstName, p.graphicLastName, p.battingStyle, p.bowlingStyle, p.id][i] ?? '')))];
    return [COLUMNS, ['Example', 'Player', 'Flyhalf', '10', '2008-03-14', teamName || '', 'https://example.com/headshot.jpg', 'South Africa', '178', '84', 'EXAMPLE', 'PLAYER', 'Right hand bat', 'Right arm medium', ''],
      ['Example', 'Second', 'Scrumhalf', '9', '17', teamName || '', '', '', '', '', '', '', '', '', '']];
  }
  function template(teamName) {
    const q = (v) => (/[",;\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v);
    return sheet(teamName).map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
  }
  return { COLUMNS, cells, ageOrDob, parse, grid: fromGrid, plan, sheet, template };
});
