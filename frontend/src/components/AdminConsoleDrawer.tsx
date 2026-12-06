import React, { useCallback, useEffect, useState } from 'react'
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

export const AdminConsoleDrawer: React.FC<AdminConsoleDrawerProps> = ({
  lang,
  onSelectLaptop,
}) => {
  const { user, adminConsoleOpen, setAdminConsoleOpen } = useUserSession()
  const isAr = lang === 'ar'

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
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
      const data = await fetchAdminUsers(userSearch)
      setUsers(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users')
    } finally {
      setLoadingUsers(false)
    }
  }, [userSearch])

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

  useEffect(() => {
    if (!adminConsoleOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAdminConsoleOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [adminConsoleOpen, setAdminConsoleOpen])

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
    setError(null)
    const nextRole = target.role === 'Admin' ? 'User' : 'Admin'
    try {
      const updated = await changeAdminUserRole(target.id, nextRole)
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change role')
    }
  }

  const handleStatusToggle = async (target: AdminUser) => {
    setError(null)
    try {
      const updated = await changeAdminUserStatus(target.id, !target.isActive)
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change status')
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

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'لوحة الإدارة' : 'Admin Console'}
      onClick={() => setAdminConsoleOpen(false)}
    >
      <aside
        className="flex h-full w-full max-w-xl flex-col border-s border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-raised)] px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4.5 h-4.5 text-[var(--gold)]" />
            <h2 className="font-display text-[16px] font-bold text-[var(--text-primary)]">
              {isAr ? 'لوحة تحكم الإدارة' : 'Admin Console'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setAdminConsoleOpen(false)}
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-input)] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('feedback')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2 text-[12px] font-semibold transition-colors ${
              tab === 'feedback'
                ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>{isAr ? 'البلاغات' : 'Feedback'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('proscons')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2 text-[12px] font-semibold transition-colors ${
              tab === 'proscons'
                ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>{isAr ? 'مزايا/عيوب' : 'Pros/Cons'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('batches')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2 text-[12px] font-semibold transition-colors ${
              tab === 'batches'
                ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>{isAr ? 'الدفعات' : 'Batches'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2 text-[12px] font-semibold transition-colors ${
              tab === 'users'
                ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <UsersIcon className="w-3.5 h-3.5" />
            <span>{isAr ? 'المستخدمون' : 'Users'}</span>
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12.5px] text-[var(--danger)]">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {tab === 'batches' ? (
            <AdminBatchLogsTab lang={lang} isActive={adminConsoleOpen && tab === 'batches'} />
          ) : tab === 'feedback' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {(['ALL', 'OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`rounded-[7px] border px-2.5 py-1 text-[11.5px] font-mono font-semibold transition-colors ${
                      statusFilter === s
                        ? 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {s}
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
                      <span className="rounded border border-[var(--gold)] bg-[var(--gold-dim)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--gold-bright)]">
                        {r.status}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-muted)]">
                        {r.category} · {r.reporterEmail || 'Guest'}
                      </span>
                    </div>

                    <h4 dir="auto" className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {r.title}
                    </h4>
                    {r.laptopTitleSnapshot && (
                      <div className="text-[11.5px] text-[var(--cyan)]">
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
                          className="w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />

                        <div className="flex flex-wrap gap-1.5">
                          {(['IN_REVIEW', 'RESOLVED', 'DISMISSED'] as FeedbackStatus[])
                            .filter((st) => st !== r.status)
                            .map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => void handleReview(r.id, st)}
                                className="btn btn-secondary btn-sm !min-h-[30px] !text-[11px] font-mono"
                              >
                                {st}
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
                {(['ALL', 'PENDING', 'ACCEPTED', 'REJECTED'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setProsConsFilter(s)}
                    className={`rounded-[7px] border px-2.5 py-1 text-[11.5px] font-mono font-semibold transition-colors ${
                      prosConsFilter === s
                        ? 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {s}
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
                      <span className="rounded border border-[var(--gold)] bg-[var(--gold-dim)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--gold-bright)]">
                        {s.status}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-muted)]">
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
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--cyan)] hover:underline text-start"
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
                            className="flex-1 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEnDraft((prev) => ({ ...prev, [s.id]: s.originalText }))
                            }
                            className="btn btn-secondary btn-sm !min-h-[30px] !px-2 !text-[11px] font-mono shrink-0"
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
                          className="w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={prosConsNotesDraft[s.id] ?? ''}
                          onChange={(e) =>
                            setProsConsNotesDraft((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          placeholder={isAr ? 'ملاحظة للمستخدم (اختياري)...' : 'Optional note for user...'}
                          className="w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                        />
                        {cardErrors[s.id] && (
                          <div className="rounded-[7px] border border-[var(--danger)] bg-[var(--danger-dim)] px-2.5 py-1.5 text-[11.5px] text-[var(--danger)]">
                            {cardErrors[s.id]}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={reviewingId === s.id}
                            onClick={() => void handleReviewSuggestion(s, 'ACCEPTED')}
                            className="btn btn-primary btn-sm !min-h-[30px] !text-[11px] font-mono"
                          >
                            {reviewingId === s.id
                              ? isAr
                                ? 'جاري الحفظ...'
                                : 'SAVING...'
                              : isAr
                                ? 'قبول ونشر'
                                : 'ACCEPT & PUBLISH'}
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === s.id}
                            onClick={() => void handleReviewSuggestion(s, 'REJECTED')}
                            className="btn btn-secondary btn-sm !min-h-[30px] !text-[11px] font-mono"
                          >
                            {isAr ? 'رفض' : 'REJECT'}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="text-[12px] text-[var(--text-secondary)] space-y-1">
                        {s.approvedTextEn && <div>EN: {s.approvedTextEn}</div>}
                        {s.approvedTextAr && <div dir="rtl">AR: {s.approvedTextAr}</div>}
                        {s.adminNotes && <div>Note: {s.adminNotes}</div>}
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
                  className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] ps-9 pe-3 py-2 text-[13px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                />
              </div>

              {loadingUsers ? (
                <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
                  {isAr ? 'جاري تحميل المستخدمين...' : 'Loading users...'}
                </div>
              ) : (
                users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                          {u.fullName}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                            u.role === 'Admin'
                              ? 'border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                              : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {u.role}
                        </span>
                        {!u.isActive && (
                          <span className="rounded border border-[var(--danger)] bg-[var(--danger-dim)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--danger)]">
                            DISABLED
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] font-mono text-[var(--text-muted)] truncate">
                        {u.email}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleRoleToggle(u)}
                        className="btn btn-secondary btn-sm !min-h-[32px] !text-[11.5px]"
                      >
                        {u.role === 'Admin'
                          ? isAr
                            ? 'تخفيض لـ User'
                            : 'Make User'
                          : isAr
                          ? 'ترقية لـ Admin'
                          : 'Make Admin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleStatusToggle(u)}
                        className="btn btn-secondary btn-sm !min-h-[32px] !text-[11.5px]"
                      >
                        {u.isActive
                          ? isAr
                            ? 'تعطيل'
                            : 'Disable'
                          : isAr
                          ? 'تفعيل'
                          : 'Enable'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
