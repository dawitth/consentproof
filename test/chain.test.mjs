import { test } from "node:test";
import assert from "node:assert/strict";
import { canonical, payloadHash } from "../lib/hash.mjs";

test("canonical is key-order independent", () => {
  assert.equal(canonical({ b: 1, a: 2 }), canonical({ a: 2, b: 1 }));
});

test("canonical preserves nested values", () => {
  const h1 = payloadHash({ site: "x", categories: { analytics: true } }, "t");
  const h2 = payloadHash({ categories: { analytics: true }, site: "x" }, "t");
  assert.equal(h1, h2);
});

test("nested change changes the hash", () => {
  const a = payloadHash({ site: "x", categories: { analytics: true } }, "t");
  const b = payloadHash({ site: "x", categories: { analytics: false } }, "t");
  assert.notEqual(a, b);
});
