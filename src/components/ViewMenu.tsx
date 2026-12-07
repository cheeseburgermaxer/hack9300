import { Building, Layers, MapPinned, Megaphone, PersonWheelchair, type LucideIcon } from 'lucide-react'
import { useLang } from '../i18n'
import type { InfoView } from '../types'

const VIEWS: { id: InfoView; icon: LucideIcon }[] = [
  { id: 'overview', icon: Layers },
  { id: 'issues', icon: Megaphone },
  { id: 'places', icon: MapPinned },
  { id: 'buildings', icon: Building },
  { id: 'accessibility', icon: PersonWheelchair },
]

/** Info view switcher: each button recolors the city to show one kind of data. */
export function ViewMenu({ view, onChange }: { view: InfoView; onChange: (v: InfoView) => void }) {
  const { t } = useLang()
  return (
    <nav className="view-menu" aria-label={t('views')}>
      {VIEWS.map(({ id, icon: Icon }) => (
        <button
          key={id}
          className={`view-btn ${view === id ? 'active' : ''}`}
          onClick={() => onChange(id)}
          aria-pressed={view === id}
          aria-label={t(`view_${id}`)}
          title={t(`view_${id}`)}
        >
          <Icon size={20} />
          <span>{t(`view_${id}`)}</span>
        </button>
      ))}
    </nav>
  )
}
