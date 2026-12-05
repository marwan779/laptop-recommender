import React, { useEffect, useRef } from 'react'

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleAccountsId {
  initialize: (options: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
  }) => void
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black'
      size?: 'large' | 'medium' | 'small'
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
      shape?: 'rectangular' | 'pill' | 'circle' | 'square'
      width?: number
      locale?: string
    },
  ) => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId
      }
    }
  }
}

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

interface GoogleSignInButtonProps {
  lang: 'ar' | 'en'
  disabled?: boolean
  onCredential: (idToken: string) => void
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  lang,
  disabled = false,
  onCredential,
}) => {
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const buttonContainerRef = useRef<HTMLDivElement | null>(null)
  const onCredentialRef = useRef(onCredential)
  onCredentialRef.current = onCredential

  useEffect(() => {
    if (!clientId || !buttonContainerRef.current) return

    let cancelled = false

    const renderGoogleButton = () => {
      if (cancelled || !buttonContainerRef.current || !window.google?.accounts?.id) return
      buttonContainerRef.current.innerHTML = ''
      const targetWidth = Math.min(Math.max(wrapperRef.current?.offsetWidth ?? 380, 240), 400)
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) {
            onCredentialRef.current(response.credential)
          }
        },
      })
      window.google.accounts.id.renderButton(buttonContainerRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'rectangular',
        text: 'continue_with',
        width: targetWidth,
        locale: lang,
      })
    }

    if (window.google?.accounts?.id) {
      renderGoogleButton()
      return () => {
        cancelled = true
      }
    }

    let script = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT_SRC}"]`)
    const handleLoad = () => renderGoogleButton()

    if (!script) {
      script = document.createElement('script')
      script.src = GSI_SCRIPT_SRC
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }

    script.addEventListener('load', handleLoad)
    return () => {
      cancelled = true
      script?.removeEventListener('load', handleLoad)
    }
  }, [clientId, lang])

  if (!clientId) return null

  const label = lang === 'ar' ? 'المتابعة باستخدام Google' : 'Continue with Google'

  return (
    <div
      ref={wrapperRef}
      className={`group relative w-full min-h-[42px] overflow-hidden rounded-[8px] ${
        disabled ? 'pointer-events-none opacity-60' : 'cursor-pointer'
      }`}
    >
      {/* Visual button matching The Verified Instrument dark theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none flex w-full min-h-[42px] items-center justify-center gap-2.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-raised)] px-4 text-[13.5px] font-semibold text-[var(--text-primary)] transition-colors group-hover:border-[var(--text-muted)] group-hover:bg-[var(--bg-overlay)]"
      >
        <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>{label}</span>
      </div>

      {/* Real Google Identity Services iframe overlaid transparently to handle clicks */}
      <div
        ref={buttonContainerRef}
        className="absolute inset-0 flex items-center justify-center opacity-[0.001]"
      />
    </div>
  )
}
