import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import type { Config } from './types'
import { AdminApp } from './admin/AdminApp'
import { BookingPage } from './public/BookingPage'
import { ErrorBox, Loading } from './ui'
import { applyBranding } from './branding'

export default function App() {
  const [config, setConfig] = useState<Config | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hash, setHash] = useState(window.location.hash || '#/')

  const loadConfig = useCallback(() => {
    setError(null)
    return api
      .get<Config>('/api/config')
      .then(setConfig)
      .catch((err: Error) => setError(err.message))
  }, [])

  useEffect(() => {
    loadConfig()
  }, [loadConfig])

  useEffect(() => {
    if (config) applyBranding(config.brand)
  }, [config])

  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#/')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  if (error && !config) {
    return (
      <div className="login-page">
        <div className="card narrow">
          <h1>No se pudo cargar la agenda</h1>
          <ErrorBox error={error} />
          <p className="muted">Verificá que el servidor esté en ejecución y recargá la página.</p>
        </div>
      </div>
    )
  }

  if (!config) {
    return (
      <div className="login-page">
        <Loading label="Cargando agenda…" />
      </div>
    )
  }

  return hash.startsWith('#/admin') ? (
    <AdminApp config={config} onConfigChanged={loadConfig} />
  ) : (
    <BookingPage config={config} />
  )
}
