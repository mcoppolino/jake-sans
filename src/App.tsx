import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { api, API_BASE } from './api'
import LoginScreen from './login/LoginScreen'
import Offline from './Offline'

const loadShell = () => import('./shell/Shell')
const Shell = lazy(loadShell)

type Phase = { name: 'offline' } | { name: 'login'; notice?: string } | { name: 'shell'; fresh: boolean }

function initialPhase(): Phase {
  if (!API_BASE) return { name: 'offline' }
  return api.hasSession() ? { name: 'shell', fresh: false } : { name: 'login' }
}

export default function App() {
  const [phase, setPhase] = useState<Phase>(initialPhase)

  const exit = useCallback((notice?: string) => {
    api.logout()
    setPhase({ name: 'login', notice })
  }, [])

  useEffect(() => {
    // Warm the terminal chunk while the visitor is still at the login prompt.
    if (phase.name === 'login') void loadShell()
  }, [phase.name])

  switch (phase.name) {
    case 'offline':
      return <Offline />
    case 'login':
      return <LoginScreen api={api} notice={phase.notice} onLogin={() => setPhase({ name: 'shell', fresh: true })} />
    case 'shell':
      return (
        <Suspense fallback={<div className="shell-loading" aria-busy="true" />}>
          <Shell api={api} fresh={phase.fresh} onExit={exit} />
        </Suspense>
      )
  }
}
