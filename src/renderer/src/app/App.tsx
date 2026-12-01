import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { Home } from '../pages/Home'
import { Explorer } from '../pages/Explorer'
import { Insights } from '../pages/Insights'
import { Scan } from '../pages/Scan'
import { LanguageSwitcher } from '../components/LanguageSwitcher'

export function App() {
  const { t } = useTranslation()
  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 px-6 py-3 dark:border-slate-700">
        <div className="flex items-center gap-6">
          <h1 className="text-lg font-semibold" data-testid="app-title">
            {t('app.name')}
          </h1>
          <nav className="flex gap-4 text-sm">
            {[
              { to: '/', label: t('nav.drives'), end: true, id: 'nav-drives' },
              { to: '/explorer', label: t('nav.explorer'), end: false, id: 'nav-explorer' },
              { to: '/insights', label: t('nav.insights'), end: false, id: 'nav-insights' }
            ].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-testid={item.id}
                className={({ isActive }) =>
                  isActive ? 'font-medium text-sky-600' : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
        <LanguageSwitcher />
      </header>
      <main className="flex min-h-0 flex-1 flex-col p-6">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/scan" element={<Scan />} />
          <Route path="/explorer" element={<Explorer />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
