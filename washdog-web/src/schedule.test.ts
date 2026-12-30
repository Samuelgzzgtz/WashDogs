import { describe, expect, it } from "vitest";
import {
  appointmentForSlot,
  groupSlots,
  mondayOf,
  monthSchedule,
  monthStart,
  nextSlot,
  parseWeekly,
  shiftMonth,
  slotShort,
  slotLabel,
  slotsForDate,
  slotsProblem,
  weekSchedule,
  weeklySlots,
} from "./schedule";
import type { Appointment, Client } from "./data/types";

const appointment = (over: Partial<Appointment>): Appointment => ({
  id: "a1",
  user_id: "u1",
  client_id: "c1",
  client_name: "Ana",
  pet_name: "Lola",
  service: "Baño",
  time: "15:30",
  end_time: "17:00",
  date: "2026-11-02",
  status: "SCHEDULED",
  notes: "",
  repeat_every_days: null,
  series_id: null,
  updated_at: "",
  ...over,
});

describe("horario semanal", () => {
  it("reproduce los horarios del calendario de Washdog", () => {
    const times = (day: number) => weeklySlots[day].map((s) => s.time);
    expect(times(1)).toEqual(["15:30", "17:00", "18:30"]);
    expect(times(2)).toEqual(["15:30", "17:00", "18:30"]);
    expect(times(3)).toEqual(["15:30", "17:00", "19:00"]);
    expect(times(4)).toEqual(["15:30", "17:00"]);
    expect(times(5)).toEqual(["15:30", "17:00", "18:30"]);
    expect(times(6)).toEqual(["10:00", "12:00", "14:00", "16:00"]);
    expect(times(0)).toEqual([]);
  });
  it("cada horario dura lo que separa a los de su día, sin empalmarse", () => {
    for (const slots of Object.values(weeklySlots))
      slots.forEach((s, i) => {
        expect(s.end > s.time).toBe(true);
        if (slots[i + 1]) expect(s.end <= slots[i + 1].time).toBe(true);
      });
    expect(weeklySlots[1][0]).toEqual({ time: "15:30", end: "17:00" });
    expect(weeklySlots[6][0]).toEqual({ time: "10:00", end: "12:00" });
  });
  it("da los horarios de una fecha según su día de la semana", () => {
    expect(slotsForDate("2026-11-03", weeklySlots).map((s) => s.time)).toEqual([
      "15:30",
      "17:00",
      "18:30",
    ]); // martes
    expect(slotsForDate("2026-11-08", weeklySlots)).toEqual([]); // domingo
    expect(slotsForDate("2026-11-07", weeklySlots)).toHaveLength(4); // sábado
  });
});

describe("mondayOf", () => {
  it("regresa el lunes de cualquier día de esa semana, incluido el domingo", () => {
    expect(mondayOf("2026-11-02")).toBe("2026-11-02");
    expect(mondayOf("2026-11-04")).toBe("2026-11-02");
    expect(mondayOf("2026-11-08")).toBe("2026-11-02");
    expect(mondayOf("2026-11-09")).toBe("2026-11-09");
    expect(mondayOf("2026-12-01")).toBe("2026-11-30");
  });
});

describe("slotLabel", () => {
  it("usa formato de 12 horas con am y pm", () => {
    expect(slotLabel("15:30")).toBe("3:30pm");
    expect(slotLabel("10:00")).toBe("10:00am");
    expect(slotLabel("12:00")).toBe("12:00pm");
    expect(slotLabel("19:00")).toBe("7:00pm");
    expect(slotLabel("00:30")).toBe("12:30am");
  });
});

