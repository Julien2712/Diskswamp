import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

export type ToastKind = 'success' | 'error' | 'info'

interface Toast {
  id: number
  kind: ToastKind
  text: string
}

interface ToastApi {
  show: (kind: ToastKind, text: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)
const DURATION_MS: Record<ToastKind, number> = { success: 5000, info: 5000, error: 9000 }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  const show = useCallback(
    (kind: ToastKind, text: string) => {
      const id = nextId.current++
      setToasts((list) => [...list.slice(-3), { id, kind, text }])
      setTimeout(() => dismiss(id), DURATION_MS[kind])
    },
    [dismiss]
  )
  const api = useMemo(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            data-testid="toast"
            data-kind={toast.kind}
            className={`pointer-events-auto flex items-start gap-3 rounded-lg px-4 py-3 text-sm shadow-lg ${
              toast.kind === 'error' ? 'bg-red-600 text-white' : toast.kind === 'success' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-white'
            }`}
          >
            <span className="flex-1 break-words">{toast.text}</span>
            <button type="button" onClick={() => dismiss(toast.id)} aria-label="Close" className="opacity-70 hover:opacity-100">×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}
