import React, { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle, ExternalLink, MessageSquarePlus, Send, X, XCircle } from 'lucide-react'
import { useUserSession } from '../context/UserSessionContext'
import { fetchMyProsConsSuggestions, submitProsConsSuggestion } from '../services/usersApi'
import { formatShortLaptopName } from '../utils/laptopSummary'
import type { ProsConsPointType, ProsConsSuggestion } from '../types/users'

interface ProsConsSuggestionModalProps {
  lang: 'ar' | 'en'
  onSelectLaptop?: (canonicalId: string, title: string) => void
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

  useEffect(() => {
    if (!prosConsModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProsConsModal()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [prosConsModalOpen, closeProsConsModal])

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
      className="fixed inset-0 z-[1300] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'مساهمات المجتمع' : 'Community Contributions'}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) closeProsConsModal()
      }}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-raised)]">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-[var(--gold)]" strokeWidth={1.9} />
            <h3 className="font-display text-[15px] font-bold text-[var(--text-primary)]">
              {canSubmit
                ? isAr
                  ? 'شارك تجربتك: إضافة ميزة أو عيب'
                  : 'Share Owner Insight: Add Pro / Con'
                : isAr
                  ? 'مساهماتي في المزايا والعيوب'
                  : 'My Community Contributions'}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeProsConsModal}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {canSubmit && (
          <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-app)] px-5 pt-2 gap-4">
            <button
              type="button"
              onClick={() => setTab('submit')}
              className={`pb-2 text-[12.5px] font-semibold border-b-2 transition-colors ${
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
              className={`pb-2 text-[12.5px] font-semibold border-b-2 transition-colors ${
                tab === 'mine'
                  ? 'border-[var(--gold)] text-[var(--gold-bright)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isAr ? 'مساهماتي' : 'My Contributions'}
            </button>
          </div>
        )}

        <div className="p-5">
          {tab === 'submit' && canSubmit ? (
            submitted ? (
              <div className="rounded-[10px] border border-[rgba(52,211,153,0.3)] bg-[rgba(52,211,153,0.08)] p-4 text-center space-y-2">
                <p className="text-[13.5px] font-semibold text-[var(--emerald)]">
                  {isAr
                    ? 'شكراً لمساهمتك! تم استلام اقتراحك.'
                    : 'Thank you for contributing! Your suggestion has been received.'}
                </p>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  {isAr
                    ? 'سيقوم فريقنا بمراجعته وتنسيقه، وسنرسل لك بريداً إلكترونياً بالنتيجة.'
                    : 'Our team will review and polish it, and we will email you once a decision is made.'}
                </p>
                <div className="pt-2 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="btn btn-secondary btn-sm"
                  >
                    {isAr ? 'إضافة نقطة أخرى' : 'Add another'}
                  </button>
                  <button
                    type="button"
                    onClick={closeProsConsModal}
                    className="btn btn-primary btn-sm"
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
                    <strong className="text-[var(--text-primary)]">
                      {prosConsContext?.laptopTitle}
                    </strong>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    {isAr
                      ? 'سيتم مراجعة وتنسيق مساهمتك ونشرها بشارة [Community]، وسنبلغك بالبريد الإلكتروني.'
                      : 'Reviewed & polished by our team, then published with [Community] — we’ll email you once evaluated.'}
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
                      className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-[12.5px] font-semibold transition-colors ${
                        pointType === 'PRO'
                          ? 'border-[var(--emerald)] bg-[rgba(52,211,153,0.12)] text-[var(--emerald)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>{isAr ? 'ميزة (Pro)' : 'Advantage (Pro)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPointType('CON')}
                      className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-[12.5px] font-semibold transition-colors ${
                        pointType === 'CON'
                          ? 'border-[var(--rose)] bg-[rgba(248,113,113,0.12)] text-[var(--rose)]'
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
                    autoFocus
                    required
                    value={originalText}
                    onChange={(e) => setOriginalText(e.target.value)}
                    placeholder={
                      isAr
                        ? 'مثال: المفصلة ثابتة جداً بعد 6 أشهر من الاستخدام اليومي'
                        : 'e.g., Solid hinge stability after 6 months of daily use'
                    }
                    className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[13px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                    {isAr ? 'ملاحظة للمراجع (اختياري)' : 'Context / ownership note (optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={ownershipNote}
                    onChange={(e) => setOwnershipNote(e.target.value)}
                    placeholder={
                      isAr
                        ? 'مثال: أمتلك الجهاز منذ 6 أشهر، يظهر هذا مع الألعاب الثقيلة'
                        : 'e.g., Owned for 6 months; noticed during heavy workloads'
                    }
                    className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                  />
                </div>

                {error && (
                  <div className="rounded-[8px] border border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.08)] px-3 py-2 text-[12px] text-[var(--rose)]">
                    {error}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeProsConsModal}
                    className="btn btn-secondary btn-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn btn-primary btn-sm flex items-center gap-1.5"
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
            <div className="max-h-[340px] overflow-y-auto space-y-2.5">
              {myItems.map((item) => {
                const shortName = formatShortLaptopName(item.laptopTitleSnapshot) || item.canonicalId
                return (
                <div
                  key={item.id}
                  className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        closeProsConsModal()
                        onSelectLaptop?.(item.canonicalId, shortName)
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[var(--cyan)] hover:underline text-start"
                    >
                      <span>{item.pointType} · {shortName}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </button>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-mono font-semibold ${
                        item.status === 'ACCEPTED'
                          ? 'border-[rgba(52,211,153,0.4)] text-[var(--emerald)]'
                          : item.status === 'REJECTED'
                            ? 'border-[rgba(248,113,113,0.4)] text-[var(--rose)]'
                            : 'border-[var(--gold)] text-[var(--gold-bright)]'
                      }`}
                    >
                      {item.status}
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
