import type { Appointment, Client } from "./data/types";
import { addDays, endOf } from "./domain.js";

/** Un horario de atención: hora de llegada y de salida en formato 24 h ("15:30"). */
export type Slot = { time: string; end: string };

function addMinutes(time: string, minutes: number): string {
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
const slot = (time: string, minutes: number): Slot => ({
  time,
  end: addMinutes(time, minutes),
});

const weekday = [
  slot("15:30", 90),
  slot("17:00", 90),
  slot("18:30", 90),
];

/** Horarios por día de la semana según Date.getDay(): 0 domingo … 6 sábado. */
export type Weekly = Record<number, Slot[]>;

/** Horarios de siempre: los que valen hasta que se cambian en la pantalla Horario. */
export const weeklySlots: Weekly = {
  0: [],
  1: weekday,
  2: weekday,
  3: [slot("15:30", 90), slot("17:00", 90), slot("19:00", 90)],
  4: [slot("15:30", 90), slot("17:00", 90)],
  5: weekday,
  6: [
    slot("10:00", 120),
    slot("12:00", 120),
    slot("14:00", 120),
    slot("16:00", 120),
  ],
};

const dayOfWeek = (date: string) => new Date(`${date}T12:00:00`).getDay();

export const slotsForDate = (date: string, weekly: Weekly): Slot[] =>
  weekly[dayOfWeek(date)] ?? [];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Por qué no se puede guardar el horario de un día, o null si está bien. Va en orden de hora. */
export function slotsProblem(slots: readonly Slot[]): string | null {
  for (const [i, s] of slots.entries()) {
    if (!TIME.test(s.time) || !TIME.test(s.end)) return "Falta una hora.";
    if (s.end <= s.time)
      return `La salida de las ${slotLabel(s.time)} debe ser después de la llegada.`;
    const next = slots[i + 1];
    if (next && next.time < s.end)
      return `Las ${slotLabel(s.time)} y las ${slotLabel(next.time)} se empalman.`;
  }
  return null;
}

export const sortSlots = (slots: readonly Slot[]): Slot[] =>
  [...slots].sort((a, b) => a.time.localeCompare(b.time));

/** Horario guardado en la base. Sin guardar, o con algo ilegible, valen los de siempre. */
export function parseWeekly(raw: unknown): Weekly {
  if (!raw || typeof raw !== "object") return weeklySlots;
  const saved = raw as Record<string, unknown>;
  const weekly: Weekly = {};
  for (let day = 0; day < 7; day++) {
    const slots = saved[day];
    if (!Array.isArray(slots)) return weeklySlots;
    weekly[day] = slots.map((s) => ({ time: String(s?.time), end: String(s?.end) }));
    if (slotsProblem(weekly[day])) return weeklySlots;
  }
  return weekly;
}

/** Siguiente horario para agregar: pegado al último y con su misma duración. */
export function nextSlot(slots: readonly Slot[]): Slot {
  const last = slots.at(-1);
  if (!last) return slot("10:00", 90);
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return slot(last.end, minutes(last.end) - minutes(last.time));
}

/**
 * Junta los horarios elegidos de un día en bloques: los que van seguidos en la
 * tabla de ese día quedan en una sola cita (de la llegada del primero a la
 * salida del último); los sueltos, cada uno aparte. Horas que no existen ese día se ignoran.
 */
export function groupSlots(
  date: string,
  times: readonly string[],
  weekly: Weekly,
): Slot[] {
  const day = slotsForDate(date, weekly);
  const blocks: Slot[] = [];
  let last = -2;
  day.forEach((s, i) => {
    if (!times.includes(s.time)) return;
    if (i === last + 1 && blocks.length)
      blocks[blocks.length - 1] = { ...blocks[blocks.length - 1], end: s.end };
    else blocks.push({ ...s });
    last = i;
  });
  return blocks;
}

/** Lunes de la semana que contiene la fecha (las semanas empiezan en lunes). */
export const mondayOf = (date: string): string =>
  addDays(date, -((dayOfWeek(date) + 6) % 7));

/** "15:30" → "3:30pm", "10:00" → "10:00am", "12:00" → "12:00pm". */
export function slotLabel(time: string): string {
  const hour = Number(time.slice(0, 2));
  const suffix = hour >= 12 ? "pm" : "am";
  return `${hour % 12 || 12}:${time.slice(3, 5)}${suffix}`;
}

const overlaps = (a: Appointment, s: Slot): boolean =>
  s.time < endOf(a) && s.end > a.time;

export type SlotCell = {
  date: string;
  slot: Slot;
  /** Cita que ocupa el horario; sin ella el horario está libre. */
  appointment?: Appointment;
  /** El horario ya pasó. */
  past: boolean;
};
export type DaySchedule = {
  date: string;
  /** El negocio no trabaja ese día (vacaciones, festivo): no hay horarios. */
  closed: boolean;
  cells: SlotCell[];
  /** Citas del día que no caen en ningún horario de la tabla. */
  extras: Appointment[];
};

/** Los siete días de la semana (lunes a domingo) con sus horarios libres y ocupados. */
export function weekSchedule(
  weekStart: string,
  appointments: Appointment[],
  now = new Date(),
  closedDays: readonly string[] = [],
  weekly: Weekly = weeklySlots,
): DaySchedule[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const day = appointments
      .filter((a) => a.date === date)
      .sort((a, b) => a.time.localeCompare(b.time));
    const closed = closedDays.includes(date);
    const slots = closed ? [] : slotsForDate(date, weekly);
    return {
      date,
      closed,
      cells: slots.map((s) => ({
        date,
        slot: s,
        appointment: day.find((a) => overlaps(a, s)),
        past: new Date(`${date}T${s.time}:00`).getTime() < now.getTime(),
      })),
      extras: day.filter((a) => !slots.some((s) => overlaps(a, s))),
    };
  });
}

