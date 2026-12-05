import type { Appointment, Client } from "./data/types";
import { appointmentClient, normalized } from "./domain.js";

/** Citas del cliente, de la más reciente a la más vieja. */
function clientAppointments(client: Client, appointments: Appointment[]) {
  return appointments
    .filter((a) => appointmentClient(a, [client])?.id === client.id)
    .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
}

/** Servicio de la cita más reciente del cliente, para prellenar la siguiente. */
export function lastService(
  client: Client,
  appointments: Appointment[],
): string | undefined {
  return clientAppointments(client, appointments)[0]?.service;
}

/** Fecha de la cita más reciente del cliente (o su última visita registrada). */
function lastSeen(client: Client, appointments: Appointment[]): string {
  const last = clientAppointments(client, appointments)[0]?.date ?? "";
  return last > (client.last_visit ?? "") ? last : client.last_visit ?? "";
}

/**
 * Clientes para el buscador de "Nueva cita". Sin texto devuelve los más
 * recientes; con texto busca por mascota, dueño o teléfono (basta con unos
 * dígitos) y pone primero los que empiezan con lo escrito.
 */
export function searchClients(
  clients: Client[],
  appointments: Appointment[],
  query: string,
  limit = 8,
): Client[] {
  const text = normalized(query.trim());
  const digits = query.replace(/\D/g, "");
  const byRecent = (a: Client, b: Client) =>
    lastSeen(b, appointments).localeCompare(lastSeen(a, appointments)) ||
    a.pet_name.localeCompare(b.pet_name, "es");
  if (!text) return [...clients].sort(byRecent).slice(0, limit);
  const score = (c: Client): number => {
    const pet = normalized(c.pet_name);
    const owner = normalized(c.owner_name);
    if (pet.startsWith(text)) return 0;
    if (owner.startsWith(text) || owner.split(" ").some((w) => w.startsWith(text)))
      return 1;
    if (pet.includes(text) || owner.includes(text)) return 2;
    if (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)) return 2;
    if (normalized(c.breed).includes(text)) return 3;
    return -1;
  };
  return clients
    .map((c) => ({ c, s: score(c) }))
    .filter(({ s }) => s >= 0)
    .sort((a, b) => a.s - b.s || byRecent(a.c, b.c))
    .slice(0, limit)
    .map(({ c }) => c);
}
