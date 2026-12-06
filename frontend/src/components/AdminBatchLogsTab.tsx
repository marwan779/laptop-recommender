import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileJson2,
  Lock,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import { fetchScrapingBatchLogs, submitBatchReview } from '../services/scrapingApi'
import type { BatchReviewDecision, ScrapingBatchLog } from '../types/scraping'

interface AdminBatchLogsTabProps {
  lang: 'ar' | 'en'
  isActive: boolean
}

const STATUS_FILTERS = [
  'ALL',
  'AWAITING_REVIEW',
  'INGESTING',
  'NO_LAPTOPS',
  'SUCCESS',
  'REJECTED',
  'FAILED',
] as const

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'AWAITING_REVIEW':
      return 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
    case 'INGESTING':
      return 'border-[var(--indigo)] bg-[var(--indigo-dim)] text-[var(--indigo)]'
    case 'NO_LAPTOPS':
      return 'border-[var(--cyan)] bg-[var(--cyan-dim)] text-[var(--cyan)]'
    case 'SUCCESS':
    case 'CHECKPOINT_OK':
      return 'border-[var(--success)] bg-[var(--success-dim)] text-[var(--success)]'
    case 'REJECTED':
    case 'FAILED':
      return 'border-[var(--danger)] bg-[var(--danger-dim)] text-[var(--danger)]'
    default:
      return 'border-[var(--warning)] bg-[var(--warning-dim)] text-[var(--warning)]'
  }
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export const AdminBatchLogsTab: React.FC<AdminBatchLogsTabProps> = ({ lang, isActive }) => {
  const isAr = lang === 'ar'
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [batches, setBatches] = useState<ScrapingBatchLog[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({})
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({})
  const [submittingId, setSubmittingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const loadBatches = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      setError(null)
      try {
        const data = await fetchScrapingBatchLogs(statusFilter, 50)
        setBatches(data)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load batch logs')
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [statusFilter],
  )

  useEffect(() => {
    if (!isActive) return
    void loadBatches()
  }, [isActive, loadBatches])

  const hasIngesting = useMemo(
    () => batches.some((b) => b.status === 'INGESTING'),
    [batches],
  )

  useEffect(() => {
    if (!isActive || !hasIngesting) return
    const timer = window.setInterval(() => {
      void loadBatches(true)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [isActive, hasIngesting, loadBatches])

  const handleDecision = async (batchId: string, decision: BatchReviewDecision) => {
    setSubmittingId(batchId)
    setCardErrors((prev) => {
      const next = { ...prev }
      delete next[batchId]
      return next
    })
    try {
      await submitBatchReview(batchId, decision, notesDraft[batchId])
      await loadBatches(true)
    } catch (err) {
      setCardErrors((prev) => ({
        ...prev,
        [batchId]: err instanceof Error ? err.message : 'Failed to submit batch review',
      }))
    } finally {
      setSubmittingId(null)
    }
  }

  const handleCopyS3Uri = async (batchId: string, uri: string) => {
    try {
      await navigator.clipboard.writeText(uri)
      setCopiedId(batchId)
      window.setTimeout(() => setCopiedId((curr) => (curr === batchId ? null : curr)), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-[7px] border px-2.5 py-1 text-[11px] font-mono font-semibold transition-colors ${
                statusFilter === s
                  ? 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadBatches()}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-60"
          aria-label={isAr ? 'تحديث' : 'Refresh'}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12.5px] text-[var(--danger)]">
          {error}
        </div>
      )}

      {loading && batches.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
          {isAr ? 'جاري تحميل سجل الدفعات...' : 'Loading batch logs...'}
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          {isAr ? 'لا توجد دفعات مطابقة.' : 'No batch tickets match this filter.'}
        </div>
      ) : (
        batches.map((b) => {
          const s3Uri = b.s3_key
            ? b.s3_bucket
              ? `s3://${b.s3_bucket}/${b.s3_key.replace(/^\/+/, '')}`
              : b.s3_key
            : null
          const isAwaiting = b.status === 'AWAITING_REVIEW'
          const isLocked = isAwaiting && !b.can_review
          const isBusy = submittingId === b.id

          return (
            <div
              key={b.id}
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4 space-y-3"
            >
              {/* Header: Status + Metadata + Timestamp */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10.5px] font-mono font-semibold ${getStatusBadgeClass(b.status)}`}
                  >
                    {b.status === 'INGESTING' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--indigo)] animate-pulse" />
                    )}
                    {b.status}
                  </span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {b.store_key} · {b.trigger_type}
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  {formatTimestamp(b.started_at)}
                </span>
              </div>

              {/* Ticket ID + Metrics Strip */}
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-secondary)]">
                <span className="truncate">#{b.id}</span>
                {b.duration_seconds != null && (
                  <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                    {b.duration_seconds.toFixed(1)}s
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2 text-center">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    {isAr ? 'مُجمّع' : 'Scraped'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {b.items_scraped}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    {isAr ? 'جديد' : 'Added'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--success)]">
                    {b.new_laptops_added}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    {isAr ? 'مُحدّث' : 'Updated'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--cyan)]">
                    {b.offers_updated}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    {isAr ? 'متخطى' : 'Skipped'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--text-secondary)]">
                    {b.items_skipped}
                  </div>
                </div>
              </div>

              {/* Staged S3 File Box */}
              {s3Uri && (
                <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <FileJson2 className="h-3.5 w-3.5 text-[var(--cyan)]" />
                      {isAr ? 'ملف الكتالوج في S3' : 'Staged S3 Catalog File'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyS3Uri(b.id, s3Uri)}
                      className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {copiedId === b.id ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--success)]" />
                          <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>{isAr ? 'نسخ المسار' : 'Copy URI'}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="break-all font-mono text-[11px] text-[var(--text-muted)]">
                    {s3Uri}
                  </div>
                  {b.file_url && (
                    <a
                      href={b.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--cyan)] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>
                        {isAr ? 'فتح / تحميل ملف JSON من S3' : 'Open / Download Staged S3 JSON'}
                      </span>
                    </a>
                  )}
                </div>
              )}

              {/* Error Banner (e.g., reverted after failed ingestion) */}
              {b.error_message && (
                <div className="rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12px] text-[var(--danger)]">
                  <span className="font-semibold">{isAr ? 'خطأ: ' : 'Error: '}</span>
                  {b.error_message}
                </div>
              )}

              {/* Card-level review error */}
              {cardErrors[b.id] && (
                <div className="rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12px] text-[var(--danger)]">
                  {cardErrors[b.id]}
                </div>
              )}

              {/* NO_LAPTOPS Info */}
              {b.status === 'NO_LAPTOPS' && (
                <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-[11.5px] text-[var(--cyan)]">
                  {isAr
                    ? 'لم يتم العثور على أجهزة لابتوب جديدة — لا يلزم أي إجراء إداري.'
                    : '0 laptops scraped — no admin review or action required.'}
                </div>
              )}

              {/* FIFO Lock Notice */}
              {isLocked && (
                <div className="flex items-center gap-2 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-[11.5px] text-[var(--text-secondary)]">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--gold)]" />
                  <span>
                    {isAr
                      ? 'توجد دفعة أقدم بانتظار المراجعة. يجب مراجعة الدفعات الأقدم أولاً (FIFO).'
                      : 'An older batch is still awaiting review. Review older batches first (FIFO).'}
                  </span>
                </div>
              )}

              {/* Review Submission Controls */}
              {isAwaiting && (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    value={notesDraft[b.id] ?? ''}
                    disabled={isLocked || isBusy}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [b.id]: e.target.value }))
                    }
                    placeholder={
                      isAr
                        ? 'ملاحظات المراجعة (اختياري)...'
                        : 'Optional review / audit notes...'
                    }
                    className="w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--cyan)] focus:outline-none disabled:opacity-50"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => void handleDecision(b.id, 'REVIEWED')}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[7px] bg-[var(--gold-cta)] px-3 py-1.5 text-[12px] font-semibold text-[var(--text-inverse)] transition-colors hover:bg-[var(--gold-cta-hover)] disabled:opacity-45"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        {isBusy
                          ? isAr
                            ? 'جاري الإرسال...'
                            : 'Submitting...'
                          : isAr
                            ? 'تمت المراجعة والدمج (REVIEWED)'
                            : 'Mark Reviewed & Ingest'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => void handleDecision(b.id, 'REJECTED')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-1.5 text-[12px] font-semibold text-[var(--danger)] transition-colors hover:opacity-90 disabled:opacity-45"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>{isAr ? 'رفض' : 'Reject'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Audit Metadata Footer */}
              {b.reviewed_by && (
                <div className="border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)] space-y-0.5">
                  <div>
                    {isAr ? 'راجعه: ' : 'Reviewed by '}
                    <span className="font-mono text-[var(--text-secondary)]">{b.reviewed_by}</span>
                    {b.reviewed_at ? ` · ${formatTimestamp(b.reviewed_at)}` : ''}
                  </div>
                  {b.review_notes && (
                    <div className="italic text-[var(--text-secondary)]">“{b.review_notes}”</div>
                  )}
                </div>
              )}
            </div>
          )
        })
      )}
    </>
  )
}
