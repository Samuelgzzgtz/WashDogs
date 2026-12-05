import { asService } from "./_push.js";

/**
 * Horario público para clientes (washdog.vercel.app/horario).
 * Devuelve SOLO qué horarios están ocupados (fecha y horas), nunca nombres ni
 * datos de clientes. La cuenta es la del negocio (BOT_OWNER_ID o SCHEDULE_OWNER_ID).
 * GET /api/horario?mes=2026-12
 */
const env = (name: string) => process.env[name]?.trim() ?? "";

const reply = (body: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": cache },
  });

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Número para wa.me: 10 dígitos de México se completan con 52. */
const whatsappNumber = (raw: string): string | null => {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  return digits.length === 10 ? `52${digits}` : digits;
};

/** Monterrey (UTC-6, sin horario de verano). */
const todayMonterrey = () => new Date(Date.now() - 6 * 3600_000);

export async function GET(request: Request) {
  const owner = env("SCHEDULE_OWNER_ID") || env("BOT_OWNER_ID");
  const db = asService();
  if (!owner || !db) return reply({ error: "Horario no configurado." }, 500);

  const mes = new URL(request.url).searchParams.get("mes") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes))
    return reply({ error: "Mes inválido (usa AAAA-MM)." }, 400);
  const [y, m] = mes.split("-").map(Number);
  // Solo del mes actual a tres meses adelante: el historial no se expone.
  const now = todayMonterrey();
  const offset = (y - now.getUTCFullYear()) * 12 + (m - 1 - now.getUTCMonth());
  if (offset < 0 || offset > 3)
    return reply({ error: "Ese mes no está disponible." }, 400);

  // Semanas completas que cubren el mes (6 días antes y después de sobra).
  const from = iso(new Date(y, m - 1, 1 - 6));
  const to = iso(new Date(y, m, 6));
  const { data, error } = await db
    .from("appointments")
    .select("date,time,end_time")
    .eq("user_id", owner)
    .gte("date", from)
    .lte("date", to);
  if (error) return reply({ error: "No se pudo leer el horario." }, 502);

  return reply(
    {
      busy: (data ?? []).map((a) => ({
        date: String(a.date),
        time: String(a.time).slice(0, 5),
        end: a.end_time ? String(a.end_time).slice(0, 5) : "",
      })),
      phone: whatsappNumber(env("WASHDOG_WHATSAPP")),
    },
    200,
    // La CDN lo sirve hasta 10 s; así muchos clientes a la vez no pegan a la base.
    "public, max-age=0, s-maxage=10, stale-while-revalidate=20",
  );
}
