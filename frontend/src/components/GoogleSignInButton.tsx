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
  const lastWidthRef = useRef<number>(0)

  useEffect(() => {
    if (!clientId || !buttonContainerRef.current) return

    let cancelled = false

    const renderGoogleButton = () => {
      if (cancelled || !buttonContainerRef.current || !window.google?.accounts?.id) return
      const targetWidth = Math.min(Math.max(Math.round(wrapperRef.current?.offsetWidth ?? 360), 240), 400)
      if (lastWidthRef.current === targetWidth && buttonContainerRef.current.childElementCount > 0) {
        return
      }
      lastWidthRef.current = targetWidth
      buttonContainerRef.current.innerHTML = ''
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

    lastWidthRef.current = 0
    if (window.google?.accounts?.id) {
      renderGoogleButton()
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

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && wrapperRef.current
        ? new ResizeObserver(() => renderGoogleButton())
        : null
    if (resizeObserver && wrapperRef.current) {
      resizeObserver.observe(wrapperRef.current)
    }

    return () => {
      cancelled = true
      script?.removeEventListener('load', handleLoad)
      resizeObserver?.disconnect()
    }
  }, [clientId, lang])

  if (!clientId) return null

  return (
    <div
      ref={wrapperRef}
      style={{ colorScheme: 'light' }}
      className={`flex w-full justify-center overflow-hidden rounded-[8px] ${
        disabled ? 'pointer-events-none opacity-60' : ''
      }`}
    >
      <div ref={buttonContainerRef} className="flex min-h-[40px] justify-center" />
    </div>
  )
}