/** Cita para el cliente en el horario elegido; dirección y "nervioso" van en las notas para tenerlos a la mano. */
export function appointmentForSlot(
  client: Client,
  picked: { date: string; slot: Slot },
  uid: string,
  id: string,
  now = new Date(),
): Appointment {
  const notes = [
    client.address && `Dirección: ${client.address}`,
    client.nervous && "Es nervioso",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    id,
    user_id: uid,
    client_id: client.id,
    client_name: client.owner_name,
    pet_name: client.pet_name,
    service: "Baño",
    time: picked.slot.time,
    end_time: picked.slot.end,
    date: picked.date,
    status: "SCHEDULED",
    notes,
    repeat_every_days: null,
    series_id: null,
    updated_at: now.toISOString(),
  };
}

/** "15:30" → "3:30", "10:00" → "10". Versión corta para la vista por mes. */
export function slotShort(time: string): string {
  const hour = Number(time.slice(0, 2)) % 12 || 12;
  const minutes = time.slice(3, 5);
  return minutes === "00" ? String(hour) : `${hour}:${minutes}`;
}

export type MonthDay = DaySchedule & {
  /** El día pertenece al mes que se muestra (los demás rellenan la primera y última semana). */
  inMonth: boolean;
};

/** Primer día del mes que contiene la fecha ("2026-12-17" → "2026-12-01"). */
export const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;

/** Mismo día 1 del mes anterior o siguiente. */
export function shiftMonth(date: string, months: number): string {
  const [y, m] = date.slice(0, 7).split("-").map(Number);
  const d = new Date(y, m - 1 + months, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/**
 * Semanas completas (lunes a domingo) que cubren el mes de la fecha, con los
 * horarios libres y ocupados de cada día. Es el calendario que se manda a los clientes.
 */
export function monthSchedule(
  date: string,
  appointments: Appointment[],
  now = new Date(),
  closedDays: readonly string[] = [],
  weekly: Weekly = weeklySlots,
): MonthDay[][] {
  const first = monthStart(date);
  const month = first.slice(0, 7);
  const weeks: MonthDay[][] = [];
  for (let start = mondayOf(first); start.slice(0, 7) <= month; start = addDays(start, 7)) {
    weeks.push(
      weekSchedule(start, appointments, now, closedDays, weekly).map((day) => ({
        ...day,
        inMonth: day.date.slice(0, 7) === month,
      })),
    );
  }
  return weeks;
}
