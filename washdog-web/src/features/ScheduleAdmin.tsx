import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Copy,
  CalendarOff,
  Lock,
  UserPlus,
  ExternalLink,
  MessageCircle,
  Share2,
  Trash2,
  X,
} from 'lucide-react'
import type { Appointment, BotAlert, Snapshot } from '../data/types'
import {
  deleteRow,
  errorMessage,
  saveRow,
  setDayClosed,
  useSave,
} from '../data/useData'
import { setAlertStatus, useBot, useBotSave } from '../bot/useBot'
import { Empty, Modal } from '../components'
import {
  appointmentClient,
  daysSince,
  findConflict,
  isoDate,
  readableDate,
  whatsapp,
} from '../domain'
import { slotLabel, slotsForDate, type Slot } from '../schedule'
import { PAGE_SOURCE, PUBLIC_SCHEDULE_URL, longDate } from '../publicSchedule'
import { MonthSchedule } from './MonthSchedule'
import { AppointmentForm } from './Agenda'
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

/** Nombre de las citas apartadas sin cliente (visto bueno rápido desde una solicitud). */
export const HELD_CLIENT = 'Por confirmar'
const isHeld = (a: Appointment) => !a.client_id && a.client_name === HELD_CLIENT

/** Cita que ocupa el horario ya, sin cliente; los datos se ponen después. */
function heldAppointment(uid: string, date: string, slot: Slot): Appointment {
  return {
    id: crypto.randomUUID(),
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
function takenBy(alert: BotAlert, appointments: Appointment[]) {
  const slot = slotsForDate(alert.requested_date).find(
    (s) => s.time === alert.requested_time,
  )
  if (!slot) return undefined
  return findConflict(
    {
      id: `request-${alert.id}`,
      user_id: alert.user_id,
      client_id: '',
      client_name: '',
      pet_name: '',
      service: '',
      date: alert.requested_date,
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
  // Con la fecha al final, WhatsApp toma el link como nuevo cada día y vuelve a
  // generar la vista previa con el calendario al día (no reusa la vieja).
  const publicUrl = `${PUBLIC_SCHEDULE_URL}/?d=${isoDate()}`
  const bot = useBot(uid)
  const botSave = useBotSave(uid)
  const save = useSave(uid)
  const queryClient = useQueryClient()
  const today = isoDate()
  const [date, setDate] = useState(today)
  const [copied, setCopied] = useState(false)
  // Cita nueva desde una solicitud o desde un horario libre del calendario.
  const [booking, setBooking] = useState<{
    slot: PickedSlot
    request?: BotAlert
  } | null>(null)
  const [newClient, setNewClient] = useState<{
    slot: PickedSlot | null
    request?: BotAlert
    /** Cita apartada que se reemplaza al registrar al cliente. */
    replace?: string
  } | null>(null)
  const [opened, setOpened] = useState<Appointment | null>(null)
  const [completing, setCompleting] = useState<Appointment | null>(null)
  const [dayMenu, setDayMenu] = useState<string | null>(null)
  const closedDays = data.closedDays ?? []
  const upcomingClosed = closedDays.filter((d) => d >= today).sort()
  const [confirmCancel, setConfirmCancel] = useState(false)

  const requests = (bot.data?.alerts ?? [])
    .filter((a) => a.customer_name === PAGE_SOURCE && a.status === 'PENDING')
    .sort((a, b) =>
      `${a.requested_date}${a.requested_time}`.localeCompare(
        `${b.requested_date}${b.requested_time}`,
      ),
    )
  const accept = (request?: BotAlert) => {
    if (request) botSave.mutate(() => setAlertStatus(request, 'ACCEPTED'))
  }
  // Visto bueno de un toque: el horario se ocupa ya y se tacha en la página.
  const hold = (request: BotAlert) => {
    const picked = slotOf(request)
    if (!picked) return
    save.mutate(
      async () => {
        await saveRow('appointments', heldAppointment(uid, picked.date, picked.slot))
        await setAlertStatus(request, 'ACCEPTED')
      },
      {
        onSuccess: () =>
          void queryClient.invalidateQueries({ queryKey: ['washdog-bot', uid] }),
      },
    )
  }
  const dismiss = (request: BotAlert) =>
    botSave.mutate(() => setAlertStatus(request, 'REJECTED'))
  const slotOf = (request: BotAlert): PickedSlot | null => {
    const slot = slotsForDate(request.requested_date).find(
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

  const openedClient = opened && appointmentClient(opened, data.clients)
  const cancelNotice =
    opened &&
    openedClient &&
    whatsapp(
      openedClient.phone,
      `Hola {{nombre}}, te escribimos de WashDog: tuvimos que cancelar la cita del {{fecha}} a las {{hora}}. ¿Te acomoda otro horario? Aquí ves los disponibles: ${publicUrl}`,
      openedClient.owner_name,
      readableDate(opened.date),
      slotLabel(opened.time),
    )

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
            {PUBLIC_SCHEDULE_URL.replace(/^https?:\/\//, '')}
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
        {bot.isError && (
          <p className="error" role="alert">
            No se pudieron cargar las solicitudes.
          </p>
        )}
        {!requests.length ? (
          <Empty>Sin solicitudes por ahora.</Empty>
        ) : (
          <div className="request-list">
            {requests.map((r) => {
              const taken = takenBy(r, data.appointments)
              const past = r.requested_date < today
              return (
                <article className="request-row" key={r.id}>
                  <div>
                    <h3>{longDate(r.requested_date)}</h3>
                    <p>{slotLabel(r.requested_time)}</p>
                    <small>
                      {taken
                        ? `Ya lo ocupa ${taken.pet_name}`
                        : past
                          ? 'Ese día ya pasó'
                          : `Pedido ${sinceLabel(r.created_at)}`}
                    </small>
                  </div>
                  <div className="row-actions">
                    {!taken && !past && slotOf(r) && (
                      <>
                        <button
                          type="button"
                          className="primary small"
                          disabled={botSave.isPending || save.isPending}
                          onClick={() => hold(r)}
                          title="Ocupa el horario ya; los datos los pones después"
                        >
                          <Lock size={15} />
                          Apartar
                        </button>
                        <button
                          type="button"
                          className="secondary small"
                          disabled={botSave.isPending || save.isPending}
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
                      disabled={botSave.isPending}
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
        {(botSave.error || (!opened && save.error)) && (
          <p className="error" role="alert">
            {errorMessage(botSave.error || save.error)}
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
          onOpenAppointment={(a) => {
            save.reset()
            setConfirmCancel(false)
            setOpened(a)
          }}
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
      {completing && (
        <AppointmentForm
          data={data}
          uid={uid}
          date={completing.date}
          appointment={completing}
          onNewClient={(slot) => {
            setNewClient({ slot, replace: completing.id })
            setCompleting(null)
          }}
          close={() => setCompleting(null)}
        />
      )}
      {newClient && (
        <ClientForm
          closedDays={closedDays}
          clients={data.clients}
          appointments={data.appointments}
          uid={uid}
          initialSlot={newClient.slot}
          replaceAppointmentId={newClient.replace}
          onSaved={() => accept(newClient.request)}
          close={() => setNewClient(null)}
        />
      )}
      {opened && (
        <Modal
          title={`${openedClient?.pet_name ?? opened.pet_name} · ${slotLabel(opened.time)}`}
          close={() => setOpened(null)}
          busy={save.isPending}
        >
          <p>
            {longDate(opened.date)} · {slotLabel(opened.time)}
            {opened.end_time && ` a ${slotLabel(opened.end_time)}`}
          </p>
          <p>
            {openedClient?.owner_name ?? opened.client_name} · {opened.service}
          </p>
          {opened.notes && <p className="appointment-notes">{opened.notes}</p>}
          {confirmCancel && (
            <p>
              Se eliminará esta cita y el horario quedará libre en la página.
              {opened.series_id && ' Solo esta cita; las demás de la serie siguen.'}
            </p>
          )}
          {save.error && (
            <p className="error" role="alert">
              {errorMessage(save.error)}
            </p>
          )}
          {isHeld(opened) && (
            <p className="muted">
              Apartado sin cliente. Cuando te mande sus datos, ponle el cliente.
            </p>
          )}
          <div className="form-actions">
            {isHeld(opened) && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setCompleting(opened)
                  setOpened(null)
                }}
              >
                <UserPlus size={17} />
                Poner cliente
              </button>
            )}
            {cancelNotice && (
              <a
                className="secondary"
                href={cancelNotice}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={17} />
                Avisar
              </a>
            )}
            {!confirmCancel ? (
              <button
                type="button"
                className="primary destructive"
                onClick={() => setConfirmCancel(true)}
              >
                <Trash2 size={17} />
                Cancelar cita
              </button>
            ) : (
              <button
                type="button"
                className="primary destructive"
                disabled={save.isPending}
                onClick={() =>
                  save.mutate(() => deleteRow('appointments', opened.id, uid), {
                    onSuccess: () => setOpened(null),
                  })
                }
              >
                {save.isPending ? 'Cancelando…' : 'Sí, cancelar'}
              </button>
            )}
          </div>
        </Modal>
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
            {!isClosed && dayAppointments.length > 0 && (
              <p className="muted">
                Ese día ya hay {dayAppointments.length}{' '}
                {dayAppointments.length === 1 ? 'cita' : 'citas'}; no se borran.
                Cancélalas aparte si hace falta.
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
