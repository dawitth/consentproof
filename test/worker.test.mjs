import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.mjs";

// Minimal D1 shim: enough for the four queries the worker runs.
function makeDB() {
  const rows = [];
  let seq = 0;
  const api = {
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) {
          args = a;
          return stmt;
        },
        async run() {
          rows.push({
            seq: ++seq,
            id: args[0], ts: args[1], site: args[2], action: args[3], categories: args[4],
            policy_version: args[5], banner: args[6], banner_text: args[7], url: args[8],
            visitor: args[9], ip: args[10], ua: args[11], prev: args[12], hash: args[13],
          });
          return { success: true };
        },
        async first() {
          if (/ORDER BY seq DESC LIMIT 1/.test(sql)) return rows[rows.length - 1] || null;
          return null;
        },
        async all() {
          if (/WHERE site = \?/.test(sql) && /DESC/.test(sql)) {
            return { results: rows.filter((r) => r.site === args[0]).slice(-args[1]).reverse() };
          }
          if (/WHERE site = \?/.test(sql)) return { results: rows.filter((r) => r.site === args[0]) };
          if (/DESC/.test(sql)) return { results: rows.slice(-args[0]).reverse() };
          return { results: rows.slice() };
        },
      };
      return stmt;
    },
  };
  return api;
}

const env = { DB: makeDB(), CONSENTPROOF_SECRET: "test-secret", CONSENTPROOF_TOKEN: "t0k" };

test("worker records, lists, verifies and shares one chain", async () => {
  const post = (site, action, cats) =>
    worker.fetch(
      new Request("https://x.test/api/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site, action, categories: cats, policyVersion: "v1" }),
      }),
      env
    );

  const r1 = await post("a.test", "accept", { analytics: true });
  assert.equal(r1.status, 201);
  const b1 = await r1.json();
  assert.equal(b1.prev, "genesis");

  const r2 = await post("b.test", "reject", { necessary: true });
  const b2 = await r2.json();
  assert.equal(b2.prev, b1.hash, "second record links to the first across sites");

  const v = await (await worker.fetch(new Request("https://x.test/api/verify"), env)).json();
  assert.deepEqual(v, { valid: true, count: 2 });

  const unauth = await worker.fetch(new Request("https://x.test/api/events"), env);
  assert.equal(unauth.status, 401);

  const list = await (
    await worker.fetch(new Request("https://x.test/api/events?token=t0k&limit=10"), env)
  ).json();
  assert.equal(list.count, 2);
  assert.equal(list.events[0].action, "accept");
});
