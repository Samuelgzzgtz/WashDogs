import { asService, configureWebPush, pushToUser } from "./_push.js";
import { monthSchedule, parseWeekly, slotLabel, weekSchedule } from "../src/schedule.js";
import {
  DEFAULT_STYLE,
  PAGE_SOURCE,
  REQUEST_TEMPLATE,
  busyAsAppointments,
  isMissingTable,
  longDate,
  type BusySlot,
} from "../src/publicSchedule.js";

/**
 * Horario para la página pública de clientes, que vive en OTRO sitio
 * (washdog-horario/, su propio proyecto de Vercel) y llama aquí desde su
 * servidor con la llave HORARIO_PROXY_SECRET. El navegador del cliente nunca ve
 * esta dirección. Devuelve SOLO si cada horario está libre u ocupado, nunca
 * nombres ni datos de clientes. La cuenta es la del negocio (ver ownerId).
 * GET /api/horario?mes=2026-12
 * POST /api/horario {date, time}: el cliente tocó "Pedir por WhatsApp". Se guarda
 * como solicitud pendiente (tabla bot_alerts) y llega notificación.
 * No aparta nada: el horario sigue libre hasta que el negocio guarda la cita.
 */
const env = (name: string) => process.env[name]?.trim() ?? "";

/** Cuenta del negocio. BOT_OWNER_ID es el nombre viejo de la variable y sigue puesto en Vercel. */
const ownerId = () => env("SCHEDULE_OWNER_ID") || env("BOT_OWNER_ID");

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

