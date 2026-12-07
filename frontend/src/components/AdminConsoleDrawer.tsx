import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Database,
  ExternalLink,
  Flag,
  MessageSquarePlus,
  Search,
  ShieldCheck,
  Users as UsersIcon,
  X,
} from 'lucide-react'
import { AdminBatchLogsTab } from './AdminBatchLogsTab'
import { useUserSession } from '../context/UserSessionContext'
import { useModalBehavior } from '../hooks/useModalBehavior'
import {
  changeAdminUserRole,
  changeAdminUserStatus,
  fetchAdminFeedback,
  fetchAdminProsConsSuggestions,
  fetchAdminUsers,
  reviewAdminFeedback,
  reviewAdminProsConsSuggestion,
} from '../services/usersApi'
import { formatShortLaptopName } from '../utils/laptopSummary'
import type { AdminUser, FeedbackReport, FeedbackStatus, ProsConsSuggestion } from '../types/users'

interface AdminConsoleDrawerProps {
  lang: 'ar' | 'en'
  onSelectLaptop?: (canonicalId: string, title: string) => void
}

const FEEDBACK_FILTERS = [
  { key: 'ALL', ar: 'الكل', en: 'ALL' },
  { key: 'OPEN', ar: 'مفتوح', en: 'OPEN' },
  { key: 'IN_REVIEW', ar: 'قيد المراجعة', en: 'IN_REVIEW' },
  { key: 'RESOLVED', ar: 'تم الحل', en: 'RESOLVED' },
  { key: 'DISMISSED', ar: 'مغلق', en: 'DISMISSED' },
] as const

const PROSCONS_FILTERS = [
  { key: 'ALL', ar: 'الكل', en: 'ALL' },
  { key: 'PENDING', ar: 'قيد المراجعة', en: 'PENDING' },
  { key: 'ACCEPTED', ar: 'مقبول', en: 'ACCEPTED' },
  { key: 'REJECTED', ar: 'مرفوض', en: 'REJECTED' },
] as const

function translateFeedbackStatus(status: string, isAr: boolean): string {
  if (!isAr) return status
  return FEEDBACK_FILTERS.find((f) => f.key === status)?.ar ?? status
}

function translateSuggestionStatus(status: string, isAr: boolean): string {
  if (!isAr) return status
  return PROSCONS_FILTERS.find((f) => f.key === status)?.ar ?? status
}

