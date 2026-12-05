# Horarios WashDog (sitio para clientes)

Sitio público y **aislado** de la app: los clientes ven el calendario del mes
(libre / tachado) y piden su horario por WhatsApp. No tiene login ni acceso a
datos de clientes.

- `public/`: HTML, CSS y JS sin framework ni build.
- `api/horario.js`: puente del lado del servidor hacia la API de la app
  (`MAIN_API_URL`) con la llave `HORARIO_PROXY_SECRET`. El navegador nunca ve
  la dirección de la app.

Variables en Vercel (proyecto `horarios-washdog`, Root Directory `washdog-horario`):

| Variable | Valor |
| --- | --- |
| `MAIN_API_URL` | `https://washdog.vercel.app/api/horario` |
| `HORARIO_PROXY_SECRET` | la misma llave que en el proyecto `washdog` |

Los horarios de siempre, los ocupados y el número de WhatsApp vienen de la app
(`washdog-web/api/horario.ts`); aquí no se duplica nada.

Dirección pública: https://horarios-washdog.vercel.app

## Portada al compartir

`api/og.js` genera la imagen de vista previa (1200×630) con el calendario del
mes, lo ocupado tachado y adornos navideños en diciembre (`public/decor.js`).
Tipografías DM Serif Display y Montserrat (SIL Open Font License) en `api/assets/`.
