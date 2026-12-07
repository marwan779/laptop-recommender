import React from 'react'
import { Heart, X } from 'lucide-react'
import { useUserSession } from '../context/UserSessionContext'

interface WishlistToastProps {
  lang: 'ar' | 'en'
  liftForCompareBar?: boolean
}

export const WishlistToast: React.FC<WishlistToastProps> = ({
  lang,
  liftForCompareBar = false,
}) => {
  const { wishlistToastTitle, dismissWishlistToast, setWishlistDrawerOpen } = useUserSession()
  const isAr = lang === 'ar'

  if (!wishlistToastTitle) return null

  return (
    <div
      className={`fixed inset-x-3 sm:inset-x-auto sm:end-5 z-[var(--z-toast)] sm:max-w-sm wl-toast-enter transition-all ${
        liftForCompareBar ? 'bottom-28 sm:bottom-24' : 'bottom-4 sm:bottom-5'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2.5 rounded-[12px] border border-[var(--gold)] bg-[var(--bg-surface)] px-3.5 py-2.5 shadow-2xl">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--gold-dim)] border border-[var(--gold)] text-[var(--gold-bright)]">
          <Heart className="w-4 h-4 fill-current wl-heart-pop" strokeWidth={2} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-bold text-[var(--gold-bright)]">
            {isAr ? 'تمت الإضافة إلى المفضلة' : 'Added to Watchlist'}
          </div>
          <div dir="auto" className="truncate text-[12.5px] text-[var(--text-primary)]">
            {wishlistToastTitle}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            dismissWishlistToast()
            setWishlistDrawerOpen(true)
          }}
          className="shrink-0 min-h-[36px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-raised)] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--gold-bright)] hover:border-[var(--gold)]"
        >
          {isAr ? 'ضبط التنبيه' : 'Set alert'}
        </button>

        <button
          type="button"
          onClick={dismissWishlistToast}
          aria-label={isAr ? 'إغلاق' : 'Dismiss'}
          className="w-9 h-9 -me-1 shrink-0 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