describe("weekSchedule", () => {
  const early = new Date("2026-11-01T08:00:00");
  it("arma lunes a domingo con sus horarios, todos libres si no hay citas", () => {
    const week = weekSchedule("2026-11-02", [], early);
    expect(week.map((d) => d.date)).toEqual([
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
      "2026-11-08",
    ]);
    expect(week.map((d) => d.cells.length)).toEqual([3, 3, 3, 2, 3, 4, 0]);
    expect(week.flatMap((d) => d.cells).every((c) => !c.appointment)).toBe(
      true,
    );
  });
  it("marca ocupado el horario de una cita y deja libres los demás", () => {
    const a = appointment({});
    const monday = weekSchedule("2026-11-02", [a], early)[0];
    expect(monday.cells[0].appointment).toBe(a);
    expect(monday.cells[1].appointment).toBeUndefined();
    expect(monday.extras).toEqual([]);
  });
  it("una cita de una hora ocupa el horario en el que empieza", () => {
    const a = appointment({ time: "17:00", end_time: "18:00" });
    const monday = weekSchedule("2026-11-02", [a], early)[0];
    expect(monday.cells.map((c) => !!c.appointment)).toEqual([
      false,
      true,
      false,
    ]);
  });
  it("una cita sin hora de salida se toma de una hora", () => {
    const a = appointment({ time: "18:30", end_time: "" });
    const monday = weekSchedule("2026-11-02", [a], early)[0];
    expect(monday.cells[2].appointment).toBe(a);
  });
  it("las citas fuera de los horarios van aparte y no ocupan ninguno", () => {
    const a = appointment({ time: "09:00", end_time: "10:00" });
    const monday = weekSchedule("2026-11-02", [a], early)[0];
    expect(monday.cells.every((c) => !c.appointment)).toBe(true);
    expect(monday.extras).toEqual([a]);
  });
  it("las citas de un domingo (sin horarios) quedan como extras", () => {
    const a = appointment({ date: "2026-11-08", time: "11:00", end_time: "12:00" });
    const sunday = weekSchedule("2026-11-02", [a], early)[6];
    expect(sunday.cells).toEqual([]);
    expect(sunday.extras).toEqual([a]);
  });
  it("ignora citas de otras semanas", () => {
    const a = appointment({ date: "2026-11-09" });
    const week = weekSchedule("2026-11-02", [a], early);
    expect(week.flatMap((d) => d.cells).some((c) => c.appointment)).toBe(false);
    expect(week.flatMap((d) => d.extras)).toEqual([]);
  });
  it("marca como pasados los horarios que ya empezaron", () => {
    const now = new Date("2026-11-02T17:30:00"); // lunes, ya pasaron 3:30pm y 5:00pm
    const monday = weekSchedule("2026-11-02", [], now)[0];
    expect(monday.cells.map((c) => c.past)).toEqual([true, true, false]);
    const tuesday = weekSchedule("2026-11-02", [], now)[1];
    expect(tuesday.cells.every((c) => !c.past)).toBe(true);
  });
});

describe("appointmentForSlot", () => {
  const client: Client = {
    id: "c1",
    user_id: "u1",
    owner_name: "Ana Torres",
    pet_name: "Lola",
    breed: "",
    last_visit: "",
    needs_reschedule: false,
    pet_type: "DOG",
    phone: "8112345678",
    address: "Av. Juárez 123",
    nervous: true,
    size: "",
    coat: "",
    updated_at: "",
  };
  const picked = {
    date: "2026-11-03",
    slot: { time: "17:00", end: "18:30" },
  };
  it("crea la cita en la fecha y horario elegidos, ligada al cliente", () => {
    expect(
      appointmentForSlot(client, picked, "u1", "a1", new Date("2026-11-03T12:00:00Z")),
    ).toEqual({
      id: "a1",
      user_id: "u1",
      client_id: "c1",
      client_name: "Ana Torres",
      pet_name: "Lola",
      service: "Baño",
      time: "17:00",
      end_time: "18:30",
      date: "2026-11-03",
      status: "SCHEDULED",
      notes: "Dirección: Av. Juárez 123 · Es nervioso",
      repeat_every_days: null,
      series_id: null,
      updated_at: "2026-11-03T12:00:00.000Z",
    });
  });
  it("deja las notas vacías si no hay dirección ni nervioso", () => {
    expect(
      appointmentForSlot({ ...client, address: "", nervous: false }, picked, "u1", "a1")
        .notes,
    ).toBe("");
  });
});

describe("horario por mes", () => {
  it("cubre el mes en semanas completas de lunes a domingo", () => {
    const weeks = monthSchedule("2026-12-17", [], new Date("2026-12-01T00:00:00"));
    expect(weeks[0][0].date).toBe("2026-11-30");
    expect(weeks.at(-1)!.at(-1)!.date).toBe("2027-01-03");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter((d) => d.inMonth)).toHaveLength(31);
    expect(weeks[0][0].inMonth).toBe(false);
    expect(weeks[0][1].inMonth).toBe(true);
  });

  it("marca ocupados los horarios con cita", () => {
    const weeks = monthSchedule(
      "2026-12-01",
      [appointment({ date: "2026-12-07", time: "17:00", end_time: "18:30" })],
      new Date("2026-12-01T00:00:00"),
    );
    const day = weeks.flat().find((d) => d.date === "2026-12-07")!;
    expect(day.cells.map((c) => Boolean(c.appointment))).toEqual([false, true, false]);
  });

  it("empieza en lunes aunque el mes empiece en lunes", () => {
    const weeks = monthSchedule("2027-02-10", []);
    expect(weeks[0][0].date).toBe("2027-02-01");
    expect(weeks).toHaveLength(4);
  });

  it("cambia de mes y de año", () => {
    expect(shiftMonth("2026-12-17", 1)).toBe("2027-01-01");
    expect(shiftMonth("2027-01-05", -1)).toBe("2026-12-01");
    expect(monthStart("2026-12-17")).toBe("2026-12-01");
  });

  it("acorta las horas para que quepan", () => {
    expect(slotShort("15:30")).toBe("3:30");
    expect(slotShort("10:00")).toBe("10");
    expect(slotShort("12:00")).toBe("12");
  });
});

