import React, { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, X, XCircle } from 'lucide-react'
import { verifyEmail } from '../services/usersApi'
import { useUserSession } from '../context/UserSessionContext'

interface VerifyEmailModalProps {
  token: string | null
  lang: 'ar' | 'en'
  onClose: () => void
}

export const VerifyEmailModal: React.FC<VerifyEmailModalProps> = ({ token, lang, onClose }) => {
  const { handleAuthSuccess, setAuthModalOpen } = useUserSession()
  const isAr = lang === 'ar'
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setStatus('loading')
    setErrorMessage('')

    verifyEmail({ token })
      .then(async (auth) => {
        if (cancelled) return
        await handleAuthSuccess(auth)
        setStatus('success')
      })
      .catch((err) => {
        if (cancelled) return
        setStatus('error')
        setErrorMessage(
          err instanceof Error
            ? err.message
            : isAr
            ? 'رابط التفعيل غير صالح أو منتهي الصلاحية.'
            : 'This verification link is invalid or has expired.',
        )
      })

    return () => {
      cancelled = true
    }
  }, [token, handleAuthSuccess, isAr])

  if (!token) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'تأكيد البريد الإلكتروني' : 'Email Verification'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl text-center space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {status === 'loading' && (
          <>
            <Loader2 className="w-10 h-10 mx-auto animate-spin text-[var(--cyan)]" />
            <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
              {isAr ? 'جاري تفعيل بريدك الإلكتروني...' : 'Verifying your email...'}
            </h2>
          </>
        )}

        {status === 'success' && (
          <>
            <CheckCircle2 className="w-11 h-11 mx-auto text-[var(--emerald)]" />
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
