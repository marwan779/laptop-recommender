import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AddWishlistItemRequest,
  AuthResponse,
  NotificationItem,
  UpdateWishlistPreferencesRequest,
  UserProfile,
  WishlistItem,
} from '../types/users'
import {
  addToWishlist,
  clearTokens,
  fetchCurrentUser,
  fetchNotifications,
  fetchUnreadCount,
  fetchWishlist,
  logoutUser,
  markAllNotificationsRead,
  markNotificationRead,
  refreshAccessToken,
  removeFromWishlist,
  setOnAuthExpired,
  updateWishlistPreferences,
  clearAllNotifications as clearAllNotificationsApi,
} from '../services/usersApi'

const DEFAULT_POLL_MS = import.meta.env.DEV ? 30_000 : 3_600_000
const POLL_INTERVAL_MS = (() => {
  const parsed = Number(import.meta.env.VITE_NOTIFICATIONS_POLL_MS)
  return Number.isFinite(parsed) && parsed >= 5_000 ? parsed : DEFAULT_POLL_MS
})()
const STALE_COOLDOWN_MS = import.meta.env.DEV ? 10_000 : 15 * 60_000

interface UserSessionContextValue {
  user: UserProfile | null
  authLoading: boolean
  wishlistItems: WishlistItem[]
  wishlistIds: Set<string>
  notifications: NotificationItem[]
  unreadCount: number
  notificationsLoading: boolean
  authModalOpen: boolean
  wishlistDrawerOpen: boolean
  notificationsOpen: boolean
  feedbackModalOpen: boolean
  feedbackInitialTab: 'submit' | 'mine'
  feedbackContext: { canonicalId?: string; laptopTitle?: string } | null
  prosConsModalOpen: boolean
  prosConsInitialTab: 'submit' | 'mine'
  prosConsContext: { canonicalId: string; laptopTitle: string } | null
  adminConsoleOpen: boolean
  wishlistToastTitle: string | null
  setAuthModalOpen: (open: boolean) => void
  setWishlistDrawerOpen: (open: boolean) => void
  setNotificationsOpen: (open: boolean) => void
  openFeedbackModal: (ctx?: { canonicalId?: string; laptopTitle?: string } | null, initialTab?: 'submit' | 'mine') => void
  closeFeedbackModal: () => void
  openProsConsModal: (ctx?: { canonicalId: string; laptopTitle: string } | null, initialTab?: 'submit' | 'mine') => void
  closeProsConsModal: () => void
  setAdminConsoleOpen: (open: boolean) => void
  dismissWishlistToast: () => void
  handleAuthSuccess: (auth: AuthResponse) => Promise<void>
  logout: () => Promise<void>
  toggleWishlist: (item: AddWishlistItemRequest) => Promise<void>
  saveWishlistPreferences: (
    canonicalId: string,
    prefs: UpdateWishlistPreferencesRequest,
  ) => Promise<WishlistItem>
  removeWishlistItem: (canonicalId: string) => Promise<void>
  refreshNotifications: () => Promise<void>
  markAsRead: (notificationId: string) => Promise<void>
  markAllAsRead: () => Promise<void>
  clearAllNotifications: () => Promise<void>
}

const UserSessionContext = createContext<UserSessionContextValue | null>(null)

