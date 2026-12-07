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
import { formatDateTime, formatNumber } from '../utils/formatters'
import type { BatchReviewDecision, ScrapingBatchLog } from '../types/scraping'

interface AdminBatchLogsTabProps {
  lang: 'ar' | 'en'
  isActive: boolean
}

const STATUS_FILTERS: Array<{ key: string; ar: string; en: string }> = [
  { key: 'ALL', ar: 'الكل', en: 'ALL' },
  { key: 'AWAITING_REVIEW', ar: 'بانتظار المراجعة', en: 'AWAITING_REVIEW' },
  { key: 'INGESTING', ar: 'قيد الدمج', en: 'INGESTING' },
  { key: 'NO_LAPTOPS', ar: 'بدون أجهزة', en: 'NO_LAPTOPS' },
  { key: 'SUCCESS', ar: 'ناجحة', en: 'SUCCESS' },
  { key: 'REJECTED', ar: 'مرفوضة', en: 'REJECTED' },
  { key: 'FAILED', ar: 'فاشلة', en: 'FAILED' },
]

function translateBatchStatus(status: string, isAr: boolean): string {
  if (!isAr) return status
  return STATUS_FILTERS.find((f) => f.key === status)?.ar ?? status
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'AWAITING_REVIEW':
      return 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
    case 'INGESTING':
      return 'border-[var(--cyan)] bg-[var(--cyan-dim)] text-[var(--cyan)]'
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

export const AdminBatchLogsTab: React.FC<AdminBatchLogsTabProps> = ({ lang, isActive }) => {
  const isAr = lang === 'ar'
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [batches, setBatches] = useState<ScrapingBatchLog[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({})
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({})
  const [submittingId, setSubmittingId] = useState<string | null>(null)
  const [confirmDecision, setConfirmDecision] = useState<{
    batchId: string
    decision: BatchReviewDecision
  } | null>(null)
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

  useEffect(() => {
    if (!confirmDecision) return
    const timer = window.setTimeout(() => setConfirmDecision(null), 4000)
    return () => window.clearTimeout(timer)
  }, [confirmDecision])

  const handleDecision = async (batchId: string, decision: BatchReviewDecision) => {
    if (
      confirmDecision?.batchId !== batchId ||
      confirmDecision.decision !== decision
    ) {
      setConfirmDecision({ batchId, decision })
      return
    }
    setConfirmDecision(null)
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
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`min-h-[36px] rounded-[7px] border px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                statusFilter === f.key
                  ? 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isAr ? f.ar : f.en}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadBatches()}
          disabled={loading}
          className="min-h-[40px] self-start inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-60"
          aria-label={isAr ? 'تحديث' : 'Refresh'}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12.5px] text-[var(--danger)] break-words [overflow-wrap:anywhere]">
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
          const confirmingApprove =
            confirmDecision?.batchId === b.id && confirmDecision.decision === 'REVIEWED'
          const confirmingReject =
            confirmDecision?.batchId === b.id && confirmDecision.decision === 'REJECTED'

          return (
            <div
              key={b.id}
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3.5 sm:p-4 space-y-3 min-w-0"
            >
              {/* Header: Status + Metadata + Timestamp */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(b.status)}`}
                  >
                    {b.status === 'INGESTING' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--cyan)] animate-pulse" />
                    )}
                    {translateBatchStatus(b.status, isAr)}
                  </span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    <bdi dir="ltr">
                      {b.store_key} · {b.trigger_type}
                    </bdi>
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  <bdi dir="ltr">
                    {b.started_at
                      ? formatDateTime(b.started_at, lang, {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })
                      : '—'}
                  </bdi>
                </span>
              </div>

              {/* Ticket ID + Metrics Strip */}
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-secondary)]">
                <span className="truncate min-w-0">
                  <bdi dir="ltr">#{b.id}</bdi>
                </span>
                {b.duration_seconds != null && (
                  <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                    <bdi dir="ltr">{b.duration_seconds.toFixed(1)}s</bdi>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2.5 text-center">
                <div>
                  <div
                    className={`text-[10.5px] text-[var(--text-muted)] ${
                      isAr ? 'tracking-normal' : 'uppercase tracking-wider'
                    }`}
                  >
                    {isAr ? 'مُجمّع' : 'Scraped'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatNumber(b.items_scraped, lang)}
                  </div>
                </div>
                <div>
                  <div
                    className={`text-[10.5px] text-[var(--text-muted)] ${
                      isAr ? 'tracking-normal' : 'uppercase tracking-wider'
                    }`}
                  >
                    {isAr ? 'جديد' : 'Added'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--success)]">
                    {formatNumber(b.new_laptops_added, lang)}
                  </div>
                </div>
                <div>
                  <div
                    className={`text-[10.5px] text-[var(--text-muted)] ${
                      isAr ? 'tracking-normal' : 'uppercase tracking-wider'
                    }`}
                  >
                    {isAr ? 'مُحدّث' : 'Updated'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--cyan)]">
                    {formatNumber(b.offers_updated, lang)}
                  </div>
                </div>
                <div>
                  <div
                    className={`text-[10.5px] text-[var(--text-muted)] ${
                      isAr ? 'tracking-normal' : 'uppercase tracking-wider'
                    }`}
                  >
                    {isAr ? 'متخطى' : 'Skipped'}
                  </div>
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-[var(--text-secondary)]">
                    {formatNumber(b.items_skipped, lang)}
                  </div>
                </div>
              </div>

              {/* Staged S3 File Box */}
              {s3Uri && (
                <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-secondary)]">
                      <FileJson2 className="h-3.5 w-3.5 text-[var(--cyan)] shrink-0" />
                      {isAr ? 'ملف الكتالوج في S3' : 'Staged S3 Catalog File'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyS3Uri(b.id, s3Uri)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-2 rounded-md text-[11px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
                    >
                      {copiedId === b.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                          <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{isAr ? 'نسخ المسار' : 'Copy URI'}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div dir="ltr" className="break-all [overflow-wrap:anywhere] font-mono text-[11px] text-[var(--text-muted)] text-start">
                    {s3Uri}
                  </div>
                  {b.file_url && (
                    <a
                      href={b.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[36px] text-[12px] font-semibold text-[var(--gold-bright)] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {isAr ? 'فتح / تحميل ملف JSON من S3' : 'Open / Download Staged S3 JSON'}
                      </span>
                    </a>
                  )}
                </div>
              )}

              {/* Error Banner (safe wrapping prevents S3 path overflow) */}
              {b.error_message && (
                <div className="rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12px] text-[var(--danger)] break-words [overflow-wrap:anywhere] min-w-0">
                  <span className="font-semibold">{isAr ? 'خطأ: ' : 'Error: '}</span>
                  <bdi dir="ltr" className="font-mono break-all [overflow-wrap:anywhere]">
                    {b.error_message}
                  </bdi>
                </div>
              )}

              {/* Card-level review error */}
              {cardErrors[b.id] && (
                <div className="rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12px] text-[var(--danger)] break-words [overflow-wrap:anywhere] min-w-0">
                  {cardErrors[b.id]}
                </div>
              )}

              {/* NO_LAPTOPS Info */}
              {b.status === 'NO_LAPTOPS' && (
                <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
                  {isAr
                    ? 'لم يتم العثور على أجهزة لابتوب جديدة — لا يلزم أي إجراء إداري.'
                    : '0 laptops scraped — no admin review or action required.'}
                </div>
              )}

              {/* FIFO Lock Notice */}
              {isLocked && (
                <div className="flex items-center gap-2 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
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
                    className="w-full min-h-[42px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--gold)] focus:outline-none disabled:opacity-50"
                  />
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <button
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => void handleDecision(b.id, 'REVIEWED')}
                      className="min-h-[42px] inline-flex flex-1 items-center justify-center gap-1.5 rounded-[7px] bg-[var(--gold-cta)] px-3 py-2 text-[12px] font-semibold text-[var(--text-inverse)] transition-colors hover:bg-[var(--gold-cta-hover)] disabled:opacity-45"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {isBusy
                          ? isAr
                            ? 'جاري الإرسال...'
                            : 'Submitting...'
                          : confirmingApprove
                          ? isAr
                            ? 'تأكيد الموافقة والدمج؟'
                            : 'Confirm Ingest?'
                          : isAr
                          ? 'موافقة ودمج'
                          : 'Mark Reviewed & Ingest'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isLocked || isBusy}
                      onClick={() => void handleDecision(b.id, 'REJECTED')}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3.5 py-2 text-[12px] font-semibold text-[var(--danger)] transition-colors hover:opacity-90 disabled:opacity-45"
                    >
                      <XCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {confirmingReject
                          ? isAr
                            ? 'تأكيد الرفض؟'
                            : 'Confirm Reject?'
                          : isAr
                          ? 'رفض'
                          : 'Reject'}
                      </span>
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
                    {b.reviewed_at ? (
                      <>
                        {' · '}
                        <bdi dir="ltr">
                          {formatDateTime(b.reviewed_at, lang, {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </bdi>
                      </>
                    ) : (
                      ''
                    )}
                  </div>
                  {b.review_notes && (
                    <div dir="auto" className="italic text-[var(--text-secondary)]">“{b.review_notes}”</div>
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
