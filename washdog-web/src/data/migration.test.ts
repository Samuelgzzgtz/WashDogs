import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
let db: PGlite;
const migration = [
  "20261023000000_webapp.sql",
  "20261031000000_goals.sql",
  "20261031000100_coin_counts.sql",
  "20261103000000_client_address_nervous.sql",
  "20261114000000_bot.sql",
  "20261114000100_bot_service_grants.sql",
  "20261114000200_bot_messages.sql",
  "20261128000000_payment_method.sql",
  "20261205000000_closed_days.sql",
  "20261212000000_held_appointments.sql",
  "20261230000000_schedule_settings.sql",
]
  .map((file) =>
    readFileSync(
      new URL(`../../../supabase/migrations/${file}`, import.meta.url),
      "utf8",
    ),
  )
  .join("\n");

async function asUser(id: string) {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '${id}', false); set role authenticated;`,
  );
}
async function createClient(id = "c1", user = owner) {
  await db.query(
    "insert into public.clients(id,user_id,owner_name,pet_name,last_visit) values ($1,$2,$3,$4,$5) on conflict (id) do nothing",
    [id, user, "Samuel", id === "c2" ? "Toby" : "Luna", "2026-09-01"],
  );
}
async function createAppointment(
  id: string,
  client = "c1",
  date = "2026-10-23",
  series: string | null = null,
  status = "SCHEDULED",
) {
  await db.query(
    `insert into public.appointments(id,user_id,client_id,client_name,pet_name,time,end_time,date,series_id,repeat_every_days,status)
    values ($1,$2,$3,'Samuel','Luna','09:00','10:00',$4,$5,$6,$7)`,
    [id, owner, client, date, series, series ? 7 : null, status],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create role service_role; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth, public to authenticated;
    grant execute on function auth.uid() to authenticated;
    insert into auth.users values ('${owner}'), ('${other}');`);
  await db.exec(migration);
  // Reapplying the additive migration must preserve data and remain safe.
  await createClient();
  await db.exec(migration);
  expect((await db.query("select id from public.clients")).rows).toHaveLength(
    1,
  );
}, 60_000);
beforeEach(async () => {
  await db.exec(
    "reset role; truncate public.clients, public.appointments, public.transactions, public.goals, public.coin_counts, public.tombstones, public.user_settings, public.appointment_series, public.bot_config, public.bot_alerts, public.push_subscriptions, public.bot_messages;",
  );
  await db.exec(
    `insert into auth.users values ('${owner}'), ('${other}') on conflict do nothing;`,
  );
  await asUser(owner);
  await createClient();
});
afterAll(async () => {
  await db?.close();
});

