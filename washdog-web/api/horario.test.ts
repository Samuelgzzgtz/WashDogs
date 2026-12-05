import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const state: { appointments: Row[]; alerts: Row[]; closed: Row[]; inserted: Row[]; pushes: number } = {
  appointments: [],
  closed: [],
  alerts: [],
  inserted: [],
  pushes: 0,
};

/** Imitación mínima del cliente de Supabase: filtra con eq/gte y responde como PostgREST. */
function table(name: string) {
  const rows = () =>
    name === "appointments" ? state.appointments : name === "closed_days" ? state.closed : state.alerts;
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

const post = (body: unknown) =>
  POST(new Request("https://x/api/horario", { method: "POST", body: JSON.stringify(body) }));

describe("/api/horario", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Sábado 5 de diciembre de 2026, 8 am en Monterrey.
    vi.setSystemTime(new Date("2026-12-05T14:00:00Z"));
    process.env.BOT_OWNER_ID = "owner";
    state.appointments = [];
    state.alerts = [];
    state.closed = [];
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
    const body = await (await GET(new Request("https://x/api/horario?mes=2026-12"))).json();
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
    const body = await (await GET(new Request("https://x/api/horario?mes=2026-12"))).json();
    const eve = body.weeks.flat().find((d: { date: string }) => d.date === "2026-12-24");
    expect(eve.slots).toEqual([]);
    expect(await (await post({ date: "2026-12-24", time: "15:30" })).json()).toEqual({ ok: false, closed: true });
    expect(state.inserted).toHaveLength(0);
  });

  it("con llave configurada, rechaza a quien no la manda", async () => {
    process.env.HORARIO_PROXY_SECRET = "llave";
    try {
      expect((await GET(new Request("https://x/api/horario?mes=2026-12"))).status).toBe(401);
      expect((await post({ date: "2026-12-07", time: "15:30" })).status).toBe(401);
      const ok = await GET(
        new Request("https://x/api/horario?mes=2026-12", { headers: { "x-horario-key": "llave" } }),
      );
      expect(ok.status).toBe(200);
    } finally {
      delete process.env.HORARIO_PROXY_SECRET;
    }
  });
});
