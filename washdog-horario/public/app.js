import { dataUri, isChristmas, pine, snowflake, star } from "./decor.js";

// Página pública de horarios de WashDog. Solo habla con /api/horario de este
// mismo sitio; no conoce la app ni ningún dato de clientes.
const REFRESH_MS = 15_000;
const MAX_MONTHS_AHEAD = 3;

const $ = (id) => document.getElementById(id);
const grid = $("grid");
const weeksEl = $("weeks");
const sheet = $("sheet");

const currentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};
const shift = (mes, n) => {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

let firstMonth = currentMonth();
let month = firstMonth;
let data = null;
let picked = null; // { date, time }
let failed = false;

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "className") node.className = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  if (text != null) node.textContent = text;
  return node;
}

/** "3:30 pm" → "3:30" + <span class="ampm"> pm</span> (en celular se oculta). */
function timeNode(label) {
  const frag = document.createDocumentFragment();
  const [clock, suffix] = label.split(" ");
  frag.append(clock);
  if (suffix) frag.append(el("span", { className: "ampm" }, ` ${suffix}`));
  return frag;
}

function findSlot(date, time) {
  if (!data) return null;
  for (const week of data.weeks)
    for (const day of week)
      if (day.date === date) return { day, slot: day.slots.find((s) => s.time === time) };
  return null;
}

// Estilos de la página: cada uno es estilos/<id>.css. El negocio elige el suyo en
// la app y llega con los horarios; ?estilo=<id> enseña otro sin cambiarlo.
const STYLES = ["clasico", "cerro", "espuma", "rosca", "linea"];
const preview = new URLSearchParams(location.search).get("estilo");
let style = null;
function setStyle(id) {
  const next = [preview, id].find((s) => STYLES.includes(s)) ?? "clasico";
  if (next === style) return;
  style = next;
  const link = $("style");
  // Aunque el archivo falle, el calendario se tiene que ver.
  link.onload = link.onerror = () => $("page").classList.add("ready");
  link.href = `/estilos/${next}.css`;
  renderDecor();
}

// El estilo de la última visita, para no esperar la respuesta con la página en blanco.
function lastStyle() {
  try {
    return localStorage.getItem("estilo");
  } catch {
    return null; // modo privado
  }
}
function rememberStyle(id) {
  try {
    localStorage.setItem("estilo", id ?? "clasico");
  } catch {
    /* modo privado */
  }
}

// Adornos del estilo clásico (solo en diciembre). Posiciones en % para que se acomoden.
const DECOR = [
  ["pine", "pine a"], ["pine", "pine b"],
  ["star", "star s1"], ["star", "star s2"], ["star", "star s3"], ["star", "star s4"],
  ["snow", "snow f1"], ["snow", "snow f2"], ["snow", "snow f3"], ["snow", "snow f4"], ["snow", "snow f5"], ["snow", "snow f6"],
];
const art = { pine: dataUri(pine()), star: dataUri(star()), snow: dataUri(snowflake()) };
let decorFor = null;
function renderDecor() {
  const on = style === "clasico" && isChristmas(month);
  if (decorFor === on) return;
  decorFor = on;
  $("decor").replaceChildren(
    ...(on ? DECOR.map(([kind, cls]) => el("img", { src: art[kind], className: cls, alt: "" })) : []),
  );
}

function renderTitle() {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(y, m - 1, 1).toLocaleDateString("es-MX", { month: "long" });
  const word = $("word");
  word.textContent = name.charAt(0).toUpperCase() + name.slice(1);
  word.setAttribute("aria-label", `${word.textContent} ${y}`);
  // Los estilos ajustan la letra con esto: "Septiembre" ocupa lo mismo que "Enero".
  word.style.setProperty("--n", Math.max(5, name.length));
  $("year").textContent = y;
}

