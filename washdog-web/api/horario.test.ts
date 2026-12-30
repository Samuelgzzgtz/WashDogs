import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Como en Vercel: el cálculo de "ya pasó" depende de que el servidor esté en UTC.
process.env.TZ = "UTC";

type Row = Record<string, unknown>;
const state: { appointments: Row[]; alerts: Row[]; closed: Row[]; settings: Row[]; missing: boolean; inserted: Row[]; pushes: number; failing: string } = {
  appointments: [],
  closed: [],
  settings: [],
  missing: false,
  alerts: [],
  inserted: [],
  pushes: 0,
  failing: "",
};

/** Imitación mínima del cliente de Supabase: filtra con eq/gte y responde como PostgREST. */
function table(name: string) {
  const rows = () =>
    name === "appointments" ? state.appointments : name === "closed_days" ? state.closed : name === "schedule_settings" ? state.settings : state.alerts;
  const filters: ((r: Row) => boolean)[] = [];
  let head = false;
  const query = {
    select: (_cols?: string, opts?: { head?: boolean }) => {
      head = Boolean(opts?.head);
      return query;
    },
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), query),
    gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), query),
    lte: (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), query),
    limit: () => query,
    insert: async (row: Row) => {
      state.inserted.push(row);
      return { error: null };
    },
    then: (resolve: (v: unknown) => void) => {
      if (state.missing && name === "schedule_settings")
        return resolve({ data: null, error: { code: "PGRST205", message: "no existe" } });
      if (state.failing === name) return resolve({ data: null, count: null, error: { message: "caída" } });
      const data = rows().filter((r) => filters.every((f) => f(r)));
      resolve(head ? { count: data.length, error: null } : { data, error: null });
    },
  };
  return query;
}

vi.mock("./_push.js", () => ({
  asService: () => ({ from: table }),
  configureWebPush: () => null,
  pushToUser: async () => {
    state.pushes++;
    return { sent: 1 };
  },
}));

const { POST, GET } = await import("./horario");

const headers = { "x-horario-key": "llave" };
const post = (body: unknown) =>
  POST(new Request("https://x/api/horario", { method: "POST", headers, body: JSON.stringify(body) }));
const get = (mes: string) => GET(new Request(`https://x/api/horario?mes=${mes}`, { headers }));

