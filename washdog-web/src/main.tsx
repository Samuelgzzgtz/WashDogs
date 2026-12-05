import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App } from './App'
import { PublicSchedule } from './features/PublicSchedule'
import './styles.css'

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      {/* /horario es la página pública para clientes: no pide sesión. */}
      {window.location.pathname.replace(/\/+$/, '') === '/horario' ? (
        <PublicSchedule />
      ) : (
        <App />
      )}
    </QueryClientProvider>
  </React.StrictMode>,
)
