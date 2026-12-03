// Netlify Function (v2, Web API) — Netlify Blobs storage.
import { getStore } from "@netlify/blobs";
import { createHandler } from "../../lib/api-core.mjs";

const PREFIX = "event/";

function blobsStore(store) {
  const toRec = (v) => v;

  return {
    async lastHash() {
      const meta = await store.get("meta/last", { type: "json" });
      return meta?.hash || "genesis";
    },
    async insert(rec) {
      const key = `${PREFIX}${rec.ts}/${rec.id}`;
      await store.setJSON(key, rec);
      await store.setJSON("meta/last", { hash: rec.hash, ts: rec.ts, id: rec.id });
    },
    async list({ site, limit = 100 } = {}) {
      const { blobs } = await store.list({ prefix: PREFIX });
      const keys = blobs.map((b) => b.key).sort().slice(-limit);
      const rows = await Promise.all(keys.map((k) => store.get(k, { type: "json" })));
      return rows.filter(Boolean).filter((r) => !site || r.site === site).map(toRec);
    },
    async all(site) {
      const { blobs } = await store.list({ prefix: PREFIX });
      const keys = blobs.map((b) => b.key).sort();
      const rows = await Promise.all(keys.map((k) => store.get(k, { type: "json" })));
      return rows.filter(Boolean).filter((r) => !site || r.site === site).map(toRec);
    },
  };
}

function envVar(key) {
  if (typeof Netlify !== "undefined" && Netlify.env && Netlify.env.get) return Netlify.env.get(key);
  return process.env[key];
}

export default async function handler(req) {
  const store = getStore("consentproof");
  const h = createHandler({
    store: blobsStore(store),
    secret: envVar("CONSENTPROOF_SECRET"),
    token: envVar("CONSENTPROOF_TOKEN"),
    runtime: "netlify",
  });
  return h(req);
}

export const config = { path: "/api/*" };
