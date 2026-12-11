import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { LangProvider } from './i18n.tsx'
import './styles.css'
import './theme.css'
import './polish.css'

// The shared multiplayer city and the staff dashboard are separate screens (#multiplayer, #admin),
// loaded only when opened, so the solo game stays as it was.
const MultiplayerApp = lazy(() => import('./multiplayer/MultiplayerApp.tsx'))
const AdminApp = lazy(() => import('./multiplayer/AdminApp.tsx'))

type Screen = 'game' | 'multiplayer' | 'admin'
const screenOf = (): Screen => (location.hash === '#multiplayer' ? 'multiplayer' : location.hash === '#admin' ? 'admin' : 'game')

function Root() {
  const [screen, setScreen] = useState<Screen>(screenOf)
  useEffect(() => {
    const sync = () => setScreen(screenOf())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  if (screen === 'game') return <App />
  return <Suspense fallback={null}>{screen === 'multiplayer' ? <MultiplayerApp /> : <AdminApp />}</Suspense>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <Root />
    </LangProvider>
  </StrictMode>,
)
