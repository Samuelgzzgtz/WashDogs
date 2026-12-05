/**
 * Sirve la página principal (public/inicio.html; los archivos estáticos ganan a las
 * reescrituras, por eso no se llama index.html) con la imagen de portada "fechada": así, cuando el
 * link se comparte con ?d=AAAA-MM-DD (lo hace el botón de la app), WhatsApp y
 * Facebook ven una imagen nueva y no reusan la vista previa de otro día.
 */
import { readFile } from "node:fs/promises";

const BASE = "https://horarios-washdog.vercel.app";

const todayMonterrey = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10);

export async function GET(request) {
  const url = new URL(request.url);
  const asked = url.searchParams.get("d") || "";
  const version = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : todayMonterrey();
  // Se lee del disco (vercel.json lo incluye); pedirlo por HTTP fallaría en las
  // vistas previas protegidas de Vercel.
  const page = await readFile(new URL("../public/inicio.html", import.meta.url), "utf8");
  const html = page.replaceAll(`${BASE}/api/og"`, `${BASE}/api/og?d=${version}"`);
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
