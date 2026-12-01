// POST /api/enquiry: saves one contact-form enquiry for the Bright Minds demo.
import { clientIp, getStore } from "./_store.js";

const COURSES = ["Class 6–8 Maths & Science", "Class 9–10 Board Prep", "Intermediate MPC", "JEE Foundation", "Not sure yet"];
const KEY = "brightminds:enquiries";
const MAX_SAVED = 1000;

function clean(v, max) {
  return typeof v === "string" ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max) : "";
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST." });
  }
  const store = getStore();
  if (!store) return res.status(503).json({ error: "The form isn't connected to a database yet." });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  // Honeypot: real visitors never see or fill this field.
  if (clean(body.website, 100)) return res.status(200).json({ ok: true });

  const name = clean(body.name, 80);
  const phone = clean(body.phone, 20);
  const course = clean(body.course, 60);
  const message = clean(body.message, 1000);
  const errors = [];
  if (name.length < 2) errors.push("Please enter your name.");
  if (!/^\+?[0-9][0-9\s-]{6,18}$/.test(phone)) errors.push("Please enter a valid phone number.");
  if (!COURSES.includes(course)) errors.push("Please choose a course.");
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const hits = await store.hit(`brightminds:rate:${clientIp(req)}`, 3600);
  if (hits > 5) return res.status(429).json({ error: "Too many enquiries from this connection. Please try again later or message us on WhatsApp." });

  const entry = { id: crypto.randomUUID(), name, phone, course, message, created_at: new Date().toISOString() };
  await store.push(KEY, JSON.stringify(entry), MAX_SAVED);
  return res.status(201).json({ ok: true });
}
