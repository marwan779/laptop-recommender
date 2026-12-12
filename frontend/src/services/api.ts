import type {
  CatalogListResponse,
  CatalogQueryParams,
  FullLaptopDetailResponse,
  LaptopPriceHistoryResponse,
  RecommendationRequest,
  RecommendationResponse,
} from '../types/api'
import {
  ensurePageTelemetryListener,
  formatTelemetryHeader,
  getPageTelemetrySnapshot,
} from '../hooks/useInteractionTelemetry'
import { generateIdempotencyKey, IDEMPOTENCY_HEADER } from '../utils/idempotency'

const API_BASE = '/api/v1'
ensurePageTelemetryListener()

let cachedRecommendToken: string | null = null
let cachedRecommendTokenExpiresAt = 0

async function getRecommendSessionToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && cachedRecommendToken && Date.now() < cachedRecommendTokenExpiresAt - 15_000) {
    return cachedRecommendToken
  }
  try {
    const resp = await fetch(`${API_BASE}/recommendations/session-token`, {
      headers: { Accept: 'application/json' },
    })
    if (!resp.ok) return null
    const data = (await resp.json()) as { token?: string; expires_in_seconds?: number }
    if (!data.token) return null
    cachedRecommendToken = data.token
    cachedRecommendTokenExpiresAt = Date.now() + (data.expires_in_seconds ?? 900) * 1000
    return cachedRecommendToken
  } catch {
    return null
  }
}

export async function fetchRecommendations(
  req: RecommendationRequest,
  retryOnForbidden = true,
  idempotencyKey = generateIdempotencyKey(),
): Promise<RecommendationResponse> {
  const token = await getRecommendSessionToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Interaction-Telemetry': formatTelemetryHeader(getPageTelemetrySnapshot()),
    [IDEMPOTENCY_HEADER]: idempotencyKey,
  }
  if (token) {
    headers['X-Recommend-Token'] = token
  }

  const response = await fetch(`${API_BASE}/recommendations`, {
    method: 'POST',
    headers,
    body: JSON.stringify(req),
  })

  if (response.status === 403 && retryOnForbidden) {
    cachedRecommendToken = null
    const freshToken = await getRecommendSessionToken(true)
    if (freshToken) {
      return fetchRecommendations(req, false, idempotencyKey)
    }
  }

  if (!response.ok) {
    const rawBody = (await response.text()).trim()
    const isHtml = rawBody.startsWith('<') || rawBody.toLowerCase().includes('<html')
    const cleanBody = isHtml ? 'Service temporarily unavailable' : rawBody
    throw new Error(
      cleanBody
        ? `Recommendation failed (${response.status}): ${cleanBody}`
        : `Recommendation failed (${response.status})`
    )
  }

  return response.json()
}

export async function fetchCatalog(
  params: CatalogQueryParams = {}
): Promise<CatalogListResponse> {
  const query = new URLSearchParams()
  if (params.search != null && params.search.trim() !== '') query.set('search', params.search.trim())
  if (params.min_price != null) query.set('min_price', String(params.min_price))
  if (params.max_price != null) query.set('max_price', String(params.max_price))
  if (params.brand) query.set('brand', params.brand)
  if (params.in_stock_only != null) query.set('in_stock_only', String(params.in_stock_only))
  if (params.cursor) query.set('cursor', params.cursor)
  if (params.direction) query.set('direction', params.direction)
  if (params.limit != null) query.set('limit', String(params.limit))

  const metricParamKeys = [
    'min_acoustics_score',
    'min_thermals_score',
    'min_battery_score',
    'min_build_score',
    'min_keyboard_score',
    'min_cpu_score',
    'min_gpu_score',
    'min_display_score',
    'min_value_score',
  ] as const
  for (const key of metricParamKeys) {
    const value = params[key]
    if (value != null) query.set(key, String(value))
  }

  const url = `${API_BASE}/laptops?${query.toString()}`
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch catalog (${response.status})`)
  }

  return response.json()
}

export async function fetchLaptopDetail(
  id: string
): Promise<FullLaptopDetailResponse> {
  const response = await fetch(`${API_BASE}/laptops/${encodeURIComponent(id)}`, {
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw new Error(`Failed to load laptop detail (${response.status})`)
  }

  return response.json()
}

export async function fetchLaptopPriceHistory(
  laptopId: string,
  days?: number
): Promise<LaptopPriceHistoryResponse> {
  const query = new URLSearchParams()
  if (days != null) query.set('days', String(days))
  const suffix = query.toString() ? `?${query.toString()}` : ''

  const response = await fetch(
    `${API_BASE}/laptops/${encodeURIComponent(laptopId)}/price-history${suffix}`,
    { headers: { Accept: 'application/json' } }
  )

  if (!response.ok) {
    throw new Error(`Failed to load price history (${response.status})`)
  }

  return response.json()
}
