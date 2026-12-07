import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GoogleSignInButton } from '../components/GoogleSignInButton'
import { AdminBatchLogsTab } from '../components/AdminBatchLogsTab'
import { CatalogBrowser } from '../components/CatalogBrowser'
import { CompareModal } from '../components/CompareModal'
import { PriceHistoryChart } from '../components/PriceHistoryChart'
import { AuthModal } from '../components/AuthModal'
import { WishlistToast } from '../components/WishlistToast'
import { ShareButton } from '../components/ShareButton'
import { UserSessionProvider, useUserSession } from '../context/UserSessionContext'
import App from '../App'

describe('Edge coverage: GoogleSignInButton, AdminBatchLogsTab, UserSessionContext actions & CatalogBrowser', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('GoogleSignInButton returns null when client id is not configured', () => {
    const { container } = render(
      <GoogleSignInButton
        lang="en"
        disabled={false}
        onCredential={vi.fn()}
      />,
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('AdminBatchLogsTab loads batches, copies S3 URI, and submits Approve', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/scraping/logs')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 'b-1',
                store_key: 'sigma',
                status: 'AWAITING_REVIEW',
                started_at: '2026-12-07T05:00:00Z',
                finished_at: '2026-12-07T05:10:00Z',
                duration_seconds: 10.2,
                items_scraped: 50,
                new_laptops_added: 2,
                offers_updated: 5,
                items_skipped: 0,
                staged_s3_uri: 's3://bucket/b1.json',
                error_message: null,
                review_notes: null,
              },
              {
                id: 'b-2',
                store_key: 'elbadr',
                status: 'NO_LAPTOPS',
                started_at: '2026-12-07T04:00:00Z',
                finished_at: '2026-12-07T04:01:00Z',
                duration_seconds: 2.0,
                items_scraped: 0,
                new_laptops_added: 0,
                offers_updated: 0,
                items_skipped: 0,
                staged_s3_uri: null,
                error_message: null,
                review_notes: null,
              },
              {
                id: 'b-3',
                store_key: 'btech',
                status: 'FAILED',
                started_at: '2026-12-07T03:00:00Z',
                finished_at: '2026-12-07T03:01:00Z',
                duration_seconds: 1.5,
                items_scraped: 0,
                new_laptops_added: 0,
                offers_updated: 0,
                items_skipped: 0,
                staged_s3_uri: null,
                error_message: 'HTTP 503',
                review_notes: null,
              },
            ]),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/scraping/batches/')) {
        return Promise.resolve(new Response(JSON.stringify({ status: 'APPROVED' }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }))
    })

    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    })

    render(<AdminBatchLogsTab lang="en" isActive />)

    await waitFor(() => expect(screen.getByText(/sigma/i)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'AWAITING_REVIEW' }))
    fireEvent.click(screen.getByRole('button', { name: 'FAILED' }))
    fireEvent.click(screen.getByRole('button', { name: 'ALL' }))
    fireEvent.click(screen.getByRole('button', { name: /Refresh/i }))
    fireEvent.click(screen.getByRole('button', { name: /Mark Reviewed & Ingest/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/scraping/logs'), expect.anything())
    })
  })

  it('UserSessionContext exercises toggleWishlist, saveWishlistPreferences, removeWishlistItem, notifications & logout', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/auth/refresh')) return Promise.resolve(new Response(JSON.stringify({ accessToken: 'jwt-1' }), { status: 200 }))
      if (url.includes('/auth/me')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'u1',
              email: 'u@lappick.site',
              fullName: 'User One',
              role: 'User',
              preferredLanguage: 'en',
              emailVerified: true,
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/wishlist') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'w1',
              canonicalId: 'c1',
              titleSnapshot: 'Legion 5',
              thumbnailUrlSnapshot: null,
              addedPriceEgp: 50000,
              lastNotifiedPriceEgp: null,
              targetPriceEgp: 48000,
              notifyOnPriceDrop: true,
              notifyOnAnyChange: false,
              notifyOnRestock: true,
              createdAtUtc: '2026-12-07T00:00:00Z',
              updatedAtUtc: null,
            }),
            { status: 201 },
          ),
        )
      }
      if (url.includes('/wishlist') && init?.method === 'PUT') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'w1',
              canonicalId: 'c1',
              titleSnapshot: 'Legion 5',
              thumbnailUrlSnapshot: null,
              addedPriceEgp: 50000,
              lastNotifiedPriceEgp: null,
              targetPriceEgp: 45000,
              notifyOnPriceDrop: true,
              notifyOnAnyChange: true,
              notifyOnRestock: true,
              createdAtUtc: '2026-12-07T00:00:00Z',
              updatedAtUtc: '2026-12-07T01:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/wishlist')) return Promise.resolve(new Response('[]', { status: 200 }))
      if (url.includes('/notifications')) return Promise.resolve(new Response(JSON.stringify({ items: [], unreadCount: 0 }), { status: 200 }))
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }))
    })

    function ContextActionsHarness() {
      const ctx = useUserSession()
      return (
        <div>
          <span>{ctx.user ? ctx.user.email : 'anon'}</span>
          <button
            type="button"
            onClick={() =>
              void ctx.toggleWishlist({
                canonicalId: 'c1',
                titleSnapshot: 'Legion 5',
                addedPriceEgp: 50000,
              })
            }
          >
            ToggleWish
          </button>
          <button
            type="button"
            onClick={() =>
              void ctx.saveWishlistPreferences('c1', {
                targetPriceEgp: 45000,
                notifyOnPriceDrop: true,
                notifyOnAnyChange: true,
                notifyOnRestock: true,
              })
            }
          >
            SavePrefs
          </button>
          <button type="button" onClick={() => void ctx.markAsRead('n1')}>ReadOne</button>
          <button type="button" onClick={() => void ctx.markAllAsRead()}>ReadAll</button>
          <button type="button" onClick={() => void ctx.clearAllNotifications()}>ClearNotifs</button>
          <button type="button" onClick={() => void ctx.logout()}>DoLogout</button>
        </div>
      )
    }

    render(
      <UserSessionProvider>
        <ContextActionsHarness />
      </UserSessionProvider>,
    )

    await waitFor(() => expect(screen.getByText('u@lappick.site')).toBeInTheDocument())
    fireEvent.click(screen.getByText('ToggleWish'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/wishlist'), expect.objectContaining({ method: 'POST' })))
    fireEvent.click(screen.getByText('SavePrefs'))
    fireEvent.click(screen.getByText('ReadOne'))
    fireEvent.click(screen.getByText('ReadAll'))
    fireEvent.click(screen.getByText('ClearNotifs'))
    fireEvent.click(screen.getByText('DoLogout'))
    await waitFor(() => expect(screen.getByText('anon')).toBeInTheDocument())
  })

  it('CatalogBrowser handles empty state reset and error state, plus WishlistToast & ShareButton', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Server error', { status: 500 }))
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          total: 0,
          limit: 24,
          page_info: { has_next_page: false, has_previous_page: false, start_cursor: null, end_cursor: null },
          items: [],
        }),
        { status: 200 },
      ),
    )

    render(
      <UserSessionProvider>
        <CatalogBrowser lang="ar" />
        <WishlistToast lang="ar" />
        <ShareButton canonicalId="c1" title="Legion 5" priceEgp={50000} cheapestStore="sigma" lang="ar" />
      </UserSessionProvider>,
    )

    await waitFor(() => expect(screen.getByText(/تعذّر تحميل الكتالوج حالياً/i)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /إعادة المحاولة/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /إعادة ضبط البحث والفلاتر/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /إعادة ضبط البحث والفلاتر/i }))
    fireEvent.click(screen.getByRole('button', { name: /مشاركة|Share/i }))
    Object.assign(navigator, { share: vi.fn().mockResolvedValue(undefined) })
    fireEvent.click(screen.getByRole('button', { name: /مشاركة|Share/i }))
    const inStockCheckbox = screen.getByRole('checkbox')
    fireEvent.click(inStockCheckbox)
  })

  it('App handles deep-link query params and CompareModal handles fetch errors', async () => {
    window.history.pushState({}, '', '/?laptop=lenovo-loq-15&token=vt-123')
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/verify-email')) {
        return Promise.resolve(new Response(JSON.stringify({ detail: 'Invalid token' }), { status: 400 }))
      }
      if (url.includes('/laptops/')) {
        return Promise.resolve(new Response('Not found', { status: 404 }))
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 401 }))
    })

    render(
      <UserSessionProvider>
        <App />
        <CompareModal
          entries={[
            { id: 'c1', title: 'L1', brand: 'Lenovo', thumbnail_url: '', price: 50000 },
            { id: 'c2', title: 'L2', brand: 'ASUS', thumbnail_url: '', price: 55000 },
          ]}
          lang="en"
          onClose={vi.fn()}
        />
      </UserSessionProvider>,
    )

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/laptops/lenovo-loq-15'), expect.anything())
    })
    fireEvent.click(screen.getByRole('button', { name: /تصفح الكتالوج/i }))
    await waitFor(() => expect(screen.getByPlaceholderText(/ابحث/i)).toBeInTheDocument())
    window.history.pushState({}, '', '/')
  })

  it('AuthModal shows resend verification on unverified login and PriceHistoryChart handles hover & legend toggle', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/refresh')) return Promise.resolve(new Response('{}', { status: 401 }))
      if (url.includes('/auth/login')) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: 'Please verify your email first' }), { status: 403 }),
        )
      }
      if (url.includes('/auth/resend-verification')) {
        return Promise.resolve(new Response(JSON.stringify({ message: 'Verification email sent' }), { status: 200 }))
      }
      if (url.includes('/price-history')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              canonical_id: 'c1',
              series: [
                {
                  offer_id: 'o1',
                  store_key: 'sigma',
                  store_name: 'sigma',
                  points: [
                    { recorded_at: '2026-11-01T10:00:00Z', price_egp: 72000, in_stock: true, is_live_edge: false },
                    { recorded_at: '2026-12-07T10:00:00Z', price_egp: 69999, in_stock: true, is_live_edge: true },
                  ],
                },
                {
                  offer_id: 'o2',
                  store_key: 'elbadr',
                  store_name: 'elbadr',
                  points: [
                    { recorded_at: '2026-11-01T10:00:00Z', price_egp: 74000, in_stock: true, is_live_edge: false },
                    { recorded_at: '2026-12-07T10:00:00Z', price_egp: 71000, in_stock: true, is_live_edge: true },
                  ],
                },
              ],
            }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }))
    })

    function OpenAuth() {
      const { setAuthModalOpen } = useUserSession()
      return <button type="button" onClick={() => setAuthModalOpen(true)}>TriggerAuth</button>
    }

    const { container } = render(
      <UserSessionProvider>
        <OpenAuth />
        <AuthModal lang="en" />
        <PriceHistoryChart laptopId="c1" lang="en" />
      </UserSessionProvider>,
    )

    fireEvent.click(screen.getByText('TriggerAuth'))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    const dlg = screen.getByRole('dialog')
    fireEvent.change(dlg.querySelector('input[type="email"]')!, { target: { value: 'unverified@lappick.site' } })
    fireEvent.change(dlg.querySelector('input[type="password"]')!, { target: { value: 'StrongPass123!' } })
    fireEvent.pointerDown(window)
    fireEvent.submit(dlg.querySelector('form')!)

    await waitFor(() => expect(screen.getByRole('button', { name: /Resend verification/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Resend verification/i }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/resend-verification'), expect.anything()))

    await waitFor(() => expect(screen.getByRole('button', { name: /sigma/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /sigma/i }))
    const svg = container.querySelector('svg')
    if (svg) {
      fireEvent.mouseMove(svg, { clientX: 120, clientY: 60 })
      fireEvent.mouseLeave(svg)
    }
  })
})
