import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { DriveIcon, FolderIcon, SparklesIcon } from '../components/Icons'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { ThemeToggle } from '../components/ThemeToggle'
import { useScan } from '../hooks/ScanContext'
import { Explorer } from '../pages/Explorer'
import { Home } from '../pages/Home'
import { Insights } from '../pages/Insights'
import { Scan } from '../pages/Scan'

export function App() {
  const { t } = useTranslation()
  const { running } = useScan()
  const location = useLocation()
  const items = [
    { to: '/', label: t('nav.drives'), end: true, id: 'nav-drives', icon: <DriveIcon /> },
    { to: '/explorer', label: t('nav.explorer'), end: false, id: 'nav-explorer', icon: <FolderIcon /> },
    { to: '/insights', label: t('nav.insights'), end: false, id: 'nav-insights', icon: <SparklesIcon /> }
  ]
  return (
    <div className="flex h-screen">
      <aside className="flex w-60 shrink-0 flex-col gap-6 border-r border-line bg-panel px-4 py-5">
        <div className="flex items-center gap-3 px-2">
          <Brand size={34} />
          <h1 className="text-base font-semibold tracking-tight" data-testid="app-title">{t('app.name')}</h1>
        </div>
        <nav className="flex flex-col gap-1" aria-label="main">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-testid={item.id}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-panel2 hover:text-fg'
                }`
              }
            >
              {item.icon}
              <span className="flex-1">{item.label}</span>
              {running && item.to === '/explorer' && <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          <ThemeToggle />
          <LanguageSwitcher />
        </div>
      </aside>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-8">
        <div key={location.pathname} className="page-enter flex min-h-0 flex-1 flex-col">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/scan" element={<Scan />} />
            <Route path="/explorer" element={<Explorer />} />
            <Route path="/insights" element={<Insights />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  )
}
