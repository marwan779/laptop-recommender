import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { useRef } from 'react'
import {
  fetchCatalog,
  fetchLaptopDetail,
  fetchLaptopPriceHistory,
  fetchRecommendations,
} from '../services/api'
import { fetchScrapingBatchLogs, submitBatchReview } from '../services/scrapingApi'
import {
  addToWishlist,
  changeAdminUserRole,
  changeAdminUserStatus,
  clearAllNotifications,
  clearTokens,
  fetchAdminFeedback,
  fetchAdminProsConsSuggestions,
  fetchAdminUsers,
  fetchCurrentUser,
  fetchMyFeedback,
  fetchMyProsConsSuggestions,
  fetchNotifications,
  fetchUnreadCount,
  fetchWishlist,
  getAccessToken,
  loginUser,
  loginWithGoogle,
  logoutUser,
  markAllNotificationsRead,
  markNotificationRead,
  refreshAccessToken,
  registerUser,
  removeFromWishlist,
  resendVerificationEmail,
  reviewAdminFeedback,
  reviewAdminProsConsSuggestion,
  setOnAuthExpired,
  storeTokens,
  submitFeedback,
  submitProsConsSuggestion,
  updateWishlistPreferences,
  verifyEmail,
} from '../services/usersApi'
import {
  formatTelemetryHeader,
  getPageTelemetrySnapshot,
  isSuspiciousBotTelemetry,
  useInteractionTelemetry,
} from '../hooks/useInteractionTelemetry'
import { useModalBehavior } from '../hooks/useModalBehavior'

describe('api.ts service', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fetches recommendations with session token and retries once on 403', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ token: 'tok-1', expires_in_seconds: 900 }), { status: 200 }))
      .mockResolvedValueOnce(new Response('forbidden', { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ token: 'tok-2', expires_in_seconds: 900 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'OK', recommendations: [] }), { status: 200 }))

    const res = await fetchRecommendations({ budget_egp: 45000, persona: 'balanced' })
    expect(res.status).toBe('OK')
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('sanitizes HTML error bodies in fetchRecommendations', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<html><body>Bad Gateway</body></html>', { status: 502 }),
    )

    await expect(fetchRecommendations({ budget_egp: 30000 }, false)).rejects.toThrow(
      'Recommendation failed (502): Service temporarily unavailable',
    )
  })

  it('fetches catalog with filters, laptop detail, and price history', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], total_count: 0 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ canonical_id: 'c1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ points: [] }), { status: 200 }))

    await fetchCatalog({ search: 'legion', min_price: 20000, max_price: 70000, brand: 'Lenovo', in_stock_only: true, limit: 24, min_cpu_score: 70 })
    expect(String(fetchMock.mock.calls[0][0])).toContain('search=legion')
    expect(String(fetchMock.mock.calls[0][0])).toContain('min_cpu_score=70')

    const detail = await fetchLaptopDetail('c1')
    expect(detail.canonical_id).toBe('c1')

    const history = await fetchLaptopPriceHistory('c1', 30)
    expect(history).toEqual({ points: [] })
  })
})

describe('scrapingApi.ts service', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    storeTokens('admin-jwt')
  })

  afterEach(() => {
    clearTokens()
    vi.unstubAllGlobals()
  })

  it('fetches batch logs and submits batch review', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify([{ batch_id: 'b1' }]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'APPROVED' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'Batch locked' }), { status: 409 }))

    const logs = await fetchScrapingBatchLogs('PENDING', 20)
    expect(logs).toHaveLength(1)

    const review = await submitBatchReview('b1', 'REVIEWED', 'Looks good')
    expect(review.status).toBe('APPROVED')

    await expect(submitBatchReview('b1', 'REJECTED')).rejects.toThrow('Batch locked')
  })
})

