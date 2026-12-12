import { describe, expect, it } from "vitest";
import { incomeDateTime } from "./features/AppointmentActions";
import type { Appointment } from "./data/types";

const appt = (date: string, time = "15:30", end_time = "17:00") =>
  ({ date, time, end_time }) as Appointment;

describe("incomeDateTime", () => {
  const now = new Date(2026, 11, 12, 13, 45);
  it("una cita de hoy se cobra con la hora actual", () => {
    expect(incomeDateTime(appt("2026-12-12"), now)).toBe("2026-12-12T13:45");
  });
  it("una cita de otro día se cobra en su fecha, aunque se marque después", () => {
    expect(incomeDateTime(appt("2026-12-11"), now)).toBe("2026-12-11T17:00");
  });
  it("si se completa antes de tiempo, cuenta hoy", () => {
    expect(incomeDateTime(appt("2026-12-15"), now)).toBe("2026-12-12T13:45");
  });
});
