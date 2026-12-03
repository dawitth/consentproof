import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { append, all, verify, hashIp, newId, token, LOG_FILE, SECRET } from "./lib/chain.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const PUBLIC = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function json(res, code, body) {
  const s = JSON.stringify(body);
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(s),
    "cache-control": "no-store",
  });
  res.end(s);
}

function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length) return fwd.split(",")[0].trim();
  return req.socket.remoteAddress || "0.0.0.0";
}

async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("payload too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function cors(res) {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "POST, GET, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
  res.setHeader("access-control-max-age", "86400");
}

function authorized(req, url) {
  const need = token();
  if (!need) return true; // open in dev
  const given = req.headers["x-consentproof-token"] || url.searchParams.get("token");
  return given === need;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  cors(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  try {
    // --- recorder API -------------------------------------------------
    if (req.method === "POST" && url.pathname === "/api/consent") {
      const raw = await readBody(req);
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json(res, 400, { error: "invalid json" });
      }
      if (!body || typeof body.site !== "string" || !body.site) {
        return json(res, 400, { error: "site is required" });
      }
      const categories = body.categories && typeof body.categories === "object" ? body.categories : {};
      const rec = await append({
        site: body.site.slice(0, 120),
        action: String(body.action || "custom").slice(0, 24),
        categories,
        policyVersion: String(body.policyVersion || "").slice(0, 64),
        banner: String(body.banner || "").slice(0, 64),
        bannerText: String(body.bannerText || "").slice(0, 2000),
        url: String(body.url || "").slice(0, 1000),
        visitor: String(body.visitor || "").slice(0, 64),
        ip: hashIp(clientIp(req), SECRET),
        ua: String(req.headers["user-agent"] || "").slice(0, 300),
      });
      return json(res, 201, {
        id: rec.id,
        ts: rec.ts,
        hash: rec.hash,
        prev: rec.prev,
        verifyUrl: `/api/verify`,
      });
    }

    if (req.method === "GET" && url.pathname === "/api/events") {
      if (!authorized(req, url)) return json(res, 401, { error: "unauthorized" });
      const site = url.searchParams.get("site") || undefined;
      const limit = Math.min(Number(url.searchParams.get("limit") || 100), 1000);
      const recs = (await all({ site })).slice(-limit);
      return json(res, 200, { count: recs.length, events: recs });
    }

    if (req.method === "GET" && url.pathname === "/api/export") {
      if (!authorized(req, url)) return json(res, 401, { error: "unauthorized" });
      const site = url.searchParams.get("site") || undefined;
      const format = url.searchParams.get("format") || "json";
      const recs = await all({ site });
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === "ndjson") {
        res.writeHead(200, {
          "content-type": "application/x-ndjson",
          "content-disposition": `attachment; filename="consentproof-${stamp}.ndjson"`,
        });
        return res.end(recs.map((r) => JSON.stringify(r)).join("\n") + "\n");
      }
      const v = await verify();
      const doc = {
        provider: "ConsentProof",
        generatedAt: new Date().toISOString(),
        site: site || "all",
        policyVersion: recs.length ? recs[recs.length - 1].policyVersion : null,
        count: recs.length,
        chain: v,
        events: recs,
      };
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="consentproof-${stamp}.json"`,
      });
      return res.end(JSON.stringify(doc, null, 2));
    }

    if (req.method === "GET" && url.pathname === "/api/verify") {
      const v = await verify();
      return json(res, 200, v);
    }

    if (url.pathname === "/healthz") return json(res, 200, { ok: true });

    // --- static --------------------------------------------------------
    let file = url.pathname === "/" ? "/demo.html" : url.pathname;
    if (file.includes("..")) return json(res, 400, { error: "bad path" });
    const abs = path.join(PUBLIC, file);
    try {
      const buf = await readFile(abs);
      res.writeHead(200, {
        "content-type": MIME[path.extname(abs)] || "application/octet-stream",
        "cache-control": file.endsWith(".js") ? "public, max-age=300" : "no-cache",
      });
      return res.end(buf);
    } catch {
      return json(res, 404, { error: "not found" });
    }
  } catch (err) {
    return json(res, 500, { error: String(err && err.message ? err.message : err) });
  }
});

server.listen(PORT, () => {
  console.log(`ConsentProof listening on http://localhost:${PORT}`);
  console.log(`log: ${LOG_FILE}`);
  if (!token()) console.log("No CONSENTPROOF_TOKEN set — read endpoints are open. Set one before deploying.");
});