describe("migración PostgreSQL y seguridad por usuario", () => {
  it("RLS impide leer o escribir clientes de otra cuenta", async () => {
    await createClient();
    await asUser(other);
    expect((await db.query("select * from public.clients")).rows).toEqual([]);
    await expect(createClient("foreign", owner)).rejects.toThrow(
      /row-level security/,
    );
    await db.exec("delete from public.clients where id = 'c1'");
    await asUser(owner);
    expect((await db.query("select * from public.clients")).rows).toHaveLength(
      1,
    );
  });
  it("metas: RLS aísla cuentas, valida montos y registra tombstone al borrar", async () => {
    const insert = (id: string, user: string, target = 1000, current = 0) =>
      db.query(
        "insert into public.goals(id,user_id,name,target_amount,current_amount,updated_at) values ($1,$2,$3,$4,$5,$6)",
        [id, user, "Equipo nuevo", target, current, "2026-10-31T10:00:00.000Z"],
      );
    await insert("g1", owner, 1000, 250);
    await expect(insert("g2", other)).rejects.toThrow(/row-level security/);
    await expect(insert("g3", owner, 0)).rejects.toThrow(/check/);
    await expect(insert("g4", owner, 100, -1)).rejects.toThrow(/check/);
    await asUser(other);
    expect((await db.query("select * from public.goals")).rows).toEqual([]);
    await db.exec(
      "delete from public.goals where id = 'g1'; update public.goals set name = 'x'",
    );
    await asUser(owner);
    expect((await db.query("select * from public.goals")).rows).toHaveLength(1);
    await db.exec("delete from public.goals where id = 'g1'");
    expect(
      (
        await db.query(
          "select entity, entity_id from public.tombstones where entity = 'goals'",
        )
      ).rows,
    ).toEqual([{ entity: "goals", entity_id: "g1" }]);
  });
  it("monedas: RLS, denominaciones válidas y una fila por usuario y denominación", async () => {
    const insert = (
      id: string,
      user: string,
      denomination: number,
      quantity = 3,
    ) =>
      db.query(
        "insert into public.coin_counts(id,user_id,denomination,quantity,updated_at) values ($1,$2,$3,$4,$5)",
        [id, user, denomination, quantity, "2026-10-31T10:00:00.000Z"],
      );
    await insert("k1", owner, 0.5);
    await expect(insert("k2", owner, 0.5)).rejects.toThrow(/unique|duplicate/);
    await expect(insert("k3", owner, 3)).rejects.toThrow(/check/);
    await expect(insert("k4", owner, 5, -1)).rejects.toThrow(/check/);
    await expect(insert("k5", other, 5)).rejects.toThrow(/row-level security/);
    await asUser(other);
    expect((await db.query("select * from public.coin_counts")).rows).toEqual(
      [],
    );
    await insert("k6", other, 0.5);
    await asUser(owner);
    expect(
      (await db.query("select * from public.coin_counts")).rows,
    ).toHaveLength(1);
    await db.exec("delete from public.coin_counts where id = 'k1'");
    expect(
      (
        await db.query(
          "select entity_id from public.tombstones where entity = 'coin_counts'",
        )
      ).rows,
    ).toEqual([{ entity_id: "k1" }]);
  });
  it("borra cliente y citas con tombstones atómicos y conserva otras mascotas del mismo dueño", async () => {
    await createClient();
    await createClient("c2");
    await createAppointment("a1");
    await db.query(
      "insert into public.appointments(id,user_id,client_name,pet_name,date,time) values ('legacy',$1,'Samuel','Luna','2026-10-24','09:00'), ('other-pet',$1,'Samuel','Toby','2026-10-25','09:00')",
      [owner],
    );
    await db.exec("delete from public.clients where id = 'c1'");
    expect((await db.query("select id from public.appointments")).rows).toEqual(
      [{ id: "other-pet" }],
    );
    expect(
      (
        await db.query(
          "select entity,entity_id from public.tombstones order by entity_id",
        )
      ).rows,
    ).toEqual([
      { entity: "appointments", entity_id: "a1" },
      { entity: "clients", entity_id: "c1" },
      { entity: "appointments", entity_id: "legacy" },
    ]);
  });
  it("bloquea traslapes en servidor y permite horarios contiguos", async () => {
    await createClient("c2");
    await createAppointment("a1");
    await expect(createAppointment("a2")).rejects.toThrow("WASHDOG_OVERLAP");
    await db.query(
      "insert into public.appointments(id,user_id,client_name,pet_name,time,end_time,date) values ('a3',$1,'Samuel','Toby','10:00','11:00','2026-10-23')",
      [owner],
    );
    expect(
      (await db.query("select id from public.appointments")).rows,
    ).toHaveLength(2);
  });
  it("revierte toda la serie si una ocurrencia choca", async () => {
    await createAppointment("existing", "c1", "2026-10-30");
    await expect(
      db.query(
        "insert into public.appointments(id,user_id,client_name,pet_name,time,end_time,date) values ('first',$1,'Samuel','Luna','09:00','10:00','2026-10-23'), ('conflict',$1,'Samuel','Luna','09:00','10:00','2026-10-30')",
        [owner],
      ),
    ).rejects.toThrow("WASHDOG_OVERLAP");
    expect((await db.query("select id from public.appointments")).rows).toEqual(
      [{ id: "existing" }],
    );
  });
  it("completar una cita actualiza última visita sin crear un cobro automático", async () => {
    await createClient();
    await createAppointment("a1");
    await db.exec(
      "update public.appointments set status = 'DONE' where id = 'a1'",
    );
    expect(
      (await db.query("select last_visit from public.clients")).rows,
    ).toEqual([{ last_visit: "2026-10-23" }]);
    expect((await db.query("select * from public.transactions")).rows).toEqual(
      [],
    );
  });
  it("detiene la serie sin borrar visitas completadas ni permitir a Android regenerarla", async () => {
    await createAppointment("past", "c1", "2026-10-16", "s1", "DONE");
    await createAppointment("today", "c1", "2026-10-23", "s1");
    await createAppointment("future", "c1", "2026-10-30", "s1");
    await db.query("select public.washdog_stop_series($1,$2)", [
      "s1",
      "2026-10-23",
    ]);
    expect(
      (await db.query("select id,repeat_every_days from public.appointments"))
        .rows,
    ).toEqual([{ id: "past", repeat_every_days: null }]);
    expect(
      (
        await db.query(
          "select entity_id from public.tombstones order by entity_id",
        )
      ).rows,
    ).toEqual([{ entity_id: "future" }, { entity_id: "today" }]);
  });
  it("ignora una subida antigua de Android sin resucitar clientes o bloquear horarios", async () => {
    await createClient();
    await createAppointment("a1", "c1", "2026-10-23", null, "DONE");
    await db.exec("delete from public.clients where id = 'c1'");
    await createClient();
    await createAppointment("a1", "c1", "2026-10-23", null, "DONE");
    expect((await db.query("select * from public.clients")).rows).toEqual([]);
    expect((await db.query("select * from public.appointments")).rows).toEqual(
      [],
    );
    await createClient("c2");
    await createAppointment("new", "c2");
    expect((await db.query("select id from public.appointments")).rows).toEqual(
      [{ id: "new" }],
    );
  });
  it("permite una edición intencional posterior al tombstone", async () => {
    await createClient();
    await db.exec("delete from public.clients where id = 'c1'");
    await db.query(
      "insert into public.clients(id,user_id,owner_name,pet_name,updated_at) values ('c1',$1,'Samuel','Luna','2099-01-01T00:00:00Z')",
      [owner],
    );
    expect((await db.query("select id from public.clients")).rows).toHaveLength(
      1,
    );
  });
  it("una copia antigua de Android no reactiva una serie detenida", async () => {
    await createAppointment("past", "c1", "2026-10-16", "s1", "DONE");
    await db.query("select public.washdog_stop_series($1,$2)", [
      "s1",
      "2026-10-23",
    ]);
    await db.exec(
      "update public.appointments set repeat_every_days = 7, updated_at = '' where id = 'past'",
    );
    expect(
      (await db.query("select repeat_every_days from public.appointments"))
        .rows,
    ).toEqual([{ repeat_every_days: null }]);
  });
  it("permite eliminar una cuenta Auth con todos sus datos sin fallar por tombstones", async () => {
    await createClient();
    await createAppointment("a1");
    await db.exec(`reset role; delete from auth.users where id = '${owner}';`);
    expect((await db.query("select * from public.clients")).rows).toEqual([]);
    expect((await db.query("select * from public.appointments")).rows).toEqual(
      [],
    );
    expect((await db.query("select * from public.tombstones")).rows).toEqual(
      [],
    );
  });
  it("vincula citas legacy antes de renombrar al cliente y mantiene el borrado en cascada", async () => {
    await createClient();
    await createAppointment("legacy", "");
    await db.exec(
      "update public.clients set owner_name = 'Renombrado', pet_name = 'Nueva Luna' where id = 'c1'",
    );
    expect(
      (
        await db.query(
          "select client_id,client_name,pet_name from public.appointments",
        )
      ).rows,
    ).toEqual([
      { client_id: "c1", client_name: "Renombrado", pet_name: "Nueva Luna" },
    ]);
    await db.exec("delete from public.clients where id = 'c1'");
    expect((await db.query("select * from public.appointments")).rows).toEqual(
      [],
    );
  });
  it("guarda una regla estable al crear la serie y no la cambia al editar una ocurrencia", async () => {
    await createAppointment("first", "c1", "2026-10-23", "s1");
    await db.exec(
      "update public.appointments set date = '2026-10-24', time = '11:00', end_time = '12:00' where id = 'first'",
    );
    expect(
      (
        await db.query(
          "select template->>'date' as date, template->>'time' as time from public.appointment_series",
        )
      ).rows,
    ).toEqual([{ date: "2026-10-23", time: "09:00" }]);
  });
  it("rechaza ampliaciones calculadas antes de detener la serie", async () => {
    await createAppointment("past", "c1", "2026-10-16", "s1", "DONE");
    await db.query("select public.washdog_stop_series($1,$2)", [
      "s1",
      "2026-10-23",
    ]);
    await createAppointment("late-generated", "c1", "2027-01-08", "s1");
    expect((await db.query("select id from public.appointments")).rows).toEqual(
      [{ id: "past" }],
    );
  });
  it("reenviar una visita DONE sin cambios no adelanta la versión del cliente", async () => {
    await createClient();
    await createAppointment("done", "c1", "2026-10-23", null, "DONE");
    const before = (await db.query("select updated_at from public.clients"))
      .rows;
    await db.exec(
      "update public.appointments set status = 'DONE' where id = 'done'",
    );
    expect(
      (await db.query("select updated_at from public.clients")).rows,
    ).toEqual(before);
  });
  it("conserva las plantillas web ante una sincronización antigua de Android", async () => {
    await db.query(
      "insert into public.user_settings values ($1,'Actual','Confirmación','Nueva visita','2026-10-23T12:00:00Z')",
      [owner],
    );
    await db.query(
      "insert into public.user_settings values ($1,'Antigua','Antigua','Antigua','') on conflict (user_id) do update set tpl_welcome = excluded.tpl_welcome, updated_at = excluded.updated_at",
      [owner],
    );
    expect(
      (await db.query("select tpl_welcome from public.user_settings")).rows,
    ).toEqual([{ tpl_welcome: "Actual" }]);
  });
  it("eliminar un cliente detiene sus series y evita que vuelvan a aparecer citas", async () => {
    await createClient();
    await createAppointment("a1", "c1", "2026-10-23", "s1");
    await db.exec("delete from public.clients where id = 'c1'");
    await createAppointment("future", "c1", "2027-01-08", "s1");
    expect((await db.query("select * from public.appointments")).rows).toEqual(
      [],
    );
    expect(
      (
        await db.query(
          "select stopped_at <> '' as stopped from public.appointment_series",
        )
      ).rows,
    ).toEqual([{ stopped: true }]);
  });
  it("renombrar no restaura una cita legacy todavía presente pero borrada por tombstone", async () => {
    await createClient();
    await createAppointment("ghost", "");
    await db.query(
      "insert into public.tombstones values ($1,'appointments','ghost','2026-10-23T12:00:00Z')",
      [owner],
    );
    await db.exec(
      "update public.clients set owner_name = 'Nuevo nombre' where id = 'c1'",
    );
    expect(
      (
        await db.query(
          "select client_name,updated_at from public.appointments where id = 'ghost'",
        )
      ).rows,
    ).toEqual([{ client_name: "Samuel", updated_at: "" }]);
  });
  it("el backfill omite citas borradas y conserva las reglas de citas activas", async () => {
    await createClient();
    await createAppointment("ghost", "c1", "2026-10-23", "deleted-series");
    await createAppointment("active", "c1", "2026-10-24", "active-series");
    await db.exec("delete from public.appointment_series");
    await db.query(
      "insert into public.tombstones values ($1,'appointments','ghost','2026-10-23T12:00:00Z')",
      [owner],
    );
    await db.exec("reset role");
    await db.exec(migration);
    expect(
      (await db.query("select id from public.appointment_series")).rows,
    ).toEqual([{ id: "active-series" }]);
  });
  it("el backfill omite series de clientes borrados aunque la cita tenga una versión posterior", async () => {
    await createClient();
    await createAppointment("orphan", "c1", "2026-10-23", "s1");
    await db.exec(
      "update public.appointments set updated_at = '2099-01-01T00:00:00Z'; delete from public.appointment_series",
    );
    await db.query(
      "insert into public.tombstones values ($1,'clients','c1','2026-10-23T12:00:00Z')",
      [owner],
    );
    await db.exec("reset role");
    await db.exec(migration);
    expect(
      (await db.query("select * from public.appointment_series")).rows,
    ).toEqual([]);
  });
  it("el backfill respeta las cancelaciones de serie persistidas por Android", async () => {
    await createClient();
    await createAppointment("past", "c1", "2026-10-23", "s1", "DONE");
    await db.exec("delete from public.appointment_series");
    await db.query(
      "insert into public.tombstones values ($1,'appointment_series','s1','2026-10-23T12:00:00Z')",
      [owner],
    );
    await db.exec("reset role");
    await db.exec(migration);
    expect(
      (await db.query("select * from public.appointment_series")).rows,
    ).toEqual([]);
  });
  it("un reintento Android no atrasa la fecha de borrado registrada por el servidor", async () => {
    await db.query(
      "insert into public.tombstones values ($1,'appointments','a1','2026-10-23T12:00:00Z')",
      [owner],
    );
    await db.query(
      "insert into public.tombstones values ($1,'appointments','a1','2026-10-22T12:00:00Z') on conflict (user_id,entity,entity_id) do update set deleted_at = excluded.deleted_at",
      [owner],
    );
    expect(
      (await db.query("select deleted_at from public.tombstones")).rows,
    ).toEqual([{ deleted_at: "2026-10-23T12:00:00Z" }]);
  });
  it("reproduce el borrado de un cliente offline y detiene sus series antes de volver a subir datos", async () => {
    await createClient();
    await createAppointment("a1", "c1", "2026-10-23", "s1");
    await db.query("select public.washdog_delete_client($1,$2)", [
      "c1",
      "2026-10-23T12:00:00Z",
    ]);
    await createAppointment("late", "c1", "2027-01-08", "s1");
    expect((await db.query("select * from public.clients")).rows).toEqual([]);
    expect((await db.query("select * from public.appointments")).rows).toEqual(
      [],
    );
    expect(
      (
        await db.query(
          "select stopped_at <> '' as stopped from public.appointment_series",
        )
      ).rows,
    ).toEqual([{ stopped: true }]);
  });
  it("un borrado offline antiguo conserva una edición posterior y respeta la cuenta autenticada", async () => {
    await createClient();
    await db.exec(
      "update public.clients set updated_at = '2099-01-01T00:00:00Z'",
    );
    await db.query("select public.washdog_delete_client($1,$2)", [
      "c1",
      "2026-10-23T12:00:00Z",
    ]);
    expect((await db.query("select id from public.clients")).rows).toHaveLength(
      1,
    );
    await asUser(other);
    await db.query("select public.washdog_delete_client($1,$2)", [
      "c1",
      "2099-02-01T00:00:00Z",
    ]);
    await asUser(owner);
    expect((await db.query("select id from public.clients")).rows).toHaveLength(
      1,
    );
  });
  it("detener una serie no revive una visita DONE borrada lógicamente", async () => {
    await createClient();
    await createAppointment("ghost-done", "c1", "2026-10-16", "s1", "DONE");
    await db.query(
      "insert into public.tombstones values ($1,'appointments','ghost-done','2026-10-23T12:00:00Z')",
      [owner],
    );
    await db.query("select public.washdog_stop_series($1,$2)", [
      "s1",
      "2026-10-23",
    ]);
    expect(
      (
        await db.query(
          "select updated_at from public.appointments where id = 'ghost-done'",
        )
      ).rows,
    ).toEqual([{ updated_at: "" }]);
    expect(
      (
        await db.query(
          "select public.washdog_is_deleted($1, 'appointments', 'ghost-done', '') as deleted",
          [owner],
        )
      ).rows,
    ).toEqual([{ deleted: true }]);
  });
  it("rechaza una serie creada offline que llega después del borrado de su cliente", async () => {
    await db.exec("delete from public.clients where id = 'c1'");
    await createAppointment(
      "offline-new",
      "c1",
      "2027-01-08",
      "offline-series",
    );
    expect((await db.query("select * from public.appointments")).rows).toEqual(
      [],
    );
    expect(
      (await db.query("select * from public.appointment_series")).rows,
    ).toEqual([]);
  });
  it("sincroniza las citas válidas del lote aunque incluya una cita offline de un cliente borrado", async () => {
    await createClient("c2");
    await db.exec("delete from public.clients where id = 'c1'");
    for (let attempt = 0; attempt < 2; attempt++) {
      await db.query(
        `insert into public.appointments(id,user_id,client_id,client_name,pet_name,date,time,series_id,repeat_every_days)
        values ('orphan',$1,'c1','Samuel','Luna','2026-10-23','09:00','orphan-series',7),
        ('valid',$1,'c2','Samuel','Toby','2026-10-23','10:00',null,null)
        on conflict(id) do update set date = excluded.date`,
        [owner],
      );
      expect(
        (await db.query("select id,client_id from public.appointments")).rows,
      ).toEqual([{ id: "valid", client_id: "c2" }]);
      expect(
        (await db.query("select * from public.appointment_series")).rows,
      ).toEqual([]);
    }
  });
  it("apartar un horario sin cliente lo ocupa y después se le pone el cliente con el mismo id", async () => {
    const hold = () =>
      db.query(
        "insert into public.appointments(id,user_id,client_id,client_name,pet_name,time,end_time,date) values ('held',$1,'','Por confirmar','Apartado','15:30','17:00','2026-12-17')",
        [owner],
      );
    await hold();
    // El apartado bloquea el horario como cualquier cita.
    await expect(
      db.query(
        "insert into public.appointments(id,user_id,client_id,client_name,pet_name,time,end_time,date) values ('other',$1,'c1','Samuel','Luna','16:00','17:00','2026-12-17')",
        [owner],
      ),
    ).rejects.toThrow("WASHDOG_OVERLAP");
    // Poner al cliente reutiliza el id: un solo guardado reemplaza el apartado.
    await db.query(
      "insert into public.appointments(id,user_id,client_id,client_name,pet_name,time,end_time,date) values ('held',$1,'c1','Samuel','Luna','15:30','17:00','2026-12-17') on conflict (id) do update set client_id = excluded.client_id, client_name = excluded.client_name, pet_name = excluded.pet_name",
      [owner],
    );
    expect(
      (await db.query("select id,client_id,pet_name from public.appointments")).rows,
    ).toEqual([{ id: "held", client_id: "c1", pet_name: "Luna" }]);
    // Solo el nombre reservado se acepta sin cliente.
    await expect(
      db.query(
        "insert into public.appointments(id,user_id,client_id,client_name,pet_name,time,end_time,date) values ('orphan',$1,'','Nadie','X','10:00','11:00','2026-12-19')",
        [owner],
      ),
    ).rejects.toThrow("WASHDOG_CLIENT_MISSING");
  });
  it("avisa si una cita llega antes que su cliente y permite reintentar después de subirlo", async () => {
    await expect(createAppointment("early", "not-uploaded")).rejects.toThrow(
      "WASHDOG_CLIENT_MISSING",
    );
    expect((await db.query("select * from public.appointments")).rows).toEqual(
      [],
    );
    expect((await db.query("select * from public.tombstones")).rows).toEqual(
      [],
    );
    await createClient("not-uploaded");
    await createAppointment("early", "not-uploaded");
    expect(
      (await db.query("select id,client_id from public.appointments")).rows,
    ).toEqual([{ id: "early", client_id: "not-uploaded" }]);
  });
  it("conserva la fecha original del borrado offline y acepta una edición posterior todavía sin subir", async () => {
    await db.query("select public.washdog_delete_client($1,$2)", [
      "c1",
      "2026-01-01T12:00:00Z",
    ]);
    expect(
      (
        await db.query(
          "select deleted_at from public.tombstones where entity = 'clients'",
        )
      ).rows,
    ).toEqual([{ deleted_at: "2026-01-01T12:00:00Z" }]);
    await db.query(
      "insert into public.clients(id,user_id,owner_name,pet_name,updated_at) values ('c1',$1,'Editado después','Luna','2026-01-02T12:00:00Z')",
      [owner],
    );
    expect(
      (await db.query("select owner_name from public.clients where id = 'c1'"))
        .rows,
    ).toEqual([{ owner_name: "Editado después" }]);
  });
  it("permite completar una cita histórica desde Android después de detener la serie", async () => {
    await createAppointment("past", "c1", "2026-01-01", "s1");
    await db.query("select public.washdog_stop_series($1,$2)", [
      "s1",
      "2026-10-23",
    ]);
    await db.query(
      "insert into public.appointments(id,user_id,client_id,client_name,pet_name,time,end_time,date,status,series_id,repeat_every_days,updated_at) values ('past',$1,'c1','Samuel','Luna','09:00','10:00','2026-01-01','DONE','s1',7,'2099-01-01T00:00:00Z') on conflict(id) do update set status=excluded.status, repeat_every_days=excluded.repeat_every_days, updated_at=excluded.updated_at",
      [owner],
    );
    expect(
      (
        await db.query(
          "select status,repeat_every_days from public.appointments where id = 'past'",
        )
      ).rows,
    ).toEqual([{ status: "DONE", repeat_every_days: null }]);
  });
  it("una edición nueva de plantillas Android conserva su timestamp al reintentarse después de un cambio web", async () => {
    await db.query(
      "insert into public.user_settings values ($1,'Web','Confirmar','Visita','2026-01-01T12:00:00Z')",
      [owner],
    );
    await db.query(
      "insert into public.user_settings values ($1,'Android nuevo','Confirmar','Visita','2026-01-02T12:00:00Z') on conflict(user_id) do update set tpl_welcome=excluded.tpl_welcome,updated_at=excluded.updated_at",
      [owner],
    );
    expect(
      (
        await db.query(
          "select tpl_welcome,updated_at from public.user_settings",
        )
      ).rows,
    ).toEqual([
      { tpl_welcome: "Android nuevo", updated_at: "2026-01-02T12:00:00Z" },
    ]);
  });
  it("transacciones: el método de pago es nullable y solo acepta CASH o TRANSFER", async () => {
    // Una fila vieja (sin payment_method, como la sube la app vieja) queda NULL.
    await db.query(
      "insert into public.transactions(id,user_id,type,amount,concept,detail,date) values ('old',$1,'IN',200,'Baño','','2026-11-01T10:00')",
      [owner],
    );
    // Un ingreso nuevo con efectivo y otro por transferencia.
    await db.query(
      "insert into public.transactions(id,user_id,type,amount,concept,detail,date,payment_method) values ('cash',$1,'IN',250,'Baño','','2026-11-02T10:00','CASH'), ('tr',$1,'IN',300,'Baño','','2026-11-02T11:00','TRANSFER')",
      [owner],
    );
    expect(
      (
        await db.query(
          "select id, payment_method from public.transactions order by id",
        )
      ).rows,
    ).toEqual([
      { id: "cash", payment_method: "CASH" },
      { id: "old", payment_method: null },
      { id: "tr", payment_method: "TRANSFER" },
    ]);
    // La tarjeta NO es una tercera opción: 'CARD' se rechaza.
    await expect(
      db.query(
        "insert into public.transactions(id,user_id,type,amount,concept,detail,date,payment_method) values ('card',$1,'IN',100,'Baño','','2026-11-02T12:00','CARD')",
        [owner],
      ),
    ).rejects.toThrow();
  });
  it("clientes: dirección y nervioso tienen valor por defecto y se guardan por usuario", async () => {
    // El cliente creado sin esas columnas (como hace la app Android) queda con los valores por defecto.
    expect(
      (
        await db.query(
          "select address, nervous from public.clients where id = 'c1'",
        )
      ).rows,
    ).toEqual([{ address: "", nervous: false }]);
    await db.query(
      "update public.clients set address = 'Av. Juárez 123', nervous = true where id = 'c1'",
    );
    // Un upsert de Android (sin esas columnas) no borra lo capturado en la web.
    await db.query(
      `insert into public.clients(id,user_id,owner_name,pet_name,last_visit,updated_at)
       values ('c1',$1,'Samuel','Luna','2026-09-01','2999-01-01T00:00:00Z')
       on conflict (id) do update set owner_name = excluded.owner_name, updated_at = excluded.updated_at`,
      [owner],
    );
    expect(
      (
        await db.query(
          "select address, nervous from public.clients where id = 'c1'",
        )
      ).rows,
    ).toEqual([{ address: "Av. Juárez 123", nervous: true }]);
  });
  it("talla y pelo con valores válidos; solicitudes de la página y dispositivos aislados por cuenta", async () => {
    expect(
      (await db.query("select size, coat from public.clients where id = 'c1'")).rows,
    ).toEqual([{ size: "", coat: "" }]);
    await db.query("update public.clients set size = 'GRANDE', coat = 'LARGO' where id = 'c1'");
    await expect(
      db.query("update public.clients set size = 'ENORME' where id = 'c1'"),
    ).rejects.toThrow(/check/);

    await db.query(
      "insert into public.bot_alerts(id, user_id, kind, summary) values ('a1', $1, 'BOOKING', 'Jueves 5pm, perro grande')",
      [owner],
    );
    await db.query(
      "insert into public.push_subscriptions(id, user_id, endpoint, p256dh, auth) values ('p1', $1, 'https://push.example/1', 'k', 'a')",
      [owner],
    );
    await expect(
      db.query(
        "insert into public.bot_alerts(id, user_id, kind, summary) values ('a2', $1, 'NADA', 'x')",
        [owner],
      ),
    ).rejects.toThrow(/check/);
    await expect(
      db.query(
        "insert into public.bot_alerts(id, user_id, kind, summary) values ('a3', $1, 'BOOKING', 'x')",
        [other],
      ),
    ).rejects.toThrow(/row-level security/);

    await asUser(other);
    for (const table of ["bot_alerts", "push_subscriptions"])
      expect((await db.query(`select * from public.${table}`)).rows).toEqual([]);
    await db.exec("update public.bot_alerts set status = 'ACCEPTED'");
    await asUser(owner);
    expect(
      (await db.query("select status from public.bot_alerts where id = 'a1'")).rows,
    ).toEqual([{ status: "PENDING" }]);
  });
});

