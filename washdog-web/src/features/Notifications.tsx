import { useEffect, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { errorMessage } from '../data/useData'
import {
  disablePush,
  enablePush,
  pushState,
  sendTestPush,
  type PushState,
} from '../push'

/** Activar, probar o quitar los avisos de este dispositivo. */
export function Notifications({ uid }: { uid: string }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  )
  useEffect(() => {
    void pushState().then(setState)
  }, [])
  const run = async (action: () => Promise<string>) => {
    setBusy(true)
    setMessage(null)
    try {
      setMessage({ ok: true, text: await action() })
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : errorMessage(error),
      })
    } finally {
      setState(await pushState())
      setBusy(false)
    }
  }
  return (
    <section className="settings-section">
      <h2>Notificaciones</h2>
      <p>
        Cuando alguien pida un horario en la página para clientes, te llega un
        aviso a este dispositivo.
      </p>
      {state === 'needs-install' && (
        <p className="notice">
          En iPhone primero instala la app: en Safari toca Compartir → “Agregar
          a inicio”, ábrela desde el ícono y vuelve aquí.
        </p>
      )}
      {state === 'unsupported' && (
        <p className="notice">
          Este navegador no permite notificaciones. Abre Washdog en Chrome
          (Android) o instalada en la pantalla de inicio (iPhone).
        </p>
      )}
      {state === 'denied' && (
        <p className="notice">
          Las notificaciones están bloqueadas para Washdog. Actívalas en los
          ajustes del teléfono (Notificaciones → Washdog) y recarga la app.
        </p>
      )}
      <div className="push-actions">
        {state === 'off' && (
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await enablePush(uid)
                const test = await sendTestPush()
                return test.sent
                  ? 'Listo. Te mandamos una notificación de prueba.'
                  : 'Activadas en este dispositivo.'
              })
            }
          >
            <Bell size={18} />
            {busy ? 'Activando…' : 'Activar notificaciones'}
          </button>
        )}
        {state === 'on' && (
          <>
            <p className="push-on">
              <Bell size={16} /> Activadas en este dispositivo
            </p>
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const test = await sendTestPush()
                  return `Prueba enviada a ${test.sent} de ${test.devices} dispositivo(s).`
                })
              }
            >
              Mandar prueba
            </button>
            <button
              className="text-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await disablePush()
                  return 'Este dispositivo ya no recibirá avisos.'
                })
              }
            >
              <BellOff size={17} />
              Desactivar aquí
            </button>
          </>
        )}
      </div>
      {message && (
        <p className={message.ok ? 'success' : 'error'} role="status">
          {message.text}
        </p>
      )}
    </section>
  )
}
