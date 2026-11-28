'use strict';
// Vercel in front of the website (1.10.0): the public website's address (regemarkfp.com) points at Vercel, and Vercel passes
// every request on to this server through another address (the origin, e.g. origin.regemarkfp.com on the Cloudflare
// tunnel). See deploy/vercel/. Vercel adds a secret header (x-rfp-edge = config edge.secret / RFP_EDGE_SECRET); only then is
// the request treated as coming from the visitor's own address:
//   - Host becomes x-forwarded-host (the website's name, so sign-in cookies, links and sharing./universe. routing work)
//   - x-forwarded-proto https, x-forwarded-for the visitor's IP (x-real-ip)
//   - Vercel's CDN keeps only what is safe to keep: fonts and logos; everything else follows this server's Cache-Control
//     (no-store / no-cache), and nothing that sets a cookie is kept
//   - pages get a cookie rfp_ws=<edge.wsHost>: Vercel does not pass WebSockets on, so the Studio, live and Rocket League
//     pages open their live connection straight to that address (the origin) instead
// Without the secret (a direct visit, or someone faking the headers) nothing changes.
const crypto = require('node:crypto');

const HOST = /^[a-z0-9.-]{1,253}(?::\d{1,5})?$/;
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function makeEdge(cfg) {
  const conf = () => cfg.edge || {};
  return function edge(req, res) {
    const got = req.headers['x-rfp-edge'];
    if (got !== undefined) delete req.headers['x-rfp-edge'];          // never passed further (logs, relays)
    const secret = String(conf().secret || '');
    if (!secret || !got || !same(got, secret)) return false;
    const fh = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    if (HOST.test(fh)) req.headers.host = fh;
    req.headers['x-forwarded-proto'] = 'https';
    const ip = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0]).trim();
    if (ip && /^[0-9a-f:.]{2,45}$/i.test(ip)) req.headers['x-forwarded-for'] = ip;
    req.rfpEdge = true;
    const path = String(req.url || '').split('?')[0];
    const wsHost = String(conf().wsHost || '').trim().toLowerCase();
    const page = req.method === 'GET' && /text\/html/.test(String(req.headers.accept || ''));
    const writeHead = res.writeHead;
    res.writeHead = function (status, ...rest) {
      try {
        const given = rest.find((x) => x && typeof x === 'object' && !Array.isArray(x)) || {};
        const pick = (name) => { const k = Object.keys(given).find((x) => x.toLowerCase() === name); return k ? given[k] : res.getHeader(name); };
        const cookie = pick('set-cookie'), cc = String(pick('cache-control') || '');
        // what Vercel's CDN may keep
        let cdn = 'private, no-store';
        if (!cookie && status === 200 && !/private|no-store/.test(cc)) {
          if (/^\/fonts\//.test(path)) cdn = 'max-age=86400';
          else if (/^\/(brand|icons)\//.test(path) || /^\/favicon/.test(path)) cdn = 'max-age=3600';
          else if (/public/.test(cc)) cdn = '';                         // the server said it may be kept (pictures): as it says
        }
        if (cdn) res.setHeader('Vercel-CDN-Cache-Control', cdn);
        // where live pages open their WebSocket
        if (page && wsHost && HOST.test(wsHost)) {
          const add = `rfp_ws=${wsHost}; Path=/; SameSite=Lax; Max-Age=86400; Secure`;
          if (given !== res && Object.keys(given).some((x) => x.toLowerCase() === 'set-cookie')) {
            const k = Object.keys(given).find((x) => x.toLowerCase() === 'set-cookie'); given[k] = [].concat(given[k], add);
          } else res.setHeader('Set-Cookie', [].concat(res.getHeader('set-cookie') || [], add));
          if (cdn !== 'private, no-store') res.setHeader('Vercel-CDN-Cache-Control', 'private, no-store');
        }
      } catch { /* never in the way of the answer */ }
      return writeHead.call(this, status, ...rest);
    };
    return true;
  };
}

module.exports = { makeEdge };
