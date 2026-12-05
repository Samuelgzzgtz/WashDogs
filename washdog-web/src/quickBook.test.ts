import { describe, expect, it } from "vitest";
import { lastService, searchClients } from "./quickBook";
import type { Appointment, Client } from "./data/types";

const client = (over: Partial<Client>): Client => ({
  id: "c1",
  user_id: "u1",
  owner_name: "Ana López",
  pet_name: "Lola",
  breed: "Schnauzer",
  last_visit: "",
  needs_reschedule: false,
  pet_type: "DOG",
  phone: "8112345678",
  address: "",
  nervous: false,
  size: "",
  coat: "",
  updated_at: "",
  ...over,
});
const appt = (over: Partial<Appointment>): Appointment => ({
  id: "a1",
  user_id: "u1",
  client_id: "c1",
  client_name: "Ana López",
  pet_name: "Lola",
  service: "Baño",
  time: "15:30",
  end_time: "17:00",
  date: "2026-11-02",
  status: "DONE",
  notes: "",
  repeat_every_days: null,
  series_id: null,
  updated_at: "",
  ...over,
});

const lola = client({});
const max = client({ id: "c2", pet_name: "Max", owner_name: "Beto Ruiz", phone: "8187654321", breed: "Golden" });
const malu = client({ id: "c3", pet_name: "Malú", owner_name: "Carla Mata", phone: "8180001111" });
const clients = [lola, max, malu];

describe("buscador de clientes al agendar", () => {
  it("sin texto muestra primero los atendidos más recientemente", () => {
    const appointments = [
      appt({ client_id: "c2", date: "2026-11-20" }),
      appt({ client_id: "c1", date: "2026-10-01" }),
    ];
    expect(searchClients(clients, appointments, "").map((c) => c.id)).toEqual(["c2", "c1", "c3"]);
  });

  it("encuentra por inicio de la mascota, sin acentos", () => {
    expect(searchClients(clients, [], "ma").map((c) => c.id)).toEqual(["c3", "c2"]);
    expect(searchClients(clients, [], "malu").map((c) => c.id)).toEqual(["c3"]);
  });

  it("encuentra por nombre o apellido del dueño", () => {
    expect(searchClients(clients, [], "ruiz").map((c) => c.id)).toEqual(["c2"]);
    expect(searchClients(clients, [], "carla").map((c) => c.id)).toEqual(["c3"]);
  });

  it("encuentra por unos dígitos del teléfono", () => {
    expect(searchClients(clients, [], "7654").map((c) => c.id)).toEqual(["c2"]);
  });

  it("encuentra por raza al final", () => {
    expect(searchClients(clients, [], "golden").map((c) => c.id)).toEqual(["c2"]);
  });

  it("no devuelve nada si no hay coincidencias", () => {
    expect(searchClients(clients, [], "zzz")).toEqual([]);
  });
});

describe("último servicio", () => {
  it("toma el servicio de la cita más reciente del cliente", () => {
    const appointments = [
      appt({ service: "Baño", date: "2026-10-01" }),
      appt({ id: "a2", service: "Baño y corte", date: "2026-11-15" }),
      appt({ id: "a3", client_id: "c2", service: "Deslanado", date: "2026-12-01" }),
    ];
    expect(lastService(lola, appointments)).toBe("Baño y corte");
    expect(lastService(malu, appointments)).toBeUndefined();
  });
});
