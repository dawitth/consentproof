# ConsentProof

**Proof of consent, not another popup.**

Every cookie banner asks for consent. Almost none can prove it. ConsentProof is a small, self-hostable recorder that writes an **append-only, hash-chained log** of who agreed to what, when, and under which policy text — then exports it as evidence for GDPR, PIPEDA and Quebec Law&nbsp;25 audits.

- ~4 KB recorder, no dependencies, no third-party requests
- One POST endpoint; the log is a plain NDJSON file you can hand to an auditor
- HMAC-SHA256 chain: edit or delete a record and verification fails
- Self-host in 30 seconds or use the hosted version

> Status: v0.1.0 — recorder, chain, verification and export work end to end. Dashboard and hosted billing are next.

## Quickstart

```bash
git clone https://github.com/dawitth/consentproof
cd consentproof
CONSENTPROOF_SECRET="$(openssl rand -hex 32)" \
CONSENTPROOF_TOKEN="$(openssl rand -hex 16)" \
npm start
# open http://localhost:8080
```

Click the demo banner, then check `data/events.ndjson` and `GET /api/verify`.

## Install on a site

```html
<script src="https://your-consentproof-host/cp.js" defer></script>
<script>
  ConsentProof.init({
    site: "yourdomain.com",
    api: "https://your-consentproof-host",
    policyVersion: "2026-12-01",
    banner: "cookieconsent"
  });
</script>
```

Then tell it when the visitor decides:

```js
ConsentProof.record({ action: "accept", categories: { necessary: true, analytics: true } });
```

or skip the JavaScript and use data attributes:

```html
<button data-cp-action="accept" data-cp-cats='{"analytics":true,"marketing":true}'>Accept all</button>
<button data-cp-action="reject" data-cp-cats='{"necessary":true}'>Reject optional</button>
```

It works alongside any existing banner (cookieconsent, c15t, Osano, a custom one) — it records, it doesn't render.

## What gets recorded

| Field | Example |
|---|---|
| `site` | `example.com` |
| `action` | `accept` / `reject` / `custom` |
| `categories` | `{"necessary":true,"analytics":true}` |
| `policyVersion` | `2026-12-01` |
| `bannerText` | the exact wording shown at the time |
| `url`, `visitor` | page + first-party visitor id |
| `ip` | SHA-256 hash, truncated (never the raw address) |
| `ua` | user agent string |
| `ts`, `prev`, `hash` | timestamp and the chain link |

## API

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/consent` | Record a decision (public, CORS `*`) |
| `GET` | `/api/events?site=&limit=` | Read events (requires token) |
| `GET` | `/api/export?site=&format=json\|ndjson` | Download the evidence pack |
| `GET` | `/api/verify` | Recompute the chain; reports the first break |
| `GET` | `/healthz` | Liveness |

Read endpoints take `X-ConsentProof-Token` or `?token=`. If `CONSENTPROOF_TOKEN` is unset they are open — fine locally, never in production.

## How the chain works

Each record includes `prev` (the previous record's hash) and `hash`, computed over a canonical, recursively key-sorted JSON form of the record with HMAC-SHA256.

```text
genesis ← record_1 ← record_2 ← record_3
```

Change one field in `record_1` and every downstream hash breaks; verification reports `{"valid":false,"brokenAt":0,"reason":"hash mismatch"}`. Deleting or reordering a line breaks the `prev` links.

This does not stop someone with write access and the secret from rewriting the whole log — no local log can. The export is a timestamped snapshot you can send to your lawyer, your auditor, or store off-site, which is what you actually need in a dispute.

## Deploy

**Netlify (Functions + Blobs):** see [DEPLOY-NETLIFY.md](DEPLOY-NETLIFY.md) — one click from this repo, no database to set up.

**Cloudflare Workers + D1:** see [DEPLOY-CLOUDFLARE.md](DEPLOY-CLOUDFLARE.md).

Both share the same handler and hashing code, so a record hashed on one platform verifies on the other.

**Any Node host** works too. Requirements: Node 20+, one writable directory, one environment variable for the secret.

```bash
CONSENTPROOF_SECRET=... CONSENTPROOF_TOKEN=... PORT=8080 node server.mjs
```

Put it behind Caddy/nginx for TLS. If you use Cloudflare, keep the API on a subdomain (`consentproof.example.com`) so the recorder's requests stay same-origin-simple.

## Configuration

| Env | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | HTTP port |
| `CONSENTPROOF_SECRET` | `dev-secret-change-me` | HMAC key — **set this** |
| `CONSENTPROOF_TOKEN` | *(empty)* | Read access token — **set this** |
| `CONSENTPROOF_DATA` | `./data` | Directory for `events.ndjson` |

## Roadmap

- [ ] Dashboard: filter, search, per-policy-version views
- [ ] Signed PDF evidence report
- [ ] Geo rules (EEA / Quebec / rest-of-world banner behaviour)
- [ ] DSAR export by visitor id
- [ ] Retention policy and scheduled off-site snapshots
- [ ] Adapters: cookieconsent, c15t, Osano, custom

## Why this exists

Compliance regimes require you to *demonstrate* consent, not just collect it. Banners are a solved, commoditised problem; the evidence layer is not. ConsentProof is the missing half.

## License

MIT — see [LICENSE](LICENSE).
