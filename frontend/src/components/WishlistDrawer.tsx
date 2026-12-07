import React, { useRef, useState } from 'react'
import { Heart, Trash2, X, Check, ExternalLink } from 'lucide-react'
import { useUserSession } from '../context/UserSessionContext'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { formatShortLaptopName } from '../utils/laptopSummary'
import { formatEgp } from '../utils/formatters'
import type { WishlistItem } from '../types/users'

interface WishlistDrawerProps {
  lang: 'ar' | 'en'
  onSelectLaptop?: (canonicalId: string, title: string) => void
}

const WishlistItemRow: React.FC<{
  item: WishlistItem
  lang: 'ar' | 'en'
  onSave: (
    canonicalId: string,
    prefs: {
      targetPriceEgp: number | null
      notifyOnPriceDrop: boolean
      notifyOnAnyChange: boolean
      notifyOnRestock: boolean
    },
  ) => Promise<WishlistItem>
  onRemove: (canonicalId: string) => Promise<void>
  onOpenLaptop: (canonicalId: string, title: string) => void
}> = ({ item, lang, onSave, onRemove, onOpenLaptop }) => {
  const isAr = lang === 'ar'
  const [targetInput, setTargetInput] = useState<string>(
    item.targetPriceEgp != null ? String(item.targetPriceEgp) : '',
  )
  const [notifyDrop, setNotifyDrop] = useState<boolean>(item.notifyOnPriceDrop)
  const [notifyRestock, setNotifyRestock] = useState<boolean>(item.notifyOnRestock)
  const [notifyAny, setNotifyAny] = useState<boolean>(item.notifyOnAnyChange)
  const [saving, setSaving] = useState(false)
  const [savedFlag, setSavedFlag] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async () => {
    setError(null)
    const parsed = targetInput.trim() === '' ? null : Number(targetInput.trim())
    if (parsed !== null && (!Number.isFinite(parsed) || parsed <= 0)) {
      setError(isAr ? 'أدخل سعراً مستهدفاً صحيحاً' : 'Enter a valid target price > 0')
      return
    }
    setSaving(true)
    try {
      await onSave(item.canonicalId, {
        targetPriceEgp: parsed,
        notifyOnPriceDrop: notifyDrop,
        notifyOnAnyChange: notifyAny,
        notifyOnRestock: notifyRestock,
      })
      setSavedFlag(true)
      window.setTimeout(() => setSavedFlag(false), 1800)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() =>
              onOpenLaptop(
                item.canonicalId,
                formatShortLaptopName(item.titleSnapshot) || item.titleSnapshot,
              )
            }
            className="inline-flex items-center gap-1.5 text-start text-[14px] font-semibold text-[var(--text-primary)] hover:text-[var(--gold-bright)] hover:underline leading-snug"
          >
            <span dir="auto">{formatShortLaptopName(item.titleSnapshot) || item.titleSnapshot}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
          </button>
          <div className="mt-1 flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[13px] font-bold text-[var(--gold-bright)] num">
              {formatEgp(item.addedPriceEgp, lang)} {isAr ? 'ج.م' : 'EGP'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onRemove(item.canonicalId)}
          className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--danger)] hover:text-[var(--danger)] transition-colors"
          title={isAr ? 'إزالة من المفضلة' : 'Remove from wishlist'}
          aria-label={isAr ? 'إزالة من المفضلة' : 'Remove from wishlist'}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
        <div className="flex items-center gap-2">
          <label className="text-[12px] text-[var(--text-secondary)] shrink-0">
            {isAr ? 'السعر المستهدف (ج.م):' : 'Target price (EGP):'}
          </label>
          <input
            type="number"
            min={1}
            dir="auto"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            placeholder={isAr ? 'أي انخفاض' : 'Any drop'}
            className={`w-full min-h-[42px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[13px] text-[var(--text-primary)] num focus:border-[var(--gold)] focus:outline-none ${
              targetInput ? 'font-mono' : ''
            }`}
          />
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--text-secondary)]">
          <label className="inline-flex items-center gap-2 min-h-[40px] cursor-pointer">
            <input
              type="checkbox"
              checked={notifyDrop}
              onChange={(e) => setNotifyDrop(e.target.checked)}
              className="checkbox"
            />
            <span>{isAr ? 'انخفاض السعر' : 'Price drop'}</span>
          </label>
          <label className="inline-flex items-center gap-2 min-h-[40px] cursor-pointer">
            <input
              type="checkbox"
              checked={notifyRestock}
              onChange={(e) => setNotifyRestock(e.target.checked)}
              className="checkbox"
            />
            <span>{isAr ? 'عودة التوفر' : 'Restock'}</span>
          </label>
          <label className="inline-flex items-center gap-2 min-h-[40px] cursor-pointer">
            <input
              type="checkbox"
              checked={notifyAny}
              onChange={(e) => setNotifyAny(e.target.checked)}
              className="checkbox"
            />
            <span>{isAr ? 'أي تغيير' : 'Any change'}</span>
          </label>
        </div>

        {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="btn btn-secondary btn-sm w-full justify-center min-h-[40px]"
        >
          {savedFlag ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              <span>{isAr ? 'تم الحفظ' : 'Saved'}</span>
            </>
          ) : saving ? (
            <span>{isAr ? 'جاري الحفظ...' : 'Saving...'}</span>
          ) : (
            <span>{isAr ? 'حفظ تفضيلات التنبيه' : 'Save alert settings'}</span>
          )}
        </button>
      </div>
    </div>
  )
}

