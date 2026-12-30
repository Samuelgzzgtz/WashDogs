import { readFile } from "node:fs/promises";
import { ImageResponse } from "@vercel/og";
import { dataUri, isChristmas, pine, snowflake, star } from "../public/decor.js";

/**
 * Imagen de portada al compartir el link (WhatsApp, Facebook…): el calendario
 * del mes con lo ocupado tachado, con el estilo elegido en la app. Se genera con los mismos
 * datos que la página (pasa por la API de la app con la llave compartida).
 */
const W = 1200;
const H = 630;
/**
 * Colores y letra de cada estilo de la página (public/estilos/<id>.css). `mark` es
 * lo que tacha lo ocupado; `band`, la franja de color detrás del logo y el mes.
 */
const CLASSIC = {
  bg: "#f7f4e5",
  ink: "#2f4a3d",
  title: "#2f4a3d",
  line: "#c9cec4",
  cell: "#f7f4e5",
  heads: ["#89998c"],
  headInk: "#fff",
  taken: "#6f7d72",
  mark: { top: "18%", bottom: "14%", borderRadius: 999, backgroundColor: "#32fe9b", opacity: 0.88, transform: "rotate(-2deg)" },
  font: "dm-serif-display-latin-400-normal.woff",
  size: 96,
};
const STYLES = {
  clasico: CLASSIC,
  cerro: {
    bg: "#fbf6ec",
    ink: "#173f52",
    title: "#fff7e8",
    line: "#d9dfd9",
    cell: "#fbf6ec",
    heads: ["#fbf6ec"],
    headInk: "#173f52",
    taken: "#6d8089",
    mark: { top: "46%", height: 2, backgroundColor: "#e2573f", transform: "rotate(-5deg)" },
    band: "linear-gradient(90deg, #1d4d66 0%, #4f8496 45%, #e9b48b 100%)",
    font: "big-shoulders-display-latin-800-normal.woff",
    size: 122,
    upper: true,
  },
  espuma: {
    bg: "#d3e8ea",
    ink: "#0c4a59",
    title: "#fff",
    line: "#abced3",
    cell: "#fff",
    heads: ["#0f6172"],
    headInk: "#fff",
    taken: "#7fa3aa",
    mark: { top: "4%", bottom: "4%", borderRadius: 999, backgroundColor: "#c4e2e6", opacity: 0.8 },
    band: "#17798a",
    font: "modak-latin-400-normal.woff",
    size: 112,
  },
  rosca: {
    bg: "#fdeccb",
    ink: "#5a1a1f",
    title: "#a81f2d",
    line: "#ecd5ae",
    cell: "#fffaf0",
    heads: ["#a81f2d", "#2f7a3c", "#b0660a"],
    headInk: "#fff",
    taken: "#8a5b50",
    mark: { top: "20%", bottom: "16%", borderRadius: 5, backgroundColor: "#d8303f", opacity: 0.42, transform: "rotate(-3deg)" },
    font: "shrikhand-latin-400-normal.woff",
    size: 96,
  },
  linea: {
    ...CLASSIC,
    bg: "#f3f6f4",
    ink: "#234337",
    title: "#234337",
    line: "#cfdad4",
    cell: "#f3f6f4",
    heads: ["#f3f6f4"],
    headInk: "#234337",
    taken: "#71867b",
    mark: { top: "48%", height: 2, backgroundColor: "#234337", transform: "rotate(-6deg)" },
  },
};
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
  const branch = dataUri(pine());
  const at = (src, left, top, size, extra = {}) =>
    img(src, { position: "absolute", left, top, width: size, height: size, ...extra });
  return [
    img(branch, { position: "absolute", left: 420, top: -6, width: 190, height: 119, transform: "rotate(-6deg)" }),
    img(branch, { position: "absolute", left: 470, top: 70, width: 140, height: 88, transform: "scaleX(-1) rotate(-14deg)" }),
    at(gold, 640, 22, 26),
    at(gold, 1150, 18, 22),
    at(gold, 400, 110, 16),
    at(gold, 1170, 110, 14),
    at(snow, 1148, 160, 40),
    at(snow, 2, 150, 34),
    at(snow, 1160, 420, 30),
    at(snow, 6, 470, 30),
    at(snow, 370, 18, 24),
  ];
}

