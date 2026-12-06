import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle, ExternalLink, MessageSquarePlus, Send, X, XCircle } from 'lucide-react'
import { useUserSession } from '../context/UserSessionContext'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { fetchMyProsConsSuggestions, submitProsConsSuggestion } from '../services/usersApi'
import { formatShortLaptopName } from '../utils/laptopSummary'
import type { ProsConsPointType, ProsConsSuggestion } from '../types/users'

interface ProsConsSuggestionModalProps {
  lang: 'ar' | 'en'
  onSelectLaptop?: (canonicalId: string, title: string) => void
}

function getSuggestionStatusLabel(status: string, isAr: boolean): string {
  if (!isAr) return status
  switch (status) {
    case 'ACCEPTED':
      return 'مقبول'
    case 'REJECTED':
      return 'مرفوض'
    default:
      return 'قيد المراجعة'
  }
}

export const ProsConsSuggestionModal: React.FC<ProsConsSuggestionModalProps> = ({
  lang,
  onSelectLaptop,
}) => {
  const isAr = lang === 'ar'
  const {
    prosConsModalOpen,
    prosConsInitialTab,
    prosConsContext,
    closeProsConsModal,
  } = useUserSession()
  const frameRef = useRef<HTMLDivElement | null>(null)

  const canSubmit = Boolean(prosConsContext?.canonicalId)
  const [tab, setTab] = useState<'submit' | 'mine'>(canSubmit ? prosConsInitialTab : 'mine')
  const [pointType, setPointType] = useState<ProsConsPointType>('PRO')
  const [originalText, setOriginalText] = useState('')
  const [ownershipNote, setOwnershipNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [myItems, setMyItems] = useState<ProsConsSuggestion[]>([])
  const [loadingMine, setLoadingMine] = useState(false)

  useModalBehavior({
    isOpen: prosConsModalOpen,
    onClose: closeProsConsModal,
    containerRef: frameRef,
  })

  const loadMine = useCallback(async () => {
    setLoadingMine(true)
    try {
      const data = await fetchMyProsConsSuggestions()
      setMyItems(data)
    } catch {
      setMyItems([])
    } finally {
      setLoadingMine(false)
    }
  }, [])

  useEffect(() => {
    if (!prosConsModalOpen) return
    const nextTab = prosConsContext?.canonicalId ? prosConsInitialTab : 'mine'
    setTab(nextTab)
    setPointType('PRO')
    setOriginalText('')
    setOwnershipNote('')
    setSubmitted(false)
    setError(null)
  }, [prosConsModalOpen, prosConsContext?.canonicalId, prosConsInitialTab])

  useEffect(() => {
    if (!prosConsModalOpen || tab !== 'mine') return
    void loadMine()
  }, [prosConsModalOpen, tab, loadMine])

  if (!prosConsModalOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!prosConsContext?.canonicalId) return

    setError(null)
    const trimmed = originalText.trim()
    if (trimmed.length < 3) {
      setError(
        isAr
          ? 'يرجى كتابة 3 أحرف على الأقل.'
          : 'Please enter at least 3 characters.',
      )
      return
    }

    setSubmitting(true)
    try {
      await submitProsConsSuggestion({
        canonicalId: prosConsContext.canonicalId,
        pointType,
        originalText: trimmed,
        laptopTitleSnapshot: prosConsContext.laptopTitle,
        ownershipNote: ownershipNote.trim() || null,
      })
      setSubmitted(true)
      setOriginalText('')
      setOwnershipNote('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر إرسال الاقتراح.'
            : 'Failed to submit suggestion.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[var(--z-nested-modal)] flex items-center justify-center p-3 sm:p-4 bg-[var(--overlay-scrim)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'مساهمات المجتمع' : 'Community Contributions'}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) closeProsConsModal()
      }}
    >
      <div
        ref={frameRef}
        tabIndex={-1}
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] max-h-[92dvh] flex flex-col rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-raised)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquarePlus className="w-4 h-4 text-[var(--gold)] shrink-0" strokeWidth={1.9} />
            <h3 className="font-display text-[15px] font-bold text-[var(--text-primary)] line-clamp-2">
              {canSubmit
                ? isAr
                  ? 'إضافة ميزة أو عيب'
                  : 'Share Owner Insight'
                : isAr
                  ? 'مساهماتي في المزايا والعيوب'
                  : 'My Community Contributions'}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeProsConsModal}
            className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {canSubmit && (
          <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-app)] px-4 sm:px-5 pt-2 gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setTab('submit')}
              className={`min-h-[40px] pb-2 text-[12.5px] font-semibold border-b-2 transition-colors ${
                tab === 'submit'
                  ? 'border-[var(--gold)] text-[var(--gold-bright)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isAr ? 'اقتراح جديد' : 'New Suggestion'}
            </button>
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`min-h-[40px] pb-2 text-[12.5px] font-semibold border-b-2 transition-colors ${
                tab === 'mine'
                  ? 'border-[var(--gold)] text-[var(--gold-bright)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isAr ? 'مساهماتي' : 'My Contributions'}
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'submit' && canSubmit ? (
            submitted ? (
              <div className="rounded-[10px] border border-[var(--success)] bg-[var(--success-dim)] p-4 text-center space-y-2">
                <p className="text-[13.5px] font-semibold text-[var(--success)]">
                  {isAr
                    ? 'شكراً لمساهمتك! تم استلام اقتراحك.'
                    : 'Thank you for contributing! Your suggestion has been received.'}
                </p>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  {isAr
                    ? 'سيقوم فريقنا بمراجعته وتنسيقه، وسنرسل لك بريداً إلكترونياً بالنتيجة.'
                    : 'Our team will review and polish it, and we will email you once a decision is made.'}
                </p>
                <div className="pt-2 flex justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="btn btn-secondary btn-sm min-h-[40px]"
                  >
                    {isAr ? 'إضافة نقطة أخرى' : 'Add another'}
                  </button>
                  <button
                    type="button"
                    onClick={closeProsConsModal}
                    className="btn btn-primary btn-sm min-h-[40px]"
                  >
                    {isAr ? 'إغلاق' : 'Done'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 space-y-1">
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    <span className="text-[var(--text-muted)]">
                      {isAr ? 'الجهاز: ' : 'Laptop: '}
                    </span>
                    <strong dir="auto" className="text-[var(--text-primary)]">
                      {prosConsContext?.laptopTitle}
                    </strong>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    {isAr
                      ? 'سيتم مراجعة وتنسيق مساهمتك ونشرها بشارة المستخدمين، وسنبلغك بالبريد الإلكتروني.'
                      : 'Reviewed & polished by our team, then published as a Community insight.'}
                  </p>
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
                    {isAr ? 'النوع' : 'Type'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPointType('PRO')}
                      className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-[12.5px] font-semibold transition-colors ${
                        pointType === 'PRO'
                          ? 'border-[var(--success)] bg-[var(--success-dim)] text-[var(--success)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>{isAr ? 'ميزة (Pro)' : 'Advantage (Pro)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPointType('CON')}
                      className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-[12.5px] font-semibold transition-colors ${
                        pointType === 'CON'
                          ? 'border-[var(--danger)] bg-[var(--danger-dim)] text-[var(--danger)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{isAr ? 'عيب (Con)' : 'Drawback (Con)'}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[12px] font-semibold text-[var(--text-secondary)]">
                      {isAr ? 'النقطة المقترحة' : 'Your point'}
                    </label>
                    <span className="text-[11px] font-mono text-[var(--text-muted)] num">
                      {originalText.length} / 500
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={500}
                    required
                    value={originalText}
                    onChange={(e) => setOriginalText(e.target.value)}
                    placeholder={
                      isAr
                        ? 'مثال: المفصلة ثابتة بعد 6 أشهر من الاستخدام'
                        : 'e.g., Solid hinge stability after 6 months'
                    }
                    className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                    {isAr ? 'ملاحظة للمراجع (اختياري)' : 'Ownership context (optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={ownershipNote}
                    onChange={(e) => setOwnershipNote(e.target.value)}
                    placeholder={
                      isAr
                        ? 'مثال: أمتلكه منذ 6 أشهر'
                        : 'e.g., Owned 6 months; heavy tasks'
                    }
                    className="w-full min-h-[42px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[13px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                  />
                </div>

                {error && (
                  <div className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12px] text-[var(--danger)]">
                    {error}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeProsConsModal}
                    className="btn btn-secondary btn-sm min-h-[42px]"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn btn-primary btn-sm min-h-[42px] flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {submitting
                        ? isAr
                          ? 'جاري الإرسال...'
                          : 'Sending...'
                        : isAr
                          ? 'إرسال الاقتراح'
                          : 'Submit Suggestion'}
                    </span>
                  </button>
                </div>
              </form>
            )
          ) : loadingMine ? (
            <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
              {isAr ? 'جاري التحميل...' : 'Loading your contributions...'}
            </div>
          ) : myItems.length === 0 ? (
            <div className="py-8 text-center space-y-1.5">
              <p className="text-[13px] text-[var(--text-muted)]">
                {isAr
                  ? 'لم تقم بإرسال أي اقتراحات بعد.'
                  : 'You have not submitted any contributions yet.'}
              </p>
              <p className="text-[11.5px] text-[var(--text-secondary)]">
                {isAr
                  ? 'افتح أي جهاز واضغط على "أضف ميزة أو عيب" لمشاركة تجربتك.'
                  : 'Open any laptop and click "Add Pros / Cons" to share your real-world experience.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myItems.map((item) => {
                const shortName = formatShortLaptopName(item.laptopTitleSnapshot) || item.canonicalId
                return (
                  <div
                    key={item.id}
                    className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          closeProsConsModal()
                          onSelectLaptop?.(item.canonicalId, shortName)
                        }}
                        className="inline-flex items-center gap-1 min-h-[32px] text-[12px] font-semibold text-[var(--gold-bright)] hover:underline text-start"
                      >
                        <span>
                          {item.pointType === 'PRO'
                            ? isAr
                              ? 'ميزة'
                              : 'PRO'
                            : isAr
                            ? 'عيب'
                            : 'CON'}{' '}
                          · {shortName}
                        </span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </button>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10.5px] font-semibold ${
                          item.status === 'ACCEPTED'
                            ? 'border-[var(--success)] bg-[var(--success-dim)] text-[var(--success)]'
                            : item.status === 'REJECTED'
                            ? 'border-[var(--danger)] bg-[var(--danger-dim)] text-[var(--danger)]'
                            : 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                        }`}
                      >
                        {getSuggestionStatusLabel(item.status, isAr)}
                      </span>
                    </div>
                    <p dir="auto" className="text-[12.5px] text-[var(--text-primary)]">
                      {item.status === 'ACCEPTED'
                        ? (isAr ? item.approvedTextAr : item.approvedTextEn) || item.originalText
                        : item.originalText}
                    </p>
                    {item.adminNotes && (
                      <p dir="auto" className="text-[11.5px] text-[var(--text-muted)]">
                        {isAr ? 'ملاحظة: ' : 'Note: '}
                        {item.adminNotes}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
