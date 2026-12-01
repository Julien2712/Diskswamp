import type { PathSegment } from '@shared/scan'

interface BreadcrumbProps {
  segments: PathSegment[]
  onSelect: (index: number) => void
}

export function Breadcrumb({ segments, onSelect }: BreadcrumbProps) {
  return (
    <nav aria-label="breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1 text-sm" data-testid="breadcrumb">
      {segments.map((segment, index) => {
        const last = index === segments.length - 1
        return (
          <span key={segment.nodeId} className="flex min-w-0 items-center gap-1">
            {index > 0 && <span className="text-slate-400" aria-hidden="true">/</span>}
            {last ? (
              <span className="truncate font-medium" aria-current="page">{segment.name}</span>
            ) : (
              <button
                type="button"
                onClick={() => onSelect(index)}
                className="truncate text-sky-600 hover:underline"
              >
                {segment.name}
              </button>
            )}
          </span>
        )
      })}
    </nav>
  )
}
