import { describe, expect, it } from "vitest";
import {
  clientFromParsed,
  findDuplicateClient,
  normalizePhone,
  parseClientMessage, sharedMessage, wantsClipboard } from "./clientParser";
import type { Client } from "./data/types";

describe("normalizePhone", () => {
  it("deja 10 dígitos de México sin lada del país", () => {
    expect(normalizePhone("81 1234 5678")).toBe("8112345678");
    expect(normalizePhone("(81) 1234-5678")).toBe("8112345678");
    expect(normalizePhone("+52 1 81 1234 5678")).toBe("8112345678");
    expect(normalizePhone("+52 81 1234 5678")).toBe("8112345678");
    expect(normalizePhone("044 81 1234 5678")).toBe("8112345678");
  });
  it("conserva números internacionales y rechaza basura", () => {
    expect(normalizePhone("+1 305 555 0100")).toBe("+13055550100");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("2026-11-03")).toBeNull();
  });
});

describe("parseClientMessage", () => {
  it("lee etiquetas con negritas de WhatsApp", () => {
    expect(
      parseClientMessage(
        "*Nombre:* María López\n*Teléfono:* 81 1234 5678\n*Mascota:* Luna\n*Raza:* Poodle",
      ),
    ).toEqual({
      owner_name: "María López",
      phone: "8112345678",
      pet_name: "Luna",
      breed: "Poodle",
      pet_type: undefined,
    });
  });

  it("distingue el nombre del dueño del de la mascota", () => {
    const parsed = parseClientMessage(
      "Nombre del cliente: Ana Torres\nNombre de la perrita: Lola\nCelular: 8187654321",
    );
    expect(parsed.owner_name).toBe("Ana Torres");
    expect(parsed.pet_name).toBe("Lola");
    expect(parsed.phone).toBe("8187654321");
    expect(parsed.pet_type).toBe("DOG");
  });

  it("detecta gato por la etiqueta de tipo", () => {
    expect(
      parseClientMessage("Dueño: Pedro\nMascota: Michi\nTipo: Gato").pet_type,
    ).toBe("CAT");
  });

  it("acepta listas numeradas y el valor en la línea siguiente", () => {
    const parsed = parseClientMessage(
      "1. Nombre:\nJuan Pérez\n2) Teléfono:\n+52 1 81 1111 2222\n3. Perrito: Rocky",
    );
    expect(parsed).toMatchObject({
      owner_name: "Juan Pérez",
      phone: "8111112222",
      pet_name: "Rocky",
    });
  });

  it("ignora el encabezado de un chat exportado", () => {
    const parsed = parseClientMessage(
      "[18:30, 3/11/2026] Carlos: Nombre: Carlos Ruiz\n[18:31, 3/11/2026] Carlos: Mascota: Toby\n[18:31, 3/11/2026] Carlos: Tel: 81 2222 3333",
    );
    expect(parsed).toMatchObject({
      owner_name: "Carlos Ruiz",
      pet_name: "Toby",
      phone: "8122223333",
    });
  });

  it("entiende texto libre", () => {
    const parsed = parseClientMessage(
      "Hola, soy Laura Gómez y mi perrito se llama Bruno, raza schnauzer. Mi cel es 8199998888",
    );
    expect(parsed).toMatchObject({
      owner_name: "Laura Gómez",
      pet_name: "Bruno",
      breed: "Schnauzer",
      phone: "8199998888",
      pet_type: "DOG",
    });
  });

  it("usa una lista de líneas sueltas como dueño, mascota y raza", () => {
    expect(
      parseClientMessage("sofia ramirez\nnala\nlabrador\n81 5555 6666"),
    ).toMatchObject({
      owner_name: "Sofia Ramirez",
      pet_name: "Nala",
      breed: "Labrador",
      phone: "8155556666",
    });
  });

  it("encuentra solo el teléfono si es lo único que hay", () => {
    expect(parseClientMessage("+52 1 81 4444 0000")).toEqual({
      phone: "8144440000",
    });
  });

  it("no inventa datos de un texto sin información", () => {
    expect(parseClientMessage("Gracias, nos vemos el martes a las 5")).toEqual(
      {},
    );
    expect(parseClientMessage("")).toEqual({});
  });

  it("lee dirección y si es nervioso del formato que se le manda al cliente", () => {
    const parsed = parseClientMessage(
      "Tu nombre: Ana Torres\nNombre de tu perrito: Lola\nTeléfono: 81 1234 5678\nDirección: Av. Juárez 123, Col. Centro\n¿Es nervioso? (sí / no): Sí",
    );
    expect(parsed).toEqual({
      owner_name: "Ana Torres",
      pet_name: "Lola",
      phone: "8112345678",
      address: "Av. Juárez 123, Col. Centro",
      nervous: true,
      pet_type: "DOG",
    });
  });

  it("no confunde la pregunta de nervioso con el nombre de la mascota", () => {
    const parsed = parseClientMessage(
      "Tu nombre: Ana Torres\n¿Es nervioso tu perrito? No\nNombre de tu perrito: Lola",
    );
    expect(parsed.pet_name).toBe("Lola");
    expect(parsed.nervous).toBe(false);
  });

  it("entiende respuestas de nervioso con matices", () => {
    const nervous = (answer: string) =>
      parseClientMessage(`¿Es nervioso?: ${answer}`).nervous;
    expect(nervous("un poco")).toBe(true);
    expect(nervous("Sí, bastante")).toBe(true);
    expect(nervous("No, es muy tranquilo")).toBe(false);
    expect(nervous("no mucho")).toBe(false);
    expect(nervous("depende")).toBeUndefined();
  });

  it("junta una dirección escrita en varias líneas y no toma el número como teléfono", () => {
    const parsed = parseClientMessage(
      "Nombre: Luis\nPerrito: Max\nDirección: Calle 5 de Mayo 4512\nCol. Roble\nSan Nicolás\nTeléfono: 8112345678",
    );
    expect(parsed.address).toBe("Calle 5 de Mayo 4512, Col. Roble, San Nicolás");
    expect(parsed.phone).toBe("8112345678");
  });

  it("no toma 'número' de la dirección como etiqueta de teléfono", () => {
    const parsed = parseClientMessage(
      "Dirección (calle y número): Olmos 22, Col. Roble\nTeléfono: 81 2222 3333",
    );
    expect(parsed.address).toBe("Olmos 22, Col. Roble");
    expect(parsed.phone).toBe("8122223333");
  });
});

