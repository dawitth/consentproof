// Append-only, hash-chained consent log backed by a local NDJSON file.
// Each record commits to the previous one, so edits or deletions break verification.
import { appendFile, readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { canonical, payloadHash, hashIp, newId } from "./hash.mjs";

const DATA_DIR = process.env.CONSENTPROOF_DATA || path.join(process.cwd(), "data");
const LOG_FILE = path.join(DATA_DIR, "events.ndjson");
const SECRET = process.env.CONSENTPROOF_SECRET || "dev-secret-change-me";

let queue = Promise.resolve();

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
    const full = { id: record.id || newId(), ts: new Date().toISOString(), ...record, prev };
    full.hash = payloadHash(full, SECRET);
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
    if (payloadHash(r, SECRET) !== r.hash) return { valid: false, brokenAt: i, reason: "hash mismatch" };
    prev = r.hash;
  }
  return { valid: true, count: recs.length };
}

export function token() {
  return process.env.CONSENTPROOF_TOKEN || "";
}

export { hashIp, newId, canonical, LOG_FILE, DATA_DIR, SECRET };
