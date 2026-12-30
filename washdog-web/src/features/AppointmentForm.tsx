import { useState } from 'react'
import { Field, Modal, Empty } from '../components'
import { ClientPicker } from './ClientPicker'
import type { PickedSlot } from './WeekSchedule'
import { lastService } from '../quickBook'
import { groupSlots, slotLabel, slotsForDate, type Slot } from '../schedule'
import type { Appointment, Client, Snapshot } from '../data/types'
import { errorMessage, useSave } from '../data/useData'
import { supabase } from '../data/supabase'
import {
  appointmentClient,
  endOf,
  findConflict,
  isoDate,
  readableDate,
  recurringAppointments,
  services,
} from '../domain'

/** Un horario de la tabla como cita sin datos, para saber si choca con otra. */
const probe = (date: string, slot: Slot): Appointment => ({
  id: `probe-${date}-${slot.time}`,
  user_id: '',
  client_id: '',
  client_name: '',
  pet_name: '',
  service: '',
  date,
  time: slot.time,
  end_time: slot.end,
  status: 'SCHEDULED',
  notes: '',
  repeat_every_days: null,
  series_id: null,
  updated_at: '',
})

/**
 * Alta o edición de una cita. En una cita nueva se pueden tocar varios
 * horarios del día para el mismo cliente: los seguidos se guardan como una
 * sola cita larga y los sueltos como citas aparte, todo en un solo guardado.
 */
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
  const [repeat, setRepeat] = useState('')

  // Cita nueva: día y horarios de la tabla elegidos (vacío = hora a mano).
  const [day, setDay] = useState(date)
  const [picked, setPicked] = useState<string[]>(() =>
    !appointment && preset && slotsForDate(date, data.weekly).some((s) => s.time === preset.time)
      ? [preset.time]
      : [],
  )
  const closedDays = data.closedDays
  const dayClosed = closedDays.includes(day)
  const today = isoDate()
  const now = new Date().toTimeString().slice(0, 5)
  const daySlots = dayClosed ? [] : slotsForDate(day, data.weekly)
  const blocks = groupSlots(day, picked, data.weekly)
  const toggle = (time: string) =>
    setPicked((list) =>
      list.includes(time) ? list.filter((t) => t !== time) : [...list, time],
    )
  const manual = Boolean(appointment) || !picked.length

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
          const every = Number(repeat) || null
          const rowDate = appointment ? String(form.get('date')) : day
          if (
            closedDays.includes(rowDate) &&
            (!appointment || rowDate !== appointment.date)
          ) {
            setValidation(
              'Ese día está cerrado. Ábrelo en Horario (toca el número del día) o elige otra fecha.',
            )
            return
          }
          const times: Slot[] = manual
            ? [{ time: String(form.get('time')), end: String(form.get('end')) }]
            : blocks
          const rows = times.flatMap((t, i) => {
            const base: Appointment = {
              id: i === 0 ? id : crypto.randomUUID(),
              user_id: uid,
              client_id: client.id,
              client_name: client.owner_name,
              pet_name: client.pet_name,
              service: String(form.get('service')),
              time: t.time,
              end_time: t.end,
              date: rowDate,
              notes: String(form.get('notes')).trim(),
              status: appointment?.status ?? 'SCHEDULED',
              repeat_every_days: appointment
                ? appointment.repeat_every_days
                : every,
              series_id: appointment
                ? appointment.series_id
                : every
                  ? i === 0
                    ? seriesId
                    : crypto.randomUUID()
                  : null,
              updated_at: new Date().toISOString(),
            }
            if (appointment) return [base]
            // La primera cita debe caber; de las repeticiones se saltan las ocupadas.
            return recurringAppointments(base, closedDays).filter(
              (row, n) => n === 0 || !findConflict(row, data.appointments),
            )
          })
          if (rows.some((r) => r.end_time <= r.time)) {
            setValidation(
              'La hora de salida debe ser posterior a la de llegada.',
            )
            return
          }
          const conflict = rows
            .map((row) => findConflict(row, data.appointments))
            .find(Boolean)
          if (conflict) {
            setValidation(
              `Ese horario coincide con ${conflict.pet_name} el ${readableDate(conflict.date)} a las ${slotLabel(conflict.time)}.`,
            )
            return
          }
          save.mutate(
            async () => {
              // Un solo envío: si una cita choca, no se guarda ninguna.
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
                              end: endOf(appointment),
                            },
                          }
                        : blocks[0]
                          ? { date: day, slot: blocks[0] }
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
          {appointment ? (
            <Field label="Fecha">
              <input
                type="date"
                name="date"
                required
                defaultValue={appointment.date}
              />
            </Field>
          ) : (
            <>
              <Field label="Fecha">
                <input
                  type="date"
                  name="date"
                  required
                  value={day}
                  onChange={(event) => {
                    if (!event.target.value) return
                    setDay(event.target.value)
                    setPicked([])
                  }}
                />
              </Field>
              <div className="field">
                <span>Horarios</span>
                {dayClosed ? (
                  <p className="muted">Ese día está cerrado.</p>
                ) : !daySlots.length ? (
                  <p className="muted">
                    Ese día no hay horarios fijos; pon la hora abajo.
                  </p>
                ) : (
                  <>
                    <div
                      className="slot-chips"
                      role="group"
                      aria-label="Horarios del día"
                    >
                      {daySlots.map((s) => {
                        const on = picked.includes(s.time)
                        const taken = findConflict(probe(day, s), data.appointments)
                        const past =
                          day < today || (day === today && s.time < now)
                        return (
                          <button
                            type="button"
                            key={s.time}
                            className={`slot-chip${on ? ' on' : ''}${taken ? ' taken' : ''}`}
                            aria-pressed={on}
                            disabled={!on && (Boolean(taken) || past)}
                            title={taken ? `Ocupado: ${taken.pet_name}` : undefined}
                            onClick={() => toggle(s.time)}
                          >
                            {slotLabel(s.time)}
                          </button>
                        )
                      })}
                    </div>
                    <small className="muted">
                      {!picked.length
                        ? 'Toca uno o varios horarios para el mismo cliente, o pon la hora a mano.'
                        : blocks.length === 1
                          ? `Una cita: ${slotLabel(blocks[0].time)} – ${slotLabel(blocks[0].end)}.`
                          : `${blocks.length} citas: ${blocks
                              .map((b) => `${slotLabel(b.time)} – ${slotLabel(b.end)}`)
                              .join(', ')}.`}
                    </small>
                  </>
                )}
              </div>
            </>
          )}
          {manual && (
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
          )}
          {!appointment && (
            <Field label="Repetir">
              <select
                name="repeat"
                value={repeat}
                onChange={(event) => setRepeat(event.target.value)}
              >
                <option value="">Una sola vez</option>
                <option value="7">Cada semana</option>
                <option value="14">Cada 2 semanas</option>
                <option value="21">Cada 3 semanas</option>
                <option value="28">Cada 4 semanas</option>
              </select>
            </Field>
          )}
          {repeat && (
            <p className="muted">
              Se saltan los días cerrados y los horarios ya ocupados.
            </p>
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
              {save.isPending
                ? 'Guardando…'
                : blocks.length > 1 && !manual
                  ? `Guardar ${blocks.length} citas`
                  : 'Guardar cita'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}
