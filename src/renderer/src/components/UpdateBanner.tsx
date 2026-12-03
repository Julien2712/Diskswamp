import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UpdateInfo } from '@shared/update'

export const UPDATE_CHECK_KEY = 'disksweep.updateCheck'
const DISMISSED_KEY = 'disksweep.updateDismissed'

export function updateCheckEnabled(): boolean {
  try {
    return localStorage.getItem(UPDATE_CHECK_KEY) !== 'off'
  } catch {
    return true
  }
}

/** Shows a dismissible notice when a newer release exists on GitHub. */
export function UpdateBanner() {
  const { t } = useTranslation()
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    if (!updateCheckEnabled()) return
    let active = true
    void window.api.checkForUpdate().then(
      (r) => {
        if (!active || !r.available) return
        let dismissed = ''
        try { dismissed = localStorage.getItem(DISMISSED_KEY) ?? '' } catch { /* no storage */ }
        if (dismissed !== r.latest) setInfo(r)
      },
      () => undefined
    )
    return () => { active = false }
  }, [])

  if (!info || hidden) return null
  return (
    <div role="status" data-testid="update-banner" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm">
      <span className="flex-1 font-medium">{t('update.available', { latest: info.latest, current: info.current })}</span>
      <a href={info.url} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">{t('update.download')}</a>
      <button
        type="button" className="btn btn-sm"
        onClick={() => {
          try { localStorage.setItem(DISMISSED_KEY, info.latest) } catch { /* no storage */ }
          setHidden(true)
        }}
      >{t('update.later')}</button>
    </div>
  )
}
