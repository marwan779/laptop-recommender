import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2, X, XCircle } from 'lucide-react'
import { verifyEmail } from '../services/usersApi'
import { useUserSession } from '../context/UserSessionContext'
import { useModalBehavior } from '../hooks/useModalBehavior'

interface VerifyEmailModalProps {
  token: string | null
  lang: 'ar' | 'en'
  onClose: () => void
}

export const VerifyEmailModal: React.FC<VerifyEmailModalProps> = ({ token, lang, onClose }) => {
  const { handleAuthSuccess, setAuthModalOpen } = useUserSession()
  const isAr = lang === 'ar'
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const verifiedTokenRef = useRef<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [serverError, setServerError] = useState<string | null>(null)

  useModalBehavior({
    isOpen: Boolean(token),
    onClose,
    containerRef: dialogRef,
  })

  useEffect(() => {
    if (!token || verifiedTokenRef.current === token) return
    verifiedTokenRef.current = token
    let cancelled = false

    verifyEmail({ token })
      .then(async (auth) => {
        if (cancelled) return
        await handleAuthSuccess(auth)
        setStatus('success')
      })
      .catch((err) => {
        if (cancelled) return
        setStatus('error')
        setServerError(err instanceof Error ? err.message : null)
      })

    return () => {
      cancelled = true
    }
  }, [token, handleAuthSuccess])

  if (!token) return null

  const errorMessage =
    serverError ||
    (isAr
      ? 'رابط التفعيل غير صالح أو منتهي الصلاحية.'
      : 'This verification link is invalid or has expired.')

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--overlay-scrim)] p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'تأكيد البريد الإلكتروني' : 'Email Verification'}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-2xl text-center space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {status === 'loading' && (
          <>
            <Loader2 className="w-10 h-10 mx-auto animate-spin text-[var(--gold)]" />
            <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
              {isAr ? 'جاري تفعيل بريدك الإلكتروني...' : 'Verifying your email...'}
            </h2>
          </>
        )}

        {status === 'success' && (
          <>
            <CheckCircle2 className="w-11 h-11 mx-auto text-[var(--success)]" />
            <h2 className="font-display text-[18px] font-bold text-[var(--text-primary)]">
              {isAr ? 'تم تفعيل حسابك بنجاح!' : 'Email verified!'}
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              {isAr
                ? 'تم تسجيل دخولك ويمكنك الآن حفظ اللابتوبات وتلقي تنبيهات الأسعار.'
                : 'You are now signed in and ready to save laptops and receive price alerts.'}
            </p>
            <button type="button" onClick={onClose} className="btn btn-primary w-full justify-center">
              {isAr ? 'متابعة' : 'Continue'}
            </button>
          </>
        )}

        {status === 'error' && (
          <>
            <XCircle className="w-11 h-11 mx-auto text-[var(--danger)]" />
            <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
              {isAr ? 'تعذر تفعيل البريد الإلكتروني' : 'Verification failed'}
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">{errorMessage}</p>
            <button
              type="button"
              onClick={() => {
                onClose()
                setAuthModalOpen(true)
              }}
              className="btn btn-primary w-full justify-center"
            >
              {isAr ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
