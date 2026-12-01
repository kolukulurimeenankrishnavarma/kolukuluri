// ===== WHATSAPP: change per client =====
// Number in international format, digits only (e.g. 919876543210 for India).
const WHATSAPP_NUMBER = ""; // DEMO: empty, so WhatsApp opens with the message typed and the visitor picks a chat. For a client: country code + number, digits only, e.g. 919876543210
const BUSINESS = "Glow Studio";

function waLink(message) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

// Every [data-wa] link opens WhatsApp. data-item adds the service and price to the message.
document.querySelectorAll("[data-wa]").forEach(el => {
  const item = el.dataset.item;
  const msg = item
    ? `Hi ${BUSINESS}! I'd like to book: ${item}. When is your next free slot?`
    : `Hi ${BUSINESS}! I found you on your website and I'd like to book an appointment.`;
  el.href = waLink(msg);
  el.target = "_blank";
  el.rel = "noopener";
});

// Mobile menu
const menuBtn = document.querySelector(".menu-btn");
const menu = document.querySelector(".nav ul");
if (menuBtn && menu) {
  menuBtn.addEventListener("click", () => {
    const open = menu.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(open));
  });
}

// Booking form: turns the choices into a WhatsApp message. Nothing is sent to a server.
const form = document.getElementById("booking");
if (form) {
  const date = form.elements.date;
  date.min = new Date().toISOString().slice(0, 10);
  form.addEventListener("submit", e => {
    e.preventDefault();
    const f = form.elements;
    const when = f.date.value
      ? new Date(f.date.value + "T00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })
      : "any day";
    const lines = [
      `Hi ${BUSINESS}! I'd like to book an appointment.`,
      `Name: ${f.name.value.trim()}`,
      `Service: ${f.service.value}`,
      `Preferred day: ${when}`,
      `Preferred time: ${f.time.value}`
    ];
    window.open(waLink(lines.join("\n")), "_blank", "noopener");
  });
}

const year = document.getElementById("year");
if (year) year.textContent = new Date().getFullYear();
