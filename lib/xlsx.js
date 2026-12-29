'use strict';
// Excel files without a library (1.62.0), for the players template: a CSV opens in one column in Excel when Windows
// uses ";" between columns (South Africa), so the template is a real .xlsx and uploads may be .xlsx too.
//   write(rows, { sheet, widths }) → Buffer   one sheet; the first row bold and frozen; every cell text (so dates and
//                                              numbers stay as typed)
//   read(buf) → rows [[cell text]]            the first sheet; Excel dates (a number with a date format) → 2008-03-14
const zlib = require('node:zlib');
const { zip } = require('./zip');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const unesc = (s) => String(s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const colIndex = (ref) => { let n = 0; for (const ch of /^[A-Z]+/i.exec(ref)[0].toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

function write(rows, { sheet = 'Sheet1', widths = [] } = {}) {
  const ncols = Math.max(1, ...rows.map((r) => r.length));
  const xml = (s) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s;
  const cols = Array.from({ length: ncols }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${widths[i] || Math.min(40, Math.max(10, ...rows.map((r) => String(r[i] ?? '').length + 2)))}" customWidth="1" style="1"/>`).join('');
  const data = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => (v === '' || v == null ? '' : `<c r="${col(ci)}${ri + 1}" t="inlineStr" s="${ri ? 1 : 2}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`)).join('') + '</row>').join('');
  const name = esc(String(sheet).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet1');
  return zip([
    { name: '[Content_Types].xml', data: xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>') },
    { name: '_rels/.rels', data: xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: 'xl/workbook.xml', data: xml(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
    // styles: 0 normal, 1 text (@), 2 text bold with a grey fill (the header)
    { name: 'xl/styles.xml', data: xml('<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDDDDD"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf numFmtId="49" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs></styleSheet>') },
    { name: 'xl/worksheets/sheet1.xml', data: xml(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${data}</sheetData></worksheet>`) },
  ], { folders: true });
}

// the files in a ZIP (stored or deflated) → Map name → Buffer
function unzip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Not an Excel file');
  const n = buf.readUInt16LE(end + 10), out = new Map();
  let p = buf.readUInt32LE(end + 16);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('The Excel file is damaged');
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + xl + cl;
    if (!/\.(xml|rels)$/i.test(name)) continue;
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(start, start + size);
    out.set(name, method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 64 * 1024 * 1024 }) : method === 0 ? raw : null);
  }
  return out;
}

function read(buf) {
  const files = unzip(buf), get = (n) => (files.get(n) ? files.get(n).toString('utf8') : '');
  const text = (x) => unesc([...x.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => text(m[1]));
  // the first sheet in the workbook's order
  const first = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(get('xl/workbook.xml'));
  const rel = first && new RegExp(`<Relationship\\b[^>]*Id="${first[1]}"[^>]*Target="([^"]+)"`).exec(get('xl/_rels/workbook.xml.rels'));
  const target = rel ? 'xl/' + rel[1].replace(/^\/?xl\//, '').replace(/^\//, '') : [...files.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  const sheet = get(target);
  if (!sheet) throw new Error('No sheet in that Excel file');
  // which styles are dates: the built-in date formats, or a format of its own with d, m and y in it
  const styles = get('xl/styles.xml'), own = {};
  for (const m of styles.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) own[m[1]] = unesc(m[2]);
  const xfs = (/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles) || ['', ''])[1];
  const isDate = [...xfs.matchAll(/<xf\b([^>]*)\/?>/g)].map((m) => { const id = +((/numFmtId="(\d+)"/.exec(m[1]) || [])[1] || 0); return (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (own[id] ? /[dy]/i.test(own[id].replace(/"[^"]*"|\[[^\]]*\]/g, '')) : false); });
  const rows = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number((/\br="(\d+)"/.exec(rm[1]) || [])[1]) || rows.length + 1, cells = [];
    for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1], body = cm[2] || '', ref = (/\br="([A-Z]+)\d+"/i.exec(a) || [])[1];
      const t = (/\bt="(\w+)"/.exec(a) || [])[1] || 'n', s = Number((/\bs="(\d+)"/.exec(a) || [])[1] || 0), v = (/<v>([\s\S]*?)<\/v>/.exec(body) || [])[1];
      let val = t === 's' ? shared[Number(v)] || '' : t === 'inlineStr' ? text(body) : v == null ? '' : unesc(v);
      if (t === 'n' && val !== '' && isDate[s]) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(Number(val) * 86400000)); if (!isNaN(d)) val = d.toISOString().slice(0, 10); }
      cells[ref ? colIndex(ref) : cells.length] = val;
    }
    rows[r - 1] = Array.from(cells, (x) => x ?? '');
  }
  return Array.from(rows, (x) => x || []);
}

module.exports = { write, read };
