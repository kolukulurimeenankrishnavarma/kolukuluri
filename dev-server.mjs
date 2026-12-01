// Local preview server: serves the static demos and runs the /api functions the
// same way Vercel does (req.body parsed, res.status().json()). Not deployed.
// Run: node dev-server.mjs   (optional env: ADMIN_PASSWORD, PORT)
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

function wrapRes(res) {
  res.status = code => { res.statusCode = code; return res; };
  res.json = obj => { if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); return res; };
  res.send = body => { res.end(body); return res; };
  return res;
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  if ((req.headers["content-type"] || "").includes("application/json")) {
    try { return JSON.parse(raw || "{}"); } catch { return undefined; }
  }
  return raw;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      const name = url.pathname.slice(5).replace(/[^a-z0-9-]/gi, "");
      const mod = await import(pathToFileURL(join(ROOT, "api", `${name}.js`)).href + `?t=${Date.now()}`);
      req.query = Object.fromEntries(url.searchParams);
      req.body = await readBody(req);
      return await mod.default(req, wrapRes(res));
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^([\\/])+/, "");
    let file = join(ROOT, path);
    if (!file.startsWith(ROOT)) { res.statusCode = 403; return res.end("Forbidden"); }
    const s = await stat(file).catch(() => null);
    if (s && s.isDirectory()) file = join(file, "index.html");
    else if (!s && !extname(file)) file += ".html";
    const data = await readFile(file);
    res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream");
    res.end(data);
  } catch (e) {
    res.statusCode = e.code === "ENOENT" || e.code === "ERR_MODULE_NOT_FOUND" ? 404 : 500;
    res.end(res.statusCode === 404 ? "Not found" : "Server error: " + e.message);
  }
}).listen(PORT, () => console.log(`Demos running at http://localhost:${PORT}`));
