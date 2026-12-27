import type { ReactNode } from 'react'

function Icon({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const DriveIcon = () => (<Icon><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M3 13l2.5-7.2A2 2 0 0 1 7.4 4.5h9.2a2 2 0 0 1 1.9 1.3L21 13" /><path d="M7 16.5h.01M11 16.5h.01" /></Icon>)
export const FolderIcon = () => (<Icon><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></Icon>)
export const SparklesIcon = () => (<Icon><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></Icon>)
export const SunIcon = () => (<Icon size={16}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Icon>)
export const MoonIcon = () => (<Icon size={16}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></Icon>)
export const MonitorIcon = () => (<Icon size={16}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Icon>)
export const RefreshIcon = () => (<Icon size={16}><path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4" /></Icon>)
export const TrashIcon = () => (<Icon size={16}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Icon>)
export const ArrowUpIcon = () => (<Icon size={16}><path d="M12 19V5M6 11l6-6 6 6" /></Icon>)
export const ChevronIcon = () => (<Icon size={14}><path d="M9 6l6 6-6 6" /></Icon>)
export const FileIcon = () => (<Icon size={16}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></Icon>)
export const StackIcon = () => (<Icon size={16}><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></Icon>)
export const BoxIcon = () => (<Icon size={18}><path d="M21 8l-9-5-9 5 9 5z" /><path d="M3 8v8l9 5 9-5V8M12 13v8" /></Icon>)
export const CodeIcon = () => (<Icon size={18}><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" /></Icon>)
export const DownloadIcon = () => (<Icon size={18}><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></Icon>)
export const BroomIcon = () => (<Icon size={18}><path d="M19 3l-6 6M10.5 8.5l5 5-3 3a5 5 0 0 1-7 0l-1-1a5 5 0 0 1 0-7z" /><path d="M5 14l3 3" /></Icon>)
export const GridIcon = () => (<Icon><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></Icon>)
export const CopyIcon = () => (<Icon><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></Icon>)
export const CompareIcon = () => (<Icon><path d="M7 4v16M17 4v16" /><path d="M3 8l4-4 4 4M13 16l4 4 4-4" /></Icon>)
export const AppsIcon = () => (<Icon><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M17.5 14v7M14 17.5h7" /></Icon>)
export const BoltIcon = () => (<Icon><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></Icon>)
export const SearchIcon = () => (<Icon><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></Icon>)
export const RevealIcon = () => (<Icon size={16}><path d="M14 4h6v6M20 4l-8 8" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Icon>)
export const ClockIcon = () => (<Icon><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></Icon>)
