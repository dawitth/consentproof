// Cloudflare Worker entry — same API as the Node server, backed by D1.
import { payloadHash, hashIp, newId } from "./lib/hash.mjs";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, x-consentproof-token",
};

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });

function secret(env) {
  return env.CONSENTPROOF_SECRET || "dev-secret-change-me";
}

function authorized(req, url, env) {
  const need = env.CONSENTPROOF_TOKEN || "";
  if (!need) return true;
  const given = req.headers.get("x-consentproof-token") || url.searchParams.get("token");
  return given === need;
}

function clientIp(req) {
  return req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "0.0.0.0";
}

// One global chain across all sites: interleaved per-site chains would not verify.
async function lastHash(env) {
  const row = await env.DB.prepare("SELECT hash FROM events ORDER BY seq DESC LIMIT 1").first();
  return row?.hash || "genesis";
}

function rowToRecord(r) {
  return {
    id: r.id,
    ts: r.ts,
    site: r.site,
    action: r.action,
    categories: JSON.parse(r.categories || "{}"),
    policyVersion: r.policy_version,
    banner: r.banner,
    bannerText: r.banner_text,
    url: r.url,
    visitor: r.visitor,
    ip: r.ip,
    ua: r.ua,
    prev: r.prev,
    hash: r.hash,
  };
}

async function recordConsent(req, env) {
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body || typeof body.site !== "string" || !body.site) return json({ error: "site is required" }, 400);

  const site = body.site.slice(0, 120);
  const rec = {
    id: newId(),
    ts: new Date().toISOString(),
    site,
    action: String(body.action || "custom").slice(0, 24),
    categories: body.categories && typeof body.categories === "object" ? body.categories : {},
    policyVersion: String(body.policyVersion || "").slice(0, 64),
    banner: String(body.banner || "").slice(0, 64),
    bannerText: String(body.bannerText || "").slice(0, 2000),
    url: String(body.url || "").slice(0, 1000),
    visitor: String(body.visitor || "").slice(0, 64),
    ip: hashIp(clientIp(req), secret(env)),
    ua: String(req.headers.get("user-agent") || "").slice(0, 300),
  };
  rec.prev = await lastHash(env);
  rec.hash = payloadHash(rec, secret(env));

  await env.DB
    .prepare(
      `INSERT INTO events (id, ts, site, action, categories, policy_version, banner, banner_text, url, visitor, ip, ua, prev, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(rec.id, rec.ts, rec.site, rec.action, JSON.stringify(rec.categories), rec.policyVersion, rec.banner, rec.bannerText, rec.url, rec.visitor, rec.ip, rec.ua, rec.prev, rec.hash)
    .run();

  return json({ id: rec.id, ts: rec.ts, hash: rec.hash, prev: rec.prev, verifyUrl: "/api/verify" }, 201);
}

async function listEvents(url, env) {
  const site = url.searchParams.get("site");
  const limit = Math.min(Number(url.searchParams.get("limit") || 100), 1000);
  const stmt = site
    ? env.DB.prepare("SELECT * FROM events WHERE site = ? ORDER BY seq DESC LIMIT ?").bind(site, limit)
    : env.DB.prepare("SELECT * FROM events ORDER BY seq DESC LIMIT ?").bind(limit);
  const { results } = await stmt.all();
  const events = (results || []).map(rowToRecord).reverse();
  return json({ count: events.length, events });
}

async function verifyObject(env) {
  const { results } = await env.DB.prepare("SELECT * FROM events ORDER BY seq ASC").all();
  let prev = "genesis";
  const rows = results || [];
  for (let i = 0; i < rows.length; i++) {
    const r = rowToRecord(rows[i]);
    if (r.prev !== prev) return { valid: false, brokenAt: i, reason: "chain break" };
    if (payloadHash(r, secret(env)) !== r.hash) return { valid: false, brokenAt: i, reason: "hash mismatch" };
    prev = r.hash;
  }
  return { valid: true, count: rows.length };
}

async function verifyChain(env) {
  return json(await verifyObject(env));
}

async function exportEvents(url, env) {
  const site = url.searchParams.get("site");
  const stmt = site
    ? env.DB.prepare("SELECT * FROM events WHERE site = ? ORDER BY seq ASC").bind(site)
    : env.DB.prepare("SELECT * FROM events ORDER BY seq ASC");
  const { results } = await stmt.all();
  const events = (results || []).map(rowToRecord);
  const v = await verifyObject(env);
  const stamp = new Date().toISOString().slice(0, 10);
  const doc = {
    provider: "ConsentProof",
    generatedAt: new Date().toISOString(),
    site: site || "all",
    policyVersion: events.length ? events[events.length - 1].policyVersion : null,
    count: events.length,
    chain: v,
    events,
  };
  return new Response(JSON.stringify(doc, null, 2), {
    headers: {
      ...JSON_HEADERS,
      "content-disposition": `attachment; filename="consentproof-${stamp}.json"`,
    },
  });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: JSON_HEADERS });

    try {
      if (url.pathname === "/healthz") return json({ ok: true, runtime: "cloudflare" });

      if (url.pathname === "/api/consent" && req.method === "POST") return recordConsent(req, env);

      if (url.pathname === "/api/events") {
        if (!authorized(req, url, env)) return json({ error: "unauthorized" }, 401);
        return listEvents(url, env);
      }

      if (url.pathname === "/api/verify") return verifyChain(env);

      if (url.pathname === "/api/export") {
        if (!authorized(req, url, env)) return json({ error: "unauthorized" }, 401);
        return exportEvents(url, env);
      }

      return json({ error: "not found" }, 404);
    } catch (err) {
      return json({ error: String(err?.message || err) }, 500);
    }
  },
};
