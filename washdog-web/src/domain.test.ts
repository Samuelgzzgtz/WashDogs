import { describe, expect, it } from "vitest";
import {
  addDays,
  appointmentClient,
  appointmentIncome,
  chatLink,
  balanceByPaymentMethod,
  clientsToRemind,
  coinQuantities,
  coinTotals,
  daysSince,
  rebookTemplate,
  findConflict,
  accountBalance,
  cashBalance,
  monthClosing,
  monthClosings,
  openingBalance,
  goalContributionTransaction,
  goalPercent,
  goalRemaining,
  incomeByPaymentMethod,
  incomeDateTime,
  missingAppointments,
  parseCoinQuantity,
  paymentMethodLabel,
  recurringAppointments,
  totals,
  transactionsCsv,
  validateContribution,
  validateGoal,
  visibleRows,
  whatsapp,
} from "./domain";
import type { Appointment, Client, Tombstone, Transaction } from "./data/types";

const client: Client = {
  id: "c1",
  user_id: "u1",
  owner_name: "Samuel",
  pet_name: "Luna",
  breed: "",
  last_visit: "2026-09-01",
  needs_reschedule: false,
  pet_type: "DOG",
  phone: "8112345678",
  address: "",
  nervous: false,
  size: "",
  coat: "",
  updated_at: "",
};
const appointment: Appointment = {
  id: "a1",
  user_id: "u1",
  client_id: "c1",
  client_name: "Samuel",
  pet_name: "Luna",
  service: "Baño",
  time: "09:00",
  end_time: "10:00",
  date: "2026-10-23",
  status: "SCHEDULED",
  notes: "",
  repeat_every_days: null,
  series_id: null,
  updated_at: "",
};
const tx: Transaction = {
  id: "t1",
  user_id: "u1",
  amount: 250,
  type: "IN",
  concept: "Baño",
  detail: "",
  date: "2026-10-23T10:00",
  updated_at: "",
  payment_method: "CASH",
};

