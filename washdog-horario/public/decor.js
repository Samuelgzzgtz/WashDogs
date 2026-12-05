// Adornos de temporada (copos, estrellas y ramas de pino), como en el calendario
// de Canva. Son SVG en texto para usarlos igual en la página y en la imagen de portada.

const SNOW = "#d8c7a1";
const GOLD = "#c9a45c";
const PINE = "#8ea592";

const svg = (viewBox, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;

/** Copo de nieve de seis brazos con ramitas. */
export function snowflake(color = SNOW) {
  const arm = `<line x1="24" y1="24" x2="24" y2="3"/><polyline points="18,8 24,13 30,8"/><polyline points="20,15 24,18 28,15"/>`;
  const arms = [0, 60, 120, 180, 240, 300]
    .map((a) => `<g transform="rotate(${a} 24 24)">${arm}</g>`)
    .join("");
  return svg(
    "0 0 48 48",
    `<g fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${arms}</g>`,
  );
}

/** Destello de cuatro puntas. */
export function star(color = GOLD) {
  return svg(
    "0 0 48 48",
    `<path fill="${color}" d="M24 2C25.6 17 31 22.4 46 24C31 25.6 25.6 31 24 46C22.4 31 17 25.6 2 24C17 22.4 22.4 17 24 2Z"/>`,
  );
}

/** Rama de pino: tallo curvo con agujas a los dos lados. */
export function pine(color = PINE) {
  const lines = [];
  const at = (t) => {
    // Curva cuadrática del tallo: (8,92) → control (70,70) → (152,10)
    const x = (1 - t) ** 2 * 8 + 2 * (1 - t) * t * 70 + t * t * 152;
    const y = (1 - t) ** 2 * 92 + 2 * (1 - t) * t * 70 + t * t * 10;
    const dx = 2 * (1 - t) * (70 - 8) + 2 * t * (152 - 70);
    const dy = 2 * (1 - t) * (70 - 92) + 2 * t * (10 - 70);
    const len = Math.hypot(dx, dy);
    return { x, y, ux: dx / len, uy: dy / len };
  };
  for (let i = 1; i <= 26; i++) {
    const t = i / 27;
    const { x, y, ux, uy } = at(t);
    const size = 16 - t * 7;
    for (const side of [1, -1]) {
      // Aguja inclinada hacia la punta de la rama.
      const nx = -uy * side;
      const ny = ux * side;
      const ex = x + (nx * 0.8 + ux * 0.6) * size;
      const ey = y + (ny * 0.8 + uy * 0.6) * size;
      lines.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}"/>`);
    }
  }
  return svg(
    "0 0 160 100",
    `<g fill="none" stroke="${color}" stroke-linecap="round"><path d="M8 92Q70 70 152 10" stroke-width="2.4"/><g stroke-width="1.4">${lines.join("")}</g></g>`,
  );
}

const OUT = "#2f4a3d";
const FUR = "#fffdf6";
const EAR = "#b08a6e";
const RED = "#c8323c";

/** Perrito sentado (original, estilo línea como el logo). `extra` va encima. */
function puppy(extra = "", collar = "") {
  return `
  <path d="M30 128c-6-22 0-46 30-50s36 28 30 50z" fill="${FUR}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M88 118c12-2 18-12 14-22" fill="none" stroke="${OUT}" stroke-width="3" stroke-linecap="round"/>
  <path d="M44 128v-18M60 128v-16M76 128v-18" fill="none" stroke="${OUT}" stroke-width="2.4" stroke-linecap="round"/>
  <ellipse cx="44" cy="129" rx="8" ry="4" fill="${FUR}" stroke="${OUT}" stroke-width="2.6"/>
  <ellipse cx="76" cy="129" rx="8" ry="4" fill="${FUR}" stroke="${OUT}" stroke-width="2.6"/>
  ${collar}
  <path d="M30 46c-12 6-14 26-6 36 6 6 12 0 12-8z" fill="${EAR}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M90 46c12 6 14 26 6 36-6 6-12 0-12-8z" fill="${EAR}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <ellipse cx="60" cy="58" rx="30" ry="27" fill="${FUR}" stroke="${OUT}" stroke-width="3"/>
  <ellipse cx="70" cy="50" rx="8" ry="7" fill="${EAR}" opacity="0.55"/>
  <circle cx="49" cy="56" r="3.6" fill="${OUT}"/>
  <circle cx="71" cy="56" r="3.6" fill="${OUT}"/>
  <circle cx="50.2" cy="54.8" r="1.1" fill="#fff"/>
  <circle cx="72.2" cy="54.8" r="1.1" fill="#fff"/>
  <ellipse cx="42" cy="66" rx="4.5" ry="3" fill="#f2a7a0" opacity="0.7"/>
  <ellipse cx="78" cy="66" rx="4.5" ry="3" fill="#f2a7a0" opacity="0.7"/>
  <path d="M54 70q6 6 12 0" fill="none" stroke="${OUT}" stroke-width="2.4" stroke-linecap="round"/>
  ${extra}`;
}