describe("días cerrados", () => {
  it("un día cerrado no tiene horarios y lo marca", () => {
    const weeks = monthSchedule("2026-12-01", [], new Date("2026-12-01T00:00:00"), ["2026-12-24", "2026-12-25"]);
    const days = weeks.flat();
    const christmasEve = days.find((d) => d.date === "2026-12-24")!;
    expect(christmasEve.closed).toBe(true);
    expect(christmasEve.cells).toEqual([]);
    expect(days.find((d) => d.date === "2026-12-23")!.closed).toBe(false);
    expect(days.find((d) => d.date === "2026-12-23")!.cells.length).toBeGreaterThan(0);
  });

  it("si hay una cita en un día cerrado, se sigue viendo", () => {
    const week = weekSchedule("2026-12-21", [appointment({ date: "2026-12-24", time: "15:30" })], new Date("2026-12-01T00:00:00"), ["2026-12-24"]);
    expect(week[3].extras.map((a) => a.date)).toEqual(["2026-12-24"]);
  });
});

describe("groupSlots", () => {
  // 2026-12-14 es lunes (3:30, 5:00, 6:30); 2026-12-16 es miércoles (3:30, 5:00, 7:00).
  it("junta horarios seguidos en una sola cita", () => {
    expect(groupSlots("2026-12-14", ["18:30", "15:30", "17:00"], weeklySlots)).toEqual([
      { time: "15:30", end: "20:00" },
    ]);
  });
  it("deja aparte los que no van seguidos", () => {
    expect(groupSlots("2026-12-14", ["15:30", "18:30"], weeklySlots)).toEqual([
      { time: "15:30", end: "17:00" },
      { time: "18:30", end: "20:00" },
    ]);
  });
  it("considera seguidos los contiguos de la tabla aunque haya un hueco de media hora", () => {
    expect(groupSlots("2026-12-16", ["17:00", "19:00"], weeklySlots)).toEqual([
      { time: "17:00", end: "20:30" },
    ]);
  });
  it("ignora horas que no existen ese día", () => {
    expect(groupSlots("2026-12-13", ["15:30"], weeklySlots)).toEqual([]);
    expect(groupSlots("2026-12-14", ["10:00"], weeklySlots)).toEqual([]);
  });
});

describe("horas editables", () => {
  const only = (day: number, ...slots: [string, string][]) => ({
    ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i, [] as unknown[]])),
    [day]: slots.map(([time, end]) => ({ time, end })),
  });
  it("usa las horas guardadas en el calendario", () => {
    const weekly = parseWeekly(only(0, ["11:00", "12:30"]));
    const days = weekSchedule("2026-11-02", [], new Date("2026-11-01T00:00:00"), [], weekly);
    expect(days.map((d) => d.cells.map((c) => c.slot.time))).toEqual([[], [], [], [], [], [], ["11:00"]]);
  });
  it("sin horas guardadas, o si no se entienden, quedan las de siempre", () => {
    for (const raw of [null, undefined, "x", {}, only(1, ["25:00", "26:00"]), only(1, ["10:00", "09:00"])])
      expect(parseWeekly(raw)).toBe(weeklySlots);
  });
  it("explica por qué no se puede guardar", () => {
    const at = (...slots: [string, string][]) => slotsProblem(slots.map(([time, end]) => ({ time, end })));
    expect(at(["10:00", "12:00"], ["12:00", "14:00"])).toBeNull();
    expect(at(["10:00", "12:00"], ["11:30", "14:00"])).toContain("se empalman");
    expect(at(["12:00", "12:00"])).toContain("después de la llegada");
    expect(at(["", "12:00"])).toBe("Falta una hora.");
  });
  it("agrega la siguiente hora pegada a la última", () => {
    expect(nextSlot([{ time: "10:00", end: "12:00" }])).toEqual({ time: "12:00", end: "14:00" });
    expect(nextSlot([])).toEqual({ time: "10:00", end: "11:30" });
  });
});
