import { useState } from 'react'
import { ClipboardPaste, Search, X } from 'lucide-react'
import type { Appointment, Client } from '../data/types'
import { searchClients } from '../quickBook'

/**
 * Buscador de cliente para "Nueva cita": se escriben dos letras de la mascota,
 * del dueño o del teléfono y se toca el cliente. Sin texto muestra los más recientes.
 * Si el cliente no existe, `onNewClient` abre el alta pegando su mensaje.
 */
export function ClientPicker({
  clients,
  appointments,
  value,
  onChange,
  onNewClient,
}: {
  clients: Client[]
  appointments: Appointment[]
  value: Client | undefined
  onChange: (client: Client | undefined) => void
  onNewClient?: () => void
}) {
  const [query, setQuery] = useState('')
  if (value)
    return (
      <div className="picked-client">
        <div className="pet-avatar small" aria-hidden="true">
          {value.pet_name.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <strong>{value.pet_name}</strong>
          <small>
            {value.owner_name}
            {value.breed && ` · ${value.breed}`}
          </small>
        </div>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setQuery('')
            onChange(undefined)
          }}
        >
          Cambiar
        </button>
      </div>
    )
  const results = searchClients(clients, appointments, query, query ? 8 : 6)
  return (
    <div className="client-picker">
      <label className="picker-search">
        <Search size={18} aria-hidden="true" />
        <input
          autoFocus
          aria-label="Buscar mascota, dueño o teléfono"
          placeholder="Mascota, dueño o teléfono"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              if (results[0]) onChange(results[0])
            }
          }}
        />
        {query && (
          <button
            type="button"
            className="icon-button"
            aria-label="Borrar búsqueda"
            onClick={() => setQuery('')}
          >
            <X size={16} />
          </button>
        )}
      </label>
      {!query && results.length > 0 && <p className="picker-hint">Recientes</p>}
      <div className="picker-results" role="listbox" aria-label="Clientes">
        {results.map((c) => (
          <button
            type="button"
            role="option"
            aria-selected={false}
            key={c.id}
            className="picker-option"
            onClick={() => onChange(c)}
          >
            <strong>{c.pet_name}</strong>
            <small>{c.owner_name}</small>
          </button>
        ))}
      </div>
      {query && !results.length && (
        <p className="picker-hint">No hay nadie con “{query}”.</p>
      )}
      {onNewClient && (
        <button type="button" className="secondary picker-new" onClick={onNewClient}>
          <ClipboardPaste size={17} />
          Cliente nuevo: pegar su mensaje
        </button>
      )}
    </div>
  )
}