export const UserSessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authLoading, setAuthLoading] = useState<boolean>(true)
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([])
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState<number>(0)
  const [notificationsLoading, setNotificationsLoading] = useState<boolean>(false)

  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false)
  const [wishlistDrawerOpen, setWishlistDrawerOpen] = useState<boolean>(false)
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false)
  const [feedbackModalOpen, setFeedbackModalOpen] = useState<boolean>(false)
  const [feedbackInitialTab, setFeedbackInitialTab] = useState<'submit' | 'mine'>('submit')
  const [feedbackContext, setFeedbackContext] = useState<{ canonicalId?: string; laptopTitle?: string } | null>(null)
  const [prosConsModalOpen, setProsConsModalOpen] = useState<boolean>(false)
  const [prosConsInitialTab, setProsConsInitialTab] = useState<'submit' | 'mine'>('submit')
  const [prosConsContext, setProsConsContext] = useState<{ canonicalId: string; laptopTitle: string } | null>(null)
  const [adminConsoleOpen, setAdminConsoleOpen] = useState<boolean>(false)
  const [wishlistToastTitle, setWishlistToastTitle] = useState<string | null>(null)

  const openFeedbackModal = useCallback(
    (ctx?: { canonicalId?: string; laptopTitle?: string } | null, initialTab: 'submit' | 'mine' = 'submit') => {
      setFeedbackContext(ctx ?? null)
      setFeedbackInitialTab(initialTab)
      setFeedbackModalOpen(true)
    },
    [],
  )

  const closeFeedbackModal = useCallback(() => {
    setFeedbackModalOpen(false)
    setFeedbackContext(null)
  }, [])

  const lastPollAtRef = useRef<number>(0)
  const pendingWishlistRef = useRef<AddWishlistItemRequest | null>(null)
  const pendingProsConsRef = useRef<{
    ctx: { canonicalId: string; laptopTitle: string } | null
    initialTab: 'submit' | 'mine'
  } | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const openProsConsModal = useCallback(
    (ctx?: { canonicalId: string; laptopTitle: string } | null, initialTab: 'submit' | 'mine' = 'submit') => {
      if (!user) {
        pendingProsConsRef.current = { ctx: ctx ?? null, initialTab }
        setAuthModalOpen(true)
        return
      }
      setProsConsContext(ctx ?? null)
      setProsConsInitialTab(ctx ? initialTab : 'mine')
      setProsConsModalOpen(true)
    },
    [user],
  )

  const closeProsConsModal = useCallback(() => {
    setProsConsModalOpen(false)
    setProsConsContext(null)
  }, [])

  const showWishlistToast = useCallback((title: string) => {
    setWishlistToastTitle(title)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setWishlistToastTitle(null)
      toastTimerRef.current = null
    }, 3600)
  }, [])

  const dismissWishlistToast = useCallback(() => {
    setWishlistToastTitle(null)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
  }, [])

  const resetSession = useCallback(() => {
    setUser(null)
    setWishlistItems([])
    setNotifications([])
    setUnreadCount(0)
    setWishlistDrawerOpen(false)
    setNotificationsOpen(false)
    setAdminConsoleOpen(false)
    dismissWishlistToast()
  }, [dismissWishlistToast])

  const loadUserData = useCallback(async () => {
    const [wl, unread] = await Promise.all([
      fetchWishlist().catch(() => [] as WishlistItem[]),
      fetchUnreadCount().catch(() => ({ unreadCount: 0 })),
    ])
    setWishlistItems(wl)
    setUnreadCount(unread.unreadCount)
    lastPollAtRef.current = Date.now()
  }, [])

  useEffect(() => {
    setOnAuthExpired(() => {
      resetSession()
    })
    return () => setOnAuthExpired(null)
  }, [resetSession])

  // Hydrate existing session on mount via HttpOnly refresh cookie
  useEffect(() => {
    let cancelled = false
    refreshAccessToken()
      .then(async (token) => {
        if (cancelled) return
        if (!token) {
          clearTokens()
          resetSession()
          return
        }
        const profile = await fetchCurrentUser()
        if (cancelled) return
        setUser(profile)
        await loadUserData()
      })
      .catch(() => {
        if (!cancelled) {
          clearTokens()
          resetSession()
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [loadUserData, resetSession])

  // Smart Polling for unread notification count (pauses when tab is hidden)
  useEffect(() => {
    if (!user) return

    const pollUnread = async () => {
      if (document.visibilityState === 'hidden') return
      try {
        const res = await fetchUnreadCount()
        setUnreadCount(res.unreadCount)
        lastPollAtRef.current = Date.now()
      } catch {
        // Silent fail on background poll
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastPollAtRef.current >= STALE_COOLDOWN_MS) {
        void pollUnread()
      }
    }

    const timer = window.setInterval(() => {
      void pollUnread()
    }, POLL_INTERVAL_MS)

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [user])

  const handleAuthSuccess = useCallback(
    async (auth: AuthResponse) => {
      setUser({
        userId: auth.userId,
        email: auth.email,
        fullName: auth.fullName,
        role: auth.role,
        preferredLanguage: auth.preferredLanguage,
      })
      setAuthModalOpen(false)
      await loadUserData()

      const pending = pendingWishlistRef.current
      pendingWishlistRef.current = null
      if (pending) {
        try {
          const created = await addToWishlist(pending)
          setWishlistItems((prev) =>
            prev.some((w) => w.canonicalId === created.canonicalId) ? prev : [created, ...prev],
          )
          showWishlistToast(created.titleSnapshot)
        } catch {
          // Ignore if already in wishlist
        }
      }

      const pendingProsCons = pendingProsConsRef.current
      pendingProsConsRef.current = null
      if (pendingProsCons) {
        setProsConsContext(pendingProsCons.ctx)
        setProsConsInitialTab(pendingProsCons.ctx ? pendingProsCons.initialTab : 'mine')
        setProsConsModalOpen(true)
      }
    },
    [loadUserData],
  )

  const logout = useCallback(async () => {
    try {
      await logoutUser()
    } catch {
      // Ignore network/API errors; local session must always clear
    } finally {
      resetSession()
    }
  }, [resetSession])

  const wishlistIds = useMemo(
    () => new Set(wishlistItems.map((w) => w.canonicalId)),
    [wishlistItems],
  )

  const toggleWishlist = useCallback(
    async (item: AddWishlistItemRequest) => {
      if (!user) {
        pendingWishlistRef.current = item
        setAuthModalOpen(true)
        return
      }

      if (wishlistIds.has(item.canonicalId)) {
        await removeFromWishlist(item.canonicalId)
        setWishlistItems((prev) => prev.filter((w) => w.canonicalId !== item.canonicalId))
      } else {
        const created = await addToWishlist(item)
        setWishlistItems((prev) => [created, ...prev.filter((w) => w.canonicalId !== created.canonicalId)])
        showWishlistToast(created.titleSnapshot)
      }
    },
    [user, wishlistIds, showWishlistToast],
  )

  const saveWishlistPreferences = useCallback(
    async (canonicalId: string, prefs: UpdateWishlistPreferencesRequest) => {
      const updated = await updateWishlistPreferences(canonicalId, prefs)
      setWishlistItems((prev) =>
        prev.map((w) => (w.canonicalId === canonicalId ? updated : w)),
      )
      return updated
    },
    [],
  )

  const removeWishlistItem = useCallback(async (canonicalId: string) => {
    await removeFromWishlist(canonicalId)
    setWishlistItems((prev) => prev.filter((w) => w.canonicalId !== canonicalId))
  }, [])

  const refreshNotifications = useCallback(async () => {
    if (!user) return
    setNotificationsLoading(true)
    try {
      const res = await fetchNotifications(false, 50)
      setNotifications(res.items)
      setUnreadCount(res.unreadCount)
      lastPollAtRef.current = Date.now()
    } finally {
      setNotificationsLoading(false)
    }
  }, [user])

  const markAsRead = useCallback(async (notificationId: string) => {
    const updated = await markNotificationRead(notificationId)
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? updated : n)),
    )
    setUnreadCount((prev) => Math.max(0, prev - 1))
  }, [])

  const markAllAsRead = useCallback(async () => {
    await markAllNotificationsRead()
    const now = new Date().toISOString()
    setNotifications((prev) => prev.map((n) => (n.isRead ? n : { ...n, isRead: true, readAtUtc: now })))
    setUnreadCount(0)
  }, [])

  const clearAllNotifications = useCallback(async () => {
    await clearAllNotificationsApi()
    setNotifications([])
    setUnreadCount(0)
  }, [])

  return (
    <UserSessionContext.Provider
      value={{
        user,
        authLoading,
        wishlistItems,
        wishlistIds,
        notifications,
        unreadCount,
        notificationsLoading,
        authModalOpen,
        wishlistDrawerOpen,
        notificationsOpen,
        feedbackModalOpen,
        feedbackInitialTab,
        feedbackContext,
        prosConsModalOpen,
        prosConsInitialTab,
        prosConsContext,
        adminConsoleOpen,
        wishlistToastTitle,
        setAuthModalOpen,
        setWishlistDrawerOpen,
        setNotificationsOpen,
        openFeedbackModal,
        closeFeedbackModal,
        openProsConsModal,
        closeProsConsModal,
        setAdminConsoleOpen,
        dismissWishlistToast,
        handleAuthSuccess,
        logout,
        toggleWishlist,
        saveWishlistPreferences,
        removeWishlistItem,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        clearAllNotifications,
      }}
    >
      {children}
    </UserSessionContext.Provider>
  )
}

export function useUserSession(): UserSessionContextValue {
  const ctx = useContext(UserSessionContext)
  if (!ctx) {
    throw new Error('useUserSession must be used within UserSessionProvider')
  }
  return ctx
}