function render() {
  renderDecor();
  renderTitle();
  $("prev").disabled = month <= firstMonth;
  $("next").disabled = month >= shift(firstMonth, MAX_MONTHS_AHEAD);
  $("live").classList.toggle("off", failed);
  $("live-text").textContent = failed
    ? "Sin conexión. Reintentando…"
    : !data
      ? "Cargando horarios…"
      : "En vivo. Toca un horario libre para pedirlo.";
  grid.classList.toggle("loading", !data);
  grid.setAttribute("aria-busy", String(!data));
  if (!data) return;
  grid.setAttribute("aria-label", data.title);

  weeksEl.replaceChildren(
    ...data.weeks.map((week) => {
      const row = el("div", { className: "cal-row", role: "row" });
      for (const day of week) {
        const cell = el("div", {
          className: `cal-cell${day.inMonth ? "" : " outside"}${day.inMonth && day.date === data.today ? " today" : ""}`,
          role: "gridcell",
          "data-date": day.date,
        });
        if (day.inMonth) {
          cell.append(el("span", { className: "cal-day" }, String(Number(day.date.slice(-2)))));
          const slots = el("div", { className: "cal-slots" });
          for (const s of day.slots) {
            if (!s.free) {
              const taken = el("span", { className: "cal-slot taken", "aria-label": `${s.label}, no disponible` });
              taken.append(timeNode(s.label));
              slots.append(taken);
              continue;
            }
            const selected = picked?.date === day.date && picked?.time === s.time;
            const btn = el("button", {
              type: "button",
              className: `cal-slot${selected ? " selected" : ""}`,
              "aria-pressed": String(selected),
              "aria-label": `${day.label} a las ${s.label}, disponible`,
            });
            btn.append(timeNode(s.label));
            btn.addEventListener("click", () => {
              picked = { date: day.date, time: s.time };
              render();
            });
            slots.append(btn);
          }
          cell.append(slots);
        }
        row.append(cell);
      }
      return row;
    }),
  );
  renderSheet();
}

function renderSheet() {
  const found = picked && findSlot(picked.date, picked.time);
  // Si alguien ocupó el horario elegido mientras se veía la página, se quita.
  if (!found?.slot?.free) {
    picked = null;
    sheet.hidden = true;
    return;
  }
  const { day, slot } = found;
  $("sheet-date").textContent = day.label.charAt(0).toUpperCase() + day.label.slice(1);
  $("sheet-time").textContent = `${slot.label} a ${slot.endLabel}`;
  const text = (data.template || "Hola WashDog, quiero el horario del {fecha} a las {hora}.")
    .replace("{fecha}", day.label)
    .replace("{hora}", slot.label.replace(" ", ""));
  const to = data.phone ? data.phone : "";
  $("sheet-cta").href = `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
  sheet.hidden = false;
}

async function load() {
  // Página que se quedó abierta mientras cambiaba el mes: el anterior ya no existe.
  firstMonth = currentMonth();
  if (month < firstMonth) {
    month = firstMonth;
    data = null;
  }
  try {
    const res = await fetch(`/api/horario?mes=${month}`, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const body = await res.json();
    if (!Array.isArray(body.weeks)) throw new Error("formato");
    if (body.month !== month) return; // respuesta vieja de otro mes
    data = body;
    failed = false;
    setStyle(body.style);
    rememberStyle(body.style);
  } catch {
    failed = true;
    setStyle(style);
  }
  render();
}

$("prev").addEventListener("click", () => {
  if (month <= firstMonth) return;
  month = shift(month, -1);
  data = null;
  render();
  load();
});
$("next").addEventListener("click", () => {
  if (month >= shift(firstMonth, MAX_MONTHS_AHEAD)) return;
  month = shift(month, 1);
  data = null;
  render();
  load();
});
$("sheet-close").addEventListener("click", () => {
  picked = null;
  render();
});
$("sheet-cta").addEventListener("click", () => {
  if (!picked) return;
  // Avisa al negocio. No bloquea: WhatsApp se abre igual.
  try {
    fetch("/api/horario", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(picked),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* sin red */
  }
});

setInterval(() => {
  if (document.visibilityState === "visible") load();
}, REFRESH_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") load();
});

render();
if (preview || lastStyle()) setStyle(lastStyle());
else setTimeout(() => setStyle(style), 2500);
load();
