import { useTranslation } from 'react-i18next'
import { SUPPORTED_LANGUAGES, setLanguage, type Language } from '../i18n'

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-muted">
      <span>{t('settings.language')}</span>
      <select
        className="rounded-lg border border-line bg-panel px-2 py-1 text-sm text-fg"
        value={i18n.language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        data-testid="language-select"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang} value={lang}>{lang.toUpperCase()}</option>
        ))}
      </select>
    </label>
  )
}
