import { useState } from 'react'
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
} from 'lucide-react'
import { Empty, Field, Modal, MoneyInput } from '../components'
import { WeekSchedule } from './WeekSchedule'
import { MonthSchedule } from './MonthSchedule'
import { ClientPicker } from './ClientPicker'
import { ClientForm } from './Clients'
import type { PickedSlot } from './WeekSchedule'
import { lastService } from '../quickBook'
import { slotLabel } from '../schedule'
import type {
  Appointment,
  Client,
  PaymentMethod,
  Snapshot,
} from '../data/types'
import { deleteRow, errorMessage, saveRow, useSave } from '../data/useData'
import { supabase } from '../data/supabase'
import {
  addDays,
  appointmentClient,
  clientsToRemind,
  daysSince,
  findConflict,
  isoDate,
  missingClientData,
  readableDate,
  rebookTemplate,
  recurringAppointments,
  services,
  whatsapp,
} from '../domain'

export function AppointmentList({
  appointments,
  data,
  onEdit,
  onDelete,
  onComplete,
  onStop,
}: {
  appointments: Appointment[]
  data: Snapshot
  onEdit: (a: Appointment) => void
  onDelete: (a: Appointment) => void
  onComplete: (a: Appointment) => void
  onStop: (a: Appointment) => void
}) {
  return (
    <div className="appointment-list">
      {appointments.map((a) => {
        const client = appointmentClient(a, data.clients)
        const noData = missingClientData(a, data.clients)
        const link =
          client &&
          whatsapp(
            client.phone,
            data.settings.tpl_confirm,
            client.owner_name,
            readableDate(a.date),
            a.time,
          )
        return (
          <article
            className={`appointment-row${a.status === 'DONE' ? ' completed' : ''}${noData ? ' no-data' : ''}`}
            key={a.id}
          >
            <div className="appointment-time">
              <strong>{a.time}</strong>
              <span>{a.end_time || '1 h'}</span>
            </div>
            <div className="appointment-info">
              <h3>
                {client?.pet_name ?? a.pet_name}
                {a.repeat_every_days && (
                  <Repeat2 size={15} aria-label="Cita recurrente" />
                )}
              </h3>
              <p>{a.service}</p>
              <small>
                {client?.owner_name ?? a.client_name}
                {a.status === 'DONE' && ' · Completada'}
              </small>
              {noData && (
                <span className="no-data-badge">
                  {client ? 'Faltan datos del cliente' : 'Sin cliente'}
                </span>
              )}
              {a.notes && <p className="appointment-notes">{a.notes}</p>}
            </div>
            <div className="row-actions">
              {link && (
                <a
                  className="icon-button"
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Confirmar por WhatsApp a ${a.pet_name}`}
                >
                  <MessageCircle size={18} />
                </a>
              )}
              {a.status !== 'DONE' && (
                <button
                  className="icon-button"
                  aria-label={`Completar cita de ${a.pet_name}`}
                  onClick={() => onComplete(a)}
                >
                  <Check size={19} />
                </button>
              )}
              <button
                className="icon-button"
                aria-label={`Editar cita de ${a.pet_name}`}
                onClick={() => onEdit(a)}
              >
                <Pencil size={17} />
              </button>
              {a.repeat_every_days && (
                <button
                  className="icon-button"
                  aria-label={`Detener recurrencia de ${a.pet_name}`}
                  onClick={() => onStop(a)}
                >
                  <Repeat2 size={17} />
                </button>
              )}
              <button
                className="icon-button danger"
                aria-label={`Eliminar cita de ${a.pet_name}`}
                onClick={() => onDelete(a)}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </article>
        )
      })}
    </div>
  )
}

// Rangos que no se traslapan: cada cliente aparece en un solo grupo.
const REMIND_OPTIONS = [
  { days: 14, before: 21, label: '2 semanas', range: 'entre 2 y 3 semanas' },
  { days: 21, before: 30, label: '3 semanas', range: 'entre 3 semanas y 1 mes' },
  { days: 30, before: undefined, label: '1 mes o más', range: '1 mes o más' },
] as const

/** Clientes que llevan semanas sin bañar a su mascota, con un toque para invitarlos por WhatsApp. */
function ClientsToRemind({
  data,
  onSchedule,
}: {
  data: Snapshot
  onSchedule: (client: Client) => void
}) {
  const [days, setDays] = useState<number>(14)
  const today = isoDate()
  const option = REMIND_OPTIONS.find((o) => o.days === days)!
  const countFor = (o: (typeof REMIND_OPTIONS)[number]) =>
    clientsToRemind(data.clients, data.appointments, today, o.days, o.before)
      .length
  const clients = clientsToRemind(
    data.clients,
    data.appointments,
    today,
    option.days,
    option.before,
  )
    .slice()
    .sort((a, b) => a.last_visit.localeCompare(b.last_visit))
  return (
    <section className="agenda-reminders" aria-labelledby="por-recordar">
      <div className="section-heading">
        <h2 id="por-recordar">Clientes por recordar</h2>
        <span>{clients.length}</span>
      </div>
      <p className="section-description">
        Su última visita fue hace {option.range} y no tienen cita pendiente.
        Cada mensaje se manda con un toque, desde tu WhatsApp.
      </p>
      <div
        className="view-toggle"
        role="group"
        aria-label="Tiempo sin visita"
      >
        {REMIND_OPTIONS.map((o) => (
          <button
            type="button"
            key={o.days}
            aria-pressed={days === o.days}
            onClick={() => setDays(o.days)}
          >
            {o.label} ({countFor(o)})
          </button>
        ))}
      </div>
      {!clients.length ? (
        <Empty>Nadie por recordar con este tiempo.</Empty>
      ) : (
        clients.map((client) => {
          const link = whatsapp(
            client.phone,
            rebookTemplate(client),
            client.owner_name,
          )
          return (
            <div className="reminder-row" key={client.id}>
              <div>
                <h3>{client.pet_name}</h3>
                <p>{client.owner_name}</p>
                <small>
                  Hace {daysSince(client.last_visit, today)} días ·{' '}
                  {readableDate(client.last_visit)}
                </small>
              </div>
              <button
                className="icon-button"
                aria-label={`Agendar otra vez a ${client.pet_name}`}
                onClick={() => onSchedule(client)}
              >
                <CalendarPlus size={19} />
              </button>
              {link ? (
                <a
                  className="icon-button"
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Invitar a otro baño a ${client.owner_name}`}
                >
                  <MessageCircle size={20} />
                </a>
              ) : (
                <a className="text-button" href="#clientes">
                  Añadir teléfono
                </a>
              )}
            </div>
          )
        })
      )}
    </section>
  )
}

