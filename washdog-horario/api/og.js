import { readFile } from "node:fs/promises";
import { ImageResponse } from "@vercel/og";
import {
  dataUri,
  holly,
  isChristmas,
  lights,
  reindeerDog,
  santaDog,
  snowflake,
  star,
} from "../public/decor.js";

/**
 * Imagen de portada al compartir el link (WhatsApp, Facebook…): el calendario
 * del mes con lo ocupado tachado, al estilo del Canva. Se genera con los mismos
 * datos que la página (pasa por la API de la app con la llave compartida).
 */
const W = 1200;
const H = 630;
const INK = "#2f4a3d";
const SAGE = "#89998c";
const LINE = "#c9cec4";
const BG = "#f7f4e5";
const MINT = "#32fe9b";
const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

// Archivos junto a la función (vercel.json los incluye con includeFiles).
const asset = async (name) => {
  const buf = await readFile(new URL(`./assets/${name}`, import.meta.url));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};

/** Nodo para satori: div con flex explícito, como pide el motor de la imagen. */
const box = (style, children = []) => ({
  type: "div",
  props: { style: { display: "flex", ...style }, children },
});
const text = (style, value) => ({ type: "div", props: { style: { display: "flex", ...style }, children: value } });
const img = (src, style) => ({ type: "img", props: { src, style } });

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function monterreyMonth() {
  const d = new Date(Date.now() - 6 * 3600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function decorations() {
  const snow = dataUri(snowflake());
  const gold = dataUri(star());
  const at = (src, left, top, size, extra = {}) =>
    img(src, { position: "absolute", left, top, width: size, height: size, ...extra });
  return [
    img(dataUri(lights(1200)), { position: "absolute", left: 0, top: 0, width: 1200, height: 44 }),
    img(dataUri(santaDog()), { position: "absolute", left: 352, top: 46, width: 112, height: 131, transform: "rotate(-4deg)" }),
    img(dataUri(reindeerDog()), { position: "absolute", left: 1074, top: 496, width: 108, height: 126 }),
    img(dataUri(holly()), { position: "absolute", left: 462, top: 120, width: 58, height: 41, transform: "rotate(-10deg)" }),
    at(gold, 680, 50, 24),
    at(gold, 1150, 52, 20),
    at(gold, 470, 60, 14),
    at(snow, 1150, 170, 36),
    at(snow, 2, 170, 32),
    at(snow, 1160, 400, 28),
    at(snow, 6, 470, 30),
  ];
}

export async function GET(request) {
  const month = new URL(request.url).searchParams.get("mes") || monterreyMonth();
  const main = (process.env.MAIN_API_URL || "").trim();
  const key = (process.env.HORARIO_PROXY_SECRET || "").trim();

  const [logo, serif, bold, semi, schedule] = await Promise.all([
    asset("logo.png"),
    asset("dm-serif-display-latin-400-normal.woff"),
    asset("montserrat-latin-700-normal.woff"),
    asset("montserrat-latin-600-normal.woff"),
    fetch(`${main}?mes=${month}`, { headers: { "x-horario-key": key } })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);
  const weeks = schedule?.weeks ?? [];
  const rows = Math.max(weeks.length, 5);
  const xmas = isChristmas(month);
  const gridTop = xmas ? 184 : 168;
  const gap = 7;
  const headH = 34;
  const rowH = Math.floor((H - gridTop - 14 - headH - gap * rows) / rows);
  // Que quepan los horarios del día con más horarios (sábados: 4).
  const maxSlots = Math.max(1, ...weeks.flat().map((d) => d.slots.length));
  const fontSize = Math.min(17, Math.floor((rowH - 10) / (maxSlots * 1.12)));
  const logoSrc = `data:image/png;base64,${toBase64(logo)}`;

  const slot = (s) =>
    box({ position: "relative", padding: "0 4px", fontSize, fontWeight: 600, color: s.free ? INK : "#6f7d72", lineHeight: 1.12 }, [
      text({}, s.label),
      ...(s.free
        ? []
        : [
            box({
              position: "absolute",
              left: -4,
              right: -4,
              top: "18%",
              bottom: "14%",
              borderRadius: 999,
              backgroundColor: MINT,
              opacity: 0.88,
              transform: "rotate(-2deg)",
            }),
          ]),
    ]);

  const cell = (day) =>
    box(
      {
        position: "relative",
        flex: 1,
        height: rowH,
        border: `2px solid ${LINE}`,
        backgroundColor: BG,
        flexDirection: "column",
        alignItems: "center",
        paddingTop: 4,
      },
      day.inMonth
        ? [
            text({ position: "absolute", right: 7, top: 2, fontSize: 19, fontWeight: 700, color: INK }, String(Number(day.date.slice(-2)))),
            box({ flexDirection: "column", alignItems: "center", marginTop: 2 }, day.slots.map(slot)),
          ]
        : [],
    );

  const title = schedule?.title ?? "Horarios";
  const tree = box(
    { position: "relative", width: W, height: H, backgroundColor: BG, fontFamily: "Montserrat", flexDirection: "column", padding: "0 36px" },
    [
      box({ alignItems: "center", justifyContent: "space-between", height: gridTop - 10, paddingTop: xmas ? 30 : 0 }, [
        img(logoSrc, { width: 300, height: 104 }),
        text({ fontFamily: "DM Serif Display", fontSize: 96, color: INK, letterSpacing: -1 }, title),
      ]),
      box({ gap, marginBottom: gap }, DAYS.map((d) => text({ flex: 1, height: headH, alignItems: "center", justifyContent: "center", backgroundColor: SAGE, color: "#fff", fontSize: 17, fontWeight: 700 }, d))),
      box({ flexDirection: "column", gap }, weeks.length
        ? weeks.map((week) => box({ gap }, week.map(cell)))
        : [text({ fontSize: 26, color: INK, justifyContent: "center", marginTop: 120 }, "Toca para ver los horarios disponibles")]),
      ...(xmas ? decorations() : []),
    ],
  );

  const image = new ImageResponse(tree, {
    width: W,
    height: H,
    fonts: [
      { name: "DM Serif Display", data: serif, weight: 400, style: "normal" },
      { name: "Montserrat", data: bold, weight: 700, style: "normal" },
      { name: "Montserrat", data: semi, weight: 600, style: "normal" },
    ],
  });
  // ImageResponse marca la imagen como "inmutable por un año"; aquí debe
  // renovarse sola (WhatsApp guarda su vista previa; 10 minutos basta).
  return new Response(image.body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=1800",
    },
  });
}
