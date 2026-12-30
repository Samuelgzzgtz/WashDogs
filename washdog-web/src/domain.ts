import type {
  Appointment,
  AppointmentSeries,
  Client,
  CoinCount,
  PaymentMethod,
  Tombstone,
  Transaction,
} from "./data/types";

export const services = [
  ["Baño Perro Pequeño", 220],
  ["Baño Perro Mediano", 250],
  ["Baño Perro Grande", 320],
  ["Baño Perro Jumbo", 390],
  ["Baño Gato Pelo Corto", 250],
  ["Baño Gato Pelo Largo", 300],
  ["Corte de Uñas", 50],
  ["Limpieza de Oídos", 50],
  ["Detalles con Tijera", 50],
  ["Corte Higiénico", 50],
  ["Estética Canina Básica", 150],
  ["Rapa Completa", 150],
  ["Deslanado Chico/Mediano", 80],
  ["Deslanado Grande", 150],
  ["Deslanado Jumbo", 180],
  ["Cepillado Profundo Chico/Mediano", 80],
  ["Cepillado Profundo Grande", 150],
  ["Cepillado Profundo Jumbo", 200],
  ["Acondicionador", 50],
  ["Domicilio · Mitras Poniente", 50],
  ["Domicilio · Alrededores", 80],
] as const;