export function Agenda({
  data,
  uid,
  initialNew = false,
  initialClientId,
}: {
  data: Snapshot
  uid: string
  initialNew?: boolean
  /** Cliente para "Agendar otra vez": se elige el horario y la cita sale con él. */
  initialClientId?: string
}) {
  const [date, setDate] = useState(isoDate())
  const [view, setView] = useState<'mes' | 'semana' | 'dia'>('mes')
  // Cliente que espera horario ("Agendar otra vez") y alta de cliente nuevo desde una cita.
  const [booking, setBooking] = useState<Client | null>(
    () => data.clients.find((c) => c.id === initialClientId) ?? null,
  )
  const [bookingFor, setBookingFor] = useState<string | undefined>()
  const [newClient, setNewClient] = useState<{ slot: PickedSlot | null } | null>(
    null,
  )
  const pickSlot = ({ date: day, slot }: PickedSlot) => {
    setDate(day)
    setPreset({ time: slot.time, end: slot.end })
    setBookingFor(booking?.id)
    setBooking(null)
    setEditing('new')
  }
  const [preset, setPreset] = useState<{ time: string; end: string } | null>(
    null,
  )
  const [editing, setEditing] = useState<Appointment | 'new' | null>(
    initialNew ? 'new' : null,
  )
  const [action, setAction] = useState<{
    a: Appointment
    type: 'delete' | 'complete' | 'stop'
  } | null>(null)
  // Al completar una cita se puede registrar el cobro en el mismo paso.
  const [charge, setCharge] = useState<{
    register: boolean
    amount: string
    method: PaymentMethod
  }>({ register: true, amount: '', method: 'CASH' })
  const save = useSave(uid)
  const dayAppointments = data.appointments
    .filter((a) => a.date === date)
    .sort((a, b) => a.time.localeCompare(b.time))
  const weekStart = addDays(
    date,
    -((new Date(`${date}T12:00:00`).getDay() + 6) % 7),
  )
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Agenda</h1>
          <p>Un espacio para cada colita.</p>
        </div>
        <button
          className="primary"
          onClick={() => {
            setPreset(null)
            setBookingFor(booking?.id)
            setBooking(null)
            setEditing('new')
          }}
        >
          <Plus size={18} />
          Nueva cita
        </button>
      </div>
      {booking && (
        <div className="booking-banner" role="status">
          <CalendarPlus size={18} aria-hidden="true" />
          <p>
            Agendando a <strong>{booking.pet_name}</strong> ·{' '}
            {booking.owner_name}. Toca un horario libre.
          </p>
          <button
            type="button"
            className="text-button"
            onClick={() => setBooking(null)}
          >
            Cancelar
          </button>
        </div>
      )}
      <div className="view-toggle" role="group" aria-label="Vista de la agenda">
        <button
          type="button"
          aria-pressed={view === 'mes'}
          onClick={() => setView('mes')}
        >
          Mes
        </button>
        <button
          type="button"
          aria-pressed={view === 'semana'}
          onClick={() => setView('semana')}
        >
          Semana
        </button>
        <button
          type="button"
          aria-pressed={view === 'dia'}
          onClick={() => setView('dia')}
        >
          Día
        </button>
      </div>
      {view === 'mes' && (
        <MonthSchedule
          closedDays={data.closedDays}
          appointments={data.appointments}
          clients={data.clients}
          date={date}
          onDateChange={setDate}
          onPick={pickSlot}
          onOpenDay={(day) => {
            setDate(day)
            setView('dia')
          }}
        />
      )}
      {view === 'semana' && (
        <WeekSchedule
          wide
          closedDays={data.closedDays}
          appointments={data.appointments}
          clients={data.clients}
          date={date}
          onDateChange={setDate}
          onPick={pickSlot}
          onOpen={(a) => {
            setDate(a.date)
            setView('dia')
          }}
        />
      )}
      {view === 'dia' && (
        <>
          <div className="date-toolbar">
            <button
              className="icon-button"
              aria-label="Semana anterior"
              onClick={() => setDate(addDays(date, -7))}
            >
              <ChevronLeft />
            </button>
            <input
              aria-label="Fecha de la agenda"
              type="date"
              value={date}
              onChange={(event) => {
                if (event.target.value) setDate(event.target.value)
              }}
            />
            <button
              className="icon-button"
              aria-label="Semana siguiente"
              onClick={() => setDate(addDays(date, 7))}
            >
              <ChevronRight />
            </button>
            <button className="text-button" onClick={() => setDate(isoDate())}>
              Hoy
            </button>
          </div>
          <div className="week-strip">
            {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map(
              (day) => (
                <button
                  aria-pressed={day === date}
                  key={day}
                  onClick={() => setDate(day)}
                >
                  <span>
                    {new Date(`${day}T12:00:00`).toLocaleDateString('es-MX', {
                      weekday: 'short',
                    })}
                  </span>
                  <strong>{Number(day.slice(-2))}</strong>
                  <span className="day-count">
                    {data.appointments.filter((a) => a.date === day).length || '·'}
                  </span>
                </button>
              ),
            )}
          </div>
          <div className="section-heading">
            <h2>{readableDate(date)}</h2>
            <span>{dayAppointments.length} citas</span>
          </div>
          <AppointmentList
            appointments={dayAppointments}
            data={data}
            onEdit={setEditing}
            onDelete={(a) => {
              save.reset()
              setAction({ a, type: 'delete' })
            }}
            onComplete={(a) => {
              save.reset()
              const price = services.find(([name]) => name === a.service)?.[1]
              setCharge({
                register: true,
                amount: price ? String(price) : '',
                method: 'CASH',
              })
              setAction({ a, type: 'complete' })
            }}
            onStop={(a) => {
              save.reset()
              setAction({ a, type: 'stop' })
            }}
          />
          {!dayAppointments.length && (
            <Empty>
              Un día con espacio para algo bueno.
              <button
                className="text-button"
                onClick={() => {
                  setPreset(null)
                  setEditing('new')
                }}
              >
                Agendar una cita
              </button>
            </Empty>
          )}
        </>
      )}
      <ClientsToRemind
        data={data}
        onSchedule={(client) => {
          setBooking(client)
          if (view === 'dia') setView('mes')
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      />
      {editing && (
        <AppointmentForm
          data={data}
          uid={uid}
          date={date}
          preset={preset}
          appointment={editing === 'new' ? undefined : editing}
          initialClientId={editing === 'new' ? bookingFor : undefined}
          onNewClient={(slot) => {
            setEditing(null)
            setNewClient({ slot })
          }}
          close={() => setEditing(null)}
        />
      )}
      {newClient && (
        <ClientForm
          closedDays={data.closedDays}
          clients={data.clients}
          appointments={data.appointments}
          uid={uid}
          initialSlot={newClient.slot}
          close={() => setNewClient(null)}
        />
      )}
      {action && (
        <Modal
          title={
            action.type === 'complete'
              ? '¿Marcar como completada?'
              : action.type === 'stop'
                ? '¿Detener citas recurrentes?'
                : '¿Eliminar esta cita?'
          }
          close={() => setAction(null)}
          busy={save.isPending}
        >
          <p>
            {action.a.pet_name} · {readableDate(action.a.date)} ·{' '}
            {action.a.time}
          </p>
          <p>
            {action.type === 'complete'
              ? 'Se actualizará la última visita del cliente.'
              : action.type === 'stop'
                ? 'Se eliminarán las citas pendientes de esta serie a partir de hoy. Las visitas completadas se conservarán.'
                : 'Se eliminará esta cita de todos tus dispositivos.'}
          </p>
          {action.type === 'complete' && (
            <fieldset className="charge-box" disabled={save.isPending}>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={charge.register}
                  onChange={(event) =>
                    setCharge({ ...charge, register: event.target.checked })
                  }
                />
                Registrar el ingreso de este servicio
              </label>
              {charge.register && (
                <>
                  <Field label="Monto cobrado">
                    <MoneyInput
                      inputMode="decimal"
                      value={charge.amount}
                      onChange={(event) =>
                        setCharge({ ...charge, amount: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Forma de pago">
                    <select
                      value={charge.method}
                      onChange={(event) =>
                        setCharge({
                          ...charge,
                          method: event.target.value as PaymentMethod,
                        })
                      }
                    >
                      <option value="CASH">Efectivo</option>
                      <option value="TRANSFER">
                        Transferencia (incluye tarjeta)
                      </option>
                    </select>
                  </Field>
                </>
              )}
            </fieldset>
          )}
          {save.error && (
            <p className="error" role="alert">
              {errorMessage(save.error)}
            </p>
          )}
          <div className="form-actions">
            <button
              className="secondary"
              disabled={save.isPending}
              onClick={() => setAction(null)}
            >
              Cancelar
            </button>
            <button
              className="primary"
              disabled={save.isPending}
              onClick={() =>
                save.mutate(
                  async () => {
                    if (action.type === 'delete')
                      await deleteRow('appointments', action.a.id, uid)
                    else if (action.type === 'complete') {
                      const amount = Math.round(Number(charge.amount) * 100) / 100
                      if (charge.register && !(amount > 0))
                        throw new Error('Escribe cuánto cobraste o desmarca el ingreso.')
                      await saveRow('appointments', {
                        ...action.a,
                        status: 'DONE',
                        updated_at: new Date().toISOString(),
                      })
                      if (charge.register)
                        await saveRow('transactions', {
                          id: crypto.randomUUID(),
                          user_id: uid,
                          type: 'IN',
                          amount,
                          concept: action.a.service || 'Baño',
                          detail: `${action.a.pet_name} · ${action.a.client_name}`.trim(),
                          date: `${isoDate()}T${new Date().toTimeString().slice(0, 5)}`,
                          payment_method: charge.method,
                          updated_at: new Date().toISOString(),
                        })
                    }
                    else {
                      const { error } = await supabase!.rpc(
                        'washdog_stop_series',
                        {
                          p_series_id: action.a.series_id!,
                          p_today: isoDate(),
                        },
                      )
                      if (error) throw error
                    }
                  },
                  { onSuccess: () => setAction(null) },
                )
              }
            >
              {save.isPending ? 'Guardando…' : 'Confirmar'}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

export function AppointmentForm({
  data,
  uid,
  date,
  preset,
  appointment,
  initialClientId,
  onNewClient,
  onSaved,
  close,
}: {
  data: Snapshot
  uid: string
  date: string
  preset?: { time: string; end: string } | null
  appointment?: Appointment
  initialClientId?: string
  /** Abre el alta de cliente pegando su mensaje, con el horario ya elegido. */
  onNewClient?: (slot: PickedSlot | null) => void
  /** Se llama cuando la cita quedó guardada (p. ej. para aceptar una solicitud). */
  onSaved?: () => void
  close: () => void
}) {
  const [validation, setValidation] = useState('')
  const [id] = useState(() => appointment?.id ?? crypto.randomUUID())
  const [seriesId] = useState(
    () => appointment?.series_id ?? crypto.randomUUID(),
  )
  const save = useSave(uid)
  const linked = appointment && appointmentClient(appointment, data.clients)
  const [clientId, setClientId] = useState(linked?.id ?? initialClientId ?? '')
  const client = data.clients.find((c) => c.id === clientId)
  const serviceFor = (c: Client | undefined) =>
    appointment?.service ??
    (c && lastService(c, data.appointments)) ??
    services[0][0]
  const [service, setService] = useState(() => serviceFor(client))
  // Con horario del calendario la fecha y las horas ya están puestas; se pueden cambiar.
  const [editTime, setEditTime] = useState(!preset || Boolean(appointment))
  return (
    <Modal
      title={appointment ? 'Editar cita' : 'Una cita, una colita feliz'}
      close={close}
      busy={save.isPending}
    >
      {!data.clients.length && (
        <Empty>Primero añade un cliente desde la sección Clientes.</Empty>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setValidation('')
          const form = new FormData(event.currentTarget)
          if (!client) {
            setValidation(
              'Selecciona un cliente disponible para guardar la cita.',
            )
            return
          }
          const every = Number(form.get('repeat')) || null
          const base: Appointment = {
            id,
            user_id: uid,
            client_id: client.id,
            client_name: client.owner_name,
            pet_name: client.pet_name,
            service: String(form.get('service')),
            time: String(form.get('time')),
            end_time: String(form.get('end')),
            date: String(form.get('date')),
            notes: String(form.get('notes')).trim(),
            status: appointment?.status ?? 'SCHEDULED',
            repeat_every_days: appointment
              ? appointment.repeat_every_days
              : every,
            series_id: appointment
              ? appointment.series_id
              : every
                ? seriesId
                : null,
            updated_at: new Date().toISOString(),
          }
          if (base.end_time <= base.time) {
            setValidation(
              'La hora de salida debe ser posterior a la de llegada.',
            )
            return
          }
          const rows = appointment ? [base] : recurringAppointments(base)
          const conflict = rows
            .map((row) => findConflict(row, data.appointments))
            .find(Boolean)
          if (conflict) {
            setValidation(
              `Ese horario coincide con ${conflict.pet_name} el ${readableDate(conflict.date)} a las ${conflict.time}.`,
            )
            return
          }
          save.mutate(
            async () => {
              const { data: saved, error } = await supabase!
                .from('appointments')
                .upsert(rows)
                .select('id')
              if (error) throw error
              if (saved?.length !== rows.length)
                throw new Error('WASHDOG_STALE')
            },
            {
              onSuccess: () => {
                onSaved?.()
                close()
              },
            },
          )
        }}
      >
        <fieldset disabled={save.isPending}>
          {appointment && linked ? (
            <Field label="Mascota y cliente">
              <select
                name="client"
                required
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
              >
                <option value="" disabled>
                  Selecciona un cliente
                </option>
                {clientId && !client && (
                  <option value={clientId} disabled>
                    Cliente eliminado
                  </option>
                )}
                {[...data.clients]
                  .sort((a, b) => a.pet_name.localeCompare(b.pet_name, 'es'))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.pet_name} · {c.owner_name}
                    </option>
                  ))}
              </select>
            </Field>
          ) : (
            <div className="field">
              <span>Mascota y cliente</span>
              <ClientPicker
                clients={data.clients}
                appointments={data.appointments}
                value={client}
                onChange={(c) => {
                  setClientId(c?.id ?? '')
                  setService(serviceFor(c))
                }}
                onNewClient={
                  onNewClient &&
                  (() =>
                    onNewClient(
                      appointment
                        ? {
                            date: appointment.date,
                            slot: {
                              time: appointment.time,
                              end: appointment.end_time || appointment.time,
                            },
                          }
                        : preset
                          ? { date, slot: { time: preset.time, end: preset.end } }
                          : null,
                    ))
                }
              />
            </div>
          )}
          <Field label="Servicio">
            <select
              name="service"
              value={service}
              onChange={(event) => setService(event.target.value)}
            >
              {appointment &&
                !services.some(([name]) => name === appointment.service) && (
                  <option>{appointment.service}</option>
                )}
              {!appointment &&
                !services.some(([name]) => name === service) && (
                  <option>{service}</option>
                )}
              {services.map(([name]) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </Field>
          {!editTime && preset && (
            <div className="picked-time">
              <div>
                <strong>{readableDate(date)}</strong>
                <small>
                  {slotLabel(preset.time)} – {slotLabel(preset.end)}
                </small>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => setEditTime(true)}
              >
                Cambiar
              </button>
            </div>
          )}
          <div hidden={!editTime}>
          <Field label="Fecha">
            <input
              type="date"
              name="date"
              required
              defaultValue={appointment?.date ?? date}
            />
          </Field>
          <div className="form-grid">
            <Field label="Llegada">
              <input
                type="time"
                name="time"
                required
                defaultValue={appointment?.time ?? preset?.time ?? '09:00'}
              />
            </Field>
            <Field label="Salida">
              <input
                type="time"
                name="end"
                required
                defaultValue={appointment?.end_time || preset?.end || '10:00'}
              />
            </Field>
          </div>
          </div>
          {!appointment && (
            <Field label="Repetir">
              <select name="repeat">
                <option value="">Una sola vez</option>
                <option value="7">Cada semana</option>
                <option value="14">Cada 2 semanas</option>
                <option value="21">Cada 3 semanas</option>
                <option value="30">Cada 30 días</option>
              </select>
            </Field>
          )}
          {appointment?.series_id && (
            <p className="muted">
              Este cambio se aplica solamente a esta cita.
            </p>
          )}
          <Field label="Notas">
            <textarea
              name="notes"
              rows={3}
              maxLength={1500}
              defaultValue={appointment?.notes}
            />
          </Field>
          {(validation || save.error) && (
            <p className="error" role="alert">
              {validation || errorMessage(save.error)}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="secondary" onClick={close}>
              Cancelar
            </button>
            <button className="primary" type="submit" disabled={!client}>
              {save.isPending ? 'Guardando…' : 'Guardar cita'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}
