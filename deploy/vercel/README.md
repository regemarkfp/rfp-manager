# RFP Manager behind Vercel

Vercel sits in front of the public website (for example `regemarkfp.com`) and passes every request on to the home
server. The server, its database, the NAS, streaming and the Cloudflare tunnel stay as they are. Vercel cannot run RFP
Manager itself: it has no long-running server, WebSockets, disk or streaming.

```
visitor ──► regemarkfp.com (Vercel) ──► origin.regemarkfp.com (Cloudflare tunnel) ──► rfp-server :8080
                                     └ live connections (WebSockets) go straight to origin.regemarkfp.com
```

## Set-up (once)

1. **Origin address.** In the Cloudflare tunnel (rfp-home) add a public hostname, `origin.regemarkfp.com`, pointing to
   `http://localhost:8080`, like the existing ones. If you pick another name, change `dest` in `vercel.json` to match.
2. **Secret.** Make a long random secret, for example by running `openssl rand -hex 32` on the server. The secret shows
   Vercel's requests apart from anyone else's.
3. **Server.** Add the secret and the WebSocket address to `/etc/rfp-manager/env`, then restart:
   ```
   RFP_EDGE_SECRET=<the secret>
   RFP_EDGE_WS_HOST=origin.regemarkfp.com
   ```
   ```
   sudo systemctl restart rfp-manager
   ```
4. **Vercel.** Add a new project and import `regemarkfp/rfp-manager` with these settings:
   - **Root Directory:** `deploy/vercel`
   - **Framework Preset:** Other, with no build command
   - **Environment variable:** `RFP_EDGE_SECRET` = the same secret, for Production
   - **Deploy**
5. **Check.** Open `https://<project>.vercel.app/healthz`. It should show `{"ok":true,"edge":"vercel",…}`. If it shows
   only `{"ok":true}`, the secret on the server and the secret on Vercel are not the same.
6. **Domain.** In Vercel go to Project → Settings → Domains and add `regemarkfp.com` (and `www`). In Cloudflare DNS,
   point that name to Vercel as Vercel shows, using DNS only (grey cloud). Then remove `regemarkfp.com` from the tunnel's
   public hostnames.
   `admin.`, `sharing.`, `universe.`/`analytics.` and `stream.` can stay on the tunnel as they are.

Optional: in Vercel go to Settings → Git → Ignored Build Step and enter
`git diff --quiet HEAD^ HEAD -- deploy/vercel` so that only changes to this folder start a new deployment.

## What the server does with it (lib/edge.js)

These changes only apply to requests that carry the secret:

- **Host:** taken from `x-forwarded-host`, so sign-in cookies and links are those of the website.
- **Visitor address:** taken from `x-real-ip`.
- **Protocol:** set to https.
- **Caching:** Vercel's CDN keeps only fonts, logos, and pictures the server already marks as public. Everything else
  follows the server (`no-store` / `no-cache`), and nothing that sets a cookie is kept.
- **Live connections:** pages get a cookie, `rfp_ws=<RFP_EDGE_WS_HOST>`. The Studio, the live screens and the Rocket
  League pages use it to open their live connection straight to the server.

## Limits

Large uploads (File Sharing, VOD, software, the NAS) should use `admin.` and `sharing.`, which do not go through
Vercel. Vercel limits the size and duration of requests it passes on.