const scarf = `<path d="M33 84q27 12 54 0l2 9q-29 13-58 0z" fill="#4f7a5c" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M70 92l4 18 8-3-3-17" fill="#4f7a5c" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M42 89l2 6M52 91l1 6M62 91l0 6M74 98l6-2M76 104l6-2" stroke="#e9dfc2" stroke-width="2" stroke-linecap="round"/>`;

/** Perrito con gorro de Santa y bufanda. */
export function santaDog() {
  const hat = `
  <path d="M30 46C33 16 70 4 91 22C99 29 104 41 103 54C100 48 96 45 91 44Z" fill="${RED}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="103" cy="57" r="7" fill="#fff" stroke="${OUT}" stroke-width="2.6"/>
  <path d="M28 44c10-8 54-10 66-2 3 3 1 9-3 9-14-4-46-4-60 1-5 1-7-5-3-8z" fill="#fff" stroke="${OUT}" stroke-width="2.6" stroke-linejoin="round"/>
  <ellipse cx="60" cy="68" rx="5" ry="3.6" fill="${OUT}"/>`;
  return svg("0 0 120 140", puppy(hat, scarf));
}

/** Perrito vestido de reno: astas, nariz roja y cascabel. */
export function reindeerDog() {
  const antler = (side) => {
    const m = side === 1 ? "" : ' transform="translate(120 0) scale(-1 1)"';
    return `<g${m} fill="none" stroke="#8a5a3c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M44 36c-6-10-8-20-4-30"/><path d="M41 18c-6-2-10-6-12-12"/><path d="M42 26c6-4 8-10 8-16"/></g>`;
  };
  const face = `${antler(1)}${antler(-1)}
  <circle cx="60" cy="68" r="5.5" fill="${RED}" stroke="${OUT}" stroke-width="2"/>
  <circle cx="58.4" cy="66.4" r="1.4" fill="#fff" opacity="0.8"/>`;
  const collar = `<path d="M35 86q25 10 50 0" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>
  <circle cx="60" cy="96" r="6" fill="#e7b84a" stroke="${OUT}" stroke-width="2.2"/>
  <path d="M57 97h6" stroke="${OUT}" stroke-width="1.6" stroke-linecap="round"/>`;
  return svg("0 0 120 140", puppy(face, collar));
}

/** Ramita de acebo con tres frutos rojos. */
export function holly() {
  const leaf = (r) => `<path transform="rotate(${r} 40 30)" d="M40 30c-4-6-12-8-20-6 2 3 0 6-3 6 2 3 2 6-1 7 6 4 16 3 24-7z" fill="#4f7a5c" stroke="${OUT}" stroke-width="1.8" stroke-linejoin="round"/>`;
  return svg(
    "0 0 80 56",
    `${leaf(0)}${leaf(180)}${leaf(250)}<circle cx="40" cy="30" r="5" fill="${RED}" stroke="${OUT}" stroke-width="1.5"/><circle cx="47" cy="34" r="4.5" fill="${RED}" stroke="${OUT}" stroke-width="1.5"/><circle cx="35" cy="36" r="4.5" fill="${RED}" stroke="${OUT}" stroke-width="1.5"/>`,
  );
}

/** Serie de luces: cable ondulado con focos de colores. `width` en unidades del viewBox. */
export function lights(width = 1200) {
  const colors = [RED, "#e7b84a", "#4f9a6a", "#5b8fc9"];
  const step = 60;
  let wire = `M0 8`;
  const bulbs = [];
  for (let x = 0, i = 0; x < width; x += step, i++) {
    wire += ` Q${x + step / 2} 30 ${x + step} 8`;
    const bx = x + step / 2;
    const by = 19;
    bulbs.push(
      `<g transform="rotate(${i % 2 ? 12 : -12} ${bx} ${by})"><rect x="${bx - 3}" y="${by - 2}" width="6" height="5" rx="1" fill="${OUT}"/><ellipse cx="${bx}" cy="${by + 9}" rx="5" ry="8" fill="${colors[i % colors.length]}"/><ellipse cx="${bx - 1.6}" cy="${by + 6}" rx="1.4" ry="2.6" fill="#fff" opacity="0.6"/></g>`,
    );
  }
  return svg(`0 0 ${width} 44`, `<path d="${wire}" fill="none" stroke="${OUT}" stroke-width="1.6"/>${bulbs.join("")}`);
}

export const dataUri = (svgText) => `data:image/svg+xml;utf8,${encodeURIComponent(svgText)}`;

/** ¿Lleva adornos navideños el mes "AAAA-MM"? */
export const isChristmas = (month) => month.endsWith("-12");
