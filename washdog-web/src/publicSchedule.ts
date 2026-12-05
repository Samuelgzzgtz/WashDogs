import type { Appointment } from "./data/types";
import { slotLabel, type Slot } from "./schedule.js";

/** Marca de las solicitudes que llegan desde la página pública (bot_alerts.customer_name). */
export const PAGE_SOURCE = "Página de horarios";

/** Avisa al negocio que alguien pidió el horario. No bloquea ni falla si no hay red. */
export function notifyRequest(date: string, time: string) {
  try {
    void fetch("/api/horario", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, time }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Sin red: el cliente igual manda su WhatsApp.
  }
}

/** Horario ocupado tal como lo manda /api/horario: sin nombres ni datos del cliente. */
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
  new Date(`${date}T12:00:00`).toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/**
 * Mensaje que el cliente manda por WhatsApp al pedir un horario. Las etiquetas
 * son las que la app sabe leer al registrar un cliente pegando el mensaje.
 */
export function requestMessage(date: string, slot: Slot): string {
  return [
    `Hola WashDogs 🐶 Quiero el horario del ${longDate(date)} a las ${slotLabel(slot.time)}.`,
    "",
    "Nombre: ",
    "Teléfono: ",
    "Mascota: ",
    "Raza: ",
    "Dirección: ",
    "¿Es nervioso?: ",
  ].join("\n");
}

/** Enlace de WhatsApp al número del negocio (sin número, WhatsApp deja elegir el chat). */
export function requestLink(phone: string | null, date: string, slot: Slot): string {
  const text = encodeURIComponent(requestMessage(date, slot));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
