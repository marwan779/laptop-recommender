import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { UserSessionProvider, useUserSession } from '../context/UserSessionContext'
import { AuthModal } from '../components/AuthModal'
import { VerifyEmailModal } from '../components/VerifyEmailModal'
import { WishlistDrawer } from '../components/WishlistDrawer'
import { NotificationsDrawer } from '../components/NotificationsDrawer'
import { FeedbackModal } from '../components/FeedbackModal'
import { ProsConsSuggestionModal } from '../components/ProsConsSuggestionModal'
import { AdminConsoleDrawer } from '../components/AdminConsoleDrawer'
import { WishlistToast } from '../components/WishlistToast'

const adminProfile = {
  id: 'admin-1',
  email: 'admin@lappick.site',
  fullName: 'Omar Admin',
  role: 'Admin',
  preferredLanguage: 'en',
  emailVerified: true,
}

const sampleWishlist = [
  {
    id: 'w1',
    canonicalId: 'lenovo-legion-5',
    titleSnapshot: 'Lenovo Legion 5',
    thumbnailUrlSnapshot: null,
    addedPriceEgp: 69999,
    lastNotifiedPriceEgp: null,
    targetPriceEgp: 65000,
    notifyOnPriceDrop: true,
    notifyOnAnyChange: false,
    notifyOnRestock: true,
    createdAtUtc: '2026-12-01T10:00:00Z',
    updatedAtUtc: null,
  },
]

const sampleNotifications = {
  items: [
    {
      id: 'n1',
      canonicalId: 'lenovo-legion-5',
      title: 'Price dropped',
      message: 'Legion 5 dropped to 64,999 EGP',
      changeType: 'PRICE_DROP',
      oldPriceEgp: 69999,
      newPriceEgp: 64999,
      cheapestStore: 'sigma',
      isRead: false,
      createdAtUtc: '2026-12-07T08:00:00Z',
    },
  ],
  unreadCount: 1,
}

const sampleFeedback = [
  {
    id: 'fb-1',
    userId: 'admin-1',
    reporterEmail: 'u@lappick.site',
    category: 'WRONG_PRICE',
    status: 'OPEN',
    title: 'Wrong price at sigma',
    description: 'Price changed to 65000',
    canonicalId: 'lenovo-legion-5',
    laptopTitleSnapshot: 'Lenovo Legion 5',
    pageUrl: '/laptop/lenovo-legion-5',
    adminNotes: null,
    createdAtUtc: '2026-12-07T07:00:00Z',
    resolvedAtUtc: null,
  },
]

const sampleSuggestions = [
  {
    id: 'pc-1',
    userId: 'admin-1',
    submitterEmail: 'u@lappick.site',
    canonicalId: 'lenovo-legion-5',
    laptopTitleSnapshot: 'Lenovo Legion 5',
    pointType: 'PRO',
    originalText: 'Quiet cooling',
    ownershipNote: '6 months',
    status: 'PENDING',
    approvedTextEn: null,
    approvedTextAr: null,
    adminNotes: null,
    createdAtUtc: '2026-12-07T07:00:00Z',
    reviewedAtUtc: null,
  },
]

const sampleBatches = [
  {
    id: 'batch-1',
    store_key: 'sigma',
    status: 'AWAITING_REVIEW',
    started_at: '2026-12-07T05:00:00Z',
    finished_at: '2026-12-07T05:10:00Z',
    duration_seconds: 12.4,
    items_scraped: 120,
    new_laptops_added: 5,
    offers_updated: 12,
    items_skipped: 0,
    staged_s3_uri: 's3://lappick-bucket/batches/batch-1.json',
    error_message: null,
    review_notes: null,
  },
]

