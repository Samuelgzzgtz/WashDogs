import { useState } from 'react'
import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { Field, Modal } from '../components'
import type { Snapshot } from '../data/types'
import { errorMessage, saveSchedule, useSave } from '../data/useData'
import { DEFAULT_STYLE, PAGE_STYLES, PUBLIC_SCHEDULE_URL } from '../publicSchedule'
import {
  nextSlot,
  slotLabel,
  slotsProblem,
  sortSlots,
  type Slot,
  type Weekly,
} from '../schedule'

/** Lunes a domingo, con el número que usa Date.getDay(). */
const DAYS = [
  [1, 'Lunes'],
  [2, 'Martes'],
  [3, 'Miércoles'],
  [4, 'Jueves'],
  [5, 'Viernes'],
  [6, 'Sábado'],
  [0, 'Domingo'],
] as const

const MissingTable = () => (
  <p className="error" role="alert">
    Para guardar cambios falta crear la tabla en Supabase con
    20261230000000_schedule_settings.sql.
  </p>
)

/** Horas que se ofrecen cada día de la semana, en la app y en la página de clientes. */
export function HoursEditor({
  data,
  uid,
  close,
}: {
  data: Snapshot
  uid: string
  close: () => void
}) {
  const save = useSave(uid)
  const [weekly, setWeekly] = useState<Weekly>(data.weekly)
  const [day, setDay] = useState<number>(1)
  const [problem, setProblem] = useState('')
  const slots = weekly[day]
  const setSlots = (next: Slot[]) => {
    setProblem('')
    setWeekly({ ...weekly, [day]: next })
  }
  const edit = (index: number, change: Partial<Slot>) =>
    setSlots(slots.map((s, i) => (i === index ? { ...s, ...change } : s)))

  return (
    <Modal title="Horas de la semana" close={close} busy={save.isPending}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const sorted: Weekly = {}
          for (const [n] of DAYS) sorted[n] = sortSlots(weekly[n])
          for (const [n, name] of DAYS) {
            const found = slotsProblem(sorted[n])
            if (!found) continue
            setDay(n)
            setProblem(`${name}: ${found}`)
            return
          }
          save.mutate(() => saveSchedule(uid, { weekly: sorted }), {
            onSuccess: close,
          })
        }}
      >
        <fieldset disabled={save.isPending}>
          <div className="day-tabs" role="group" aria-label="Día de la semana">
            {DAYS.map(([n, name]) => (
              <button
                type="button"
                key={n}
                className={`slot-chip${n === day ? ' on' : ''}`}
                aria-pressed={n === day}
                aria-label={name}
                onClick={() => setDay(n)}
              >
                {name.slice(0, 3)}
              </button>
            ))}
          </div>
          {!slots.length && <p className="muted">Ese día no se ofrecen horas.</p>}
          {slots.map((s, i) => (
            <div className="hour-row" key={i}>
              <input
                type="time"
                aria-label={`Llegada ${i + 1}`}
                value={s.time}
                onChange={(e) => edit(i, { time: e.target.value })}
              />
              <span>a</span>
              <input
                type="time"
                aria-label={`Salida ${i + 1}`}
                value={s.end}
                onChange={(e) => edit(i, { end: e.target.value })}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`Quitar ${s.time ? slotLabel(s.time) : 'esta hora'}`}
                onClick={() => setSlots(slots.filter((_, n) => n !== i))}
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="text-button"
            onClick={() => setSlots([...slots, nextSlot(slots)])}
          >
            <Plus size={17} /> Agregar hora
          </button>
          <Field label="Copiar las horas de otro día">
            <select
              value=""
              onChange={(e) => setSlots(weekly[Number(e.target.value)])}
            >
              <option value="" disabled>
                Elige un día
              </option>
              {DAYS.filter(([n]) => n !== day).map(([n, name]) => (
                <option key={n} value={n}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <p className="muted">
            Las citas que ya tienes no se mueven ni se borran.
          </p>
          {!data.scheduleSettings && <MissingTable />}
          {(problem || save.error) && (
            <p className="error" role="alert">
              {problem || errorMessage(save.error)}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="secondary" onClick={close}>
              Cancelar
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!data.scheduleSettings}
            >
              {save.isPending ? 'Guardando…' : 'Guardar horas'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}

/** Estilo de la página de clientes. Se puede ver con horarios reales antes de usarlo. */
export function StylePicker({
  data,
  uid,
  close,
}: {
  data: Snapshot
  uid: string
  close: () => void
}) {
  const save = useSave(uid)
  const current = data.scheduleSettings?.style ?? DEFAULT_STYLE
  const [style, setStyle] = useState(current)
  return (
    <Modal title="Estilo de la página" close={close} busy={save.isPending}>
      <div className="style-grid" role="group" aria-label="Estilos">
        {PAGE_STYLES.map(({ id, name }) => (
          <button
            type="button"
            key={id}
            className="style-option"
            aria-pressed={id === style}
            onClick={() => setStyle(id)}
          >
            <img src={`/estilos/${id}.png`} alt="" width="260" height="340" />
            <span>
              {name}
              {id === current && <small>En uso</small>}
            </span>
          </button>
        ))}
      </div>
      <div className="style-actions">
        {!data.scheduleSettings && <MissingTable />}
        {save.error && (
          <p className="error" role="alert">
            {errorMessage(save.error)}
          </p>
        )}
        <a
          className="text-button"
          href={`${PUBLIC_SCHEDULE_URL}?estilo=${style}`}
          target="_blank"
          rel="noreferrer"
        >
          Ver con tus horarios <ExternalLink size={15} aria-hidden="true" />
        </a>
        <button
          type="button"
          className="primary"
          disabled={!data.scheduleSettings || save.isPending || style === current}
          onClick={() =>
            save.mutate(() => saveSchedule(uid, { style }), { onSuccess: close })
          }
        >
          {save.isPending ? 'Guardando…' : 'Usar este estilo'}
        </button>
      </div>
    </Modal>
  )
}
