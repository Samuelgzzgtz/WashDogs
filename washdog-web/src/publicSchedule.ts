import type { Appointment } from "./data/types";
import { slotLabel, type Slot } from "./schedule.js";

/**
 * Dirección del sitio de horarios para clientes. Es un proyecto aparte
 * (carpeta washdog-horario/) para que los clientes nunca lleguen a la app.
 */
export const PUBLIC_SCHEDULE_URL = "https://horarios-washdog.vercel.app/agenda";

/** Estilos de la página: cada id es un archivo en washdog-horario/public/estilos. */
export const PAGE_STYLES = [
  { id: "clasico", name: "Clásico" },
  { id: "cerro", name: "Amanecer en el Cerro" },
  { id: "espuma", name: "Baño calientito" },
  { id: "rosca", name: "Rosca de Reyes" },
  { id: "linea", name: "Una sola línea" },
] as const;
export const DEFAULT_STYLE = "clasico";

/** Supabase dice así que la tabla no existe (la migración todavía no se aplica). */
export const isMissingTable = (error: { code?: string } | null) =>
  error?.code === "PGRST205" || error?.code === "42P01";

/** Marca de las solicitudes que llegan desde la página pública (bot_alerts.customer_name). */
export const PAGE_SOURCE = "Página de horarios";

/** Horario ocupado: sin nombres ni datos del cliente. */
export type BusySlot = { date: string; time: string; end: string };

/** Convierte los ocupados en citas anónimas para reutilizar el cálculo del calendario. */
export function busyAsAppointments(busy: BusySlot[]): Appointment[] {
  return busy.map((b, i) => ({
    id: `busy-${i}`,
    user_id: "",
    client_id: "",
    client_name: "",
    pet_name: "",
    service: "",
    time: b.time,
    end_time: b.end,
    date: b.date,
    status: "SCHEDULED",
    notes: "",
    repeat_every_days: null,
    series_id: null,
    updated_at: "",
  }));
}

export const longDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

/**
 * Mensaje que el cliente manda por WhatsApp al pedir un horario. Las etiquetas
 * son las que la app sabe leer al registrar un cliente pegando el mensaje.
 * El sitio de horarios recibe esta plantilla con {fecha} y {hora}.
 */
export const REQUEST_TEMPLATE = [
  "Hola WashDog 🐶 Quiero el horario del {fecha} a las {hora}.",
  "",
  "Nombre: ",
  "Teléfono: ",
  "Mascota: ",
  "Raza: ",
  "Dirección: ",
  "¿Es nervioso?: ",
].join("\n");

export function requestMessage(date: string, slot: Slot): string {
  return REQUEST_TEMPLATE.replace("{fecha}", longDate(date)).replace(
    "{hora}",
    slotLabel(slot.time),
  );
}