describe("clientFromParsed", () => {
  const now = new Date("2026-11-03T12:00:00Z");
  it("arma el cliente con valores por defecto para lo que no venía", () => {
    expect(
      clientFromParsed(
        parseClientMessage("Nombre: Ana Torres\nMascota: Lola"),
        "u1",
        "id1",
        now,
      ),
    ).toEqual({
      id: "id1",
      user_id: "u1",
      owner_name: "Ana Torres",
      pet_name: "Lola",
      breed: "",
      phone: "",
      address: "",
      nervous: false,
      size: "",
      coat: "",
      pet_type: "DOG",
      last_visit: "",
      needs_reschedule: false,
      updated_at: "2026-11-03T12:00:00.000Z",
    });
  });
  it("incluye dirección, teléfono y nervioso cuando vienen", () => {
    const row = clientFromParsed(
      parseClientMessage(
        "Tu nombre: Ana Torres\nNombre de tu perrito: Lola\nTeléfono: 81 1234 5678\nDirección: Av. Juárez 123\n¿Es nervioso?: sí",
      ),
      "u1",
      "id1",
      now,
    );
    expect(row).toMatchObject({
      phone: "8112345678",
      address: "Av. Juárez 123",
      nervous: true,
      pet_type: "DOG",
    });
  });
  it("devuelve null si falta la persona o la mascota", () => {
    expect(clientFromParsed({ pet_name: "Lola" }, "u1", "id1")).toBeNull();
    expect(clientFromParsed({ owner_name: "Ana" }, "u1", "id1")).toBeNull();
    expect(clientFromParsed({}, "u1", "id1")).toBeNull();
  });
  it("recorta textos demasiado largos al límite del formulario", () => {
    const row = clientFromParsed(
      { owner_name: "a".repeat(300), pet_name: "Lola", address: "b".repeat(500) },
      "u1",
      "id1",
    );
    expect(row?.owner_name).toHaveLength(120);
    expect(row?.address).toHaveLength(300);
  });
});

describe("findDuplicateClient", () => {
  const existing = {
    id: "c1",
    owner_name: "Ana Torres",
    pet_name: "Lola",
  } as Client;
  it("encuentra al mismo cliente aunque cambien mayúsculas, acentos o espacios", () => {
    expect(
      findDuplicateClient([existing], {
        owner_name: "ANA  TORRES",
        pet_name: "lola",
      }),
    ).toBe(existing);
    expect(
      findDuplicateClient([{ ...existing, owner_name: "José Pérez" }], {
        owner_name: "Jose Perez",
        pet_name: "Lola",
      }),
    ).toBeDefined();
  });
  it("no marca como duplicado a otra mascota de la misma persona", () => {
    expect(
      findDuplicateClient([existing], {
        owner_name: "Ana Torres",
        pet_name: "Toby",
      }),
    ).toBeUndefined();
  });
});

describe("sharedMessage", () => {
  it("lee el texto compartido desde Android", () => {
    expect(sharedMessage("?text=Hola%20soy%20Ana%0APerro%3A%20Max")).toBe(
      "Hola soy Ana\nPerro: Max",
    );
  });
  it("lee el parámetro pegar del Atajo de iPhone", () => {
    expect(sharedMessage("?pegar=Ana%20y%20Luna")).toBe("Ana y Luna");
  });
  it("no repite el texto cuando título y texto son iguales", () => {
    expect(sharedMessage("?title=Hola&text=Hola")).toBe("Hola");
  });
  it("devuelve vacío sin parámetros y limita el tamaño", () => {
    expect(sharedMessage("")).toBe("");
    expect(sharedMessage("?utm_source=x")).toBe("");
    expect(sharedMessage(`?pegar=${"a".repeat(9000)}`)).toHaveLength(4000);
  });
});

describe("wantsClipboard", () => {
  it("solo se activa con portapapeles=1", () => {
    expect(wantsClipboard("?portapapeles=1")).toBe(true);
    expect(wantsClipboard("?portapapeles=0")).toBe(false);
    expect(wantsClipboard("")).toBe(false);
  });
});
