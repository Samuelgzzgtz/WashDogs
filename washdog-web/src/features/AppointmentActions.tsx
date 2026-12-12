import { useState, type ReactNode } from 'react'
import {
  Check,
  MessageCircle,
  Pencil,
  Repeat2,
  Send,
  Trash2,
  UserPlus,
} from 'lucide-react'
import { Field, Modal, MoneyInput } from '../components'
import { AppointmentForm } from './AppointmentForm'
import { ClientForm } from './Clients'
import type { PickedSlot } from './WeekSchedule'
import { slotLabel } from '../schedule'
import { PUBLIC_SCHEDULE_URL } from '../publicSchedule'
import type { Appointment, PaymentMethod, Snapshot } from '../data/types'
import { deleteRow, errorMessage, saveRow, useSave } from '../data/useData'
import { supabase } from '../data/supabase'
import {
  appointmentClient,
  chatLink,
  linkTarget,
  isHeld,
  isoDate,
  readableDate,
  services,
  whatsapp,
} from '../domain'

type ActionType = 'delete' | 'complete' | 'stop'

/** Fecha y hora del ingreso al completar: el día de la cita, no el día en que se marcó. */
export function incomeDateTime(a: Appointment, now = new Date()): string {
  const today = isoDate(now)
  const clock = now.toTimeString().slice(0, 5)
  if (a.date >= today) return `${today}T${clock}`
  return `${a.date}T${a.end_time || a.time || '12:00'}`
}

/**
 * Todo lo que se hace con una cita (abrir el chat, confirmar, completar con su
 * cobro, editar, poner cliente a un apartado, cancelar) en un solo lugar, para
 * que Inicio, Agenda y Horario se comporten igual.
 */
