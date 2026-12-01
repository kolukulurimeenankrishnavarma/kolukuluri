// ===== EDIT FOR EACH CLIENT =====
const WHATSAPP_NUMBER = ""; // DEMO: empty, so WhatsApp opens with the message typed and the visitor picks a chat. For a client: country code + number, digits only, e.g. 919876543210
const BUSINESS = "Bright Minds Tuition Centre";

function waLink(text) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

// WhatsApp and call buttons
document.querySelectorAll("[data-wa]").forEach(a => {
  const item = a.dataset.item;
  a.href = waLink(item ? `Hi ${BUSINESS}, I'd like to know more about ${item}.` : `Hi ${BUSINESS}, I'd like to know more about your classes.`);
  a.target = "_blank";
  a.rel = "noopener";
});
document.querySelectorAll("[data-call]").forEach(a => { a.href = WHATSAPP_NUMBER ? `tel:+${WHATSAPP_NUMBER}` : "contact.html"; }); // demo: no number, so Call goes to the enquiry form
document.querySelectorAll("[data-year]").forEach(el => { el.textContent = new Date().getFullYear(); });

// Mobile menu
const menuBtn = document.querySelector(".menu-btn");
const menu = document.querySelector(".nav ul");
if (menuBtn && menu) {
  menuBtn.addEventListener("click", () => {
    const open = menu.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open);
    menuBtn.textContent = open ? "✕" : "☰";
  });
}

function showMsg(el, kind, text) {
  el.className = `form-msg ${kind}`;
  el.textContent = text;
  el.hidden = false;
}

// DEMO MODE: on a static host with no /api (e.g. GitHub Pages), enquiries are kept in this
// browser only, so visitors can still try the form and the staff page. On Vercel with a
// database, the real API is used and demo mode never turns on.
const DEMO_KEY = "bm-demo-enquiries";
const noApi = r => !r || r.status === 404 || r.status === 405 || r.status === 501;
const demoRows = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY) || "[]"); } catch { return []; } };

// Enquiry form: saves to /api/enquiry so the centre sees it on the staff page
const form = document.getElementById("enquiry");
if (form) {
  const msg = document.getElementById("form-msg");
  const params = new URLSearchParams(location.search);
  if (params.get("course")) form.course.value = params.get("course");

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (data.website) return; // honeypot
    const problems = [];
    if ((data.name || "").trim().length < 2) problems.push("Please enter your name.");
    if (!/^\+?[0-9][0-9\s-]{6,18}$/.test((data.phone || "").trim())) problems.push("Please enter a valid phone number.");
    if (problems.length) return showMsg(msg, "err", problems.join(" "));

    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Sending…";
    try {
      const r = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      }).catch(() => null);
      if (noApi(r)) {
        const rows = demoRows();
        rows.unshift({ name: data.name.trim().slice(0, 80), phone: data.phone.trim().slice(0, 20), course: data.course,
                       message: (data.message || "").trim().slice(0, 1000), created_at: new Date().toISOString() });
        localStorage.setItem(DEMO_KEY, JSON.stringify(rows.slice(0, 50)));
        form.reset();
        return showMsg(msg, "ok", "Thank you! (Demo: your enquiry is saved in this browser only. Open “Staff login” at the bottom of the page to see it.)");
      }
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || "Something went wrong. Please try again.");
      form.reset();
      showMsg(msg, "ok", "Thank you! We'll call you back within one working day.");
    } catch (err) {
      showMsg(msg, "err", `${err.message} You can also message us on WhatsApp.`);
    } finally {
      btn.disabled = false;
      btn.textContent = "Send enquiry";
    }
  });
}

// Staff page: lists enquiries (password checked by the server)
const admin = document.getElementById("admin");
if (admin) {
  const KEY = "bm-admin";
  const login = document.getElementById("login");
  const panel = document.getElementById("panel");
  const loginMsg = document.getElementById("login-msg");
  const demoNote = document.getElementById("demo-note");
  const tbody = document.querySelector("#rows tbody");
  const count = document.getElementById("count");
  const search = document.getElementById("search");
  let rows = [];
  let demo = false;

  const auth = () => ({ Authorization: `Bearer ${sessionStorage.getItem(KEY) || ""}` });

  function render() {
    const q = search.value.trim().toLowerCase();
    const shown = rows.filter(r => !q || [r.name, r.phone, r.course, r.message].join(" ").toLowerCase().includes(q));
    tbody.replaceChildren();
    for (const r of shown) {
      const tr = document.createElement("tr");
      const when = new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
      for (const v of [when, r.name, r.phone, r.course, r.message || "–"]) {
        const td = document.createElement("td");
        td.textContent = v; // textContent: visitor text is never run as HTML
        tr.append(td);
      }
      tbody.append(tr);
    }
    count.textContent = `${shown.length} of ${rows.length} enquiries`;
  }

  function showPanel() {
    login.hidden = true;
    panel.hidden = false;
    render();
  }

  async function load() {
    if (demo) { rows = demoRows(); return showPanel(); }
    const r = await fetch("/api/enquiries", { headers: auth() }).catch(() => null);
    if (noApi(r)) { // static host: switch to demo mode
      demo = true;
      demoNote.hidden = false;
      document.getElementById("logout").hidden = true;
      rows = demoRows();
      return showPanel();
    }
    const out = await r.json().catch(() => ({}));
    if (!r.ok) {
      sessionStorage.removeItem(KEY);
      login.hidden = false;
      panel.hidden = true;
      if (r.status !== 401 || sessionStorage.getItem("bm-tried")) showMsg(loginMsg, "err", out.error || "Couldn't load enquiries.");
      return;
    }
    rows = out.enquiries || [];
    showPanel();
  }

  function csvCell(v) {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return `"${s.replace(/"/g, '""')}"`;
  }
  function download(blob) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: "enquiries.csv" });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  login.addEventListener("submit", e => {
    e.preventDefault();
    sessionStorage.setItem(KEY, login.password.value);
    sessionStorage.setItem("bm-tried", "1");
    login.reset();
    load();
  });
  search.addEventListener("input", render);
  document.getElementById("refresh").addEventListener("click", load);
  document.getElementById("logout").addEventListener("click", () => {
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem("bm-tried");
    rows = [];
    panel.hidden = true;
    login.hidden = false;
    loginMsg.hidden = true;
  });
  document.getElementById("csv").addEventListener("click", async () => {
    if (demo) {
      const lines = [["Date", "Name", "Phone", "Course", "Message"]].concat(rows.map(r => [r.created_at, r.name, r.phone, r.course, r.message]));
      return download(new Blob(["﻿" + lines.map(l => l.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }));
    }
    const r = await fetch("/api/enquiries?format=csv", { headers: auth() });
    if (!r.ok) return load();
    download(await r.blob());
  });

  load(); // works out demo vs. real mode; real mode shows the login until a password is accepted
}
