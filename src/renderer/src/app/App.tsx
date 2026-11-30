import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Home } from '../pages/Home'
import { Scan } from '../pages/Scan'
import { LanguageSwitcher } from '../components/LanguageSwitcher'

export function App() {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 px-6 py-3 dark:border-slate-700">
        <h1 className="text-lg font-semibold" data-testid="app-title">
          {t('app.name')}
        </h1>
        <LanguageSwitcher />
      </header>
      <main className="flex-1 p-6">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/scan" element={<Scan />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
