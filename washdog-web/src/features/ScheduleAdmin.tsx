import { useState } from 'react'
import {
  Check,
  Copy,
  CalendarOff,
  Clock,
  Lock,
  Palette,
  ExternalLink,
  Share2,
  X,
} from 'lucide-react'
import type { Appointment, ScheduleRequest, Snapshot } from '../data/types'
import {
  errorMessage,
  saveRow,
  setDayClosed,
  useSave,
} from '../data/useData'
import { answerRequest, useRequests } from '../data/useRequests'
import { Empty, Modal } from '../components'
import { HELD_CLIENT, daysSince, findConflict, isoDate } from '../domain'
import { slotLabel, slotsForDate, type Slot, type Weekly } from '../schedule'
import { PUBLIC_SCHEDULE_URL, longDate } from '../publicSchedule'
import { MonthSchedule } from './MonthSchedule'
import { HoursEditor, StylePicker } from './ScheduleEditor'
import { AppointmentForm } from './AppointmentForm'
import { useAppointmentActions } from './AppointmentActions'
import { ClientForm } from './Clients'
import type { PickedSlot } from './WeekSchedule'

const sinceLabel = (created: string) => {
  const minutes = Math.round((Date.now() - new Date(created).getTime()) / 60000)
  if (minutes < 1) return 'hace un momento'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = daysSince(created.slice(0, 10), isoDate())
  return `hace ${days} día${days === 1 ? '' : 's'}`
}

/**
 * Cita que ocupa el horario ya, sin cliente; los datos se ponen después. Lleva
 * el id de la solicitud para que reintentar no aparte dos veces.
 */
function heldAppointment(id: string, uid: string, date: string, slot: Slot): Appointment {
  return {
    id,
    user_id: uid,
    client_id: '',
    client_name: HELD_CLIENT,
    pet_name: 'Apartado',
    service: 'Baño',
    date,
    time: slot.time,
    end_time: slot.end,
    status: 'SCHEDULED',
    notes: 'Apartado desde la página de horarios. Falta poner al cliente.',
    repeat_every_days: null,
    series_id: null,
    updated_at: new Date().toISOString(),
  }
}

/** La cita que ya ocupa el horario pedido, si alguien lo agendó mientras tanto. */
function takenBy(
  request: ScheduleRequest,
  appointments: Appointment[],
  weekly: Weekly,
) {
  const slot = slotsForDate(request.requested_date, weekly).find(
    (s) => s.time === request.requested_time,
  )
  if (!slot) return undefined
  return findConflict(
    {
      id: `request-${request.id}`,
      user_id: request.user_id,
      client_id: '',
      client_name: '',
      pet_name: '',
      service: '',
      date: request.requested_date,
      time: slot.time,
      end_time: slot.end,
      status: 'SCHEDULED',
      notes: '',
      repeat_every_days: null,
      series_id: null,
      updated_at: '',
    },
    appointments,
  )
}

/**
 * Pantalla del negocio para la página pública de horarios: el link para
 * mandar a los clientes, las solicitudes que llegan desde ahí (aceptar o
 * descartar) y el calendario del mes para agendar o cancelar citas.
 */