const monthTitle = (mes: string) => {
  const text = new Date(`${mes}-01T12:00:00Z`).toLocaleDateString("es-MX", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return (text.charAt(0).toUpperCase() + text.slice(1)).replace(" de ", " ");
};

/** Solo el sitio de horarios (con la llave compartida) puede usar este endpoint. */
function allowed(request: Request): boolean {
  const key = env("HORARIO_PROXY_SECRET");
  return Boolean(key) && request.headers.get("x-horario-key") === key;
}

/** Monterrey (UTC-6, sin horario de verano), escrita como si fuera la hora UTC del servidor. */
const todayMonterrey = () => new Date(Date.now() - 6 * 3600_000);

/** Citas de la base (hora con o sin segundos) a horarios ocupados sin datos del cliente. */
const busySlots = (
  rows: { date: unknown; time: unknown; end_time: unknown }[] | null,
): BusySlot[] =>
  (rows ?? []).map((a) => ({
    date: String(a.date),
    time: String(a.time).slice(0, 5),
    end: a.end_time ? String(a.end_time).slice(0, 5) : "",
  }));

/** Estilo y horas elegidos en la app. Si la tabla aún no existe, los de siempre. */
async function scheduleSettings(db: NonNullable<ReturnType<typeof asService>>, owner: string) {
  const { data, error } = await db
    .from("schedule_settings")
    .select("style,weekly")
    .eq("user_id", owner);
  if (error && !isMissingTable(error)) return null;
  return {
    style: String(data?.[0]?.style ?? DEFAULT_STYLE),
    weekly: parseWeekly(data?.[0]?.weekly),
  };
}

export async function GET(request: Request) {
  if (!allowed(request)) return reply({ error: "No autorizado." }, 401);
  const owner = ownerId();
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
  const [{ data, error }, closedRes, settings] = await Promise.all([
    db
      .from("appointments")
      .select("date,time,end_time")
      .eq("user_id", owner)
      .gte("date", from)
      .lte("date", to),
    db.from("closed_days").select("date").eq("user_id", owner).gte("date", from).lte("date", to),
    scheduleSettings(db, owner),
  ]);
  if (error || closedRes.error || !settings)
    return reply({ error: "No se pudo leer el horario." }, 502);
  const closedDays = (closedRes.data ?? []).map((d) => String(d.date));

  // monthSchedule compara con la hora local del servidor (UTC): se le pasa la hora
  // de Monterrey como si fuera UTC para que "ya pasó" sea correcto.
  const today = iso(now);
  const weeks = monthSchedule(`${mes}-01`, busyAsAppointments(busySlots(data)), now, closedDays, settings.weekly).map((week) =>
    week.map((day) => ({
      date: day.date,
      inMonth: day.inMonth,
      label: longDate(day.date),
      slots: day.inMonth
        ? day.cells.map((c) => ({
            time: c.slot.time,
            end: c.slot.end,
            label: slotLabel(c.slot.time).replace(/(am|pm)$/, " $1"),
            endLabel: slotLabel(c.slot.end).replace(/(am|pm)$/, " $1"),
            free: !c.appointment && !c.past && day.date >= today,
          }))
        : [],
    })),
  );
  return reply(
    {
      month: mes,
      title: monthTitle(mes),
      today,
      weeks,
      phone: whatsappNumber(env("WASHDOG_WHATSAPP")),
      template: REQUEST_TEMPLATE,
      style: settings.style,
    },
    200,
    // La CDN lo sirve hasta 10 s; así muchos clientes a la vez no pegan a la base.
    "public, max-age=0, s-maxage=10, stale-while-revalidate=20",
  );
}

/** Máximo de solicitudes desde la página por hora, para que nadie llene de avisos. */
const HOURLY_LIMIT = 20;

export async function POST(request: Request) {
  if (!allowed(request)) return reply({ error: "No autorizado." }, 401);
  const owner = ownerId();
  const db = asService();
  if (!owner || !db) return reply({ error: "Horario no configurado." }, 500);
  const body = (await request.json().catch(() => null)) as { date?: unknown; time?: unknown } | null;
  const date = String(body?.date ?? "");
  const time = String(body?.time ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
    return reply({ error: "Horario inválido." }, 400);

  // Solo dentro de los meses que muestra la página.
  const now = todayMonterrey();
  const limit = iso(new Date(now.getUTCFullYear(), now.getUTCMonth() + 4, 0));
  if (date < iso(now) || date > limit)
    return reply({ error: "Ese horario no existe." }, 400);

  const [closed, taken, settings] = await Promise.all([
    db.from("closed_days").select("date").eq("user_id", owner).eq("date", date),
    db.from("appointments").select("date,time,end_time").eq("user_id", owner).eq("date", date),
    scheduleSettings(db, owner),
  ]);
  // Sin poder comprobarlo no se dice que está libre.
  if (closed.error || taken.error || !settings)
    return reply({ error: "No se pudo leer el horario." }, 502);
  if (closed.data?.length) return reply({ ok: false, closed: true });

  // Mismo cálculo que el calendario que ve el cliente.
  const [day] = weekSchedule(date, busyAsAppointments(busySlots(taken.data)), now, [], settings.weekly);
  const cell = day.cells.find((c) => c.slot.time === time);
  if (!cell || cell.past) return reply({ error: "Ese horario no existe." }, 400);
  if (cell.appointment) return reply({ ok: false, taken: true });

  // Una sola solicitud pendiente por horario y un tope por hora.
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const [{ data: same }, { count }] = await Promise.all([
    db
      .from("bot_alerts")
      .select("id")
      .eq("user_id", owner)
      .eq("customer_name", PAGE_SOURCE)
      .eq("status", "PENDING")
      .eq("requested_date", date)
      .eq("requested_time", time)
      .limit(1),
    db
      .from("bot_alerts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", owner)
      .eq("customer_name", PAGE_SOURCE)
      .gte("created_at", hourAgo),
  ]);
  if (same?.length) return reply({ ok: true, repeated: true });
  if ((count ?? 0) >= HOURLY_LIMIT) return reply({ ok: true, limited: true });

  const when = `${longDate(date)} a las ${slotLabel(time)}`;
  const alert = {
    id: crypto.randomUUID(),
    user_id: owner,
    kind: "BOOKING",
    phone: "",
    customer_name: PAGE_SOURCE,
    summary: `Pidieron el ${when} desde la página de horarios. Si no llega su mensaje de WhatsApp, descártala.`,
    requested_date: date,
    requested_time: time,
    status: "PENDING",
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("bot_alerts").insert(alert);
  if (error) return reply({ error: "No se pudo guardar la solicitud." }, 502);

  if (!configureWebPush())
    await pushToUser(db, owner, {
      title: "📅 Pidieron un horario",
      body: `${when.charAt(0).toUpperCase()}${when.slice(1)} · desde la página`,
      url: "/#horario",
      tag: alert.id,
    }).catch(() => null);
  return reply({ ok: true });
}