describe('Auth, VerifyEmail, Drawers, Feedback, ProsCons & Admin Console', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('AuthModal handles login and registration flows', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/refresh')) return Promise.resolve(new Response('{}', { status: 401 }))
      if (url.includes('/auth/register')) {
        return Promise.resolve(new Response(JSON.stringify({ message: 'Check email' }), { status: 201 }))
      }
      if (url.includes('/auth/login')) {
        return Promise.resolve(new Response(JSON.stringify({ accessToken: 'tok-1', user: adminProfile }), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }))
    })

    function OpenAuthTrigger() {
      const { setAuthModalOpen } = useUserSession()
      return <button type="button" onClick={() => setAuthModalOpen(true)}>Open Auth</button>
    }

    render(
      <UserSessionProvider>
        <OpenAuthTrigger />
        <AuthModal lang="en" />
      </UserSessionProvider>,
    )

    fireEvent.click(screen.getByText('Open Auth'))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())

    // Switch to Register tab
    fireEvent.click(screen.getByRole('button', { name: /Create account|Register|Sign up/i }))
    const dialog = screen.getByRole('dialog')
    const textInputs = dialog.querySelectorAll('input')
    fireEvent.change(textInputs[0], { target: { value: 'Test User' } })
    fireEvent.change(dialog.querySelector('input[type="email"]')!, { target: { value: 'u@lappick.site' } })
    fireEvent.change(dialog.querySelector('input[type="password"]')!, { target: { value: 'StrongPass123!' } })

    fireEvent.pointerDown(window)
    const form = dialog.querySelector('form')!
    fireEvent.submit(form)

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/register'), expect.anything())
    })

    // Switch back to Sign In and submit login
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }))
    fireEvent.change(dialog.querySelector('input[type="email"]')!, { target: { value: 'admin@lappick.site' } })
    fireEvent.change(dialog.querySelector('input[type="password"]')!, { target: { value: 'StrongPass123!' } })
    fireEvent.pointerDown(window)
    fireEvent.submit(dialog.querySelector('form')!)
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/login'), expect.anything())
    })
  })

  it('VerifyEmailModal verifies token and shows success', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/verify-email')) {
        return Promise.resolve(new Response(JSON.stringify({ accessToken: 'v-jwt', user: adminProfile }), { status: 200 }))
      }
      if (url.includes('/wishlist')) return Promise.resolve(new Response('[]', { status: 200 }))
      if (url.includes('/notifications')) return Promise.resolve(new Response(JSON.stringify({ items: [], unreadCount: 0 }), { status: 200 }))
      return Promise.resolve(new Response('{}', { status: 401 }))
    })

    const onClose = vi.fn()
    render(
      <UserSessionProvider>
        <VerifyEmailModal token="valid-token-123" lang="en" onClose={onClose} />
      </UserSessionProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText(/Email verified|Account verified|verified/i)).toBeInTheDocument()
    })
  })

  it('WishlistDrawer, NotificationsDrawer, FeedbackModal, ProsConsModal & AdminConsoleDrawer render and interact', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/refresh')) return Promise.resolve(new Response(JSON.stringify({ accessToken: 'a-jwt' }), { status: 200 }))
      if (url.includes('/auth/me')) return Promise.resolve(new Response(JSON.stringify(adminProfile), { status: 200 }))
      if (url.includes('/wishlist')) return Promise.resolve(new Response(JSON.stringify(sampleWishlist), { status: 200 }))
      if (url.includes('/notifications')) return Promise.resolve(new Response(JSON.stringify(sampleNotifications), { status: 200 }))
      if (url.includes('/admin/feedback')) return Promise.resolve(new Response(JSON.stringify(sampleFeedback), { status: 200 }))
      if (url.includes('/admin/pros-cons')) return Promise.resolve(new Response(JSON.stringify(sampleSuggestions), { status: 200 }))
      if (url.includes('/admin/users')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              adminProfile,
              {
                id: 'user-2',
                email: 'shopper@lappick.site',
                fullName: 'Sara Shopper',
                role: 'User',
                isActive: true,
                emailVerified: true,
                preferredLanguage: 'en',
                createdAtUtc: '2026-12-01T00:00:00Z',
              },
            ]),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/scraping/logs')) return Promise.resolve(new Response(JSON.stringify(sampleBatches), { status: 200 }))
      if (url.includes('/scraping/batches/')) return Promise.resolve(new Response(JSON.stringify({ status: 'APPROVED' }), { status: 200 }))
      if (url.includes('/feedback') && !url.includes('/admin')) return Promise.resolve(new Response(JSON.stringify(sampleFeedback), { status: 200 }))
      if (url.includes('/pros-cons') && !url.includes('/admin')) return Promise.resolve(new Response(JSON.stringify(sampleSuggestions), { status: 200 }))
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }))
    })

    function Harness() {
      const {
        setWishlistDrawerOpen,
        setNotificationsOpen,
        openFeedbackModal,
        openProsConsModal,
        setAdminConsoleOpen,
      } = useUserSession()
      return (
        <div>
          <button type="button" onClick={() => setWishlistDrawerOpen(true)}>OpenWishlist</button>
          <button type="button" onClick={() => setNotificationsOpen(true)}>OpenNotifs</button>
          <button type="button" onClick={() => openFeedbackModal({ canonicalId: 'c1', laptopTitle: 'Legion 5' })}>OpenFeedback</button>
          <button type="button" onClick={() => openProsConsModal({ canonicalId: 'c1', laptopTitle: 'Legion 5' })}>OpenProsCons</button>
          <button type="button" onClick={() => setAdminConsoleOpen(true)}>OpenAdmin</button>
        </div>
      )
    }

    render(
      <UserSessionProvider>
        <Harness />
        <WishlistDrawer lang="en" />
        <NotificationsDrawer lang="en" />
        <FeedbackModal lang="en" />
        <ProsConsSuggestionModal lang="en" />
        <AdminConsoleDrawer lang="en" />
        <WishlistToast lang="en" />
      </UserSessionProvider>,
    )

    // Wait for session restore
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/me'), expect.anything()))

    fireEvent.click(screen.getByText('OpenWishlist'))
    await waitFor(() => expect(screen.getByText(/69,999/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Save alert settings/i }))
    fireEvent.click(screen.getByRole('button', { name: /Remove from wishlist/i }))

    fireEvent.click(screen.getByText('OpenNotifs'))
    await waitFor(() => expect(screen.getByText(/Price dropped/i)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Mark all read/i }))
    fireEvent.click(screen.getByRole('button', { name: /Clear all/i }))
    const confirmClear = screen.queryByRole('button', { name: /Confirm clear all\?/i })
    if (confirmClear) fireEvent.click(confirmClear)
    const notifItem = screen.queryByText(/Price dropped/i)
    if (notifItem) fireEvent.click(notifItem)

    fireEvent.click(screen.getByText('OpenFeedback'))
    await waitFor(() => expect(screen.getAllByText(/Wrong price/i).length).toBeGreaterThanOrEqual(1))
    const fbDialog = screen.getByRole('dialog', { name: /Feedback|Report/i })
    const fbTitle = fbDialog.querySelector('input[type="text"]')
    const fbDesc = fbDialog.querySelector('textarea')
    if (fbTitle && fbDesc) {
      fireEvent.change(fbTitle, { target: { value: 'Price mismatch' } })
      fireEvent.change(fbDesc, { target: { value: 'Sigma shows 65,000 EGP' } })
      fireEvent.pointerDown(window)
      fireEvent.submit(fbDialog.querySelector('form')!)
    }
    fireEvent.click(screen.getByRole('button', { name: /My Reports/i }))
    await waitFor(() => expect(screen.getAllByText(/Wrong price at sigma/i).length).toBeGreaterThanOrEqual(1))

    fireEvent.click(screen.getByText('OpenProsCons'))
    await waitFor(() => expect(screen.getAllByText(/Suggest/i).length).toBeGreaterThanOrEqual(1))
    const pcDialog = screen.getByRole('dialog', { name: /Community/i })
    const pcTextarea = pcDialog.querySelector('textarea')
    if (pcTextarea) {
      fireEvent.change(pcTextarea, { target: { value: 'Very bright 165Hz screen' } })
      fireEvent.submit(pcDialog.querySelector('form')!)
    }
    fireEvent.click(screen.getByRole('button', { name: /My Contributions/i }))
    await waitFor(() => expect(screen.getAllByText(/Quiet cooling/i).length).toBeGreaterThanOrEqual(1))

    fireEvent.click(screen.getByText('OpenAdmin'))
    await waitFor(() => expect(screen.getByRole('button', { name: /Users/i })).toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByText(/Wrong price at sigma/i).length).toBeGreaterThanOrEqual(1))
    fireEvent.click(screen.getByRole('button', { name: 'OPEN' }))
    const resolveBtn = screen.queryByRole('button', { name: /Resolve|Mark Resolved/i })
    if (resolveBtn) fireEvent.click(resolveBtn)
    fireEvent.click(screen.getByRole('button', { name: 'Pros/Cons' }))
    await waitFor(() => expect(screen.getAllByText(/Quiet cooling/i).length).toBeGreaterThanOrEqual(1))
    const copyBtn = screen.queryByRole('button', { name: 'Copy' })
    if (copyBtn) fireEvent.click(copyBtn)
    const arInput = screen.queryByPlaceholderText(/النص العربي/i)
    if (arInput) fireEvent.change(arInput, { target: { value: 'تبريد هادئ' } })
    const acceptBtn = screen.queryByRole('button', { name: 'Accept & Publish' })
    if (acceptBtn) fireEvent.click(acceptBtn)

    fireEvent.click(screen.getByRole('button', { name: /Users/i }))
    await waitFor(() => expect(screen.getAllByText(/admin@lappick\.site/i).length).toBeGreaterThanOrEqual(1))
    const userSearch = screen.queryByPlaceholderText(/Search/i)
    if (userSearch) fireEvent.change(userSearch, { target: { value: 'Omar' } })
    const deactivateBtn = screen.queryByRole('button', { name: /Deactivate/i })
    if (deactivateBtn) fireEvent.click(deactivateBtn)
    const promoteBtn = screen.queryByRole('button', { name: /Make Admin/i })
    if (promoteBtn) fireEvent.click(promoteBtn)

    fireEvent.click(screen.getByRole('button', { name: /Batch/i }))
    await waitFor(() => expect(screen.getAllByText(/sigma/i).length).toBeGreaterThanOrEqual(1))
    const notesInput = screen.queryByPlaceholderText(/Review notes/i)
    if (notesInput) fireEvent.change(notesInput, { target: { value: 'Verified catalog diff' } })
    const approveBtn = screen.queryByRole('button', { name: /Approve/i })
    if (approveBtn) fireEvent.click(approveBtn)
    const rejectBtn = screen.queryByRole('button', { name: 'Reject' })
    if (rejectBtn) fireEvent.click(rejectBtn)
  })
})
