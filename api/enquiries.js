// GET /api/enquiries: lists saved enquiries for the admin page (JSON, or CSV with ?format=csv).
// Needs the ADMIN_PASSWORD environment variable, sent as "Authorization: Bearer <password>".
import { createHash, timingSafeEqual } from "node:crypto";
import { clientIp, getStore } from "./_store.js";

const KEY = "brightminds:enquiries";

function sameSecret(a, b) {
  // Hash both sides so lengths match and the comparison takes constant time.
  const h = s => createHash("sha256").update(String(s)).digest();
  return timingSafeEqual(h(a), h(b));
}

function csvCell(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Use GET." });
  }
  const password = process.env.ADMIN_PASSWORD || (process.env.VERCEL ? "" : "demo-admin");
  const store = getStore();
  if (!password || !store) return res.status(503).json({ error: "The admin page isn't set up yet." });

  const ip = clientIp(req);
  const auth = String(req.headers.authorization || "");
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!given) return res.status(401).json({ error: "Please log in." }); // page-load check, not a password guess
  if (!sameSecret(given, password)) {
    const fails = await store.hit(`brightminds:adminfail:${ip}`, 900);
    if (fails > 10) return res.status(429).json({ error: "Too many wrong passwords. Try again in 15 minutes." });
    return res.status(401).json({ error: "Wrong password." });
  }

  const rows = (await store.list(KEY)).map(r => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);

  if (req.query?.format === "csv") {
    const head = ["Date", "Name", "Phone", "Course", "Message"];
    const lines = [head.map(csvCell).join(",")].concat(
      rows.map(r => [r.created_at, r.name, r.phone, r.course, r.message].map(csvCell).join(",")));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="enquiries.csv"');
    return res.status(200).send("﻿" + lines.join("\r\n"));
  }
  return res.status(200).json({ enquiries: rows });
}