export function ScheduleAdmin({ data, uid }: { data: Snapshot; uid: string }) {
  const publicUrl = PUBLIC_SCHEDULE_URL
  const requestsQuery = useRequests(uid)
  const requests = requestsQuery.data ?? []
  const save = useSave(uid)
  const today = isoDate()
  const [date, setDate] = useState(today)
  const [copied, setCopied] = useState(false)
  // Cita nueva desde una solicitud o desde un horario libre del calendario.
  const [booking, setBooking] = useState<{
    slot: PickedSlot
    request?: ScheduleRequest
  } | null>(null)
  const [newClient, setNewClient] = useState<{
    slot: PickedSlot | null
    request?: ScheduleRequest
    /** Cita apartada que se reemplaza al registrar al cliente. */
    replace?: string
  } | null>(null)
  const actions = useAppointmentActions(data, uid)
  const [dayMenu, setDayMenu] = useState<string | null>(null)
  const [editing, setEditing] = useState<'horas' | 'estilo' | null>(null)
  const closedDays = data.closedDays
  const upcomingClosed = closedDays.filter((d) => d >= today).sort()

  const accept = (request?: ScheduleRequest) => {
    if (request) save.mutate(() => answerRequest(request, 'ACCEPTED'))
  }
  // Visto bueno de un toque: el horario se ocupa ya y se tacha en la página.
  const hold = (request: ScheduleRequest) => {
    const picked = slotOf(request)
    if (!picked) return
    save.mutate(async () => {
      await saveRow(
        'appointments',
        heldAppointment(request.id, uid, picked.date, picked.slot),
      )
      await answerRequest(request, 'ACCEPTED')
    })
  }
  const dismiss = (request: ScheduleRequest) =>
    save.mutate(() => answerRequest(request, 'REJECTED'))
  const slotOf = (request: ScheduleRequest): PickedSlot | null => {
    const slot = slotsForDate(request.requested_date, data.weekly).find(
      (s) => s.time === request.requested_time,
    )
    return slot ? { date: request.requested_date, slot } : null
  }

  const share = async () => {
    const text = `¡Hola! 🐶 Aquí puedes ver los horarios disponibles de WashDog y pedir el tuyo: ${publicUrl}`
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Horarios WashDog', text, url: publicUrl })
        return
      } catch {
        // El usuario cerró el menú de compartir.
        return
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Horario</h1>
          <p>Lo que ven tus clientes y lo que te piden.</p>
        </div>
      </div>

      <section className="share-card" aria-labelledby="pagina-clientes">
        <div>
          <h2 id="pagina-clientes">Página para clientes</h2>
          <p>
            Mándales este link en lugar de la imagen. Ven los horarios libres en
            vivo y te piden el suyo por WhatsApp.
          </p>
          <a className="share-url" href={publicUrl} target="_blank" rel="noreferrer">
            {publicUrl.replace(/^https?:\/\//, '')}
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
        <div className="share-actions">
          <button type="button" className="primary" onClick={share}>
            <Share2 size={17} />
            Compartir
          </button>
          <button type="button" className="secondary" onClick={copy}>
            {copied ? <Check size={17} /> : <Copy size={17} />}
            {copied ? 'Copiado' : 'Copiar link'}
          </button>
        </div>
      </section>

      <section aria-labelledby="solicitudes">
        <div className="section-heading">
          <h2 id="solicitudes">Solicitudes</h2>
          <span>{requests.length}</span>
        </div>
        <p className="section-description">
          Alguien tocó "Pedir por WhatsApp" en la página. Nada se ocupa sin tu
          visto bueno: <strong>Apartar</strong> tacha el horario al instante y
          pones al cliente después; <strong>Agendar</strong> lo registra ya con
          sus datos (pegando su mensaje).
        </p>
        {requestsQuery.isError && (
          <p className="error" role="alert">
            No se pudieron cargar las solicitudes.
          </p>
        )}
        {!requests.length ? (
          <Empty>Sin solicitudes por ahora.</Empty>
        ) : (
          <div className="request-list">
            {requests.map((r) => {
              const taken = takenBy(r, data.appointments, data.weekly)
              return (
                <article className="request-row" key={r.id}>
                  <div>
                    <h3>{longDate(r.requested_date)}</h3>
                    <p>{slotLabel(r.requested_time)}</p>
                    <small>
                      {taken
                        ? `Ya lo ocupa ${taken.pet_name}`
                        : slotOf(r)
                          ? `Pedido ${sinceLabel(r.created_at)}`
                          : 'Ya quitaste esa hora de tu horario'}
                    </small>
                  </div>
                  <div className="row-actions">
                    {!taken && slotOf(r) && (
                      <>
                        <button
                          type="button"
                          className="primary small"
                          disabled={save.isPending}
                          onClick={() => hold(r)}
                          title="Ocupa el horario ya; los datos los pones después"
                        >
                          <Lock size={15} />
                          Apartar
                        </button>
                        <button
                          type="button"
                          className="secondary small"
                          disabled={save.isPending}
                          onClick={() => setBooking({ slot: slotOf(r)!, request: r })}
                        >
                          <Check size={16} />
                          Agendar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Descartar solicitud del ${longDate(r.requested_date)} a las ${slotLabel(r.requested_time)}`}
                      disabled={save.isPending}
                      onClick={() => dismiss(r)}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
        {save.error && (
          <p className="error" role="alert">
            {errorMessage(save.error)}
          </p>
        )}
      </section>

      <section aria-labelledby="calendario-admin" className="admin-calendar">
        <div className="section-heading">
          <h2 id="calendario-admin">Calendario</h2>
        </div>
        <p className="section-description">
          Toca un horario libre para agendar, una cita para verla o cancelarla, y
          el <strong>número del día</strong> para cerrarlo (vacaciones, festivos).
        </p>
        <div className="calendar-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => setEditing('horas')}
          >
            <Clock size={17} />
            Cambiar horas
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => setEditing('estilo')}
          >
            <Palette size={17} />
            Cambiar estilo
          </button>
        </div>
        {upcomingClosed.length > 0 && (
          <div className="closed-chips" aria-label="Días cerrados">
            <CalendarOff size={16} aria-hidden="true" />
            {upcomingClosed.map((d) => (
              <button
                type="button"
                key={d}
                className="closed-chip"
                onClick={() => {
                  save.reset()
                  setDayMenu(d)
                }}
              >
                {longDate(d)}
              </button>
            ))}
          </div>
        )}
        <MonthSchedule
          closedDays={closedDays}
          weekly={data.weekly}
          onDayMenu={(d) => {
            save.reset()
            setDayMenu(d)
          }}
          appointments={data.appointments}
          clients={data.clients}
          date={date}
          onDateChange={setDate}
          requested={requests.map((r) => ({
            date: r.requested_date,
            time: r.requested_time,
          }))}
          onPick={(slot) => {
            const request = requests.find(
              (r) =>
                r.requested_date === slot.date &&
                r.requested_time === slot.slot.time,
            )
            setBooking({ slot, request })
          }}
          onOpenAppointment={actions.onOpen}
        />
      </section>

      {booking && (
        <AppointmentForm
          data={data}
          uid={uid}
          date={booking.slot.date}
          preset={{ time: booking.slot.slot.time, end: booking.slot.slot.end }}
          onSaved={() => accept(booking.request)}
          onNewClient={(slot) => {
            setNewClient({ slot, request: booking.request })
            setBooking(null)
          }}
          close={() => setBooking(null)}
        />
      )}
      {newClient && (
        <ClientForm
          closedDays={closedDays}
          weekly={data.weekly}
          clients={data.clients}
          appointments={data.appointments}
          uid={uid}
          initialSlot={newClient.slot}
          replaceAppointmentId={newClient.replace}
          onSaved={() => accept(newClient.request)}
          close={() => setNewClient(null)}
        />
      )}
      {actions.element}
      {editing === 'horas' && (
        <HoursEditor data={data} uid={uid} close={() => setEditing(null)} />
      )}
      {editing === 'estilo' && (
        <StylePicker data={data} uid={uid} close={() => setEditing(null)} />
      )}
      {dayMenu && (() => {
        const isClosed = closedDays.includes(dayMenu)
        const dayAppointments = data.appointments.filter((a) => a.date === dayMenu)
        return (
          <Modal
            title={longDate(dayMenu).replace(/^./, (c) => c.toUpperCase())}
            close={() => setDayMenu(null)}
            busy={save.isPending}
          >
            <p>
              {isClosed
                ? 'Este día está cerrado: no aparecen horarios en la app ni en la página de clientes.'
                : 'Al cerrarlo, sus horarios desaparecen de la app y de la página de clientes, y nadie lo puede pedir.'}
            </p>
            {dayAppointments.length > 0 && (
              <p className={isClosed ? 'error' : 'muted'}>
                {isClosed ? 'Ojo: este día cerrado tiene' : 'Ese día ya hay'}{' '}
                {dayAppointments.length === 1 ? 'una cita' : `${dayAppointments.length} citas`}:{' '}
                {dayAppointments
                  .sort((a, b) => a.time.localeCompare(b.time))
                  .map((a) => `${a.pet_name} (${slotLabel(a.time)})`)
                  .join(', ')}
                . No se borran al cerrar; cancélalas o muévelas aparte.
              </p>
            )}
            {save.error && (
              <p className="error" role="alert">
                {errorMessage(save.error)}
              </p>
            )}
            <div className="form-actions">
              <button type="button" className="secondary" onClick={() => setDayMenu(null)}>
                Volver
              </button>
              <button
                type="button"
                className={isClosed ? 'primary' : 'primary destructive'}
                disabled={save.isPending}
                onClick={() =>
                  save.mutate(() => setDayClosed(uid, dayMenu, !isClosed), {
                    onSuccess: () => setDayMenu(null),
                  })
                }
              >
                <CalendarOff size={17} />
                {save.isPending
                  ? 'Guardando…'
                  : isClosed
                    ? 'Abrir este día'
                    : 'Cerrar este día'}
              </button>
            </div>
          </Modal>
        )
      })()}
    </>
  )
}