export async function GET(request) {
  const month = new URL(request.url).searchParams.get("mes") || monterreyMonth();
  const main = (process.env.MAIN_API_URL || "").trim();
  const key = (process.env.HORARIO_PROXY_SECRET || "").trim();

  const schedule = await fetch(`${main}?mes=${month}`, { headers: { "x-horario-key": key } })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const style = STYLES[schedule?.style] ?? CLASSIC;
  const [logo, titleFont, bold, semi] = await Promise.all([
    asset(style.band ? "logo-blanco.png" : "logo.png"),
    asset(style.font),
    asset("montserrat-latin-700-normal.woff"),
    asset("montserrat-latin-600-normal.woff"),
  ]);
  const weeks = schedule?.weeks ?? [];
  const rows = Math.max(weeks.length, 5);
  const gridTop = 168;
  const gap = 7;
  const headH = 34;
  const rowH = Math.floor((H - gridTop - 14 - headH - gap * rows) / rows);
  // Que quepan los horarios del día con más horarios (sábados: 4).
  const maxSlots = Math.max(1, ...weeks.flat().map((d) => d.slots.length));
  const fontSize = Math.min(17, Math.floor((rowH - 10) / (maxSlots * 1.12)));
  const logoSrc = `data:image/png;base64,${toBase64(logo)}`;

  const slot = (s) =>
    box({ position: "relative", padding: "0 4px", fontSize, fontWeight: 600, color: s.free ? style.ink : style.taken, lineHeight: 1.12 }, [
      text({}, s.label),
      ...(s.free
        ? []
        : [
            box({
              position: "absolute",
              left: -4,
              right: -4,
              ...style.mark,
            }),
          ]),
    ]);

  const cell = (day) =>
    box(
      {
        position: "relative",
        flex: 1,
        height: rowH,
        border: `2px solid ${style.line}`,
        backgroundColor: style.cell,
        flexDirection: "column",
        alignItems: "center",
        paddingTop: 4,
      },
      day.inMonth
        ? [
            text({ position: "absolute", right: 7, top: 2, fontSize: 19, fontWeight: 700, color: style.ink }, String(Number(day.date.slice(-2)))),
            box({ flexDirection: "column", alignItems: "center", marginTop: 2 }, day.slots.map(slot)),
          ]
        : [],
    );

  const title = schedule?.title ?? "Horarios";
  // Los meses largos ("Septiembre 2027") se achican para no llegar al logo.
  const titleSize = Math.min(style.size, Math.floor((style.size * 14) / title.length));
  const tree = box(
    { position: "relative", width: W, height: H, backgroundColor: style.bg, fontFamily: "Montserrat", flexDirection: "column", padding: "0 36px" },
    [
      ...(style === CLASSIC && isChristmas(month) ? decorations() : []),
      ...(style.band ? [box({ position: "absolute", left: 0, top: 0, width: W, height: gridTop - 14, background: style.band })] : []),
      box({ alignItems: "center", justifyContent: "space-between", height: gridTop - 10 }, [
        img(logoSrc, { width: 300, height: 104 }),
        text({ fontFamily: "Título", fontSize: titleSize, color: style.title, letterSpacing: style.upper ? 2 : -1 }, style.upper ? title.toUpperCase() : title),
      ]),
      box({ gap, marginBottom: gap }, DAYS.map((d, i) => text({ flex: 1, height: headH, alignItems: "center", justifyContent: "center", backgroundColor: style.heads[i % style.heads.length], color: style.headInk, fontSize: 17, fontWeight: 700 }, d))),
      box({ flexDirection: "column", gap }, weeks.length
        ? weeks.map((week) => box({ gap }, week.map(cell)))
        : [text({ fontSize: 26, color: style.ink, justifyContent: "center", marginTop: 120 }, "Toca para ver los horarios disponibles")]),
    ],
  );

  const image = new ImageResponse(tree, {
    width: W,
    height: H,
    fonts: [
      { name: "Título", data: titleFont, weight: 400, style: "normal" },
      { name: "Montserrat", data: bold, weight: 700, style: "normal" },
      { name: "Montserrat", data: semi, weight: 600, style: "normal" },
    ],
  });
  // ImageResponse marca la imagen como "inmutable por un año"; aquí debe
  // renovarse sola cada 10 min. Mientras se regenera, la CDN entrega la anterior
  // al instante: WhatsApp se rinde si la imagen tarda en llegar.
  return new Response(image.body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=86400",
    },
  });
}
