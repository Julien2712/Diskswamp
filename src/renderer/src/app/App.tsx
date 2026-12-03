import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AppsIcon, BoltIcon, CompareIcon, CopyIcon, DriveIcon, FolderIcon, GridIcon, SparklesIcon } from '../components/Icons'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { ThemeToggle } from '../components/ThemeToggle'
import { useScan } from '../hooks/ScanContext'
import { UpdateBanner } from '../components/UpdateBanner'
import { Compare } from '../pages/Compare'
import { Programs } from '../pages/Programs'
import { Startup } from '../pages/Startup'
import { Duplicates } from '../pages/Duplicates'
import { Explorer } from '../pages/Explorer'
import { Home } from '../pages/Home'
import { Categories } from '../pages/Categories'
import { Insights } from '../pages/Insights'
import { Scan } from '../pages/Scan'

export function App() {
  const { t } = useTranslation()
  const { running, scan, progress } = useScan()
  const location = useLocation()
  const analysis = [
    { to: '/', label: t('nav.drives'), end: true, id: 'nav-drives', icon: <DriveIcon /> },
    { to: '/explorer', label: t('nav.explorer'), end: false, id: 'nav-explorer', icon: <FolderIcon /> },
    { to: '/categories', label: t('nav.categories'), end: false, id: 'nav-categories', icon: <GridIcon /> },
    { to: '/duplicates', label: t('nav.duplicates'), end: false, id: 'nav-duplicates', icon: <CopyIcon /> },
    { to: '/compare', label: t('nav.compare'), end: false, id: 'nav-compare', icon: <CompareIcon /> },
    { to: '/insights', label: t('nav.insights'), end: false, id: 'nav-insights', icon: <SparklesIcon /> }
  ]
  const system = [
    { to: '/programs', label: t('nav.programs'), end: false, id: 'nav-programs', icon: <AppsIcon /> },
    { to: '/startup', label: t('nav.startup'), end: false, id: 'nav-startup', icon: <BoltIcon /> }
  ]
  const groups = [
    { title: t('nav.groupAnalysis'), items: analysis },
    { title: t('nav.groupTools'), items: system }
  ]
  return (
    <div className="flex h-screen">
      <aside className="flex w-16 shrink-0 flex-col gap-6 border-r border-line bg-panel px-2.5 py-5 md:w-60 md:px-4">
        <nav className="flex flex-col gap-1" aria-label="main">
          {groups.map((group, gi) => (
            <div key={group.title} className="flex flex-col gap-1">
              <p className={`px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted ${gi > 0 ? 'mt-3' : ''} hidden md:block`}>{group.title}</p>
              {gi > 0 && <hr className="mx-2 my-2 border-line md:hidden" />}
          {group.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-testid={item.id}
              title={item.label}
              aria-label={item.label}
              className={({ isActive }) =>
                `flex items-center justify-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition md:justify-start ${
                  isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-panel2 hover:text-fg'
                }`
              }
            >
              {item.icon}
              <span className="hidden flex-1 md:inline">{item.label}</span>
              {running && item.to === '/explorer' && <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />}
            </NavLink>
          ))}
            </div>
          ))}
        </nav>
        {scan && (
          <NavLink to={running ? '/scan' : '/explorer'} className="hidden rounded-xl border border-line bg-panel2 p-3 text-xs transition hover:border-accent md:block" data-testid="scan-card">
            <p className="flex items-center gap-2 font-medium">
              {running && <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />}
              {running ? t('scan.running') : t('nav.lastScan')}
            </p>
            <p className="mt-1 truncate text-muted" title={scan.rootPath}>{scan.rootPath}</p>
            {running && progress && <p className="mt-0.5 tabular-nums text-muted">{progress.filesScanned.toLocaleString()}</p>}
          </NavLink>
        )}
        <div className="mt-auto space-y-3">
          <ThemeToggle />
          <LanguageSwitcher />
        </div>
      </aside>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6 lg:p-8">
        <UpdateBanner />
        <div key={location.pathname} className="page-enter flex min-h-0 flex-1 flex-col">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/scan" element={<Scan />} />
            <Route path="/explorer" element={<Explorer />} />
            <Route path="/categories" element={<Categories />} />
            <Route path="/duplicates" element={<Duplicates />} />
            <Route path="/programs" element={<Programs />} />
            <Route path="/startup" element={<Startup />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/insights" element={<Insights />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  )
}
