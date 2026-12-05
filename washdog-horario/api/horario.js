/**
 * Puente entre la página pública y la app de WashDog. El navegador del cliente
 * solo habla con este sitio; aquí se llama a la API de la app desde el servidor
 * con una llave compartida (HORARIO_PROXY_SECRET), así la dirección de la app
 * nunca aparece en la página. Solo pasan horarios libres/ocupados y solicitudes.
 */
const MAIN = () => (process.env.MAIN_API_URL || "").trim();
const KEY = () => (process.env.HORARIO_PROXY_SECRET || "").trim();

const json = (body, status = 200, cache = "no-store") =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": cache },
  });

export async function GET(request) {
  if (!MAIN() || !KEY()) return json({ error: "Horario no configurado." }, 500);
  const mes = new URL(request.url).searchParams.get("mes") || "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return json({ error: "Mes inválido." }, 400);
  try {
    const res = await fetch(`${MAIN()}?mes=${mes}`, { headers: { "x-horario-key": KEY() } });
    const text = await res.text();
    return json(
      text,
      res.status,
      res.ok ? "public, max-age=0, s-maxage=10, stale-while-revalidate=20" : "no-store",
    );
  } catch {
    return json({ error: "No se pudo leer el horario." }, 502);
  }
}

export async function POST(request) {
  if (!MAIN() || !KEY()) return json({ error: "Horario no configurado." }, 500);
  const raw = await request.text();
  if (raw.length > 200) return json({ error: "Solicitud inválida." }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Solicitud inválida." }, 400);
  }
  const date = String(body?.date ?? "");
  const time = String(body?.time ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
    return json({ error: "Horario inválido." }, 400);
  try {
    const res = await fetch(MAIN(), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-horario-key": KEY() },
      body: JSON.stringify({ date, time }),
    });
    return json(await res.text(), res.status);
  } catch {
    return json({ error: "No se pudo enviar." }, 502);
  }
}