export const AdminConsoleDrawer: React.FC<AdminConsoleDrawerProps> = ({
  lang,
  onSelectLaptop,
}) => {
  const { user, adminConsoleOpen, setAdminConsoleOpen } = useUserSession()
  const isAr = lang === 'ar'
  const drawerRef = useRef<HTMLElement | null>(null)

  const [tab, setTab] = useState<'feedback' | 'proscons' | 'users' | 'batches'>('feedback')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [reports, setReports] = useState<FeedbackReport[]>([])
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({})
  const [loadingReports, setLoadingReports] = useState(false)

  const [prosConsFilter, setProsConsFilter] = useState<string>('PENDING')
  const [suggestions, setSuggestions] = useState<ProsConsSuggestion[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [enDraft, setEnDraft] = useState<Record<string, string>>({})
  const [arDraft, setArDraft] = useState<Record<string, string>>({})
  const [prosConsNotesDraft, setProsConsNotesDraft] = useState<Record<string, string>>({})
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({})
  const [reviewingId, setReviewingId] = useState<string | null>(null)

  const [userSearch, setUserSearch] = useState('')
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('')
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null)
  const [confirmUserAction, setConfirmUserAction] = useState<{
    userId: string
    kind: 'role' | 'status'
  } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useModalBehavior({
    isOpen: adminConsoleOpen && user?.role === 'Admin',
    onClose: () => setAdminConsoleOpen(false),
    containerRef: drawerRef,
  })

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedUserSearch(userSearch.trim()), 300)
    return () => window.clearTimeout(t)
  }, [userSearch])

  useEffect(() => {
    if (!confirmUserAction) return
    const t = window.setTimeout(() => setConfirmUserAction(null), 4000)
    return () => window.clearTimeout(t)
  }, [confirmUserAction])

  const loadReports = useCallback(async () => {
    setLoadingReports(true)
    setError(null)
    try {
      const data = await fetchAdminFeedback(statusFilter)
      setReports(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load feedback queue')
    } finally {
      setLoadingReports(false)
    }
  }, [statusFilter])

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true)
    setError(null)
    try {
      const data = await fetchAdminUsers(debouncedUserSearch)
      setUsers(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users')
    } finally {
      setLoadingUsers(false)
    }
  }, [debouncedUserSearch])

  const loadSuggestions = useCallback(async () => {
    setLoadingSuggestions(true)
    setError(null)
    try {
      const data = await fetchAdminProsConsSuggestions(prosConsFilter)
      setSuggestions(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pros/cons suggestions')
    } finally {
      setLoadingSuggestions(false)
    }
  }, [prosConsFilter])

  useEffect(() => {
    if (!adminConsoleOpen || user?.role !== 'Admin') return
    if (tab === 'feedback') {
      void loadReports()
    } else if (tab === 'proscons') {
      void loadSuggestions()
    } else if (tab === 'users') {
      void loadUsers()
    }
  }, [adminConsoleOpen, user?.role, tab, loadReports, loadSuggestions, loadUsers])

  if (!adminConsoleOpen || user?.role !== 'Admin') return null

  const handleReview = async (reportId: string, status: FeedbackStatus) => {
    setError(null)
    try {
      const updated = await reviewAdminFeedback(reportId, {
        status,
        adminNotes: notesDraft[reportId] ?? undefined,
      })
      setReports((prev) => prev.map((r) => (r.id === reportId ? updated : r)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update report')
    }
  }

  const handleRoleToggle = async (target: AdminUser) => {
    if (
      confirmUserAction?.userId !== target.id ||
      confirmUserAction.kind !== 'role'
    ) {
      setConfirmUserAction({ userId: target.id, kind: 'role' })
      return
    }
    setConfirmUserAction(null)
    setUpdatingUserId(target.id)
    setError(null)
    const nextRole = target.role === 'Admin' ? 'User' : 'Admin'
    try {
      const updated = await changeAdminUserRole(target.id, nextRole)
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change role')
    } finally {
      setUpdatingUserId(null)
    }
  }

  const handleStatusToggle = async (target: AdminUser) => {
    if (
      confirmUserAction?.userId !== target.id ||
      confirmUserAction.kind !== 'status'
    ) {
      setConfirmUserAction({ userId: target.id, kind: 'status' })
      return
    }
    setConfirmUserAction(null)
    setUpdatingUserId(target.id)
    setError(null)
    try {
      const updated = await changeAdminUserStatus(target.id, !target.isActive)
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change status')
    } finally {
      setUpdatingUserId(null)
    }
  }

  const handleReviewSuggestion = async (
    s: ProsConsSuggestion,
    decision: 'ACCEPTED' | 'REJECTED',
  ) => {
    setCardErrors((prev) => {
      const next = { ...prev }
      delete next[s.id]
      return next
    })
    const approvedTextEn = (enDraft[s.id] ?? '').trim()
    const approvedTextAr = (arDraft[s.id] ?? '').trim()
    if (decision === 'ACCEPTED' && (!approvedTextEn || !approvedTextAr)) {
      setCardErrors((prev) => ({
        ...prev,
        [s.id]: isAr
          ? 'يجب إدخال النص الإنجليزي والعربي المنسق قبل القبول.'
          : 'Edited English and Arabic text are both required to accept a suggestion.',
      }))
      return
    }

    setReviewingId(s.id)
    try {
      const updated = await reviewAdminProsConsSuggestion(s.id, {
        decision,
        approvedTextEn: decision === 'ACCEPTED' ? approvedTextEn : null,
        approvedTextAr: decision === 'ACCEPTED' ? approvedTextAr : null,
        adminNotes: prosConsNotesDraft[s.id] ?? null,
      })
      setSuggestions((prev) => prev.map((item) => (item.id === s.id ? updated : item)))
    } catch (err) {
      setCardErrors((prev) => ({
        ...prev,
        [s.id]: err instanceof Error ? err.message : 'Failed to review suggestion',
      }))
    } finally {
      setReviewingId(null)
    }
  }

  const tabs = [
    { id: 'feedback' as const, icon: Flag, ar: 'البلاغات', en: 'Feedback' },
    { id: 'proscons' as const, icon: MessageSquarePlus, ar: 'المزايا', en: 'Pros/Cons' },
    { id: 'batches' as const, icon: Database, ar: 'الدفعات', en: 'Batches' },
    { id: 'users' as const, icon: UsersIcon, ar: 'الأعضاء', en: 'Users' },
  ]

  return (
    <div
      className="fixed inset-0 z-[var(--z-drawer)] flex justify-end bg-[var(--overlay-scrim)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'لوحة الإدارة' : 'Admin Console'}
      onClick={() => setAdminConsoleOpen(false)}
    >
      <aside
        ref={drawerRef}
        tabIndex={-1}
        className="flex h-full w-full max-w-xl flex-col border-s border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-raised)] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4.5 h-4.5 text-[var(--gold)] shrink-0" />
            <h2 className="font-display text-[16px] font-bold text-[var(--text-primary)] truncate">
              {isAr ? 'لوحة تحكم الإدارة' : 'Admin Console'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setAdminConsoleOpen(false)}
            className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 sm:px-5 py-2 shrink-0">
          {tabs.map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 min-h-[48px] sm:min-h-[40px] rounded-[7px] px-1.5 py-1.5 text-[11px] sm:text-[12px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-full">{isAr ? t.ar : t.en}</span>
              </button>
            )
          })}
        </div>

        {error && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12.5px] text-[var(--danger)]">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {tab === 'batches' ? (
            <AdminBatchLogsTab lang={lang} isActive={adminConsoleOpen && tab === 'batches'} />
          ) : tab === 'feedback' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {FEEDBACK_FILTERS.map((f) => (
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

              {loadingReports ? (
                <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
                  {isAr ? 'جاري تحميل البلاغات...' : 'Loading feedback queue...'}
                </div>
              ) : reports.length === 0 ? (
                <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-8 text-center text-[13px] text-[var(--text-muted)]">
                  {isAr ? 'لا توجد بلاغات مطابقة.' : 'No reports match this filter.'}
                </div>
              ) : (
                reports.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rounded border border-[var(--gold)] bg-[var(--gold-dim)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--gold-bright)]">
                        {translateFeedbackStatus(r.status, isAr)}
                      </span>
                      <span dir="auto" className="text-[11px] font-mono text-[var(--text-muted)]">
                        {r.category} · {r.reporterEmail || (isAr ? 'زائر' : 'Guest')}
                      </span>
                    </div>

                    <h4 dir="auto" className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {r.title}
                    </h4>
                    {r.laptopTitleSnapshot && (
                      <div dir="auto" className="text-[11.5px] font-medium text-[var(--gold-bright)]">
                        {r.laptopTitleSnapshot}
                      </div>
                    )}
                    <p dir="auto" className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                      {r.description}
                    </p>

                    {r.status === 'RESOLVED' || r.status === 'DISMISSED' ? (
                      r.adminNotes ? (
                        <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)]">
                          {r.adminNotes}
                        </div>
                      ) : null
                    ) : (
                      <>
                        <input
                          type="text"
                          value={notesDraft[r.id] ?? r.adminNotes ?? ''}
                          onChange={(e) =>
                            setNotesDraft((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          placeholder={isAr ? 'أضف ملاحظة للمستخدم...' : 'Add admin resolution note...'}
                          className="w-full min-h-[42px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[12.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />

                        <div className="flex flex-wrap gap-2">
                          {(['IN_REVIEW', 'RESOLVED', 'DISMISSED'] as FeedbackStatus[])
                            .filter((st) => st !== r.status)
                            .map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => void handleReview(r.id, st)}
                                className="btn btn-secondary btn-sm min-h-[40px] text-[12px]"
                              >
                                {translateFeedbackStatus(st, isAr)}
                              </button>
                            ))}
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </>
          ) : tab === 'proscons' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {PROSCONS_FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setProsConsFilter(f.key)}
                    className={`min-h-[36px] rounded-[7px] border px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                      prosConsFilter === f.key
                        ? 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isAr ? f.ar : f.en}
                  </button>
                ))}
              </div>

              {loadingSuggestions ? (
                <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
                  {isAr ? 'جاري تحميل الاقتراحات...' : 'Loading suggestions...'}
                </div>
              ) : suggestions.length === 0 ? (
                <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-8 text-center text-[13px] text-[var(--text-muted)]">
                  {isAr ? 'لا توجد اقتراحات مطابقة.' : 'No suggestions match this filter.'}
                </div>
              ) : (
                suggestions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rounded border border-[var(--gold)] bg-[var(--gold-dim)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--gold-bright)]">
                        {translateSuggestionStatus(s.status, isAr)}
                      </span>
                      <span dir="ltr" className="text-[11px] font-mono text-[var(--text-muted)]">
                        {s.pointType} · {s.submitterEmail}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const shortName = formatShortLaptopName(s.laptopTitleSnapshot) || s.canonicalId
                        setAdminConsoleOpen(false)
                        onSelectLaptop?.(s.canonicalId, shortName)
                      }}
                      className="inline-flex items-center gap-1 min-h-[32px] text-[12px] font-semibold text-[var(--gold-bright)] hover:underline text-start"
                    >
                      <span>{formatShortLaptopName(s.laptopTitleSnapshot) || s.canonicalId}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </button>

                    <p dir="auto" className="text-[13px] text-[var(--text-primary)] leading-relaxed">
                      {s.originalText}
                    </p>

                    {s.ownershipNote && (
                      <p dir="auto" className="text-[11.5px] text-[var(--text-secondary)] italic">
                        {isAr ? 'ملاحظة المالك: ' : 'Owner note: '}
                        {s.ownershipNote}
                      </p>
                    )}

                    {s.status === 'PENDING' ? (
                      <>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={enDraft[s.id] ?? ''}
                            onChange={(e) =>
                              setEnDraft((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            placeholder="Edited English text (required to accept)"
                            className="flex-1 min-h-[42px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[12.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEnDraft((prev) => ({ ...prev, [s.id]: s.originalText }))
                            }
                            className="btn btn-secondary btn-sm min-h-[42px] px-3 text-[12px] font-mono shrink-0"
                            title="Copy original text to English draft"
                          >
                            Copy
                          </button>
                        </div>
                        <input
                          type="text"
                          dir="rtl"
                          value={arDraft[s.id] ?? ''}
                          onChange={(e) =>
                            setArDraft((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          placeholder="النص العربي المنسق (مطلوب للقبول)"
                          className="w-full min-h-[42px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[12.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={prosConsNotesDraft[s.id] ?? ''}
                          onChange={(e) =>
                            setProsConsNotesDraft((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          placeholder={isAr ? 'ملاحظة للمستخدم (اختياري)...' : 'Optional note for user...'}
                          className="w-full min-h-[42px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[16px] sm:text-[12.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />
                        {cardErrors[s.id] && (
                          <div className="rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-2.5 py-1.5 text-[12px] text-[var(--danger)]">
                            {cardErrors[s.id]}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={reviewingId === s.id}
                            onClick={() => void handleReviewSuggestion(s, 'ACCEPTED')}
                            className="btn btn-primary btn-sm min-h-[40px] text-[12px]"
                          >
                            {reviewingId === s.id
                              ? isAr
                                ? 'جاري الحفظ...'
                                : 'Saving...'
                              : isAr
                                ? 'قبول ونشر'
                                : 'Accept & Publish'}
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === s.id}
                            onClick={() => void handleReviewSuggestion(s, 'REJECTED')}
                            className="btn btn-secondary btn-sm min-h-[40px] text-[12px]"
                          >
                            {isAr ? 'رفض' : 'Reject'}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="text-[12px] text-[var(--text-secondary)] space-y-1">
                        {s.approvedTextEn && <div dir="ltr">EN: {s.approvedTextEn}</div>}
                        {s.approvedTextAr && <div dir="rtl">AR: {s.approvedTextAr}</div>}
                        {s.adminNotes && <div dir="auto">Note: {s.adminNotes}</div>}
                      </div>
                    )}
                  </div>
                ))
              )}
            </>
          ) : (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث بالاسم أو البريد...' : 'Search by email or name...'}
                  className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] ps-9 pe-3 py-2 text-[16px] sm:text-[13px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                />
              </div>

              {loadingUsers ? (
                <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
                  {isAr ? 'جاري تحميل المستخدمين...' : 'Loading users...'}
                </div>
              ) : users.length === 0 ? (
                <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-8 text-center text-[13px] text-[var(--text-muted)]">
                  {isAr ? 'لا يوجد مستخدمون مطابقون للبحث.' : 'No users match this search.'}
                </div>
              ) : (
                users.map((u) => {
                  const isBusy = updatingUserId === u.id
                  const confirmingRole =
                    confirmUserAction?.userId === u.id && confirmUserAction.kind === 'role'
                  const confirmingStatus =
                    confirmUserAction?.userId === u.id && confirmUserAction.kind === 'status'

                  return (
                    <div
                      key={u.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center flex-wrap gap-2">
                          <span dir="auto" className="text-[13.5px] font-semibold text-[var(--text-primary)] break-words">
                            {u.fullName}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10.5px] font-semibold ${
                              u.role === 'Admin'
                                ? 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                                : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {u.role === 'Admin'
                              ? isAr
                                ? 'مدير'
                                : 'Admin'
                              : isAr
                              ? 'مستخدم'
                              : 'User'}
                          </span>
                          {!u.isActive && (
                            <span className="rounded border border-[var(--danger)] bg-[var(--danger-dim)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--danger)]">
                              {isAr ? 'معطل' : 'DISABLED'}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] font-mono text-[var(--text-muted)] break-all">
                          <bdi dir="ltr">{u.email}</bdi>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRoleToggle(u)}
                          className={`btn btn-sm min-h-[40px] flex-1 sm:flex-none text-[12px] ${
                            confirmingRole ? 'btn-primary' : 'btn-secondary'
                          }`}
                        >
                          {confirmingRole
                            ? isAr
                              ? 'تأكيد التغيير؟'
                              : 'Confirm role?'
                            : u.role === 'Admin'
                            ? isAr
                              ? 'تحويل لمستخدم'
                              : 'Make User'
                            : isAr
                            ? 'ترقية لمدير'
                            : 'Make Admin'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusToggle(u)}
                          className={`btn btn-sm min-h-[40px] flex-1 sm:flex-none text-[12px] ${
                            confirmingStatus
                              ? 'border border-[var(--danger)] bg-[var(--danger-dim)] text-[var(--danger)]'
                              : 'btn-secondary'
                          }`}
                        >
                          {confirmingStatus
                            ? isAr
                              ? 'تأكيد؟'
                              : 'Confirm?'
                            : u.isActive
                            ? isAr
                              ? 'تعطيل'
                              : 'Disable'
                            : isAr
                            ? 'تفعيل'
                            : 'Enable'}
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
