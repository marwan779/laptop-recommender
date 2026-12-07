import React, { useEffect, useRef, useState } from 'react'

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
  onReadyChange?: (ready: boolean) => void
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  lang,
  disabled = false,
  onCredential,
  onReadyChange,
}) => {
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const buttonContainerRef = useRef<HTMLDivElement | null>(null)
  const onCredentialRef = useRef(onCredential)
  const onReadyRef = useRef(onReadyChange)
  const lastKeyRef = useRef<string>('')
  const [rendered, setRendered] = useState(false)
  const [isDark, setIsDark] = useState(
    () => document.documentElement.getAttribute('data-theme') === 'dark',
  )

  useEffect(() => {
    onCredentialRef.current = onCredential
  }, [onCredential])

  useEffect(() => {
    onReadyRef.current = onReadyChange
  }, [onReadyChange])

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.getAttribute('data-theme') === 'dark')
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!clientId || !buttonContainerRef.current) {
      onReadyRef.current?.(false)
      return
    }

    let cancelled = false
    let resizeTimer: number | null = null

    const renderGoogleButton = () => {
      if (cancelled || !buttonContainerRef.current || !window.google?.accounts?.id) return
      const measured = Math.round(wrapperRef.current?.offsetWidth ?? 0)
      if (measured <= 0) return

      const targetWidth = Math.min(Math.max(measured, 220), 400)
      const gsiTheme = isDark ? 'filled_black' : 'outline'
      const renderKey = `${targetWidth}:${gsiTheme}:${lang}`
      if (lastKeyRef.current === renderKey && buttonContainerRef.current.childElementCount > 0) {
        setRendered(true)
        onReadyRef.current?.(true)
        return
      }
      lastKeyRef.current = renderKey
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
        theme: gsiTheme,
        size: 'large',
        shape: 'rectangular',
        text: 'continue_with',
        width: targetWidth,
        locale: lang,
      })
      const hasChild = buttonContainerRef.current.childElementCount > 0
      setRendered(hasChild)
      onReadyRef.current?.(hasChild)
    }

    lastKeyRef.current = ''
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
        ? new ResizeObserver(() => {
            if (resizeTimer != null) window.clearTimeout(resizeTimer)
            resizeTimer = window.setTimeout(() => renderGoogleButton(), 200)
          })
        : null
    if (resizeObserver && wrapperRef.current) {
      resizeObserver.observe(wrapperRef.current)
    }

    return () => {
      cancelled = true
      if (resizeTimer != null) window.clearTimeout(resizeTimer)
      script?.removeEventListener('load', handleLoad)
      resizeObserver?.disconnect()
    }
  }, [clientId, lang, isDark])

  if (!clientId) return null

  return (
    <div
      ref={wrapperRef}
      style={{ colorScheme: isDark ? 'dark' : 'light' }}
      className={`flex w-full justify-center overflow-hidden rounded-[8px] ${
        rendered ? 'min-h-[40px]' : 'h-0'
      } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
    >
      <div ref={buttonContainerRef} className="flex justify-center" />
    </div>
  )
}
