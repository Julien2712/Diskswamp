import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AppsIcon, BoltIcon, CompareIcon, CopyIcon, DriveIcon, FolderIcon, GridIcon, RefreshIcon, SearchIcon, SparklesIcon } from '../components/Icons'
import { CommandPalette, type PaletteCommand } from '../components/CommandPalette'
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
import { formatAge, formatBytes } from '../lib/format'

export function App() {
  const { t, i18n } = useTranslation()
  const { running, scan, progress, summary, start } = useScan()
  const navigate = useNavigate()
  const [now] = useState(() => Date.now())
  const [paletteOpen, setPaletteOpen] = useState(false)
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const rescan = (): void => {
    if (!scan) return
    void start(scan.rootPath)
    void navigate('/scan')
  }

  const commands: PaletteCommand[] = [
    ...[...analysis, ...system].map((item) => ({ id: item.id, label: item.label, icon: item.icon, run: () => void navigate(item.to) })),
    ...(scan && !running ? [{ id: 'rescan', label: t('scan.rescan', { path: scan.rootPath }), icon: <RefreshIcon />, run: rescan }] : [])
  ]

  return (
    <div className="flex h-screen">
      <aside className="flex w-16 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-panel px-2.5 py-4 md:w-60 md:px-3">
        <button
          type="button" onClick={() => setPaletteOpen(true)} title={`${t('search.title')} (Ctrl+K)`} aria-label={t('search.title')} data-testid="open-search"
          className="flex items-center justify-center gap-2.5 rounded-lg border border-line bg-bg px-3 py-2 text-sm text-muted transition hover:border-accent hover:text-fg md:justify-start"
        >
          <SearchIcon />
          <span className="hidden flex-1 text-left md:inline">{t('search.title')}</span>
          <kbd className="hidden rounded border border-line bg-panel px-1.5 font-sans text-[11px] md:inline">Ctrl K</kbd>
        </button>
        <nav className="flex flex-col gap-4" aria-label="main">
          {groups.map((group, gi) => (
            <div key={group.title} className="flex flex-col gap-0.5">
              <p className="hidden px-3 pb-1 text-xs font-medium text-muted md:block">{group.title}</p>
              {gi > 0 && <hr className="mx-2 mb-2 border-line md:hidden" />}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  data-testid={item.id}
                  title={item.label}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    `flex items-center justify-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors md:justify-start ${
                      isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-panel2 hover:text-fg'
                    }`
                  }
                >
                  {item.icon}
                  <span className="hidden flex-1 md:inline">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          {scan && (
            <div className="hidden rounded-xl border border-line bg-panel2 p-3 text-xs md:block" data-testid="scan-card">
              <NavLink to={running ? '/scan' : '/explorer'} className="block hover:text-accent">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  {running && <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />}
                  <span className="truncate" title={scan.rootPath}>{scan.rootPath}</span>
                </p>
                <p className="mt-0.5 tabular-nums text-muted">
                  {running
                    ? `${t('scan.running')} ${formatBytes(progress?.bytesScanned ?? 0, i18n.language)}`
                    : summary && `${formatBytes(summary.totalBytes, i18n.language)} · ${formatAge(summary.finishedAt, now, i18n.language)}`}
                </p>
              </NavLink>
              {!running && (
                <button type="button" onClick={rescan} className="btn btn-sm mt-2.5 w-full" data-testid="rescan">
                  <RefreshIcon /> {t('scan.rescanShort')}
                </button>
              )}
            </div>
          )}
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
      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
    </div>
  )
}
