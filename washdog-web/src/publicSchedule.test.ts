import { describe, expect, it } from "vitest";
import { busyAsAppointments, requestLink, requestMessage } from "./publicSchedule";
import { monthSchedule } from "./schedule";
import { parseClientMessage } from "./clientParser";

const slot = { time: "15:30", end: "17:00" };

describe("horario público", () => {
  it("tacha los horarios ocupados sin datos del cliente", () => {
    const weeks = monthSchedule(
      "2026-12-01",
      busyAsAppointments([{ date: "2026-12-07", time: "15:30", end: "17:00" }]),
      new Date("2026-12-01T00:00:00"),
    );
    const day = weeks.flat().find((d) => d.date === "2026-12-07")!;
    expect(day.cells[0].appointment?.pet_name).toBe("");
    expect(day.cells.map((c) => Boolean(c.appointment))).toEqual([true, false, false]);
  });

  it("el mensaje dice el día y la hora pedidos", () => {
    const text = requestMessage("2026-12-07", slot);
    expect(text).toContain("lunes, 7 de diciembre");
    expect(text).toContain("3:30pm");
  });

  it("la app sabe leer el mensaje ya lleno para registrar al cliente", () => {
    const filled = requestMessage("2026-12-07", slot)
      .replace("Nombre: ", "Nombre: Ana López")
      .replace("Teléfono: ", "Teléfono: 81 1234 5678")
      .replace("Mascota: ", "Mascota: Lola")
      .replace("Raza: ", "Raza: Schnauzer")
      .replace("Dirección: ", "Dirección: Calle Roble 123, Cumbres")
      .replace("¿Es nervioso?: ", "¿Es nervioso?: No");
    const parsed = parseClientMessage(filled);
    expect(parsed.owner_name).toBe("Ana López");
    expect(parsed.phone).toBe("8112345678");
    expect(parsed.pet_name).toBe("Lola");
    expect(parsed.breed).toBe("Schnauzer");
    expect(parsed.address).toContain("Calle Roble 123");
    expect(parsed.nervous).toBe(false);
  });

  it("arma el enlace al WhatsApp del negocio", () => {
    expect(requestLink("528112345678", "2026-12-07", slot)).toMatch(/^https:\/\/wa\.me\/528112345678\?text=/);
    expect(requestLink(null, "2026-12-07", slot)).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});