describe("días cerrados", () => {
  it("cada cuenta ve y cambia solo sus días cerrados", async () => {
    await asUser(owner);
    await db.query("insert into public.closed_days(user_id,date) values ($1,'2026-12-24'),($1,'2026-12-25')", [owner]);
    expect((await db.query("select date from public.closed_days order by date")).rows).toEqual([
      { date: "2026-12-24" },
      { date: "2026-12-25" },
    ]);
    await asUser(other);
    expect((await db.query("select date from public.closed_days")).rows).toEqual([]);
    await expect(
      db.query("insert into public.closed_days(user_id,date) values ($1,'2026-12-31')", [owner]),
    ).rejects.toThrow();
    await asUser(owner);
    await db.query("delete from public.closed_days where date = '2026-12-25'");
    expect((await db.query("select date from public.closed_days")).rows).toEqual([{ date: "2026-12-24" }]);
  });

  it("rechaza fechas mal escritas", async () => {
    await asUser(owner);
    await expect(
      db.query("insert into public.closed_days(user_id,date) values ($1,'24/12/2026')", [owner]),
    ).rejects.toThrow();
  });
});

describe("ajustes del calendario", () => {
  it("cada cuenta guarda solo lo suyo, y guardar el estilo no borra las horas", async () => {
    await db.exec("reset role; truncate public.schedule_settings;");
    await asUser(owner);
    const save = (columns: string, value: string) =>
      db.query(
        `insert into public.schedule_settings(user_id,${columns}) values ($1,$2) on conflict (user_id) do update set ${columns} = excluded.${columns}`,
        [owner, value],
      );
    await save("weekly", '{"0":[]}');
    await save("style", "espuma");
    expect((await db.query("select style, weekly from public.schedule_settings")).rows).toEqual([
      { style: "espuma", weekly: { "0": [] } },
    ]);
    await expect(save("style", "../otro")).rejects.toThrow();
    await asUser(other);
    expect((await db.query("select style from public.schedule_settings")).rows).toEqual([]);
    await expect(save("style", "cerro")).rejects.toThrow();
  });
});
