import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle, Flag, History, Send, X } from 'lucide-react'
import { useUserSession } from '../context/UserSessionContext'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { fetchMyFeedback, submitFeedback } from '../services/usersApi'
import type { FeedbackCategory, FeedbackReport } from '../types/users'
import { isSuspiciousBotTelemetry, useInteractionTelemetry } from '../hooks/useInteractionTelemetry'

interface FeedbackModalProps {
  lang: 'ar' | 'en'
}

const CATEGORIES: Array<{ value: FeedbackCategory; en: string; ar: string }> = [
  { value: 'WRONG_PRICE', en: 'Wrong price or store offer', ar: 'سعر أو متجر غير صحيح' },
  { value: 'WRONG_SPEC', en: 'Wrong hardware specification', ar: 'مواصفة تقنية غير صحيحة' },
  { value: 'BROKEN_LINK', en: 'Broken store link', ar: 'رابط متجر لا يعمل' },
  { value: 'MISSING_LAPTOP', en: 'Missing laptop model', ar: 'لابتوب غير موجود' },
  { value: 'UI_BUG', en: 'Website / UI bug', ar: 'مشكلة في الموقع' },
  { value: 'OTHER', en: 'Other feedback', ar: 'ملاحظة أخرى' },
]

function getStatusLabel(status: string, isAr: boolean): string {
  if (!isAr) return status.replace(/_/g, ' ')
  switch (status) {
    case 'OPEN':
      return 'مفتوح'
    case 'IN_REVIEW':
      return 'قيد المراجعة'
    case 'RESOLVED':
      return 'تم الحل'
    case 'DISMISSED':
      return 'مغلق'
    default:
      return status
  }
}

