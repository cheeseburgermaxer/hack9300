import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { LangProvider } from './i18n.tsx'
import './styles.css'
import './theme.css'
import './polish.css'

// The shared multiplayer city, the room screen and the staff dashboard are separate screens
// (#multiplayer, #live, #admin),
// loaded only when opened, so the solo game stays as it was.
const MultiplayerApp = lazy(() => import('./multiplayer/MultiplayerApp.tsx'))
const AdminApp = lazy(() => import('./multiplayer/AdminApp.tsx'))
const LiveApp = lazy(() => import('./multiplayer/LiveApp.tsx'))

type Screen = 'game' | 'multiplayer' | 'admin' | 'live'
const SCREENS: Record<string, Screen> = { '#multiplayer': 'multiplayer', '#admin': 'admin', '#live': 'live' }
const screenOf = (): Screen => SCREENS[location.hash] ?? 'game'

function Root() {
  const [screen, setScreen] = useState<Screen>(screenOf)
  useEffect(() => {
    const sync = () => setScreen(screenOf())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  if (screen === 'game') return <App />
  return <Suspense fallback={null}>{screen === 'multiplayer' ? <MultiplayerApp /> : screen === 'live' ? <LiveApp /> : <AdminApp />}</Suspense>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <Root />
    </LangProvider>
  </StrictMode>,
)