describe("agenda y compatibilidad Android", () => {
  it("conserva días locales al cruzar mes y año", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
  it("detecta traslapes sin bloquear citas contiguas y conserva la duración legacy de una hora", () => {
    expect(
      findConflict({ ...appointment, id: "a2", time: "09:30" }, [appointment]),
    ).toBe(appointment);
    expect(
      findConflict(
        { ...appointment, id: "a2", time: "10:00", end_time: "11:00" },
        [appointment],
      ),
    ).toBeUndefined();
    expect(
      findConflict({ ...appointment, id: "a2", time: "09:30" }, [
        { ...appointment, end_time: "" },
      ]),
    ).toBeDefined();
    expect(findConflict(appointment, [appointment])).toBeUndefined();
  });
  it("genera IDs de recurrencia idénticos a Android sin duplicar la cita original", () => {
    const base = { ...appointment, repeat_every_days: 7, series_id: "series" };
    expect(
      recurringAppointments(base, [], "2026-11-06").map((a) => [a.id, a.date]),
    ).toEqual([
      ["a1", "2026-10-23"],
      ["series@2026-10-30", "2026-10-30"],
      ["series@2026-11-06", "2026-11-06"],
    ]);
  });
  it("respeta tombstones con timestamps de distinta precisión y permite ediciones posteriores", () => {
    const tombstone: Tombstone = {
      user_id: "u1",
      entity: "clients",
      entity_id: "c1",
      deleted_at: "2026-10-23T10:00:00Z",
    };
    expect(
      visibleRows(
        [{ ...client, updated_at: "2026-10-23T10:00:00.000Z" }],
        [tombstone],
        "clients",
      ),
    ).toEqual([]);
    expect(
      visibleRows(
        [{ ...client, updated_at: "2026-10-23T10:00:01Z" }],
        [tombstone],
        "clients",
      ),
    ).toHaveLength(1);
    expect(visibleRows([client], [tombstone], "appointments")).toHaveLength(1);
  });
  it("extiende series activas sin resucitar borrados ni duplicar citas o crear traslapes", () => {
    const base = { ...appointment, repeat_every_days: 7, series_id: "series" };
    const deleted: Tombstone = {
      user_id: "u1",
      entity: "appointments",
      entity_id: "series@2026-11-06",
      deleted_at: "2026-10-23T12:00:00Z",
    };
    const rows = [base, { ...appointment, id: "busy", date: "2026-11-13" }];
    const series = [
      { id: "series", user_id: "u1", template: base, stopped_at: "" },
    ];
    const missing = missingAppointments(rows, [deleted], series, [], "2026-10-30");
    expect(missing[0].id).toBe("series@2026-10-30");
    expect(
      missing.some(
        (a) =>
          a.id === deleted.entity_id ||
          a.date === "2026-11-13" ||
          a.id === base.id,
      ),
    ).toBe(false);
    expect(
      missingAppointments(
        [...rows, ...missing],
        [deleted],
        series,
        [],
        "2026-10-30",
      ),
    ).toEqual([]);
    expect(
      missingAppointments(
        [{ ...base, repeat_every_days: null }],
        [],
        [{ ...series[0], stopped_at: "2026-10-30T10:00:00Z" }],
        [],
        "2026-10-30",
      ),
    ).toEqual([]);
    expect(
      missingAppointments(
        rows,
        [{ ...deleted, entity: "appointment_series", entity_id: "series" }],
        series,
        [],
        "2026-10-30",
      ),
    ).toEqual([]);
  });
  it("una serie no agenda en días cerrados, ni al crearla ni al extenderla", () => {
    const base = {
      ...appointment,
      date: "2026-12-18",
      repeat_every_days: 7,
      series_id: "series",
    };
    const closed = ["2026-12-25", "2027-01-01"];
    expect(
      recurringAppointments(base, closed, "2027-01-08").map((a) => a.date),
    ).toEqual(["2026-12-18", "2027-01-08"]);
    const missing = missingAppointments(
      [base],
      [],
      [{ id: "series", user_id: "u1", template: base, stopped_at: "" }],
      closed,
      "2026-12-18",
    );
    expect(missing[0].date).toBe("2027-01-08");
  });
  it("mover una sola ocurrencia no cambia las fechas ni los horarios futuros de la serie", () => {
    const base = { ...appointment, repeat_every_days: 7, series_id: "series" };
    const series = [
      { id: "series", user_id: "u1", template: base, stopped_at: "" },
    ];
    const edited = {
      ...base,
      date: "2026-10-24",
      time: "11:00",
      end_time: "12:00",
    };
    const missing = missingAppointments([edited], [], series, [], "2026-10-24");
    expect(missing[0].date).toBe("2026-10-30");
    expect(missing.every((a) => a.time === "09:00")).toBe(true);
    expect(missing.some((a) => a.date === "2026-10-31")).toBe(false);
  });
  it("resuelve nombres actuales por ID y no confunde mascotas con el mismo dueño en datos legacy", () => {
    expect(
      appointmentClient(appointment, [{ ...client, owner_name: "Otro nombre" }])
        ?.owner_name,
    ).toBe("Otro nombre");
    expect(
      appointmentClient({ ...appointment, client_id: "", pet_name: "Toby" }, [
        client,
      ]),
    ).toBeUndefined();
  });
  it("solo recuerda clientes atrasados sin citas pendientes", () => {
    expect(clientsToRemind([client], [appointment], "2026-10-23")).toEqual([]);
    expect(
      clientsToRemind(
        [client],
        [{ ...appointment, status: "DONE" }],
        "2026-10-23",
      ),
    ).toEqual([client]);
    expect(
      clientsToRemind([{ ...client, last_visit: "" }], [], "2026-10-23"),
    ).toEqual([]);
  });
  it("separa los recordatorios por rangos sin repetir clientes", () => {
    const hoy = "2026-10-23";
    const dias = (n: number) => ({
      ...client,
      id: `c${n}`,
      last_visit: `2026-10-${String(23 - n).padStart(2, "0")}`,
    });
    const todos = [dias(13), dias(14), dias(20), dias(21), dias(29)];
    const ids = (min: number, antes?: number) =>
      clientsToRemind(todos, [], hoy, min, antes).map((c) => c.id);
    expect(ids(14, 21)).toEqual(["c14", "c20"]);
    expect(ids(21, 30)).toEqual(["c21", "c29"]);
    expect(ids(30)).toEqual([]);
    expect(
      clientsToRemind([{ ...client, last_visit: "2026-09-23" }], [], hoy, 30, undefined),
    ).toHaveLength(1);
  });
  it("permite elegir cuántos días sin visita cuentan para recordar", () => {
    const reciente = { ...client, last_visit: "2026-10-05" };
    expect(clientsToRemind([reciente], [], "2026-10-23")).toEqual([]);
    expect(clientsToRemind([reciente], [], "2026-10-23", 14)).toEqual([
      reciente,
    ]);
    expect(clientsToRemind([reciente], [], "2026-10-23", 21)).toEqual([]);
    expect(
      clientsToRemind([{ ...client, last_visit: "2026-10-09" }], [], "2026-10-23", 14),
    ).toHaveLength(1);
  });
  it("cuenta los días desde la última visita", () => {
    expect(daysSince("2026-10-09", "2026-10-23")).toBe(14);
    expect(daysSince("2026-10-23", "2026-10-23")).toBe(0);
  });
  it("arma el mensaje de nuevo baño con el nombre del dueño y de la mascota", () => {
    const link = whatsapp(client.phone, rebookTemplate(client), client.owner_name);
    expect(link).toContain("https://wa.me/528112345678?text=");
    const text = decodeURIComponent(link!.split("text=")[1]);
    expect(text).toContain("Hola Samuel");
    expect(text).toContain("baño de Luna");
    expect(text).not.toContain("{{");
  });
});

describe("dinero y WhatsApp", () => {
  it("limita el balance al mes y conserva ingresos y gastos por separado", () => {
    expect(
      totals(
        [
          tx,
          { ...tx, id: "t2", type: "OUT", amount: 50 },
          { ...tx, id: "t3", date: "2026-09-01", amount: 999 },
        ],
        "2026-10",
      ),
    ).toEqual({ income: 250, expense: 50 });
  });
  it("exporta CSV sin ejecutar fórmulas ni romper campos con comillas o saltos de línea", () => {
    const csv = transactionsCsv([
      { ...tx, concept: "=1+1", detail: 'Luna, "baño"\nlisto' },
    ]);
    expect(csv).toContain('"\'=1+1"');
    expect(csv).toContain('"Luna, ""baño""\nlisto"');
    expect(csv.startsWith("\ufeff")).toBe(true);
  });
  it("normaliza México y teléfonos internacionales e interpola los mensajes", () => {
    const link = whatsapp(
      "(81) 1234-5678",
      "Hola {{nombre}}: {{fecha}} {{hora}}",
      "María & José",
      "23/10",
      "09:00",
    );
    expect(link).toBe(
      `https://wa.me/528112345678?text=${encodeURIComponent("Hola María & José: 23/10 09:00")}`,
    );
    expect(whatsapp("+1 415 555 1234", "Hola", "")).toContain(
      "https://wa.me/14155551234",
    );
    expect(whatsapp("", "", "")).toBeNull();
  });
});

describe("metas", () => {
  it("calcula porcentaje acotado entre 0 y 100", () => {
    expect(goalPercent(0, 1000)).toBe(0);
    expect(goalPercent(250, 1000)).toBe(25);
    expect(goalPercent(999, 1000)).toBe(99);
    expect(goalPercent(1500, 1000)).toBe(100);
    expect(goalPercent(100, 0)).toBe(0);
    expect(goalPercent(-5, 100)).toBe(0);
  });
  it("calcula lo que falta sin bajar de cero ni arrastrar decimales", () => {
    expect(goalRemaining(250, 1000)).toBe(750);
    expect(goalRemaining(0.1 + 0.2, 1)).toBe(0.7);
    expect(goalRemaining(1200, 1000)).toBe(0);
  });
  it("valida metas y abonos", () => {
    expect(validateGoal({ name: " ", target: 10, current: 0 })).toMatch(
      /nombre/,
    );
    expect(validateGoal({ name: "Equipo", target: 0, current: 0 })).toMatch(
      /mayor a cero/,
    );
    expect(validateGoal({ name: "Equipo", target: 10, current: -1 })).toMatch(
      /negativo/,
    );
    expect(validateGoal({ name: "Equipo", target: NaN, current: 0 })).not.toBe(
      null,
    );
    expect(validateGoal({ name: "Equipo", target: 10, current: 0 })).toBeNull();
    expect(validateContribution(0)).not.toBeNull();
    expect(validateContribution(NaN)).not.toBeNull();
    expect(validateContribution(50)).toBeNull();
  });
});

describe("conteo de monedas", () => {
  it("suma monedas y pesos sin errores de punto flotante", () => {
    expect(coinTotals(coinQuantities([]))).toEqual({ count: 0, sum: 0 });
    expect(coinTotals({ 0.5: 3, 1: 2, 2: 1, 5: 4, 10: 5, 20: 1 })).toEqual({
      count: 16,
      sum: 95.5,
    });
    expect(coinTotals({ 0.5: 1, 1: 0, 2: 0, 5: 0, 10: 0, 20: 0 }).sum).toBe(
      0.5,
    );
    expect(coinTotals({ 0.5: 3 }).sum).toBe(1.5);
  });
  it("una denominación sin fila cuenta 0 e ignora denominaciones inválidas", () => {
    const row = (denomination: number, quantity: number) => ({
      id: String(denomination),
      user_id: "u1",
      denomination,
      quantity,
      updated_at: "",
    });
    const q = coinQuantities([row(5, 7), row(3, 9)]);
    expect(q[5]).toBe(7);
    expect(q[10]).toBe(0);
    expect(3 in q).toBe(false);
  });
  it("valida cantidades enteras no negativas", () => {
    expect(parseCoinQuantity("")).toBe(0);
    expect(parseCoinQuantity("12")).toBe(12);
    expect(parseCoinQuantity(0)).toBe(0);
    expect(parseCoinQuantity("-1")).toBeNull();
    expect(parseCoinQuantity("1.5")).toBeNull();
    expect(parseCoinQuantity("abc")).toBeNull();
    expect(parseCoinQuantity(2_000_000)).toBeNull();
  });
});

describe("aportes a metas y cuenta principal", () => {
  const tx = (type: "IN" | "OUT", amount: number, date: string): Transaction => ({
    id: `${type}${amount}${date}`,
    user_id: "u",
    type,
    amount,
    concept: "x",
    detail: "",
    date,
    updated_at: "",
    payment_method: null,
  });
  it("calcula el saldo del mes: ingresos menos gastos", () => {
    const rows = [
      tx("IN", 500.1, "2026-11-02T10:00"),
      tx("OUT", 120.2, "2026-11-03T10:00"),
      tx("IN", 999, "2026-10-30T10:00"),
    ];
    expect(accountBalance(rows, "2026-11")).toBe(379.9);
    expect(accountBalance([], "2026-11")).toBe(0);
  });
  it("el aporte es un gasto etiquetado que resta del saldo", () => {
    const expense = goalContributionTransaction({
      id: "t1",
      uid: "u",
      goalName: "  Insumos ",
      amount: 150.005,
      method: "TRANSFER",
      now: new Date(2026, 10, 1, 9, 5),
    });
    expect(expense).toMatchObject({
      id: "t1",
      user_id: "u",
      type: "OUT",
      concept: "Aporte a meta: Insumos",
      date: "2026-11-01T09:05",
      payment_method: "TRANSFER",
    });
    expect(expense.amount).toBe(150.01);
    expect(expense.detail).toContain("cuenta principal");
    const before = [tx("IN", 1000, "2026-11-01T08:00")];
    expect(accountBalance([...before, expense], "2026-11")).toBe(849.99);
  });
});

describe("cierre de caja y saldo arrastrado", () => {
  const tx = (
    type: "IN" | "OUT",
    amount: number,
    date: string,
    concept = "x",
  ): Transaction => ({
    id: `${type}${amount}${date}${concept}`,
    user_id: "u",
    type,
    amount,
    concept,
    detail: "",
    date,
    updated_at: "",
    payment_method: null,
  });
  const rows = [
    tx("IN", 1000, "2026-10-05T10:00"),
    tx("OUT", 300, "2026-10-20T10:00"),
    tx("IN", 500, "2026-11-02T10:00"),
    tx("OUT", 100, "2026-11-03T10:00", "Aporte a meta: Insumos"),
    tx("OUT", 50, "2026-11-04T10:00"),
  ];
  it("el saldo de octubre se arrastra a noviembre", () => {
    expect(openingBalance(rows, "2026-10")).toBe(0);
    expect(openingBalance(rows, "2026-11")).toBe(700);
    expect(accountBalance(rows, "2026-11")).toBe(350);
    expect(cashBalance(rows, "2026-11")).toBe(1050);
    expect(cashBalance([], "2026-11")).toBe(0);
  });
  it("cierra el mes con saldo inicial, ingresos, gastos y aportes a metas", () => {
    expect(monthClosing(rows, "2026-10")).toEqual({
      month: "2026-10",
      opening: 0,
      income: 1000,
      expense: 300,
      goals: 0,
      closing: 700,
    });
    expect(monthClosing(rows, "2026-11")).toEqual({
      month: "2026-11",
      opening: 700,
      income: 500,
      expense: 150,
      goals: 100,
      closing: 1050,
    });
  });
  it("lista los meses con movimientos del más reciente al más antiguo", () => {
    expect(monthClosings(rows, "2026-11").map((c) => c.month)).toEqual([
      "2026-11",
      "2026-10",
    ]);
    expect(monthClosings(rows, "2026-10").map((c) => c.month)).toEqual([
      "2026-10",
    ]);
    expect(monthClosings([], "2026-11")).toEqual([]);
  });
});

describe("método de pago", () => {
  const tx = (
    amount: number,
    payment_method: Transaction["payment_method"],
  ): Transaction => ({
    id: `${amount}-${payment_method ?? "null"}`,
    user_id: "u",
    type: "IN",
    amount,
    concept: "Baño",
    detail: "",
    date: "2026-11-02T10:00",
    updated_at: "",
    payment_method,
  });
  it("desglosa ingresos por método sin cambiar el total", () => {
    const rows = [tx(500, "CASH"), tx(300, "TRANSFER"), tx(200, null)];
    expect(incomeByPaymentMethod(rows, "2026-11")).toEqual({
      cash: 500,
      transfer: 300,
      unknown: 200,
      total: 1000,
    });
    expect(incomeByPaymentMethod(rows, "2026-10")).toEqual({
      cash: 0,
      transfer: 0,
      unknown: 0,
      total: 0,
    });
    // Los gastos OUT no entran en el desglose de ingresos.
    expect(
      incomeByPaymentMethod(
        [{ ...tx(400, "CASH"), type: "OUT" as const }],
        "2026-11",
      ),
    ).toEqual({ cash: 0, transfer: 0, unknown: 0, total: 0 });
  });
  it("etiqueta efectivo, transferencia y sin método", () => {
    expect(paymentMethodLabel("CASH")).toBe("Efectivo");
    expect(paymentMethodLabel("TRANSFER")).toBe("Transferencia");
    expect(paymentMethodLabel(null)).toBe("Sin método");
  });
  it("exporta el método en el CSV y marca sin método a las filas viejas", () => {
    const csv = transactionsCsv([tx(500, "CASH"), tx(200, null)]);
    expect(csv).toContain("Método");
    expect(csv).toContain("Efectivo");
    expect(csv).toContain("Sin método");
  });
});

describe("balanceByPaymentMethod", () => {
  const tx = (
    type: "IN" | "OUT",
    amount: number,
    payment_method: "CASH" | "TRANSFER" | null,
    date = "2026-11-10T10:00",
  ) => ({
    id: `${type}${amount}${date}`,
    user_id: "u",
    type,
    amount,
    concept: "x",
    detail: "",
    date,
    updated_at: "",
    payment_method,
  });
  it("separa efectivo, transferencia y sin método, restando gastos", () => {
    expect(
      balanceByPaymentMethod(
        [
          tx("IN", 500, "CASH"),
          tx("OUT", 120, "CASH"),
          tx("IN", 300, "TRANSFER"),
          tx("IN", 200, null),
          tx("OUT", 50, null),
          tx("IN", 999, "CASH", "2026-12-01T10:00"),
        ],
        "2026-11",
      ),
    ).toEqual({ cash: 380, transfer: 300, unknown: 150 });
  });
});

describe("chatLink", () => {
  it("abre el chat sin mensaje con lada de México", () => {
    expect(chatLink("81 1943 1315")).toBe("https://wa.me/528119431315");
    expect(chatLink("123")).toBeNull();
  });
  it("en Android va a WhatsApp Business con wa.me de respaldo", () => {
    const link = chatLink("8119431315", "Mozilla/5.0 (Linux; Android 10; K)")!;
    expect(link).toContain("package=com.whatsapp.w4b");
    expect(link).toContain("phone=528119431315");
    expect(link).toContain(`S.browser_fallback_url=${encodeURIComponent("https://wa.me/528119431315")}`);
  });
});

describe("cobro al completar una cita", () => {
  const now = new Date(2026, 11, 12, 13, 45);
  const appt = (date: string) => ({
    ...appointment,
    date,
    time: "15:30",
    end_time: "17:00",
  });
  it("una cita de hoy se cobra con la hora actual", () => {
    expect(incomeDateTime(appt("2026-12-12"), now)).toBe("2026-12-12T13:45");
  });
  it("una cita de otro día se cobra en su fecha, aunque se marque después", () => {
    expect(incomeDateTime(appt("2026-12-11"), now)).toBe("2026-12-11T17:00");
  });
  it("si se completa antes de tiempo, cuenta hoy", () => {
    expect(incomeDateTime(appt("2026-12-15"), now)).toBe("2026-12-12T13:45");
  });
  it("reintentar el cobro de la misma cita no crea otro ingreso", () => {
    const charge = { amount: 250, method: "CASH" as const };
    const first = appointmentIncome(appointment, charge, client, now);
    const retry = appointmentIncome(appointment, charge, client);
    expect(retry.id).toBe(first.id);
    expect(first).toMatchObject({
      type: "IN",
      amount: 250,
      payment_method: "CASH",
      detail: "Luna · Samuel",
    });
  });
});
