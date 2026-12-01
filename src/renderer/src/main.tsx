import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './i18n'
import './styles.css'
import { App } from './app/App'
import { ScanProvider } from './hooks/ScanContext'
import { ToastProvider } from './hooks/ToastContext'
import { applyTheme, loadThemePreference } from './lib/theme'

applyTheme(loadThemePreference())
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(loadThemePreference()))

const root = document.getElementById('root')
if (!root) throw new Error('Root element not found')

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <ToastProvider>
        <ScanProvider>
          <App />
        </ScanProvider>
      </ToastProvider>
    </HashRouter>
  </StrictMode>
)