describe('usersApi.ts service', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    clearTokens()
    setOnAuthExpired(null)
  })

  afterEach(() => {
    clearTokens()
    setOnAuthExpired(null)
    vi.unstubAllGlobals()
  })

  it('handles auth lifecycle, 401 refresh retry, and expired callback', async () => {
    const expiredSpy = vi.fn()
    setOnAuthExpired(expiredSpy)

    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'tok-login' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Registered' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'tok-verified' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Sent' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'tok-google' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))

    await loginUser({ email: 'a@b.com', password: 'pw' })
    expect(getAccessToken()).toBe('tok-login')
    await registerUser({ email: 'a@b.com', password: 'pw', fullName: 'A', preferredLanguage: 'en' })
    await verifyEmail({ token: 't' })
    await resendVerificationEmail({ email: 'a@b.com' })
    await loginWithGoogle({ idToken: 'g-tok' })
    await logoutUser()
    expect(getAccessToken()).toBeNull()

    // 401 -> refresh -> retry succeeds
    fetchMock
      .mockResolvedValueOnce(new Response('unauthorized', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'refreshed' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'u1', email: 'a@b.com' }), { status: 200 }))

    const me = await fetchCurrentUser()
    expect(me.email).toBe('a@b.com')
    expect(getAccessToken()).toBe('refreshed')

    // Failed refresh triggers expired callback
    fetchMock.mockResolvedValueOnce(new Response('bad', { status: 401 }))
    expect(await refreshAccessToken()).toBeNull()
    expect(expiredSpy).toHaveBeenCalledTimes(1)

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
    expect(await fetchWishlist()).toEqual([])

    storeTokens('jwt-admin')
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 })))
    await addToWishlist({ canonicalId: 'c1', titleSnapshot: 'Legion 5', addedPriceEgp: 69999 })
    await updateWishlistPreferences('c1', { targetPriceEgp: 60000, notifyOnPriceDrop: true, notifyOnAnyChange: false, notifyOnRestock: true })
    await removeFromWishlist('c1')
    await fetchNotifications()
    await fetchUnreadCount()
    await markNotificationRead('n1')
    await markAllNotificationsRead()
    await clearAllNotifications()
    await submitFeedback({ category: 'WRONG_PRICE', title: 'Bad price', description: 'Fix it' })
    await fetchMyFeedback()
    await fetchAdminFeedback('OPEN')
    await reviewAdminFeedback('f1', { status: 'RESOLVED', adminNotes: 'Fixed' })
    await submitProsConsSuggestion({ canonicalId: 'c1', pointType: 'PRO', originalText: 'Good screen' })
    await fetchMyProsConsSuggestions()
    await fetchAdminProsConsSuggestions('PENDING')
    await reviewAdminProsConsSuggestion('p1', { decision: 'ACCEPTED', approvedTextEn: 'Good', approvedTextAr: 'جيد' })
    await fetchAdminUsers('omar')
    await changeAdminUserRole('u1', 'Admin')
    await changeAdminUserStatus('u1', false)
  })
})

describe('hooks (useInteractionTelemetry & useModalBehavior)', () => {
  it('formats telemetry and detects bot vs human snapshots', () => {
    const snap = getPageTelemetrySnapshot()
    expect(formatTelemetryHeader(snap)).toMatch(/^p=\d+;k=\d+;t=\d+;w=[01]$/)
    expect(isSuspiciousBotTelemetry({ pointerEvents: 0, keyboardEvents: 0, elapsedMs: 100, webdriver: false })).toBe(true)
    expect(isSuspiciousBotTelemetry({ pointerEvents: 1, keyboardEvents: 0, elapsedMs: 100, webdriver: false })).toBe(false)
    expect(isSuspiciousBotTelemetry({ pointerEvents: 0, keyboardEvents: 0, elapsedMs: 1000, webdriver: true })).toBe(true)
  })

  it('tracks component interaction telemetry and modal Escape/Tab behavior', () => {
    const onClose = vi.fn()
    let latestSnap = { pointerEvents: 0, keyboardEvents: 0, elapsedMs: 0, webdriver: false }

    function ModalHarness() {
      const ref = useRef<HTMLDivElement>(null)
      const { getSnapshot } = useInteractionTelemetry(true)
      useModalBehavior({ isOpen: true, onClose, containerRef: ref })
      return (
        <div ref={ref} data-testid="modal">
          <button type="button" onClick={() => { latestSnap = getSnapshot() }}>First</button>
          <button type="button">Last</button>
        </div>
      )
    }

    const { getByText } = render(<ModalHarness />)
    expect(document.body.style.overflow).toBe('hidden')

    fireEvent.pointerDown(window)
    fireEvent.keyDown(window, { key: 'a' })
    fireEvent.click(getByText('First'))
    expect(latestSnap.pointerEvents).toBeGreaterThanOrEqual(1)
    expect(latestSnap.keyboardEvents).toBeGreaterThanOrEqual(1)

    fireEvent.keyDown(document, { key: 'Tab' })
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
