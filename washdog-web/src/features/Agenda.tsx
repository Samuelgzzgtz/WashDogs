import { useState } from 'react'
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Plus,
} from 'lucide-react'
import { Empty } from '../components'
import { WeekSchedule } from './WeekSchedule'
import { MonthSchedule } from './MonthSchedule'
import { ClientForm } from './Clients'
import { AppointmentForm } from './AppointmentForm'
import { AppointmentList, useAppointmentActions } from './AppointmentActions'
import type { PickedSlot } from './WeekSchedule'
import type { Client, Snapshot } from '../data/types'
import {
  addDays,
  clientsToRemind,
  daysSince,
  isoDate,
  readableDate,
  rebookTemplate,
  whatsapp,
} from '../domain'

// Para quien importaba el formulario desde aquí.
export { AppointmentForm }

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
  const [editing, setEditing] = useState<'new' | null>(
    initialNew ? 'new' : null,
  )
  const actions = useAppointmentActions(data, uid)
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
          weekly={data.weekly}
          appointments={data.appointments}
          clients={data.clients}
          date={date}
          onDateChange={setDate}
          onPick={pickSlot}
          onOpenAppointment={actions.onOpen}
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
          weekly={data.weekly}
          appointments={data.appointments}
          clients={data.clients}
          date={date}
          onDateChange={setDate}
          onPick={pickSlot}
          onOpen={actions.onOpen}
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
            {...actions}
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
          initialClientId={bookingFor}
          onNewClient={(slot) => {
            setEditing(null)
            setNewClient({ slot })
          }}
          close={() => setEditing(null)}
        />
      )}
      {actions.element}
      {newClient && (
        <ClientForm
          closedDays={data.closedDays}
          weekly={data.weekly}
          clients={data.clients}
          appointments={data.appointments}
          uid={uid}
          initialSlot={newClient.slot}
          close={() => setNewClient(null)}
        />
      )}
    </>
  )
}
