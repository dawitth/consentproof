// Append-only, hash-chained consent log.
// Each record commits to the previous one, so edits or deletions break verification.
import { createHmac, randomBytes, createHash } from "node:crypto";
import { appendFile, readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.CONSENTPROOF_DATA || path.join(process.cwd(), "data");
const LOG_FILE = path.join(DATA_DIR, "events.ndjson");
const SECRET = process.env.CONSENTPROOF_SECRET || "dev-secret-change-me";

let queue = Promise.resolve();

export function hashIp(ip) {
  return createHash("sha256").update(String(ip) + SECRET).digest("hex").slice(0, 16);
}

// Deterministic JSON: recursively sorted keys, so key order never changes the hash.
export function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}

export function payloadHash(record) {
  // Hash the canonical record without its own hash field.
  const { hash, ...rest } = record;
  return createHmac("sha256", SECRET).update(canonical(rest)).digest("hex");
}

async function lastHash() {
  if (!existsSync(LOG_FILE)) return "genesis";
  const raw = await readFile(LOG_FILE, "utf8");
  const lines = raw.trim().split("\n").filter(Boolean);
  if (!lines.length) return "genesis";
  try {
    return JSON.parse(lines[lines.length - 1]).hash || "genesis";
  } catch {
    return "genesis";
  }
}

export async function append(record) {
  await mkdir(DATA_DIR, { recursive: true });
  const job = async () => {
    const prev = await lastHash();
    const full = {
      id: record.id || randomBytes(8).toString("hex"),
      ts: new Date().toISOString(),
      ...record,
      prev,
    };
    full.hash = payloadHash(full);
    await appendFile(LOG_FILE, JSON.stringify(full) + "\n");
    return full;
  };
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

export async function all(filter = {}) {
  if (!existsSync(LOG_FILE)) return [];
  const raw = await readFile(LOG_FILE, "utf8");
  const out = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line);
      if (filter.site && rec.site !== filter.site) continue;
      out.push(rec);
    } catch {
      // A corrupt line is itself evidence of tampering; surface it.
      out.push({ error: "unparseable line", raw: line.slice(0, 200) });
    }
  }
  return out;
}

export async function verify() {
  const recs = await all();
  let prev = "genesis";
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.error) return { valid: false, brokenAt: i, reason: "unparseable record" };
    if (r.prev !== prev) return { valid: false, brokenAt: i, reason: "chain break" };
    const expected = payloadHash(r);
    if (expected !== r.hash) return { valid: false, brokenAt: i, reason: "hash mismatch" };
    prev = r.hash;
  }
  return { valid: true, count: recs.length };
}

export function token() {
  return process.env.CONSENTPROOF_TOKEN || "";
}

export { LOG_FILE, DATA_DIR };
