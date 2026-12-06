import React, { useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck, ExternalLink, Trash2, X } from 'lucide-react'
import { useUserSession } from '../context/UserSessionContext'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { formatEgp, formatShortDate } from '../utils/formatters'
import type { NotificationItem } from '../types/users'

interface NotificationsDrawerProps {
  lang: 'ar' | 'en'
  onSelectNotification?: (notification: NotificationItem) => void
}

function getChangeTypeLabel(changeType: string, isAr: boolean): string {
  switch (changeType) {
    case 'PRICE_DROP':
      return isAr ? 'انخفاض السعر' : 'Price Drop'
    case 'RESTOCK':
      return isAr ? 'عودة التوفر' : 'Restock'
    default:
      return isAr ? 'تحديث السعر' : 'Price Update'
  }
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  lang,
  onSelectNotification,
}) => {
  const {
    notificationsOpen,
    setNotificationsOpen,
    notifications,
    unreadCount,
    notificationsLoading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    clearAllNotifications,
  } = useUserSession()
  const [clearing, setClearing] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearError, setClearError] = useState<string | null>(null)
  const drawerRef = useRef<HTMLElement | null>(null)
  const isAr = lang === 'ar'

  useModalBehavior({
    isOpen: notificationsOpen,
    onClose: () => setNotificationsOpen(false),
    containerRef: drawerRef,
  })

  useEffect(() => {
    if (notificationsOpen) {
      setConfirmClear(false)
      setClearError(null)
      void refreshNotifications()
    }
  }, [notificationsOpen, refreshNotifications])

  useEffect(() => {
    if (!confirmClear) return
    const t = window.setTimeout(() => setConfirmClear(false), 4000)
    return () => window.clearTimeout(t)
  }, [confirmClear])

  if (!notificationsOpen) return null

  const handleNotificationClick = (n: NotificationItem) => {
    if (!n.isRead) {
      void markAsRead(n.id)
    }
    setNotificationsOpen(false)
    onSelectNotification?.(n)
  }

  const handleClearAll = async () => {
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    if (clearing) return
    setClearing(true)
    setClearError(null)
    try {
      await clearAllNotifications()
      setConfirmClear(false)
    } catch (err) {
      setClearError(err instanceof Error ? err.message : isAr ? 'تعذر حذف التنبيهات' : 'Failed to clear alerts')
    } finally {
      setClearing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--z-drawer)] flex justify-end bg-[var(--overlay-scrim)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'التنبيهات' : 'Notifications'}
      onClick={() => setNotificationsOpen(false)}
    >
      <aside
        ref={drawerRef}
        tabIndex={-1}
        className="flex h-full w-full max-w-md flex-col border-s border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-raised)] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[var(--gold)] shrink-0" />
            <h2 className="font-display text-[16px] font-bold text-[var(--text-primary)] truncate">
              {isAr ? 'التنبيهات' : 'Price Alerts'}
            </h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[var(--gold-dim)] border border-[var(--gold)] px-2 py-0.5 text-[11px] font-mono font-bold text-[var(--gold-bright)] num">
                {unreadCount}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setNotificationsOpen(false)}
            className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(unreadCount > 0 || notifications.length > 0) && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-input)] px-4 sm:px-5 py-2 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[var(--success)]" />
                <span>{isAr ? 'تحديد الكل كمقروء' : 'Mark all read'}</span>
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleClearAll()}
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-[7px] border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  confirmClear
                    ? 'border-[var(--danger)] bg-[var(--danger-dim)] text-[var(--danger)] font-semibold'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--danger)] hover:text-[var(--danger)]'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {clearing
                    ? isAr
                      ? 'جاري الحذف...'
                      : 'Clearing...'
                    : confirmClear
                    ? isAr
                      ? 'تأكيد حذف الكل؟'
                      : 'Confirm clear all?'
                    : isAr
                    ? 'حذف الكل'
                    : 'Clear all'}
                </span>
              </button>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {clearError && (
            <div className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12px] text-[var(--danger)]">
              {clearError}
            </div>
          )}

          {notificationsLoading ? (
            <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
              {isAr ? 'جاري تحميل التنبيهات...' : 'Loading alerts...'}
            </div>
          ) : notifications.length === 0 ? (
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-8 text-center space-y-2">
              <Bell className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                {isAr ? 'لا توجد تنبيهات بعد' : 'No alerts yet'}
              </p>
              <p className="text-[12px] text-[var(--text-muted)]">
                {isAr
                  ? 'ستظهر هنا إشعارات انخفاض الأسعار أو عودة التوفر للابتوبات المفضلة.'
                  : 'Price drops and restocks for your watched laptops will appear here.'}
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const badgeColor =
                n.changeType === 'PRICE_DROP'
                  ? 'border-[var(--success)] text-[var(--success)] bg-[var(--success-dim)]'
                  : n.changeType === 'RESTOCK'
                  ? 'border-[var(--gold)] text-[var(--gold-bright)] bg-[var(--gold-dim)]'
                  : 'border-[var(--border-strong)] text-[var(--text-secondary)] bg-[var(--bg-input)]'

              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleNotificationClick(n)}
                  className={`group w-full text-start rounded-[10px] border p-3.5 transition-colors hover:border-[var(--gold)] ${
                    n.isRead
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-raised)] opacity-85 hover:opacity-100'
                      : 'border-[var(--gold)] bg-[var(--bg-raised)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${badgeColor}`}>
                      {getChangeTypeLabel(n.changeType, isAr)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-muted)] num">
                      {formatShortDate(n.createdAtUtc, lang)}
                      <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 text-[var(--gold-bright)] transition-opacity" />
                    </span>
                  </div>

                  <div className="mt-2 flex items-start justify-between gap-2">
                    <h4 dir="auto" className="text-[13.5px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--gold-bright)] transition-colors">
                      {n.title}
                    </h4>
                    {!n.isRead && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--gold)]" />
                    )}
                  </div>

                  <p dir="auto" className="mt-1 text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                    {n.message}
                  </p>

                  {n.newPriceEgp != null && (
                    <div className="mt-2 flex items-center flex-wrap gap-2 text-[12px] font-mono num">
                      <span className="font-bold text-[var(--gold-bright)]">
                        {formatEgp(n.newPriceEgp, lang)} {isAr ? 'ج.م' : 'EGP'}
                      </span>
                      {n.oldPriceEgp != null && n.oldPriceEgp !== n.newPriceEgp && (
                        <span className="text-[var(--text-muted)] line-through">
                          {formatEgp(n.oldPriceEgp, lang)} {isAr ? 'ج.م' : 'EGP'}
                        </span>
                      )}
                      {n.cheapestStore && (
                        <span className="text-[var(--text-muted)]">· {n.cheapestStore}</span>
                      )}
                    </div>
                  )}
                </button>
              )
            })
          )}
        </div>
      </aside>
    </div>
  )
}
