import React, { useEffect, useRef, useState } from 'react'
import {
  Bell,
  ChevronDown,
  FileText,
  Heart,
  Languages,
  Laptop,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Moon,
  ShieldCheck,
  Sun,
  User as UserIcon,
} from 'lucide-react'
import { useUserSession } from '../context/UserSessionContext'

interface NavbarProps {
  currentTab: 'recommend' | 'catalog'
  onTabChange: (tab: 'recommend' | 'catalog') => void
  lang: 'ar' | 'en'
  onToggleLang: () => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onTabChange,
  lang,
  onToggleLang,
  theme,
  onToggleTheme,
}) => {
  const isAr = lang === 'ar'
  const isDark = theme === 'dark'
  const {
    user,
    wishlistItems,
    unreadCount,
    setAuthModalOpen,
    setWishlistDrawerOpen,
    setNotificationsOpen,
    openFeedbackModal,
    openProsConsModal,
    setAdminConsoleOpen,
    logout,
  } = useUserSession()

  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!accountMenuOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setAccountMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [accountMenuOpen])

  const firstName = user?.fullName?.trim().split(/\s+/)[0] || (isAr ? 'حسابي' : 'Account')

  return (
    <header className="nav">
      <div className="nav-inner">
        <div className="nav-brand">
          <div className="nav-logo" aria-hidden="true">
            <Laptop className="w-4.5 h-4.5" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <h1 className="nav-title">
              <span>la<span className="text-[var(--gold)] font-bold">P</span>ick</span>
            </h1>
            <p className="nav-sub">
              {isAr
                ? 'مقارنة أسعار مصر + مراجعات حقيقية'
                : 'Egypt live prices · Verified real reviews'}
            </p>
          </div>
        </div>

        <div className="nav-actions">
          <nav className="nav-tabs" aria-label={isAr ? 'التنقل الرئيسي' : 'Primary navigation'}>
            <button
              type="button"
              aria-pressed={currentTab === 'recommend'}
              onClick={() => onTabChange('recommend')}
              className="nav-tab"
            >
              <span>{isAr ? 'ترشيح ذكي' : 'Find My Laptop'}</span>
            </button>
            <button
              type="button"
              aria-pressed={currentTab === 'catalog'}
              onClick={() => onTabChange('catalog')}
              className="nav-tab"
            >
              <span>{isAr ? 'تصفح الكتالوج' : 'Browse Catalog'}</span>
            </button>
          </nav>

          <div className="flex items-center gap-1 sm:gap-1.5">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setWishlistDrawerOpen(true)}
                  className="lang-btn relative w-10 px-0 lg:w-auto lg:px-3 justify-center"
                  aria-label={isAr ? 'قائمة المفضلة' : 'Watchlist'}
                  title={isAr ? 'قائمة المفضلة' : 'Watchlist'}
                >
                  <Heart className="w-4 h-4 text-[var(--gold)] shrink-0" strokeWidth={1.8} />
                  <span className="hidden lg:inline">{isAr ? 'المفضلة' : 'Watchlist'}</span>
                  {wishlistItems.length > 0 && (
                    <span className="nav-count-badge absolute -top-1.5 -end-1.5 lg:static rounded-full bg-[var(--gold-cta)] lg:bg-[var(--gold-dim)] lg:border lg:border-[var(--gold)] min-w-[18px] h-[18px] lg:h-auto lg:min-w-0 px-1 lg:px-1.5 lg:py-0.5 inline-flex items-center justify-center text-[10px] leading-none font-mono font-bold text-[var(--text-inverse)] lg:text-[var(--gold-bright)] num">
                      {wishlistItems.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setNotificationsOpen(true)}
                  className={`lang-btn relative w-10 px-0 justify-center ${
                    unreadCount > 0 ? 'border-[var(--gold)] text-[var(--gold-bright)]' : ''
                  }`}
                  aria-label={isAr ? 'التنبيهات' : 'Notifications'}
                  title={isAr ? 'التنبيهات' : 'Notifications'}
                >
                  <Bell className="w-4 h-4" strokeWidth={1.8} />
                  {unreadCount > 0 && (
                    <span className="nav-count-badge absolute -top-1.5 -end-1.5 rounded-full bg-[var(--gold-cta)] min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center text-[10px] leading-none font-mono font-bold text-[var(--text-inverse)] num">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((o) => !o)}
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                    aria-label={isAr ? `قائمة الحساب: ${firstName}` : `Account menu: ${firstName}`}
                    className="lang-btn max-sm:w-10 max-sm:px-0"
                  >
                    <UserIcon className="w-4 h-4 text-[var(--text-primary)]" strokeWidth={1.8} />
                    <span className="hidden sm:inline max-w-[90px] truncate">{firstName}</span>
                    <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.8} />
                  </button>

                  {accountMenuOpen && (
                    <div
                      role="menu"
                      className="fixed inset-x-3 top-[60px] sm:inset-x-auto sm:top-auto sm:absolute sm:end-0 sm:mt-1.5 w-auto sm:w-64 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-2xl z-[var(--z-modal)]"
                    >
                      <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] mb-1">
                        <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                          {user.fullName}
                        </div>
                        <div dir="ltr" className="text-[11px] font-mono text-[var(--text-muted)] truncate text-start">
                          {user.email}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false)
                          openProsConsModal(null, 'mine')
                        }}
                        className="w-full min-h-[40px] flex items-center gap-2 rounded-[7px] px-2.5 py-2 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-raised)] transition-colors text-start"
                      >
                        <MessageSquarePlus className="w-4 h-4 text-[var(--gold)] shrink-0" strokeWidth={1.8} />
                        <span>{isAr ? 'مساهماتي' : 'My Contributions'}</span>
                      </button>

                      {user.role === 'User' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountMenuOpen(false)
                            openFeedbackModal(null, 'mine')
                          }}
                          className="w-full min-h-[40px] flex items-center gap-2 rounded-[7px] px-2.5 py-2 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-raised)] transition-colors text-start"
                        >
                          <FileText className="w-4 h-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>{isAr ? 'بلاغاتي' : 'My Reports'}</span>
                        </button>
                      )}

                      {user.role === 'Admin' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountMenuOpen(false)
                            setAdminConsoleOpen(true)
                          }}
                          className="w-full min-h-[40px] flex items-center gap-2 rounded-[7px] px-2.5 py-2 text-[12.5px] font-medium text-[var(--gold-bright)] hover:bg-[var(--bg-raised)] transition-colors text-start"
                        >
                          <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                          <span>{isAr ? 'لوحة الإدارة' : 'Admin Console'}</span>
                        </button>
                      )}

                      <div className="my-1 border-t border-[var(--border-subtle)]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false)
                          void logout()
                        }}
                        className="w-full min-h-[40px] flex items-center gap-2 rounded-[7px] px-2.5 py-2 text-[12.5px] text-[var(--danger)] hover:bg-[var(--danger-dim)] transition-colors text-start"
                      >
                        <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                        <span>{isAr ? 'تسجيل الخروج' : 'Sign out'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="lang-btn border-[var(--gold)] text-[var(--gold-bright)]"
                aria-label={isAr ? 'تسجيل الدخول' : 'Sign in'}
              >
                <LogIn className="w-4 h-4" strokeWidth={1.8} />
                <span>{isAr ? 'دخول' : 'Sign in'}</span>
              </button>
            )}

            <span className="hidden sm:block h-5 w-px bg-[var(--border-subtle)] mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={onToggleTheme}
              className="lang-btn w-10 px-0 justify-center"
              aria-label={
                isDark
                  ? isAr
                    ? 'التبديل للوضع النهاري'
                    : 'Switch to light mode'
                  : isAr
                  ? 'التبديل للوضع الليلي'
                  : 'Switch to dark mode'
              }
              title={
                isDark
                  ? isAr
                    ? 'وضع نهاري'
                    : 'Light mode'
                  : isAr
                  ? 'وضع ليلي'
                  : 'Dark mode'
              }
            >
              {isDark ? (
                <Sun className="w-4 h-4" strokeWidth={1.8} />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.8} />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleLang}
              className="lang-btn px-2 sm:px-3"
              aria-label={isAr ? 'Switch to English' : 'التحويل إلى العربية'}
              title={isAr ? 'Switch to English' : 'التحويل إلى العربية'}
            >
              <Languages className="w-4 h-4 shrink-0" strokeWidth={1.8} />
              <span>{isAr ? 'EN' : 'عربي'}</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
