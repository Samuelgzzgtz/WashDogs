import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, MessageCircle, X } from 'lucide-react'
import { isoDate } from '../domain'
import { monthSchedule, shiftMonth, slotLabel, type Slot } from '../schedule'
import {
  busyAsAppointments,
  longDate,
  notifyRequest,
  requestLink,
  type BusySlot,
} from '../publicSchedule'

const WEEKDAYS = [
  ['Lunes', 'Lun'],
  ['Martes', 'Mar'],
  ['Miércoles', 'Mié'],
  ['Jueves', 'Jue'],
  ['Viernes', 'Vie'],
  ['Sábado', 'Sáb'],
  ['Domingo', 'Dom'],
]
/** "15:30" → "3:30 pm", como en el calendario de Canva (en celular se oculta "pm"). */
const timeText = (time: string) => slotLabel(time).replace(/(am|pm)$/, ' $1')
const TimeText = ({ time }: { time: string }) => {
  const [clock, suffix] = timeText(time).split(' ')
  return (
    <>
      {clock}
      <span className="ampm"> {suffix}</span>
    </>
  )
}
const FONTS =
  'https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Montserrat:wght@500;600;700&display=swap'
const REFRESH_MS = 15_000
const monthTitle = (date: string) => {
  const text = new Date(`${date.slice(0, 7)}-01T12:00:00`).toLocaleDateString(
    'es-MX',
    { month: 'long', year: 'numeric' },
  )
  return (text.charAt(0).toUpperCase() + text.slice(1)).replace(' de ', ' ')
}

/**
 * Página pública para clientes: el calendario del mes con los horarios
 * ocupados tachados. Se actualiza sola y no muestra datos de nadie.
 */
export function PublicSchedule() {
  const today = isoDate()
  const firstMonth = `${today.slice(0, 7)}-01`
  const lastMonth = shiftMonth(today, 3)
  const [month, setMonth] = useState(firstMonth)
  const [busy, setBusy] = useState<BusySlot[] | null>(null)
  const [phone, setPhone] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<{ date: string; slot: Slot } | null>(null)

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/horario?mes=${month.slice(0, 7)}`)
      if (!response.ok) throw new Error(String(response.status))
      const body = (await response.json()) as { busy: BusySlot[]; phone: string | null }
      setBusy(body.busy)
      setPhone(body.phone)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [month])

  useEffect(() => {
    setBusy(null)
    load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, REFRESH_MS)
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  useEffect(() => {
    document.title = 'Horarios disponibles · WashDog'
    // Tipografías del calendario de Canva, solo en esta página.
    if (!document.querySelector(`link[href="${FONTS}"]`)) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = FONTS
      document.head.appendChild(link)
    }
  }, [])

  const weeks = monthSchedule(month, busyAsAppointments(busy ?? []))
  // Si alguien ocupa el horario elegido mientras se ve la página, se quita la selección.
  const pickedTaken =
    picked &&
    weeks
      .flat()
      .find((d) => d.date === picked.date)
      ?.cells.find((c) => c.slot.time === picked.slot.time)?.appointment
  useEffect(() => {
    if (pickedTaken) setPicked(null)
  }, [pickedTaken])

  return (
    <div className="cal-page">
      <header className="cal-top">
        <img
          className="cal-logo"
          src="/washdog-logo.png"
          alt="WashDog · Baño a tu perrito a domicilio"
          width={900}
          height={312}
        />
        <div className="cal-heading">
          <button
            type="button"
            className="cal-nav"
            aria-label="Mes anterior"
            disabled={month <= firstMonth}
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft />
          </button>
          <h1 className="cal-month">{monthTitle(month)}</h1>
          <button
            type="button"
            className="cal-nav"
            aria-label="Mes siguiente"
            disabled={month >= lastMonth}
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <ChevronRight />
          </button>
        </div>
      </header>
      <p className="cal-live">
        <span className={`live-dot${failed ? ' off' : ''}`} aria-hidden="true" />
        {failed
          ? 'Sin conexión. Reintentando…'
          : 'En vivo: lo tachado ya está ocupado. Toca un horario libre para pedirlo.'}
      </p>
      <div
        className={`cal-table${busy === null ? ' loading' : ''}`}
        role="grid"
        aria-label={monthTitle(month)}
        aria-busy={busy === null}
      >
        <div className="cal-row cal-head" role="row">
          {WEEKDAYS.map(([long, short]) => (
            <span role="columnheader" key={long} aria-label={long}>
              <span className="long">{long}</span>
              <span className="short">{short}</span>
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div className="cal-row" role="row" key={week[0].date}>
            {week.map((day) => {
              const past = day.date < today
              return (
                <div
                  className={`cal-cell${day.inMonth ? '' : ' outside'}${day.date === today ? ' today' : ''}`}
                  role="gridcell"
                  key={day.date}
                >
                  {day.inMonth && (
                    <>
                      <span className="cal-day">{Number(day.date.slice(-2))}</span>
                      <div className="cal-slots">
                        {day.cells.map((cell) => {
                          const label = slotLabel(cell.slot.time)
                          if (cell.appointment || cell.past || past)
                            return (
                              <span
                                key={cell.slot.time}
                                className="cal-slot taken"
                                aria-label={`${label}, no disponible`}
                              >
                                <TimeText time={cell.slot.time} />
                              </span>
                            )
                          const selected =
                            picked?.date === day.date &&
                            picked.slot.time === cell.slot.time
                          return (
                            <button
                              type="button"
                              key={cell.slot.time}
                              className={`cal-slot${selected ? ' selected' : ''}`}
                              disabled={busy === null}
                              aria-pressed={selected}
                              aria-label={`${longDate(day.date)} a las ${label}, disponible`}
                              onClick={() =>
                                setPicked({ date: day.date, slot: cell.slot })
                              }
                            >
                              <TimeText time={cell.slot.time} />
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <p className="cal-note">
        El horario queda apartado cuando te confirmamos por WhatsApp.
      </p>
      {picked && (
        <div className="public-sheet" role="dialog" aria-label="Horario elegido">
          <button
            type="button"
            className="icon-button sheet-close"
            aria-label="Cerrar"
            onClick={() => setPicked(null)}
          >
            <X size={18} />
          </button>
          <p className="sheet-label">Horario elegido</p>
          <strong className="sheet-date">{longDate(picked.date)}</strong>
          <span className="sheet-time">
            {timeText(picked.slot.time)} a {timeText(picked.slot.end)}
          </span>
          <a
            className="primary sheet-cta"
            href={requestLink(phone, picked.date, picked.slot)}
            target="_blank"
            rel="noreferrer"
            onClick={() => notifyRequest(picked.date, picked.slot.time)}
          >
            <MessageCircle size={19} />
            Pedir por WhatsApp
          </a>
          <small>Se abre WhatsApp con tu mensaje listo; solo llena tus datos.</small>
        </div>
      )}
    </div>
  )
}
