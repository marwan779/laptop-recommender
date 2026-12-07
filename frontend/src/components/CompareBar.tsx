import React from 'react'
import { Scale, X } from 'lucide-react'
import type { CompareEntry } from '../types/compare'
import { ProductThumbnail } from './ProductThumbnail'

interface CompareBarProps {
  entries: CompareEntry[]
  lang: 'ar' | 'en'
  onRemove: (id: string) => void
  onClear: () => void
  onOpen: () => void
}

export const CompareBar: React.FC<CompareBarProps> = ({
  entries,
  lang,
  onRemove,
  onClear,
  onOpen,
}) => {
  const isAr = lang === 'ar'
  if (entries.length === 0) return null

  return (
    <div className="fixed inset-x-0 bottom-0 z-[var(--z-bar)] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none">
      <div className="pointer-events-auto mx-auto max-w-3xl rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-overlay)] shadow-[var(--shadow-2)] px-3 py-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto sm:flex-wrap pb-0.5 sm:pb-0">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="relative flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] ps-1 pe-8 py-1 min-w-0 shrink-0 max-w-[140px] sm:max-w-[165px]"
              >
                <div className="w-7 h-7 rounded-[5px] overflow-hidden bg-[var(--studio-well)] shrink-0">
                  <ProductThumbnail
                    src={entry.thumbnail_url}
                    alt=""
                    brand={entry.brand}
                    compact
                    className="w-full h-full object-contain"
                  />
                </div>
                <span dir="auto" className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                  {entry.title}
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(entry.id)}
                  aria-label={isAr ? `إزالة ${entry.title}` : `Remove ${entry.title}`}
                  className="absolute end-0.5 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--bg-overlay)] transition-colors"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2.4} />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClear}
              className="btn-ghost min-h-[40px]"
            >
              {isAr ? 'مسح الكل' : 'Clear all'}
            </button>
            <button
              type="button"
              onClick={onOpen}
              disabled={entries.length < 2}
              className="btn btn-primary btn-sm min-h-[40px] flex-1 sm:flex-none"
              title={
                entries.length < 2
                  ? isAr
                    ? 'اختر جهازين على الأقل'
                    : 'Select at least two laptops'
                  : undefined
              }
            >
              <Scale className="w-3.5 h-3.5" strokeWidth={2} />
              <span>
                {isAr ? `قارن الآن (${entries.length})` : `Compare now (${entries.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