describe("/api/horario", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Sábado 5 de diciembre de 2026, 8 am en Monterrey.
    vi.setSystemTime(new Date("2026-12-05T14:00:00Z"));
    process.env.SCHEDULE_OWNER_ID = "owner";
    process.env.HORARIO_PROXY_SECRET = "llave";
    state.failing = "";
    state.appointments = [];
    state.alerts = [];
    state.closed = [];
    state.settings = [];
    state.missing = false;
    state.inserted = [];
    state.pushes = 0;
  });
  afterEach(() => vi.useRealTimers());

  it("guarda la solicitud como pendiente y avisa", async () => {
    const res = await post({ date: "2026-12-07", time: "15:30" });
    expect(await res.json()).toEqual({ ok: true });
    expect(state.inserted).toHaveLength(1);
    expect(state.inserted[0]).toMatchObject({
      user_id: "owner",
      kind: "BOOKING",
      customer_name: "Página de horarios",
      requested_date: "2026-12-07",
      requested_time: "15:30",
      status: "PENDING",
    });
    expect(state.pushes).toBe(1);
  });

  it("rechaza horarios que no existen o ya pasaron", async () => {
    expect((await post({ date: "2026-12-07", time: "11:00" })).status).toBe(400);
    expect((await post({ date: "2026-12-06", time: "10:00" })).status).toBe(400);
    expect((await post({ date: "2026-12-04", time: "15:30" })).status).toBe(400);
    expect((await post({ date: "bad", time: "15:30" })).status).toBe(400);
    expect(state.inserted).toHaveLength(0);
  });

  it("no avisa si el horario ya está ocupado", async () => {
    state.appointments = [{ user_id: "owner", date: "2026-12-07", time: "15:30", end_time: "17:00" }];
    expect(await (await post({ date: "2026-12-07", time: "15:30" })).json()).toEqual({ ok: false, taken: true });
    expect(state.inserted).toHaveLength(0);
  });

  it("no repite la solicitud del mismo horario", async () => {
    state.alerts = [
      { user_id: "owner", customer_name: "Página de horarios", status: "PENDING", requested_date: "2026-12-07", requested_time: "15:30", created_at: "2026-12-05T13:00:00Z" },
    ];
    expect(await (await post({ date: "2026-12-07", time: "15:30" })).json()).toMatchObject({ repeated: true });
    expect(state.pushes).toBe(0);
  });

  it("deja de avisar al llegar al tope por hora", async () => {
    state.alerts = Array.from({ length: 20 }, (_, i) => ({
      user_id: "owner",
      customer_name: "Página de horarios",
      status: "REJECTED",
      requested_date: "2026-12-08",
      requested_time: `1${i}:00`,
      created_at: "2026-12-05T13:30:00Z",
    }));
    expect(await (await post({ date: "2026-12-07", time: "15:30" })).json()).toMatchObject({ limited: true });
    expect(state.inserted).toHaveLength(0);
  });

  it("el GET dice libre u ocupado por horario, sin datos del cliente", async () => {
    state.appointments = [{ user_id: "owner", date: "2026-12-07", time: "15:30:00", end_time: "17:00", pet_name: "Lola" }];
    const body = await (await get("2026-12")).json();
    expect(body.title).toBe("Diciembre 2026");
    const days = body.weeks.flat();
    const monday = days.find((d: { date: string }) => d.date === "2026-12-07");
    expect(monday.label).toBe("lunes, 7 de diciembre");
    expect(monday.slots.map((s: { free: boolean }) => s.free)).toEqual([false, true, true]);
    expect(monday.slots[1]).toMatchObject({ time: "17:00", label: "5:00 pm" });
    // Días que ya pasaron: nada libre.
    const past = days.find((d: { date: string }) => d.date === "2026-12-04");
    expect(past.slots.every((s: { free: boolean }) => !s.free)).toBe(true);
    expect(JSON.stringify(body)).not.toContain("Lola");
    expect(body.template).toContain("{fecha}");
  });

  it("un día cerrado no muestra horarios ni acepta solicitudes", async () => {
    state.closed = [{ user_id: "owner", date: "2026-12-24" }];
    const body = await (await get("2026-12")).json();
    const eve = body.weeks.flat().find((d: { date: string }) => d.date === "2026-12-24");
    expect(eve.slots).toEqual([]);
    expect(await (await post({ date: "2026-12-24", time: "15:30" })).json()).toEqual({ ok: false, closed: true });
    expect(state.inserted).toHaveLength(0);
  });

  it("ofrece las horas y el estilo elegidos en la app", async () => {
    const weekly = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i, [] as unknown[]]));
    weekly[1] = [{ time: "11:00", end: "12:30" }];
    state.settings = [{ user_id: "owner", style: "espuma", weekly }];
    const body = await (await get("2026-12")).json();
    expect(body.style).toBe("espuma");
    const monday = body.weeks.flat().find((d: { date: string }) => d.date === "2026-12-07");
    expect(monday.slots.map((s: { time: string }) => s.time)).toEqual(["11:00"]);
    expect((await post({ date: "2026-12-07", time: "15:30" })).status).toBe(400);
    expect(await (await post({ date: "2026-12-07", time: "11:00" })).json()).toEqual({ ok: true });
  });

  it("sin la tabla de ajustes sigue con el estilo clásico y las horas de siempre", async () => {
    state.missing = true;
    const body = await (await get("2026-12")).json();
    expect(body.style).toBe("clasico");
    expect(await (await post({ date: "2026-12-07", time: "15:30" })).json()).toEqual({ ok: true });
  });

  it("una cita sin hora de salida ocupa una hora, igual que en la app", async () => {
    state.appointments = [{ user_id: "owner", date: "2026-12-07", time: "15:00", end_time: "" }];
    expect(await (await post({ date: "2026-12-07", time: "15:30" })).json()).toEqual({ ok: false, taken: true });
  });

  it("no acepta un horario de hoy que ya empezó", async () => {
    // Lunes 7 de diciembre, 4 pm en Monterrey.
    vi.setSystemTime(new Date("2026-12-07T22:00:00Z"));
    expect((await post({ date: "2026-12-07", time: "15:30" })).status).toBe(400);
    expect(await (await post({ date: "2026-12-07", time: "17:00" })).json()).toEqual({ ok: true });
  });

  it.each(["appointments", "closed_days", "schedule_settings"])("si no puede leer %s, no dice que está libre", async (name) => {
    state.failing = name;
    expect((await get("2026-12")).status).toBe(502);
    expect((await post({ date: "2026-12-07", time: "15:30" })).status).toBe(502);
    expect(state.inserted).toHaveLength(0);
  });

  it("rechaza a quien no manda la llave, y a todos si falta configurarla", async () => {
    const request = () => new Request("https://x/api/horario?mes=2026-12");
    expect((await GET(request())).status).toBe(401);
    delete process.env.HORARIO_PROXY_SECRET;
    expect((await GET(request())).status).toBe(401);
    expect((await get("2026-12")).status).toBe(401);
  });
});
