import React, { useEffect, useRef, useState } from 'react'
import { X, Lock, Mail, MailCheck, User as UserIcon } from 'lucide-react'
import { loginUser, loginWithGoogle, registerUser, resendVerificationEmail } from '../services/usersApi'
import { GoogleSignInButton } from './GoogleSignInButton'
import { useUserSession } from '../context/UserSessionContext'
import { useModalBehavior } from '../hooks/useModalBehavior'
import { isSuspiciousBotTelemetry, useInteractionTelemetry } from '../hooks/useInteractionTelemetry'

interface AuthModalProps {
  lang: 'ar' | 'en'
}

export const AuthModal: React.FC<AuthModalProps> = ({ lang }) => {
  const { authModalOpen, setAuthModalOpen, handleAuthSuccess } = useUserSession()
  const { getSnapshot } = useInteractionTelemetry(authModalOpen)
  const isAr = lang === 'ar'
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [companyWebsite, setCompanyWebsite] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null)
  const [resendCooldown, setResendCooldown] = useState(0)
  const [resendNotice, setResendNotice] = useState<string | null>(null)
  const [showResendOnLoginError, setShowResendOnLoginError] = useState(false)
  const [googleReady, setGoogleReady] = useState(false)

  useModalBehavior({
    isOpen: authModalOpen,
    onClose: () => setAuthModalOpen(false),
    containerRef: dialogRef,
  })

  useEffect(() => {
    if (!authModalOpen) {
      setMode('login')
      setEmail('')
      setFullName('')
      setPassword('')
      setCompanyWebsite('')
      setError(null)
      setPendingVerificationEmail(null)
      setResendCooldown(0)
      setResendNotice(null)
      setShowResendOnLoginError(false)
      setGoogleReady(false)
    }
  }, [authModalOpen])

  useEffect(() => {
    if (resendCooldown <= 0) return
    const id = window.setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000)
    return () => window.clearTimeout(id)
  }, [resendCooldown])

  if (!authModalOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setResendNotice(null)
    setShowResendOnLoginError(false)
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
      if (mode === 'login') {
        const auth = await loginUser({ email: email.trim(), password, companyWebsite })
        await handleAuthSuccess(auth)
        setPassword('')
      } else {
        const reg = await registerUser({
          email: email.trim(),
          fullName: fullName.trim(),
          password,
          preferredLanguage: lang,
          companyWebsite,
        })
        setPassword('')
        setPendingVerificationEmail(reg.email)
        setResendCooldown(60)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : isAr ? 'حدث خطأ غير متوقع' : 'Authentication failed'
      setError(msg)
      if (msg.toLowerCase().includes('verify your email')) {
        setShowResendOnLoginError(true)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleResendVerification = async (targetEmail: string) => {
    if (!targetEmail || resendCooldown > 0) return
    setResendNotice(null)
    setError(null)
    try {
      await resendVerificationEmail({
        email: targetEmail.trim(),
        preferredLanguage: lang,
        companyWebsite,
      })
      setResendCooldown(60)
      setResendNotice(
        isAr
          ? 'تم إرسال رابط التفعيل إذا كان الحساب غير مفعل.'
          : 'If an unverified account exists, a new verification link has been sent.',
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر إعادة الإرسال'
          : 'Failed to resend verification email',
      )
    }
  }

  const hasGoogleClientId = Boolean((import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim())

  const handleGoogleCredential = async (idToken: string) => {
    setError(null)
    setSubmitting(true)
    try {
      const auth = await loginWithGoogle({
        idToken,
        preferredLanguage: lang,
        companyWebsite,
      })
      await handleAuthSuccess(auth)
      setPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : isAr ? 'فشل تسجيل الدخول عبر جوجل' : 'Google sign-in failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--z-nested-modal)] flex items-center justify-center bg-[var(--overlay-scrim)] p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'تسجيل الدخول أو إنشاء حساب' : 'Sign in or create account'}
      onClick={() => setAuthModalOpen(false)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-raised)] px-5 py-3.5 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
              {mode === 'login'
                ? isAr
                  ? 'تسجيل الدخول'
                  : 'Sign In'
                : isAr
                ? 'إنشاء حساب جديد'
                : 'Create Account'}
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              {isAr
                ? 'احفظ اللابتوبات وتابع تنبيهات انخفاض الأسعار'
                : 'Save laptops and get notified on price drops & restocks'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {pendingVerificationEmail ? (
            <div className="space-y-4 text-center py-2">
              <MailCheck className="w-11 h-11 mx-auto text-[var(--gold)]" />
              <div className="space-y-1.5">
                <h3 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
                  {isAr ? 'تحقق من بريدك الإلكتروني' : 'Check your email'}
                </h3>
                <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
                  {isAr
                    ? `أرسلنا رابط التفعيل إلى ${pendingVerificationEmail}. افتح الرابط خلال 30 دقيقة لتفعيل حسابك.`
                    : `We sent a verification link to ${pendingVerificationEmail}. Open the link within 30 minutes to activate your account.`}
                </p>
              </div>
              {resendNotice && (
                <div className="rounded-[8px] border border-[var(--success)] bg-[var(--success-dim)] px-3 py-2 text-[12.5px] text-[var(--success)]">
                  {resendNotice}
                </div>
              )}
              {error && (
                <div className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12.5px] text-[var(--danger)]">
                  {error}
                </div>
              )}
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={resendCooldown > 0}
                  onClick={() => handleResendVerification(pendingVerificationEmail)}
                  className="btn btn-primary w-full justify-center disabled:opacity-60"
                >
                  {resendCooldown > 0
                    ? isAr
                      ? `إعادة الإرسال خلال ${resendCooldown} ث`
                      : `Resend available in ${resendCooldown}s`
                    : isAr
                    ? 'إعادة إرسال رابط التفعيل'
                    : 'Resend verification email'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingVerificationEmail(null)
                    setMode('login')
                    setError(null)
                  }}
                  className="min-h-[40px] text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] py-1"
                >
                  {isAr ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Mode Switch */}
              <div className="grid grid-cols-2 gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-input)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login')
                    setError(null)
                    setShowResendOnLoginError(false)
                  }}
                  className={`min-h-[40px] rounded-[7px] py-2 text-[13px] font-semibold transition-colors ${
                    mode === 'login'
                      ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isAr ? 'دخول' : 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register')
                    setError(null)
                    setShowResendOnLoginError(false)
                  }}
                  className={`min-h-[40px] rounded-[7px] py-2 text-[13px] font-semibold transition-colors ${
                    mode === 'register'
                      ? 'bg-[var(--bg-raised)] text-[var(--gold-bright)] border border-[var(--gold)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isAr ? 'حساب جديد' : 'Register'}
                </button>
              </div>

              {error && (
                <div className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-dim)] px-3 py-2 text-[12.5px] text-[var(--danger)] space-y-1.5">
                  <div>{error}</div>
                  {showResendOnLoginError && email.trim() && (
                    <button
                      type="button"
                      disabled={resendCooldown > 0}
                      onClick={() => handleResendVerification(email.trim())}
                      className="min-h-[36px] text-[12px] font-semibold text-[var(--gold-bright)] hover:underline disabled:opacity-60"
                    >
                      {resendCooldown > 0
                        ? isAr
                          ? `إعادة الإرسال خلال ${resendCooldown} ث`
                          : `Resend available in ${resendCooldown}s`
                        : isAr
                        ? 'إعادة إرسال رابط التفعيل'
                        : 'Resend verification link'}
                    </button>
                  )}
                </div>
              )}

              {resendNotice && (
                <div className="rounded-[8px] border border-[var(--success)] bg-[var(--success-dim)] px-3 py-2 text-[12.5px] text-[var(--success)]">
                  {resendNotice}
                </div>
              )}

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
                  <label htmlFor="auth-company-website">Company Website</label>
                  <input
                    id="auth-company-website"
                    name="companyWebsite"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={companyWebsite}
                    onChange={(e) => setCompanyWebsite(e.target.value)}
                  />
                </div>
                {mode === 'register' && (
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                      {isAr ? 'الاسم الكامل' : 'Full Name'}
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={isAr ? 'أحمد محمد' : 'Ahmed Mohamed'}
                        className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] ps-9 pe-3 py-2.5 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] focus:border-[var(--gold)] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                    {isAr ? 'البريد الإلكتروني' : 'Email'}
                  </label>
                  <div className="relative" dir="ltr">
                    <Mail className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 left-3" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-9 pr-3 py-2.5 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] text-left focus:border-[var(--gold)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                    {isAr ? 'كلمة المرور' : 'Password'}
                  </label>
                  <div className="relative" dir="ltr">
                    <Lock className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 left-3" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-9 pr-3 py-2.5 text-[16px] sm:text-[13.5px] text-[var(--text-primary)] text-left focus:border-[var(--gold)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary w-full min-h-[44px] justify-center"
                >
                  {submitting
                    ? isAr
                      ? 'جاري المعالجة...'
                      : 'Please wait...'
                    : mode === 'login'
                    ? isAr
                      ? 'دخول'
                      : 'Sign In'
                    : isAr
                    ? 'إنشاء الحساب'
                    : 'Create Account'}
                </button>
              </form>

              {hasGoogleClientId && (
                <>
                  {googleReady && (
                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-[var(--border-subtle)]" />
                      <span className="mx-3 flex-shrink text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                        {isAr ? 'أو' : 'or'}
                      </span>
                      <div className="flex-grow border-t border-[var(--border-subtle)]" />
                    </div>
                  )}
                  <GoogleSignInButton
                    lang={lang}
                    disabled={submitting}
                    onCredential={handleGoogleCredential}
                    onReadyChange={setGoogleReady}
                  />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
