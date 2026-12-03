// Shared HTTP handler — Web Request/Response, storage injected.
// Used by worker.mjs (D1) and netlify/functions/api.mjs (Netlify Blobs).
import { payloadHash, hashIp, newId } from "./hash.mjs";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, x-consentproof-token",
};

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });

function clientIp(req) {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-nf-client-connection-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "0.0.0.0"
  );
}

function pick(body, key, max) {
  return String(body[key] ?? "").slice(0, max);
}

/**
 * @param {object} opts
 * @param {{lastHash:Function, insert:Function, list:Function, all:Function}} opts.store
 * @param {string} opts.secret   HMAC key
 * @param {string} opts.token    read/export token ("" = open)
 * @param {string} opts.runtime  label reported by /healthz
 */
export function createHandler({ store, secret, token, runtime = "unknown" }) {
  const hmac = secret || "dev-secret-change-me";

  const authorized = (req, url) => {
    if (!token) return true;
    return (req.headers.get("x-consentproof-token") || url.searchParams.get("token")) === token;
  };

  async function verifyObject() {
    const rows = await store.all();
    let prev = "genesis";
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.prev !== prev) return { valid: false, brokenAt: i, reason: "chain break" };
      if (payloadHash(r, hmac) !== r.hash) return { valid: false, brokenAt: i, reason: "hash mismatch" };
      prev = r.hash;
    }
    return { valid: true, count: rows.length };
  }

  async function recordConsent(req) {
    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: "invalid json" }, 400);
    }
    if (!body || typeof body.site !== "string" || !body.site) return json({ error: "site is required" }, 400);

    const rec = {
      id: newId(),
      ts: new Date().toISOString(),
      site: String(body.site).slice(0, 120),
      action: pick(body, "action", 24) || "custom",
      categories: body.categories && typeof body.categories === "object" ? body.categories : {},
      policyVersion: pick(body, "policyVersion", 64),
      banner: pick(body, "banner", 64),
      bannerText: pick(body, "bannerText", 2000),
      url: pick(body, "url", 1000),
      visitor: pick(body, "visitor", 64),
      ip: hashIp(clientIp(req), hmac),
      ua: String(req.headers.get("user-agent") || "").slice(0, 300),
    };
    rec.prev = await store.lastHash();
    rec.hash = payloadHash(rec, hmac);
    await store.insert(rec);
    return json({ id: rec.id, ts: rec.ts, hash: rec.hash, prev: rec.prev, verifyUrl: "/api/verify" }, 201);
  }

  return async function handle(req) {
    const url = new URL(req.url);
    let res;
    try {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: JSON_HEADERS });

      if (url.pathname === "/healthz" || url.pathname === "/api/healthz") return json({ ok: true, runtime });

      if (url.pathname === "/api/consent" && req.method === "POST") return recordConsent(req);

      if (url.pathname === "/api/verify") return json(await verifyObject());

      if (url.pathname === "/api/events") {
        if (!authorized(req, url)) return json({ error: "unauthorized" }, 401);
        const site = url.searchParams.get("site") || undefined;
        const limit = Math.min(Number(url.searchParams.get("limit") || 100), 1000);
        const events = await store.list({ site, limit });
        return json({ count: events.length, events });
      }

      if (url.pathname === "/api/export") {
        if (!authorized(req, url)) return json({ error: "unauthorized" }, 401);
        const site = url.searchParams.get("site") || undefined;
        const format = url.searchParams.get("format") || "json";
        const events = await store.all(site);
        const stamp = new Date().toISOString().slice(0, 10);
        if (format === "ndjson") {
          return new Response(events.map((r) => JSON.stringify(r)).join("\n") + "\n", {
            headers: {
              ...JSON_HEADERS,
              "content-type": "application/x-ndjson",
              "content-disposition": `attachment; filename="consentproof-${stamp}.ndjson"`,
            },
          });
        }
        const doc = {
          provider: "ConsentProof",
          generatedAt: new Date().toISOString(),
          site: site || "all",
          policyVersion: events.length ? events[events.length - 1].policyVersion : null,
          count: events.length,
          chain: await verifyObject(),
          events,
        };
        return new Response(JSON.stringify(doc, null, 2), {
          headers: {
            ...JSON_HEADERS,
            "content-disposition": `attachment; filename="consentproof-${stamp}.json"`,
          },
        });
      }

      res = json({ error: "not found" }, 404);
    } catch (err) {
      res = json({ error: String(err?.message || err) }, 500);
    }
    return res;
  };
}
