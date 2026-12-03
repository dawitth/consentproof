# Deploy on Netlify (Functions + Blobs)

Free tier: 125k function invocations/month, Blobs included. No database to create — Blobs is the log.

## 1. Import the site

Netlify → **Add new site → Import an existing project → GitHub** → pick `dawitth/consentproof`.

Everything comes from `netlify.toml`:

| Setting | Value |
|---|---|
| Publish directory | `public` |
| Functions directory | `netlify/functions` |
| Build command | *(none)* |

## 2. Environment variables

Site settings → **Environment variables** → Add:

| Name | Value |
|---|---|
| `CONSENTPROOF_SECRET` | `openssl rand -hex 32` |
| `CONSENTPROOF_TOKEN` | `openssl rand -hex 16` |

## 3. Deploy

Deploy the site. You get `https://<site-name>.netlify.app`.

Verify:

- `/` → the demo page with a working banner
- `/healthz` → `{"ok":true,"runtime":"netlify"}`
- `/api/verify` → `{"valid":true,"count":0}`

Click the banner once, then `/api/verify` should show `count: 1`.

## 4. Custom domain

Site settings → **Domain management → Add a domain** → `consentproof.getcreativadesigns.com`.

DNS is at Namecheap, so add there (Advanced DNS):

| Type | Host | Value |
|---|---|---|
| CNAME | `consentproof` | `<site-name>.netlify.app` |

Netlify issues the certificate automatically. Then add the domain in Netlify so it provisions HTTPS.

## How storage works here

Netlify's filesystem is read-only, so the Function writes to **Netlify Blobs**:

- `event/<ISO timestamp>/<id>` — one blob per consent record (keys sort chronologically)
- `meta/last` — the head of the hash chain

`/api/export` still produces the same JSON/NDJSON evidence pack, and `/api/verify` recomputes the whole chain.

**Known limitation:** the read-modify-write on `meta/last` is not transactional. Under heavy concurrent writes two records could claim the same `prev`, and verification would flag a break. For normal site traffic this is not an issue; if it becomes one, move to D1 (see `DEPLOY-CLOUDFLARE.md`) or use a Durable Object.

## Local development

```bash
npm install          # pulls @netlify/blobs
npx netlify dev      # serves public/ + the function
```
