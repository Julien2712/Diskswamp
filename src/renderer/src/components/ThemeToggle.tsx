import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { loadThemePreference, saveThemePreference, type ThemePreference } from '../lib/theme'
import { MonitorIcon, MoonIcon, SunIcon } from './Icons'

const OPTIONS: { id: ThemePreference; icon: () => React.JSX.Element }[] = [
  { id: 'light', icon: SunIcon },
  { id: 'system', icon: MonitorIcon },
  { id: 'dark', icon: MoonIcon }
]

export function ThemeToggle() {
  const { t } = useTranslation()
  const [pref, setPref] = useState<ThemePreference>(loadThemePreference)
  return (
    <div className="segmented max-md:flex-col" role="group" aria-label={t('settings.theme')} data-testid="theme-toggle">
      {OPTIONS.map(({ id, icon: Glyph }) => (
        <button
          key={id}
          type="button"
          aria-pressed={pref === id}
          title={t(`settings.themes.${id}`)}
          aria-label={t(`settings.themes.${id}`)}
          data-testid={`theme-${id}`}
          onClick={() => { setPref(id); saveThemePreference(id) }}
          className="flex flex-1 items-center justify-center"
        >
          <Glyph />
        </button>
      ))}
    </div>
  )
}
