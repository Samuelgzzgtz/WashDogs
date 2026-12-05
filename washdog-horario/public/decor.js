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

export const dataUri = (svgText) => `data:image/svg+xml;utf8,${encodeURIComponent(svgText)}`;

/** ¿Lleva adornos navideños el mes "AAAA-MM"? */
export const isChristmas = (month) => month.endsWith("-12");
