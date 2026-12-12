import { getAccessToken } from './usersApi'
import { generateIdempotencyKey, IDEMPOTENCY_HEADER } from '../utils/idempotency'
import type {
  BatchReviewDecision,
  BatchReviewResponse,
  ScrapingBatchLog,
} from '../types/scraping'

const CATALOG_SCRAPING_BASE = '/api/v1/scraping'

async function parseApiError(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim()
    if (!text) return `Request failed (${response.status})`
    const parsed = JSON.parse(text) as { detail?: string; message?: string }
    return parsed.detail || parsed.message || `Request failed (${response.status})`
  } catch {
    return `Request failed (${response.status})`
  }
}

function buildAdminHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  const token = getAccessToken()
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
}

export async function fetchScrapingBatchLogs(
  statusFilter = 'ALL',
  limit = 50,
): Promise<ScrapingBatchLog[]> {
  const query = new URLSearchParams({ limit: String(limit) })
  if (statusFilter && statusFilter !== 'ALL') {
    query.set('status', statusFilter)
  }
  const response = await fetch(`${CATALOG_SCRAPING_BASE}/logs?${query.toString()}`, {
    method: 'GET',
    headers: buildAdminHeaders(),
    credentials: 'include',
  })
  if (!response.ok) {
    throw new Error(await parseApiError(response))
  }
  return response.json()
}

export async function submitBatchReview(
  batchId: string,
  decision: BatchReviewDecision,
  reviewNotes?: string,
): Promise<BatchReviewResponse> {
  const response = await fetch(
    `${CATALOG_SCRAPING_BASE}/batches/${encodeURIComponent(batchId)}/review`,
    {
      method: 'POST',
      headers: {
        ...buildAdminHeaders(),
        'Content-Type': 'application/json',
        [IDEMPOTENCY_HEADER]: generateIdempotencyKey(),
      },
      credentials: 'include',
      body: JSON.stringify({
        status: decision,
        review_notes: reviewNotes?.trim() ? reviewNotes.trim() : undefined,
      }),
    },
  )
  if (!response.ok) {
    throw new Error(await parseApiError(response))
  }
  return response.json()
}
