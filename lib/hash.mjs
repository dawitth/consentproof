// Pure hashing helpers — no filesystem, usable from Node and Cloudflare Workers.
import { createHmac, createHash } from "node:crypto";

// Deterministic JSON: recursively sorted keys, so key order never changes the hash.
export function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}

export function payloadHash(record, secret) {
  const { hash, ...rest } = record;
  return createHmac("sha256", secret).update(canonical(rest)).digest("hex");
}

export function hashIp(ip, secret) {
  return createHash("sha256").update(String(ip) + secret).digest("hex").slice(0, 16);
}

export function newId(bytes = 8) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