function getCategoryLabel(category: string, isAr: boolean): string {
  const match = CATEGORIES.find((c) => c.value === category)
  if (!match) return category
  return isAr ? match.ar : match.en
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({ lang }) => {
  const { user, feedbackModalOpen, feedbackInitialTab, feedbackContext, closeFeedbackModal } = useUserSession()
  const { getSnapshot } = useInteractionTelemetry(feedbackModalOpen)
  const isAr = lang === 'ar'
  const frameRef = useRef<HTMLDivElement | null>(null)

  const [tab, setTab] = useState<'submit' | 'mine'>('submit')
  const [category, setCategory] = useState<FeedbackCategory>('WRONG_PRICE')
  const [reporterEmail, setReporterEmail] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [companyWebsite, setCompanyWebsite] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [myReports, setMyReports] = useState<FeedbackReport[]>([])
  const [loadingMine, setLoadingMine] = useState(false)

  useModalBehavior({
    isOpen: feedbackModalOpen,
    onClose: closeFeedbackModal,
    containerRef: frameRef,
  })

  useEffect(() => {
    if (!feedbackModalOpen) {
      setTab('submit')
      setSubmitted(false)
      setError(null)
      setTitle('')
      setDescription('')
      setReporterEmail('')
      setCompanyWebsite('')
      return
    }
    setTab(feedbackInitialTab)
    setCategory(feedbackContext?.canonicalId ? 'WRONG_PRICE' : 'UI_BUG')
  }, [feedbackModalOpen, feedbackInitialTab, feedbackContext])

  useEffect(() => {
    if (!feedbackModalOpen || tab !== 'mine' || !user) return
    let cancelled = false
    setLoadingMine(true)
    fetchMyFeedback()
      .then((data) => {
        if (!cancelled) setMyReports(data)
      })
      .catch(() => {
        if (!cancelled) setMyReports([])
      })
      .finally(() => {
        if (!cancelled) setLoadingMine(false)
      })
    return () => {
      cancelled = true
    }
  }, [feedbackModalOpen, tab, user])

  if (!feedbackModalOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (isSuspiciousBotTelemetry(getSnapshot())) {
      setError(
        isAr
          ? 'يرجى التفاعل مع النموذج بشكل طبيعي قبل الإرسال'
          : 'Please interact with the form normally before submitting.',
      )
      return
    }
    setSubmitting(true)
    try {
      await submitFeedback({
        category,
        title: title.trim(),
        description: description.trim(),
        reporterEmail: !user && reporterEmail.trim() ? reporterEmail.trim() : null,
        canonicalId: feedbackContext?.canonicalId ?? null,
        laptopTitleSnapshot: feedbackContext?.laptopTitle ?? null,
        pageUrl: window.location.href,
        companyWebsite,
      })
      setSubmitted(true)
      setTitle('')
      setDescription('')
      setReporterEmail('')
      setCompanyWebsite('')
    } catch (err) {
      setError(err instanceof Error ? err.message : isAr ? 'تعذر إرسال البلاغ' : 'Failed to submit feedback')
    } finally {
      setSubmitting(false)
    }
  }

  const statusBadge = (status: string) => {
    switch (status) {
      case 'RESOLVED':
        return 'border-[var(--success)] text-[var(--success)] bg-[var(--success-dim)]'
      case 'IN_REVIEW':
        return 'border-[var(--warning)] text-[var(--warning)] bg-[var(--warning-dim)]'
      case 'DISMISSED':
        return 'border-[var(--border-strong)] text-[var(--text-muted)] bg-[var(--bg-input)]'
      default:
        return 'border-[var(--gold)] text-[var(--gold-bright)] bg-[var(--gold-dim)]'
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--z-nested-modal)] flex items-center justify-center bg-[var(--overlay-scrim)] p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'الإبلاغ عن خطأ أو ملاحظة' : 'Report an issue or feedback'}
      onClick={closeFeedbackModal}
    >
      <div
        ref={frameRef}
        tabIndex={-1}
        className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-raised)] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Flag className="w-4 h-4 text-[var(--gold)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-[16px] font-bold text-[var(--text-primary)] truncate">
                {isAr ? 'إرسال ملاحظة أو بلاغ' : 'Report Issue & Feedback'}
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)] truncate">
                {isAr
                  ? 'ساعدنا في تصحيح الأسعار أو المواصفات أو تحسين الموقع'
                  : 'Help us fix wrong prices, specs, or site issues'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeFeedbackModal}
            className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {user && (
          <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-input)] px-4 sm:px-5 py-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab('submit')}
              className={`min-h-[40px] rounded-[7px] py-2 text-[12.5px] font-semibold transition-colors ${
                tab === 'submit'
                  ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isAr ? 'إرسال بلاغ جديد' : 'Submit Report'}
            </button>
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2 text-[12.5px] font-semibold transition-colors ${
                tab === 'mine'
                  ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{isAr ? 'بلاغاتي' : 'My Reports'}</span>
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'submit' ? (
            submitted ? (
              <div className="py-8 text-center space-y-3">
                <CheckCircle className="w-10 h-10 text-[var(--success)] mx-auto" />
                <h3 className="font-display text-[16px] font-bold text-[var(--text-primary)]">
                  {isAr ? 'تم استلام بلاغك بنجاح' : 'Thanks! Your report was submitted'}
                </h3>
                <p className="text-[12.5px] text-[var(--text-secondary)] max-w-sm mx-auto">
                  {user
                    ? isAr
                      ? 'يمكنك متابعة حالة البلاغ ورد الإدارة من تبويب "بلاغاتي".'
                      : 'You can track its status and admin response anytime in "My Reports".'
                    : isAr
                    ? 'شكراً لمساعدتنا في تحسين دقة البيانات.'
                    : 'Thank you for helping keep laptop prices and specs accurate.'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
                  {user && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitted(false)
                        setTab('mine')
                      }}
                      className="btn btn-secondary btn-sm min-h-[40px]"
                    >
                      {isAr ? 'عرض بلاغاتي' : 'View My Reports'}
                    </button>
                  )}
                  <button type="button" onClick={closeFeedbackModal} className="btn btn-primary btn-sm min-h-[40px]">
                    {isAr ? 'إغلاق' : 'Done'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: '-9999px',
                    width: '1px',
                    height: '1px',
                    overflow: 'hidden',
                  }}
                >
                  <label htmlFor="feedback-company-website">Company Website</label>
                  <input
                    id="feedback-company-website"
                    name="companyWebsite"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={companyWebsite}
                    onChange={(e) => setCompanyWebsite(e.target.value)}
                  />
                </div>
                {feedbackContext?.laptopTitle && (
                  <div className="rounded-[8px] border border-[var(--gold)] bg-[var(--gold-dim)] px-3 py-2 text-[12px]">
                    <span className="font-semibold text-[var(--gold-bright)]">
                      {isAr ? 'بخصوص اللابتوب: ' : 'Regarding laptop: '}
                    </span>
                    <span dir="auto" className="text-[var(--text-primary)] font-medium">
                      {feedbackContext.laptopTitle}
                    </span>
                  </div>
                )}

                {error && (
                  <div className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12.5px] text-[var(--danger)]">
                    {error}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                    {isAr ? 'نوع المشكلة' : 'Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                    className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {isAr ? c.ar : c.en}
                      </option>
                    ))}
                  </select>
                </div>

                {!user && (
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                      {isAr ? 'البريد الإلكتروني (اختياري)' : 'Email (optional)'}
                    </label>
                    <input
                      type="email"
                      dir="ltr"
                      value={reporterEmail}
                      onChange={(e) => setReporterEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] text-left focus:border-[var(--gold)] focus:outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                    {isAr ? 'عنوان البلاغ' : 'Summary'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={isAr ? 'مثال: السعر في المتجر مختلف' : 'e.g. Store price differs from listed'}
                    className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                    {isAr ? 'التفاصيل' : 'Details'}
                  </label>
                  <textarea
                    required
                    rows={4}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      isAr
                        ? 'اكتب تفاصيل الخطأ أو السعر الصحيح أو اسم المتجر...'
                        : 'Share what looks wrong, the expected value, or steps to reproduce...'
                    }
                    className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary w-full min-h-[44px] justify-center"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? isAr
                        ? 'جاري الإرسال...'
                        : 'Submitting...'
                      : isAr
                      ? 'إرسال البلاغ'
                      : 'Submit Feedback'}
                  </span>
                </button>
              </form>
            )
          ) : loadingMine ? (
            <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
              {isAr ? 'جاري تحميل بلاغاتك...' : 'Loading your reports...'}
            </div>
          ) : myReports.length === 0 ? (
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-8 text-center space-y-1.5">
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                {isAr ? 'لم ترسل أي بلاغات بعد' : 'No submitted reports yet'}
              </p>
              <p className="text-[12px] text-[var(--text-muted)]">
                {isAr ? 'ستظهر هنا حالة بلاغاتك وملاحظات الإدارة.' : 'Your submitted reports and admin updates will appear here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {myReports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${statusBadge(r.status)}`}>
                      {getStatusLabel(r.status, isAr)}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {getCategoryLabel(r.category, isAr)}
                    </span>
                  </div>
                  <h4 dir="auto" className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    {r.title}
                  </h4>
                  {r.laptopTitleSnapshot && (
                    <div dir="auto" className="text-[11.5px] font-medium text-[var(--gold-bright)]">
                      {r.laptopTitleSnapshot}
                    </div>
                  )}
                  <p dir="auto" className="text-[12.5px] text-[var(--text-secondary)]">
                    {r.description}
                  </p>
                  {r.adminNotes && (
                    <div className="rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 text-[12px] text-[var(--text-primary)]">
                      <span className="font-semibold text-[var(--gold-bright)]">
                        {isAr ? 'رد الإدارة: ' : 'Admin note: '}
                      </span>
                      <span dir="auto">{r.adminNotes}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
