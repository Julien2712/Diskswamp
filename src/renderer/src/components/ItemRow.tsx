import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { InsightItem } from '@shared/insights'
import { formatAge, formatBytes, isRealDate } from '../lib/format'
import { FileIcon, FolderIcon, RevealIcon, TrashIcon } from './Icons'

/** One file or folder with its size, a bar relative to the biggest of the list, and its actions. */
export function ItemRow({ item, max, now, onReveal, onTrash }: {
  item: InsightItem; max: number; now: number; onReveal: () => void; onTrash: () => void
}): ReactNode {
  const { t, i18n } = useTranslation()
  return (
    <li className="group flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-panel2" data-testid="insight-row">
      <span className={`shrink-0 ${item.kind === 'dir' ? 'text-accent' : 'text-muted'}`}>{item.kind === 'dir' ? <FolderIcon /> : <FileIcon />}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={item.name}>{item.name}</p>
        <p className="truncate text-xs text-muted" title={item.path}>{item.path}</p>
      </div>
      {isRealDate(item.mtimeMs) && <span className="hidden w-28 shrink-0 text-right text-xs text-muted lg:block">{formatAge(item.mtimeMs, now, i18n.language)}</span>}
      <span className="hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-panel2 group-hover:bg-line sm:block" aria-hidden="true">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${max > 0 ? Math.max(2, (item.size / max) * 100) : 0}%` }} />
      </span>
      <span className="w-20 shrink-0 text-right font-semibold tabular-nums">{formatBytes(item.size, i18n.language)}</span>
      <span className="flex shrink-0">
        <button type="button" className="icon-btn" title={t('menu.reveal')} aria-label={`${t('menu.reveal')} : ${item.name}`} onClick={onReveal}><RevealIcon /></button>
        <button type="button" className="icon-btn icon-btn-danger" title={t('menu.trash')} aria-label={`${t('menu.trash')} : ${item.name}`} onClick={onTrash} data-testid="insight-trash"><TrashIcon /></button>
      </span>
    </li>
  )
}
