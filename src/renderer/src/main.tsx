import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './i18n'
import './styles.css'
import { App } from './app/App'
import { ScanProvider } from './hooks/ScanContext'

const root = document.getElementById('root')
if (!root) throw new Error('Root element not found')

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <ScanProvider>
        <App />
      </ScanProvider>
    </HashRouter>
  </StrictMode>
)
