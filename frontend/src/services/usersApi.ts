import type {
  AddWishlistItemRequest,
  AdminUser,
  AuthResponse,
  CreateFeedbackRequest,
  CreateProsConsSuggestionRequest,
  FeedbackReport,
  GoogleAuthRequest,
  LoginRequest,
  MarkAllReadResponse,
  NotificationItem,
  NotificationListResponse,
  ProsConsSuggestion,
  RegisterRequest,
  RegisterResponse,
  ResendVerificationRequest,
  ReviewProsConsSuggestionRequest,
  RoleInfo,
  UnreadCountResponse,
  UpdateFeedbackStatusRequest,
  UpdateWishlistPreferencesRequest,
  UserProfile,
  VerifyEmailRequest,
  WishlistItem,
} from '../types/users'
import { generateIdempotencyKey, IDEMPOTENCY_HEADER, isMutatingMethod } from '../utils/idempotency'

const USERS_API_BASE = '/api/v1/users'
const LEGACY_ACCESS_TOKEN_KEY = 'lr_access_token'
const LEGACY_REFRESH_TOKEN_KEY = 'lr_refresh_token'

let inMemoryAccessToken: string | null = null
let refreshPromise: Promise<string | null> | null = null
let onAuthExpiredCallback: (() => void) | null = null

export function setOnAuthExpired(callback: (() => void) | null): void {
  onAuthExpiredCallback = callback
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken
}

export function storeTokens(accessToken: string, _refreshToken?: string): void {
  inMemoryAccessToken = accessToken
}

export function clearTokens(): void {
  inMemoryAccessToken = null
  try {
    localStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY)
    localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim()
    if (!text) return `Request failed (${response.status})`
    const parsed = JSON.parse(text) as { detail?: string; title?: string; message?: string }
    return parsed.detail || parsed.message || parsed.title || `Request failed (${response.status})`
  } catch {
    return `Request failed (${response.status})`
  }
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${USERS_API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          [IDEMPOTENCY_HEADER]: generateIdempotencyKey(),
        },
        body: JSON.stringify({}),
      })

      if (!response.ok) {
        clearTokens()
        onAuthExpiredCallback?.()
        return null
      }

      const data = (await response.json()) as AuthResponse
      storeTokens(data.accessToken)
      return data.accessToken
    } catch {
      return null
    } finally {
      refreshPromise = null
    }
  })()

  return refreshPromise
}

async function usersFetch<T>(
  path: string,
  init: RequestInit = {},
  retryOnUnauthorized = true,
): Promise<T> {
  const token = getAccessToken()
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (isMutatingMethod(init.method) && !headers.has(IDEMPOTENCY_HEADER)) {
    headers.set(IDEMPOTENCY_HEADER, generateIdempotencyKey())
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${USERS_API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  })

  if (response.status === 401 && retryOnUnauthorized) {
    const newToken = await refreshAccessToken()
    if (newToken) {
      return usersFetch<T>(path, { ...init, headers }, false)
    }
  }

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response))
  }

  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

export async function loginUser(request: LoginRequest): Promise<AuthResponse> {
  const data = await usersFetch<AuthResponse>(
    '/auth/login',
    { method: 'POST', body: JSON.stringify(request) },
    false,
  )
  storeTokens(data.accessToken)
  return data
}

export async function registerUser(request: RegisterRequest): Promise<RegisterResponse> {
  return usersFetch<RegisterResponse>(
    '/auth/register',
    { method: 'POST', body: JSON.stringify(request) },
    false,
  )
}

export async function verifyEmail(request: VerifyEmailRequest): Promise<AuthResponse> {
  const data = await usersFetch<AuthResponse>(
    '/auth/verify-email',
    { method: 'POST', body: JSON.stringify(request) },
    false,
  )
  storeTokens(data.accessToken)
  return data
}

export async function resendVerificationEmail(
  request: ResendVerificationRequest,
): Promise<{ message: string }> {
  return usersFetch<{ message: string }>(
    '/auth/resend-verification',
    { method: 'POST', body: JSON.stringify(request) },
    false,
  )
}

export async function loginWithGoogle(request: GoogleAuthRequest): Promise<AuthResponse> {
  const data = await usersFetch<AuthResponse>(
    '/auth/google',
    { method: 'POST', body: JSON.stringify(request) },
    false,
  )
  storeTokens(data.accessToken)
  return data
}

export async function logoutUser(): Promise<void> {
  try {
    await usersFetch<void>(
      '/auth/logout',
      { method: 'POST', body: JSON.stringify({}) },
      false,
    )
  } finally {
    clearTokens()
  }
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  return usersFetch<UserProfile>('/auth/me')
}

export async function fetchWishlist(): Promise<WishlistItem[]> {
  return usersFetch<WishlistItem[]>('/wishlist')
}