export function useAppointmentActions(data: Snapshot, uid: string) {
  const save = useSave(uid)
  const [opened, setOpened] = useState<Appointment | null>(null)
  const [editing, setEditing] = useState<Appointment | null>(null)
  const [newClient, setNewClient] = useState<{
    slot: PickedSlot | null
    replace?: string
  } | null>(null)
  const [action, setAction] = useState<{ a: Appointment; type: ActionType } | null>(
    null,
  )
  const [charge, setCharge] = useState<{
    register: boolean
    amount: string
    method: PaymentMethod
  }>({ register: true, amount: '', method: 'CASH' })

  const start = (a: Appointment, type: ActionType) => {
    save.reset()
    setOpened(null)
    if (type === 'complete') {
      const price = services.find(([name]) => name === a.service)?.[1]
      setCharge({ register: true, amount: price ? String(price) : '', method: 'CASH' })
    }
    setAction({ a, type })
  }
  const handlers = {
    onEdit: (a: Appointment) => {
      setOpened(null)
      setEditing(a)
    },
    onDelete: (a: Appointment) => start(a, 'delete'),
    onComplete: (a: Appointment) => start(a, 'complete'),
    onStop: (a: Appointment) => start(a, 'stop'),
    onOpen: (a: Appointment) => {
      save.reset()
      setOpened(a)
    },
  }

  const actionClient = action && appointmentClient(action.a, data.clients)
  const cancelNotice =
    action?.type === 'delete' &&
    actionClient &&
    whatsapp(
      actionClient.phone,
      `Hola {{nombre}}, te escribimos de WashDog: tuvimos que cancelar la cita del {{fecha}} a las {{hora}}. ¿Te acomoda otro horario? Aquí ves los disponibles: ${PUBLIC_SCHEDULE_URL}`,
      actionClient.owner_name,
      readableDate(action.a.date),
      slotLabel(action.a.time),
    )

  const element: ReactNode = (
    <>
      {opened && (
        <AppointmentSheet
          a={opened}
          data={data}
          close={() => setOpened(null)}
          {...handlers}
        />
      )}
      {editing && (
        <AppointmentForm
          data={data}
          uid={uid}
          date={editing.date}
          appointment={editing}
          onNewClient={(slot) => {
            // El cliente nuevo ocupa el lugar de esta cita (mismo id, un solo guardado).
            setNewClient({ slot, replace: editing.id })
            setEditing(null)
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
          replaceAppointmentId={newClient.replace}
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
                : '¿Cancelar esta cita?'
          }
          close={() => setAction(null)}
          busy={save.isPending}
        >
          <p>
            {actionClient?.pet_name ?? action.a.pet_name} ·{' '}
            {readableDate(action.a.date)} · {slotLabel(action.a.time)}
          </p>
          <p>
            {action.type === 'complete'
              ? 'Se actualizará la última visita del cliente.'
              : action.type === 'stop'
                ? 'Se eliminarán las citas pendientes de esta serie a partir de hoy. Las visitas completadas se conservarán.'
                : `Se eliminará de todos tus dispositivos y el horario quedará libre en la página de clientes.${action.a.series_id ? ' Solo esta cita; las demás de la serie siguen.' : ''}`}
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
            {cancelNotice && (
              <a className="secondary" href={cancelNotice} target="_blank" rel="noreferrer">
                <Send size={17} />
                Avisar al cliente
              </a>
            )}
            <button
              className="secondary"
              disabled={save.isPending}
              onClick={() => setAction(null)}
            >
              Volver
            </button>
            <button
              className={action.type === 'complete' ? 'primary' : 'primary destructive'}
              disabled={save.isPending}
              onClick={() =>
                save.mutate(
                  async () => {
                    const a = action.a
                    if (action.type === 'delete')
                      await deleteRow('appointments', a.id, uid)
                    else if (action.type === 'complete') {
                      const amount = Math.round(Number(charge.amount) * 100) / 100
                      if (charge.register && !(amount > 0))
                        throw new Error('Escribe cuánto cobraste o desmarca el ingreso.')
                      await saveRow('appointments', {
                        ...a,
                        status: 'DONE',
                        updated_at: new Date().toISOString(),
                      })
                      if (charge.register)
                        await saveRow('transactions', {
                          id: crypto.randomUUID(),
                          user_id: uid,
                          type: 'IN',
                          amount,
                          concept: a.service || 'Baño',
                          detail: `${actionClient?.pet_name ?? a.pet_name} · ${actionClient?.owner_name ?? a.client_name}`.trim(),
                          date: incomeDateTime(a),
                          payment_method: charge.method,
                          updated_at: new Date().toISOString(),
                        })
                    } else {
                      const { error } = await supabase!.rpc('washdog_stop_series', {
                        p_series_id: a.series_id!,
                        p_today: isoDate(),
                      })
                      if (error) throw error
                    }
                  },
                  { onSuccess: () => setAction(null) },
                )
              }
            >
              {save.isPending
                ? 'Guardando…'
                : action.type === 'complete'
                  ? 'Completar'
                  : action.type === 'stop'
                    ? 'Detener'
                    : 'Sí, cancelar'}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
  return { ...handlers, element }
}

type Handlers = Omit<ReturnType<typeof useAppointmentActions>, 'element'>

/** Ficha de una cita con todos sus botones (al tocarla en el calendario). */
function AppointmentSheet({
  a,
  data,
  close,
  onEdit,
  onDelete,
  onComplete,
  onStop,
}: { a: Appointment; data: Snapshot; close: () => void } & Handlers) {
  const client = appointmentClient(a, data.clients)
  const held = isHeld(a)
  const chat = client && chatLink(client.phone, navigator.userAgent)
  const confirm =
    client &&
    whatsapp(
      client.phone,
      data.settings.tpl_confirm,
      client.owner_name,
      readableDate(a.date),
      slotLabel(a.time),
    )
  return (
    <Modal
      title={`${client?.pet_name ?? a.pet_name} · ${slotLabel(a.time)}`}
      close={close}
    >
      <p>
        {readableDate(a.date)} · {slotLabel(a.time)}
        {a.end_time && ` a ${slotLabel(a.end_time)}`}
      </p>
      <p>
        {client?.owner_name ?? a.client_name} · {a.service}
        {a.status === 'DONE' && ' · Completada'}
      </p>
      {a.notes && <p className="appointment-notes">{a.notes}</p>}
      {held && (
        <p className="muted">
          Apartado sin cliente. Cuando te mande sus datos, ponle el cliente.
        </p>
      )}
      <div className="sheet-actions">
        {held ? (
          <button type="button" className="primary" onClick={() => onEdit(a)}>
            <UserPlus size={17} />
            Poner cliente
          </button>
        ) : (
          a.status !== 'DONE' && (
            <button type="button" className="primary" onClick={() => onComplete(a)}>
              <Check size={17} />
              Completar
            </button>
          )
        )}
        {chat && (
          <a className="secondary" href={chat} target={linkTarget(chat)} rel="noreferrer">
            <MessageCircle size={17} />
            Abrir chat
          </a>
        )}
        {confirm && a.status !== 'DONE' && (
          <a className="secondary" href={confirm} target="_blank" rel="noreferrer">
            <Send size={17} />
            Mandar confirmación
          </a>
        )}
        {!held && (
          <button type="button" className="secondary" onClick={() => onEdit(a)}>
            <Pencil size={17} />
            Editar
          </button>
        )}
        {a.repeat_every_days && (
          <button type="button" className="secondary" onClick={() => onStop(a)}>
            <Repeat2 size={17} />
            Detener serie
          </button>
        )}
        <button
          type="button"
          className="secondary danger-text"
          onClick={() => onDelete(a)}
        >
          <Trash2 size={17} />
          Cancelar cita
        </button>
      </div>
    </Modal>
  )
}

/**
 * Lista de citas con sus botones a la mano: abrir el chat, mandar la
 * confirmación, completar, editar y cancelar. Tocar la cita abre su ficha.
 */
export function AppointmentList({
  appointments,
  data,
  onEdit,
  onDelete,
  onComplete,
  onStop,
  onOpen,
}: {
  appointments: Appointment[]
  data: Snapshot
} & Handlers) {
  return (
    <div className="appointment-list">
      {appointments.map((a) => {
        const client = appointmentClient(a, data.clients)
        const pet = client?.pet_name ?? a.pet_name
        const chat = client && chatLink(client.phone, navigator.userAgent)
        const confirm =
          client &&
          whatsapp(
            client.phone,
            data.settings.tpl_confirm,
            client.owner_name,
            readableDate(a.date),
            slotLabel(a.time),
          )
        return (
          <article
            className={`appointment-row ${a.status === 'DONE' ? 'completed' : ''}`}
            key={a.id}
          >
            <div className="appointment-time">
              <strong>{slotLabel(a.time)}</strong>
              <span>{a.end_time ? slotLabel(a.end_time) : '1 h'}</span>
            </div>
            <button
              type="button"
              className="appointment-info"
              onClick={() => onOpen(a)}
              aria-label={`Abrir la cita de ${pet}`}
            >
              <h3>
                {pet}
                {a.repeat_every_days && (
                  <Repeat2 size={15} aria-label="Cita recurrente" />
                )}
              </h3>
              <p>{a.service}</p>
              <small>
                {client?.owner_name ?? a.client_name}
                {a.status === 'DONE' && ' · Completada'}
              </small>
              {a.notes && <p className="appointment-notes">{a.notes}</p>}
            </button>
            <div className="row-actions">
              {chat && (
                <a
                  className="icon-button"
                  href={chat}
                  target={linkTarget(chat)}
                  rel="noreferrer"
                  aria-label={`Abrir el chat de ${client?.owner_name}`}
                  title="Abrir chat"
                >
                  <MessageCircle size={18} />
                </a>
              )}
              {confirm && a.status !== 'DONE' && (
                <a
                  className="icon-button"
                  href={confirm}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Mandar confirmación a ${client?.owner_name}`}
                  title="Mandar confirmación"
                >
                  <Send size={17} />
                </a>
              )}
              {a.status !== 'DONE' &&
                (isHeld(a) ? (
                  <button
                    className="icon-button"
                    aria-label="Poner cliente al apartado"
                    title="Poner cliente"
                    onClick={() => onEdit(a)}
                  >
                    <UserPlus size={18} />
                  </button>
                ) : (
                  <button
                    className="icon-button"
                    aria-label={`Completar cita de ${pet}`}
                    title="Completar"
                    onClick={() => onComplete(a)}
                  >
                    <Check size={19} />
                  </button>
                ))}
              <button
                className="icon-button"
                aria-label={`Editar cita de ${pet}`}
                title="Editar"
                onClick={() => onEdit(a)}
              >
                <Pencil size={17} />
              </button>
              {a.repeat_every_days && (
                <button
                  className="icon-button"
                  aria-label={`Detener recurrencia de ${pet}`}
                  title="Detener serie"
                  onClick={() => onStop(a)}
                >
                  <Repeat2 size={17} />
                </button>
              )}
              <button
                className="icon-button danger"
                aria-label={`Cancelar cita de ${pet}`}
                title="Cancelar cita"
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