export const WishlistDrawer: React.FC<WishlistDrawerProps> = ({ lang, onSelectLaptop }) => {
  const {
    wishlistDrawerOpen,
    setWishlistDrawerOpen,
    wishlistItems,
    saveWishlistPreferences,
    removeWishlistItem,
  } = useUserSession()
  const isAr = lang === 'ar'
  const drawerRef = useRef<HTMLElement | null>(null)

  useModalBehavior({
    isOpen: wishlistDrawerOpen,
    onClose: () => setWishlistDrawerOpen(false),
    containerRef: drawerRef,
  })

  if (!wishlistDrawerOpen) return null

  return (
    <div
      className="fixed inset-0 z-[var(--z-drawer)] flex justify-end bg-[var(--overlay-scrim)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'قائمة المفضلة' : 'Wishlist'}
      onClick={() => setWishlistDrawerOpen(false)}
    >
      <aside
        ref={drawerRef}
        tabIndex={-1}
        className="flex h-full w-full max-w-md flex-col border-s border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-raised)] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Heart className="w-4 h-4 text-[var(--gold)] fill-current shrink-0" />
            <h2 className="font-display text-[16px] font-bold text-[var(--text-primary)] truncate">
              {isAr ? 'المفضلة وتنبيهات الأسعار' : 'Watchlist & Price Alerts'}
            </h2>
            <span className="rounded-full bg-[var(--bg-input)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-mono text-[var(--text-secondary)] num">
              {wishlistItems.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setWishlistDrawerOpen(false)}
            className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {wishlistItems.length === 0 ? (
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-8 text-center space-y-2">
              <Heart className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                {isAr ? 'قائمة المفضلة فارغة' : 'Your watchlist is empty'}
              </p>
              <p className="text-[12px] text-[var(--text-muted)]">
                {isAr
                  ? 'اضغط على أيقونة القلب في أي لابتوب لمتابعة أسعاره وتلقي التنبيهات.'
                  : 'Click the heart button on any laptop to track prices and get alerts.'}
              </p>
            </div>
          ) : (
            wishlistItems.map((item) => (
              <WishlistItemRow
                key={item.id}
                item={item}
                lang={lang}
                onSave={saveWishlistPreferences}
                onRemove={removeWishlistItem}
                onOpenLaptop={(canonicalId, title) => {
                  setWishlistDrawerOpen(false)
                  onSelectLaptop?.(canonicalId, title)
                }}
              />
            ))
          )}
        </div>
      </aside>
    </div>
  )
}
