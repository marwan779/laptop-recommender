export type ScrapingBatchStatus =
  | 'STARTED'
  | 'AWAITING_REVIEW'
  | 'INGESTING'
  | 'SUCCESS'
  | 'CHECKPOINT_OK'
  | 'PARTIAL'
  | 'FAILED'
  | 'REJECTED'
  | 'NO_LAPTOPS'

export type BatchReviewDecision = 'REVIEWED' | 'REJECTED'

export interface ScrapingBatchLog {
  id: string
  store_key: string
  trigger_type: string
  status: ScrapingBatchStatus | string
  started_at: string | null
  completed_at: string | null
  duration_seconds: number | null
  items_scraped: number
  new_laptops_added: number
  offers_updated: number
  items_skipped: number
  s3_key: string | null
  s3_bucket: string | null
  file_url: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  review_notes: string | null
  error_message: string | null
  can_review: boolean
}

export interface BatchReviewRequest {
  status: BatchReviewDecision
  review_notes?: string
}

export interface BatchReviewResponse {
  batch_id: string
  status: string
  message: string
  reviewed_by: string
  reviewed_at: string | null
}