export async function addToWishlist(request: AddWishlistItemRequest): Promise<WishlistItem> {
  return usersFetch<WishlistItem>('/wishlist', {
    method: 'POST',
    body: JSON.stringify(request),
  })
}

export async function updateWishlistPreferences(
  canonicalId: string,
  request: UpdateWishlistPreferencesRequest,
): Promise<WishlistItem> {
  return usersFetch<WishlistItem>(`/wishlist/${encodeURIComponent(canonicalId)}`, {
    method: 'PATCH',
    body: JSON.stringify(request),
  })
}

export async function removeFromWishlist(canonicalId: string): Promise<void> {
  await usersFetch<void>(`/wishlist/${encodeURIComponent(canonicalId)}`, {
    method: 'DELETE',
  })
}

export async function fetchNotifications(
  unreadOnly = false,
  limit = 50,
): Promise<NotificationListResponse> {
  const query = new URLSearchParams({
    unreadOnly: String(unreadOnly),
    limit: String(limit),
  })
  return usersFetch<NotificationListResponse>(`/notifications?${query.toString()}`)
}

export async function fetchUnreadCount(): Promise<UnreadCountResponse> {
  return usersFetch<UnreadCountResponse>('/notifications/unread-count')
}

export async function markNotificationRead(notificationId: string): Promise<NotificationItem> {
  return usersFetch<NotificationItem>(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'PATCH',
  })
}

export async function markAllNotificationsRead(): Promise<MarkAllReadResponse> {
  return usersFetch<MarkAllReadResponse>('/notifications/read-all', {
    method: 'PATCH',
  })
}

export async function clearAllNotifications(): Promise<{ deletedCount: number }> {
  return usersFetch<{ deletedCount: number }>('/notifications', {
    method: 'DELETE',
  })
}

export async function submitFeedback(request: CreateFeedbackRequest): Promise<FeedbackReport> {
  return usersFetch<FeedbackReport>('/feedback', {
    method: 'POST',
    body: JSON.stringify(request),
  })
}

export async function fetchMyFeedback(): Promise<FeedbackReport[]> {
  return usersFetch<FeedbackReport[]>('/feedback/mine')
}

export async function fetchAdminRoles(): Promise<RoleInfo[]> {
  return usersFetch<RoleInfo[]>('/admin/roles')
}

export async function fetchAdminUsers(search?: string): Promise<AdminUser[]> {
  const query = new URLSearchParams({ limit: '50', offset: '0' })
  if (search && search.trim()) query.set('search', search.trim())
  return usersFetch<AdminUser[]>(`/admin/users?${query.toString()}`)
}

export async function changeAdminUserRole(userId: string, role: string): Promise<AdminUser> {
  return usersFetch<AdminUser>(`/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  })
}

export async function changeAdminUserStatus(userId: string, isActive: boolean): Promise<AdminUser> {
  return usersFetch<AdminUser>(`/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  })
}

export async function fetchAdminFeedback(status?: string): Promise<FeedbackReport[]> {
  const query = new URLSearchParams({ limit: '50', offset: '0' })
  if (status && status !== 'ALL') query.set('status', status)
  return usersFetch<FeedbackReport[]>(`/admin/feedback?${query.toString()}`)
}

export async function reviewAdminFeedback(
  feedbackId: string,
  request: UpdateFeedbackStatusRequest,
): Promise<FeedbackReport> {
  return usersFetch<FeedbackReport>(`/admin/feedback/${encodeURIComponent(feedbackId)}`, {
    method: 'PATCH',
    body: JSON.stringify(request),
  })
}

export async function submitProsConsSuggestion(
  request: CreateProsConsSuggestionRequest,
): Promise<ProsConsSuggestion> {
  return usersFetch<ProsConsSuggestion>('/pros-cons-suggestions', {
    method: 'POST',
    body: JSON.stringify(request),
  })
}

export async function fetchMyProsConsSuggestions(): Promise<ProsConsSuggestion[]> {
  return usersFetch<ProsConsSuggestion[]>('/pros-cons-suggestions/mine')
}

export async function fetchAdminProsConsSuggestions(
  status?: string,
): Promise<ProsConsSuggestion[]> {
  const query = new URLSearchParams({ limit: '50', offset: '0' })
  if (status && status !== 'ALL') query.set('status', status)
  return usersFetch<ProsConsSuggestion[]>(`/admin/pros-cons-suggestions?${query.toString()}`)
}

export async function reviewAdminProsConsSuggestion(
  suggestionId: string,
  request: ReviewProsConsSuggestionRequest,
): Promise<ProsConsSuggestion> {
  return usersFetch<ProsConsSuggestion>(
    `/admin/pros-cons-suggestions/${encodeURIComponent(suggestionId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(request),
    },
  )
}
