import type { Weekly } from "../schedule";

export type Client = {
  id: string;
  user_id: string;
  owner_name: string;
  pet_name: string;
  breed: string;
  last_visit: string;
  needs_reschedule: boolean;
  pet_type: "DOG" | "CAT";
  phone: string;
  address: string;
  nervous: boolean;
  /** Talla del perro. Vacío = sin capturar. */
  size: "" | "PEQUENO" | "MEDIANO" | "GRANDE" | "JUMBO";
  /** Tipo de pelo (sobre todo para gatos). Vacío = sin capturar. */
  coat: "" | "CORTO" | "LARGO";
  updated_at: string;
};
export type Appointment = {
  id: string;
  user_id: string;
  client_id: string;
  client_name: string;
  pet_name: string;
  service: string;
  time: string;
  end_time: string;
  date: string;
  status: "DONE" | "NEXT" | "REMINDER" | "SCHEDULED";
  notes: string;
  repeat_every_days: number | null;
  series_id: string | null;
  updated_at: string;
};
export type PaymentMethod = "CASH" | "TRANSFER";
export type Transaction = {
  id: string;
  user_id: string;
  type: "IN" | "OUT";
  amount: number;
  concept: string;
  detail: string;
  date: string;
  updated_at: string;
  // Método de pago al ingresar dinero: 'CASH' (Efectivo) o 'TRANSFER'
  // (Transferencia; la tarjeta se cuenta como transferencia).
  // NULL en filas viejas y en gastos OUT: se muestra como "Sin método".
  payment_method: PaymentMethod | null;
};
export type Goal = {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  deadline: string | null;
  updated_at: string;
};
export type CoinCount = {
  id: string;
  user_id: string;
  denomination: number;
  quantity: number;
  updated_at: string;
};
export type Settings = {
  user_id: string;
  tpl_welcome: string;
  tpl_confirm: string;
  tpl_reschedule: string;
  updated_at: string;
};
export type Tombstone = {
  user_id: string;
  entity: string;
  entity_id: string;
  deleted_at: string;
};
export type AppointmentSeries = {
  id: string;
  user_id: string;
  template: Appointment;
  stopped_at: string;
};
/** Horario pedido desde la página de clientes (tabla `bot_alerts`; el nombre es histórico). */
export type ScheduleRequest = {
  id: string;
  user_id: string;
  kind: "BOOKING";
  phone: string;
  customer_name: string;
  summary: string;
  requested_date: string;
  requested_time: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED";
  created_at: string;
  updated_at: string;
};
export type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  created_at: string;
};
export type ClosedDay = {
  user_id: string;
  date: string;
  note: string;
  created_at: string;
};
/** Cómo se ve y qué horas ofrece el calendario. Un renglón por negocio. */
export type ScheduleSettings = {
  user_id: string;
  style: string;
  /** Null: los horarios de siempre. */
  weekly: Weekly | null;
  updated_at: string;
};
type Table<Row> = {
  Row: Row;
  Insert: Row;
  Update: Partial<Row>;
  Relationships: [];
};
export type Database = {
  public: {
    Tables: {
      clients: Table<Client>;
      appointments: Table<Appointment>;
      transactions: Table<Transaction>;
      goals: Table<Goal>;
      coin_counts: Table<CoinCount>;
      user_settings: Table<Settings>;
      tombstones: Table<Tombstone>;
      appointment_series: Table<AppointmentSeries>;
      bot_alerts: Table<ScheduleRequest>;
      push_subscriptions: Table<PushSubscriptionRow>;
      closed_days: Table<ClosedDay>;
      schedule_settings: Table<ScheduleSettings>;
    };
    Views: { [_ in never]: never };
    Functions: {
      washdog_stop_series: {
        Args: { p_series_id: string; p_today: string };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
export type Snapshot = {
  clients: Client[];
  appointments: Appointment[];
  transactions: Transaction[];
  goals: Goal[];
  coinCounts: CoinCount[];
  settings: Settings;
  /** Fechas ("AAAA-MM-DD") en que no se trabaja. */
  closedDays: string[];
  /** Horarios que se ofrecen cada día de la semana. */
  weekly: Weekly;
  /** Lo guardado en la base; null si falta aplicar la migración y no se puede editar. */
  scheduleSettings: ScheduleSettings | null;
};
export const defaultScheduleSettings = (user_id: string): ScheduleSettings => ({
  user_id,
  style: "clasico",
  weekly: null,
  updated_at: "",
});
export const defaultSettings = (user_id: string): Settings => ({
  user_id,
  updated_at: "",
  tpl_welcome:
    "Hola {{nombre}}, bienvenido/a. Estamos felices de tenerte con nosotros. 😊",
  tpl_confirm:
    "Hola {{nombre}}, confirmamos tu cita para el {{fecha}} a las {{hora}}. ¡Te esperamos!",
  tpl_reschedule:
    "Hola {{nombre}}, queremos coordinar una nueva fecha para tu cita. ¿Cuándo te queda bien?",
});
