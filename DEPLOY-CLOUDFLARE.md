# Deploy on Cloudflare (Workers + D1)

ConsentProof runs as a Worker with a D1 database — free tier covers 100k requests/day and 5 GB storage.

## 1. Create the D1 database

Dashboard → **Storage & Databases → D1 SQL Database → Create** → name it `consentproof`.

Copy the **Database ID** and paste it into `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "consentproof"
database_id = "paste-the-id-here"
```

## 2. Create the table

In the D1 console for `consentproof`, paste the contents of `migrations/0001_init.sql` and run it. Or from a terminal:

```bash
npx wrangler d1 execute consentproof --remote --file=migrations/0001_init.sql
```

## 3. Deploy the Worker

Dashboard → **Workers & Pages → Create → Workers → Connect to Git**, pick `dawitth/consentproof`. It reads `wrangler.toml`; static files come from `public/`, API routes from `worker.mjs`.

Then **Settings → Variables**:

| Name | Type | Value |
|---|---|---|
| `CONSENTPROOF_SECRET` | Secret | long random string (`openssl rand -hex 32`) |
| `CONSENTPROOF_TOKEN` | Secret | your read/export token (`openssl rand -hex 16`) |

Deploy. You get `https://consentproof.<your-subdomain>.workers.dev`.

Check: `/healthz` → `{"ok":true,"runtime":"cloudflare"}`, and `/` → the demo page.

## 4. Custom domain

**If the domain's DNS is on Cloudflare** (recommended): Worker → Settings → Domains & Routes → **Add custom domain** → `consentproof.getcreativadesigns.com`. Cloudflare creates the record and the certificate.

**If DNS is elsewhere** (e.g. Namecheap): custom domains on Workers require the zone to be on Cloudflare. Two options:

1. Move the domain's nameservers to Cloudflare (free, ~10 minutes, keeps the site working if you re-add the Netlify records).
2. Keep the `*.workers.dev` URL for now and point the subdomain later.

## Local development

```bash
npx wrangler dev          # Worker + local D1
npx wrangler d1 execute consentproof --local --file=migrations/0001_init.sql
```

## Notes

- One global hash chain across all sites. Per-site chains would not verify when events interleave — that is a deliberate design choice.
- The Worker path has no filesystem; D1 is the log. Export regularly (`/api/export?token=...`) and store snapshots off-platform.
- `worker.mjs` and the Node `server.mjs` share `lib/hash.mjs`, so both produce identical hashes for identical records.