export function isoDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + days);
  return isoDate(value);
}
export const money = (amount: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(
    amount,
  );
export const readableDate = (date: string) =>
  new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
export const normalized = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function whatsapp(
  phone: string,
  template: string,
  name: string,
  date = "",
  time = "",
): string | null {
  const digits = whatsappNumber(phone);
  if (!digits) return null;
  const message = template
    .replaceAll("{{nombre}}", name)
    .replaceAll("{{fecha}}", date)
    .replaceAll("{{hora}}", time);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Nombre de las citas apartadas sin cliente (visto bueno rápido desde una solicitud). */
export const HELD_CLIENT = "Por confirmar";
export const isHeld = (a: Pick<Appointment, "client_id" | "client_name">) =>
  !a.client_id && a.client_name === HELD_CLIENT;

/** Número para WhatsApp (52 + 10 dígitos en México) o null si no es válido. */
export function whatsappNumber(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10) digits = `52${digits}`;
  return digits.length < 11 || digits.length > 15 ? null : digits;
}

/**
 * Abre el chat con el cliente sin mensaje escrito. En Android va directo a
 * WhatsApp Business (la app del negocio) y, si no está instalada, el
 * navegador sigue con wa.me, que abre WhatsApp normal o pregunta cuál usar.
 * En iPhone y computadora es wa.me: el sistema elige la app instalada.
 */
export function chatLink(phone: string, userAgent = ""): string | null {
  const digits = whatsappNumber(phone);
  if (!digits) return null;
  const web = `https://wa.me/${digits}`;
  if (!/Android/i.test(userAgent)) return web;
  return `intent://send/?phone=${digits}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(web)};end`;
}

/** Las ligas intent:// de Android se abren en la misma pestaña para no dejar una en blanco. */
export const linkTarget = (href: string) =>
  href.startsWith("intent:") ? undefined : "_blank";

export function appointmentClient(appointment: Appointment, clients: Client[]) {
  return clients.find((client) =>
    appointment.client_id
      ? client.id === appointment.client_id
      : client.owner_name === appointment.client_name &&
        client.pet_name === appointment.pet_name,
  );
}

/** Hora de salida de una cita; las que no la tienen (Android viejo) duran una hora. */
export const endOf = (a: Pick<Appointment, "time" | "end_time">): string =>
  a.end_time ||
  `${String(Number(a.time.slice(0, 2)) + 1).padStart(2, "0")}${a.time.slice(2)}`;

export function findConflict(
  candidate: Appointment,
  existing: Appointment[],
): Appointment | undefined {
  return existing.find(
    (a) =>
      a.id !== candidate.id &&
      a.date === candidate.date &&
      candidate.time < endOf(a) &&
      endOf(candidate) > a.time,
  );
}

/** La cita y sus repeticiones, sin las que caen en un día cerrado. */
export function recurringAppointments(
  base: Appointment,
  closedDays: readonly string[],
  through = addDays(base.date, 90),
): Appointment[] {
  const interval = base.repeat_every_days;
  if (!interval || interval <= 0 || !base.series_id) return [base];
  const result = [base];
  for (
    let date = addDays(base.date, interval);
    date <= through;
    date = addDays(date, interval)
  ) {
    if (closedDays.includes(date)) continue;
    result.push({
      ...base,
      id: `${base.series_id}@${date}`,
      date,
      status: "SCHEDULED",
    });
  }
  return result;
}

export function missingAppointments(
  appointments: Appointment[],
  tombstones: Tombstone[],
  series: AppointmentSeries[],
  closedDays: readonly string[],
  today = isoDate(),
): Appointment[] {
  const existingIds = new Set(appointments.map((a) => a.id));
  const deletedIds = new Set(
    tombstones
      .filter((t) => t.entity === "appointments")
      .map((t) => t.entity_id),
  );
  const result: Appointment[] = [];
  const stoppedIds = new Set(
    tombstones
      .filter((t) => t.entity === "appointment_series")
      .map((t) => t.entity_id),
  );
  for (const { id, template: base, stopped_at } of series) {
    if (stopped_at || stoppedIds.has(id)) continue;
    for (const row of recurringAppointments(base, closedDays, addDays(today, 90))) {
      if (
        row.date < today ||
        existingIds.has(row.id) ||
        deletedIds.has(row.id) ||
        findConflict(row, [...appointments, ...result])
      )
        continue;
      result.push({ ...row, updated_at: new Date().toISOString() });
    }
  }
  return result;
}

export function visibleRows<T extends { id: string; updated_at: string }>(
  rows: T[],
  tombstones: Tombstone[],
  entity: string,
): T[] {
  const deleted = new Map(
    tombstones
      .filter((t) => t.entity === entity)
      .map((t) => [t.entity_id, t.deleted_at]),
  );
  return rows.filter(
    (row) =>
      !deleted.has(row.id) ||
      Date.parse(row.updated_at) > Date.parse(deleted.get(row.id)!),
  );
}

/**
 * Clientes sin cita pendiente cuya última visita fue hace `minDays` o más días.
 * Con `beforeDays` el rango es exclusivo por arriba (por ejemplo 14 a 20 días),
 * para que cada cliente aparezca en un solo grupo.
 */
export function clientsToRemind(
  clients: Client[],
  appointments: Appointment[],
  today = isoDate(),
  minDays = 30,
  beforeDays?: number,
): Client[] {
  return clients.filter(
    (client) =>
      client.last_visit &&
      client.last_visit <= addDays(today, -minDays) &&
      (beforeDays === undefined ||
        client.last_visit > addDays(today, -beforeDays)) &&
      !appointments.some(
        (a) =>
          a.date >= today &&
          a.status !== "DONE" &&
          (a.client_id
            ? a.client_id === client.id
            : a.client_name === client.owner_name &&
              a.pet_name === client.pet_name),
      ),
  );
}

/** Días completos entre una fecha ISO y hoy. */
export function daysSince(date: string, today = isoDate()): number {
  return Math.round(
    (Date.parse(`${today}T12:00:00`) - Date.parse(`${date}T12:00:00`)) /
      86_400_000,
  );
}

/**
 * Mensaje para invitar a otro baño a quien lleva semanas sin venir.
 * Conserva `{{nombre}}` para que `whatsapp()` ponga el nombre del dueño.
 */
export const rebookTemplate = (client: Pick<Client, "pet_name">): string =>
  `Hola {{nombre}}, ¿cómo estás? Ya van unas semanas del último baño de ${client.pet_name}. ¿Te gustaría agendar otro? Dime qué día te acomoda y te confirmo horario 🐾`;

export function totals(transactions: Transaction[], month: string) {
  return transactions
    .filter((tx) => tx.date.startsWith(month))
    .reduce(
      (total, tx) => ({
        income: total.income + (tx.type === "IN" ? tx.amount : 0),
        expense: total.expense + (tx.type === "OUT" ? tx.amount : 0),
      }),
      { income: 0, expense: 0 },
    );
}

/** Fecha y hora del ingreso al completar: el día de la cita, no el día en que se marcó. */
export function incomeDateTime(a: Appointment, now = new Date()): string {
  const today = isoDate(now);
  const clock = now.toTimeString().slice(0, 5);
  if (a.date >= today) return `${today}T${clock}`;
  return `${a.date}T${a.end_time || a.time || "12:00"}`;
}

/**
 * Ingreso de una cita completada. El id sale de la cita: si se reintenta el
 * guardado o se completa desde dos teléfonos, el cobro queda una sola vez.
 */
export function appointmentIncome(
  a: Appointment,
  charge: { amount: number; method: PaymentMethod },
  client?: Client,
  now = new Date(),
): Transaction {
  return {
    id: `income-${a.id}`,
    user_id: a.user_id,
    type: "IN",
    amount: roundMoney(charge.amount),
    concept: a.service || "Baño",
    detail: `${client?.pet_name ?? a.pet_name} · ${client?.owner_name ?? a.client_name}`,
    date: incomeDateTime(a, now),
    payment_method: charge.method,
    updated_at: now.toISOString(),
  };
}

/** Etiqueta en español del método de pago; NULL es "Sin método". */
export const paymentMethodLabel = (
  method: Transaction["payment_method"],
): string =>
  method === "CASH"
    ? "Efectivo"
    : method === "TRANSFER"
      ? "Transferencia"
      : "Sin método";

/** Desglose de ingresos del mes por método de pago. El total no cambia. */
export function incomeByPaymentMethod(
  transactions: Transaction[],
  month: string,
) {
  return transactions
    .filter((tx) => tx.type === "IN" && tx.date.startsWith(month))
    .reduce(
      (total, tx) => ({
        cash: total.cash + (tx.payment_method === "CASH" ? tx.amount : 0),
        transfer:
          total.transfer + (tx.payment_method === "TRANSFER" ? tx.amount : 0),
        unknown:
          total.unknown + (tx.payment_method == null ? tx.amount : 0),
        total: total.total + tx.amount,
      }),
      { cash: 0, transfer: 0, unknown: 0, total: 0 },
    );
}

/**
 * Cuánto hay en efectivo y cuánto en transferencia/tarjeta hasta el cierre de
 * `month`: ingresos menos gastos de cada método. Los movimientos sin método
 * (los anteriores a que existiera el campo) van aparte en `unknown`.
 */
export function balanceByPaymentMethod(
  transactions: Transaction[],
  month: string,
) {
  return transactions
    .filter((tx) => tx.date.slice(0, 7) <= month)
    .reduce(
      (total, tx) => {
        const signed = tx.type === "IN" ? tx.amount : -tx.amount;
        const key =
          tx.payment_method === "CASH"
            ? "cash"
            : tx.payment_method === "TRANSFER"
              ? "transfer"
              : "unknown";
        return { ...total, [key]: total[key] + signed };
      },
      { cash: 0, transfer: 0, unknown: 0 },
    );
}

export function transactionsCsv(transactions: Transaction[]): string {
  const cell = (value: string | number) => {
    const text = String(value);
    // Spreadsheet programs interpret leading formula characters even inside quotes.
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  return (
    "\ufeff" +
    [
      ["Fecha", "Tipo", "Concepto", "Detalle", "Monto", "Método"],
      ...transactions.map((tx) => [
        tx.date,
        tx.type === "IN" ? "Ingreso" : "Gasto",
        tx.concept,
        tx.detail,
        tx.amount,
        paymentMethodLabel(tx.payment_method),
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n")
  );
}

export function goalPercent(current: number, target: number): number {
  if (!(target > 0) || !(current > 0)) return 0;
  return Math.min(100, Math.floor((current / target) * 100));
}
export const goalRemaining = (current: number, target: number): number =>
  Math.max(0, Math.round((target - current) * 100) / 100);
export const roundMoney = (value: number): number =>
  Math.round(value * 100) / 100;
export function validateGoal(input: {
  name: string;
  target: number;
  current: number;
}): string | null {
  if (!input.name.trim()) return "Escribe un nombre para la meta.";
  if (!Number.isFinite(input.target) || input.target <= 0)
    return "El monto de la meta debe ser mayor a cero.";
  if (!Number.isFinite(input.current) || input.current < 0)
    return "Lo que llevas no puede ser negativo.";
  return null;
}
export function validateContribution(amount: number): string | null {
  return Number.isFinite(amount) && amount > 0
    ? null
    : "El abono debe ser mayor a cero.";
}

/** Saldo de la cuenta principal en el mes: ingresos menos gastos. */
export function accountBalance(
  transactions: Transaction[],
  month: string,
): number {
  const { income, expense } = totals(transactions, month);
  return roundMoney(income - expense);
}
export const GOAL_CONTRIBUTION_PREFIX = "Aporte a meta:";
const signedAmount = (tx: Transaction): number =>
  tx.type === "IN" ? tx.amount : -tx.amount;
/** Saldo con que arranca un mes: todo lo ingresado menos lo gastado en meses anteriores. */
export function openingBalance(
  transactions: Transaction[],
  month: string,
): number {
  return roundMoney(
    transactions
      .filter((tx) => tx.date.slice(0, 7) < month)
      .reduce((sum, tx) => sum + signedAmount(tx), 0),
  );
}
/** Caja total al final del mes indicado: saldo anterior más el balance de ese mes. */
export const cashBalance = (transactions: Transaction[], month: string): number =>
  roundMoney(
    openingBalance(transactions, month) + accountBalance(transactions, month),
  );
export type MonthClosing = {
  month: string;
  opening: number;
  income: number;
  expense: number;
  goals: number;
  closing: number;
};
export function monthClosing(
  transactions: Transaction[],
  month: string,
): MonthClosing {
  const { income, expense } = totals(transactions, month);
  const goals = transactions
    .filter(
      (tx) =>
        tx.type === "OUT" &&
        tx.date.startsWith(month) &&
        tx.concept.startsWith(GOAL_CONTRIBUTION_PREFIX),
    )
    .reduce((sum, tx) => sum + tx.amount, 0);
  const opening = openingBalance(transactions, month);
  return {
    month,
    opening,
    income: roundMoney(income),
    expense: roundMoney(expense),
    goals: roundMoney(goals),
    closing: roundMoney(opening + income - expense),
  };
}
/** Cierres de los meses con movimientos hasta `until`, del más reciente al más antiguo. */
export function monthClosings(
  transactions: Transaction[],
  until: string,
): MonthClosing[] {
  return [...new Set(transactions.map((tx) => tx.date.slice(0, 7)))]
    .filter((month) => month <= until)
    .sort((a, b) => b.localeCompare(a))
    .map((month) => monthClosing(transactions, month));
}
/** Gasto que refleja un aporte a una meta, para restarlo de la cuenta principal. */
export function goalContributionTransaction(input: {
  id: string;
  uid: string;
  goalName: string;
  amount: number;
  method: PaymentMethod;
  now?: Date;
}): Transaction {
  const now = input.now ?? new Date();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return {
    id: input.id,
    user_id: input.uid,
    type: "OUT",
    amount: roundMoney(input.amount),
    concept: `${GOAL_CONTRIBUTION_PREFIX} ${input.goalName.trim()}`.slice(0, 160),
    detail: "Aporte a meta · restado de la cuenta principal",
    date: `${isoDate(now)}T${time}`,
    updated_at: now.toISOString(),
    payment_method: input.method,
  };
}

export const COIN_DENOMINATIONS = [0.5, 1, 2, 5, 10, 20] as const;
export const MAX_COIN_QUANTITY = 1_000_000;
export const coinRowId = (uid: string, denomination: number): string =>
  `${uid}:${denomination}`;
/** Devuelve un entero 0..MAX o null si el valor no es válido. Vacío cuenta 0. */
export function parseCoinQuantity(value: string | number): number | null {
  if (typeof value === "string" && value.trim() === "") return 0;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= MAX_COIN_QUANTITY ? n : null;
}
export function coinQuantities(rows: CoinCount[]): Record<number, number> {
  const result: Record<number, number> = {};
  for (const denomination of COIN_DENOMINATIONS) result[denomination] = 0;
  for (const row of rows)
    if (row.denomination in result) result[row.denomination] = row.quantity;
  return result;
}
export function coinTotals(quantities: Record<number, number>) {
  let count = 0;
  let cents = 0;
  for (const denomination of COIN_DENOMINATIONS) {
    const quantity = quantities[denomination] ?? 0;
    count += quantity;
    cents += quantity * Math.round(denomination * 100);
  }
  return { count, sum: cents / 100 };
}
