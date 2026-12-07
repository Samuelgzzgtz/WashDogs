import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Appointment, Client } from '../data/types'
import { appointmentClient, isoDate, missingClientData } from '../domain'
import {
  monthSchedule,
  shiftMonth,
  slotLabel,
  slotShort,
} from '../schedule'
import type { PickedSlot } from './WeekSchedule'

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

const monthTitle = (date: string) =>
  new Date(`${date.slice(0, 7)}-01T12:00:00`).toLocaleDateString('es-MX', {
    month: 'long',
    year: 'numeric',
  })
const longDay = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
  })

/**
 * Calendario del mes con los horarios de siempre: los ocupados salen tachados,
 * igual que el horario que se manda a los clientes. Un horario libre abre una
 * cita nueva (`onPick`); uno ocupado o el número del día abren ese día (`onOpenDay`).
 */
export function MonthSchedule({
  appointments,
  clients,
  date,
  onDateChange,
  onPick,
  onOpenDay,
  onOpenAppointment,
  onDayMenu,
  requested = [],
  closedDays = [],
}: {
  appointments: Appointment[]
  clients: Client[]
  /** Cualquier fecha del mes que se muestra. */
  date: string
  onDateChange: (date: string) => void
  onPick?: (picked: PickedSlot) => void
  onOpenDay?: (date: string) => void
  /** Si se da, tocar un horario ocupado abre esa cita en lugar del día. */
  onOpenAppointment?: (appointment: Appointment) => void
  /** Si se da, tocar el número del día abre este menú (p. ej. cerrar el día). */
  onDayMenu?: (date: string) => void
  /** Días en que no se trabaja. */
  closedDays?: readonly string[]
  /** Horarios que alguien pidió desde la página pública (se marcan en ámbar). */
  requested?: { date: string; time: string }[]
}) {
  const today = isoDate()
  const weeks = monthSchedule(date, appointments, undefined, closedDays)
  const days = weeks.flat().filter((d) => d.inMonth)
  const free = days.reduce(
    (n, d) => n + d.cells.filter((c) => !c.appointment && !c.past).length,
    0,
  )
  const busy = days.reduce(
    (n, d) => n + d.cells.filter((c) => c.appointment).length + d.extras.length,
    0,
  )
  const noDataCount = days.reduce(
    (n, d) =>
      n +
      [...d.cells.flatMap((c) => (c.appointment ? [c.appointment] : [])), ...d.extras]
        .filter((a) => missingClientData(a, clients)).length,
    0,
  )
  return (
    <div className="month-schedule">
      <div className="date-toolbar">
        <button
          type="button"
          className="icon-button"
          aria-label="Mes anterior"
          onClick={() => onDateChange(shiftMonth(date, -1))}
        >
          <ChevronLeft />
        </button>
        <strong className="month-title">{monthTitle(date)}</strong>
        <button
          type="button"
          className="icon-button"
          aria-label="Mes siguiente"
          onClick={() => onDateChange(shiftMonth(date, 1))}
        >
          <ChevronRight />
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => onDateChange(today)}
        >
          Hoy
        </button>
      </div>
      <p className="month-summary">
        <strong>{free}</strong> horarios libres · <strong>{busy}</strong> citas
      </p>
      <div className="month-grid" role="grid" aria-label={monthTitle(date)}>
        <div className="month-row month-head" role="row">
          {WEEKDAYS.map((d) => (
            <span role="columnheader" key={d}>
              {d}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div className="month-row" role="row" key={week[0].date}>
            {week.map((day) => {
              const closed = !day.cells.length && !day.extras.length
              const dayOff = day.closed && day.inMonth
              const classes = [
                'month-day',
                !day.inMonth && 'outside',
                day.date === today && 'today',
                day.date < today && 'past',
                closed && 'closed',
                dayOff && 'day-off',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <div
                  className={classes}
                  role="gridcell"
                  key={day.date}
                  aria-label={longDay(day.date)}
                >
                  <button
                    type="button"
                    className="month-day-number"
                    disabled={!onOpenDay && !onDayMenu}
                    onClick={() =>
                      onDayMenu ? onDayMenu(day.date) : onOpenDay?.(day.date)
                    }
                    aria-label={`Abrir ${longDay(day.date)}`}
                  >
                    {Number(day.date.slice(-2))}
                  </button>
                  {dayOff && <span className="month-closed">Cerrado</span>}
                  {day.inMonth && (
                    <div className="month-slots">
                      {day.cells.map((cell) => {
                        const label = slotLabel(cell.slot.time)
                        const a = cell.appointment
                        if (a) {
                          const pet =
                            appointmentClient(a, clients)?.pet_name ?? a.pet_name
                          const noData = missingClientData(a, clients)
                          return (
                            <button
                              type="button"
                              key={cell.slot.time}
                              className={`month-slot busy${noData ? ' no-data' : ''}`}
                              disabled={!onOpenDay && !onOpenAppointment}
                              onClick={() =>
                                onOpenAppointment
                                  ? onOpenAppointment(a)
                                  : onOpenDay?.(day.date)
                              }
                              aria-label={`${label}, ocupado por ${pet}${noData ? ', faltan datos del cliente' : ''}`}
                              title={`${label} · ${pet}`}
                            >
                              <s>{slotShort(cell.slot.time)}</s>
                              <span className="month-pet">{pet}</span>
                            </button>
                          )
                        }
                        const asked = requested.some(
                          (r) => r.date === day.date && r.time === cell.slot.time,
                        )
                        return (
                          <button
                            type="button"
                            key={cell.slot.time}
                            className={`month-slot${cell.past ? ' past' : ''}${asked ? ' requested' : ''}`}
                            disabled={!onPick || cell.past}
                            onClick={() =>
                              onPick?.({ date: day.date, slot: cell.slot })
                            }
                            aria-label={`${longDay(day.date)} a las ${label}, ${asked ? 'solicitado desde la página' : 'disponible'}`}
                            title={label}
                          >
                            {slotShort(cell.slot.time)}
                          </button>
                        )
                      })}
                      {day.extras.map((a) => (
                        <button
                          type="button"
                          key={a.id}
                          className={`month-slot busy extra${missingClientData(a, clients) ? ' no-data' : ''}`}
                          disabled={!onOpenDay && !onOpenAppointment}
                          onClick={() =>
                            onOpenAppointment
                              ? onOpenAppointment(a)
                              : onOpenDay?.(day.date)
                          }
                          aria-label={`${slotLabel(a.time)}, cita fuera de horario${missingClientData(a, clients) ? ', faltan datos del cliente' : ''}`}
                          title={`${slotLabel(a.time)} · ${a.pet_name}`}
                        >
                          <s>{slotShort(a.time)}</s>
                          <span className="month-pet">{a.pet_name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <p className="slot-legend">
        <span className="legend-dot free" /> Disponible
        <span className="legend-dot busy" /> Ocupado
        {noDataCount > 0 && (
          <>
            <span className="legend-dot no-data" /> Sin datos ({noDataCount})
          </>
        )}
        {requested.length > 0 && (
          <>
            <span className="legend-dot requested" /> Solicitado
          </>
        )}
      </p>
    </div>
  )
}
