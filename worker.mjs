// Cloudflare Worker entry — D1 storage.
import { createHandler } from "./lib/api-core.mjs";

function d1Store(db) {
  const toRec = (r) => ({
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
  });

  return {
    async lastHash() {
      const row = await db.prepare("SELECT hash FROM events ORDER BY seq DESC LIMIT 1").first();
      return row?.hash || "genesis";
    },
    async insert(rec) {
      await db
        .prepare(
          `INSERT INTO events (id, ts, site, action, categories, policy_version, banner, banner_text, url, visitor, ip, ua, prev, hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(rec.id, rec.ts, rec.site, rec.action, JSON.stringify(rec.categories), rec.policyVersion, rec.banner, rec.bannerText, rec.url, rec.visitor, rec.ip, rec.ua, rec.prev, rec.hash)
        .run();
    },
    async list({ site, limit = 100 } = {}) {
      const stmt = site
        ? db.prepare("SELECT * FROM events WHERE site = ? ORDER BY seq DESC LIMIT ?").bind(site, limit)
        : db.prepare("SELECT * FROM events ORDER BY seq DESC LIMIT ?").bind(limit);
      const { results } = await stmt.all();
      return (results || []).map(toRec).reverse();
    },
    async all(site) {
      const stmt = site
        ? db.prepare("SELECT * FROM events WHERE site = ? ORDER BY seq ASC").bind(site)
        : db.prepare("SELECT * FROM events ORDER BY seq ASC");
      const { results } = await stmt.all();
      return (results || []).map(toRec);
    },
  };
}

export default {
  fetch(req, env) {
    const handler = createHandler({
      store: d1Store(env.DB),
      secret: env.CONSENTPROOF_SECRET,
      token: env.CONSENTPROOF_TOKEN,
      runtime: "cloudflare",
    });
    return handler(req);
  },
};
