import { useEffect, useId, useRef, type RefObject } from 'react'

/** Module-level stack of open dialog/drawer IDs so Escape always closes only the top-most surface. */
const openModalStack: string[] = []
let bodyLockCount = 0
let savedBodyOverflow = ''
let savedBodyPaddingInlineEnd = ''

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ')

  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.hasAttribute('aria-hidden') && el.offsetParent !== null,
  )
}

function lockBodyScroll(): void {
  if (bodyLockCount === 0) {
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
    savedBodyOverflow = document.body.style.overflow
    savedBodyPaddingInlineEnd = document.body.style.paddingInlineEnd
    document.body.style.overflow = 'hidden'
    if (scrollbarWidth > 0) {
      document.body.style.paddingInlineEnd = `${scrollbarWidth}px`
    }
  }
  bodyLockCount += 1
}

function unlockBodyScroll(): void {
  bodyLockCount = Math.max(0, bodyLockCount - 1)
  if (bodyLockCount === 0) {
    document.body.style.overflow = savedBodyOverflow
    document.body.style.paddingInlineEnd = savedBodyPaddingInlineEnd
  }
}

export interface UseModalBehaviorOptions {
  isOpen?: boolean
  onClose: () => void
  containerRef: RefObject<HTMLElement | null>
  /** Move keyboard focus inside the modal on open (default true). */
  autoFocusContainer?: boolean
  /** Disable closing on Escape when an async action must finish (default true). */
  closeOnEscape?: boolean
}

/**
 * Coordinates body scroll-locking, top-most Escape closing, Tab focus trapping,
 * and focus restoration across stacked modals and drawers.
 */
export function useModalBehavior({
  isOpen = true,
  onClose,
  containerRef,
  autoFocusContainer = true,
  closeOnEscape = true,
}: UseModalBehaviorOptions): void {
  const modalId = useId()
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!isOpen) return

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    openModalStack.push(modalId)
    lockBodyScroll()

    const focusRaf = window.requestAnimationFrame(() => {
      const container = containerRef.current
      if (!container || !autoFocusContainer) return
      if (container.contains(document.activeElement)) return
      const focusable = getFocusableElements(container)
      if (focusable.length > 0) {
        focusable[0].focus({ preventScroll: true })
      } else {
        if (!container.hasAttribute('tabindex')) {
          container.setAttribute('tabindex', '-1')
        }
        container.focus({ preventScroll: true })
      }
    })

    const handleKeyDown = (event: KeyboardEvent) => {
      const topId = openModalStack[openModalStack.length - 1]
      if (topId !== modalId) return

      if (event.key === 'Escape' && closeOnEscape) {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        return
      }

      if (event.key === 'Tab') {
        const container = containerRef.current
        if (!container) return
        const focusable = getFocusableElements(container)
        if (focusable.length === 0) {
          event.preventDefault()
          return
        }
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        const active = document.activeElement

        if (event.shiftKey) {
          if (active === first || !container.contains(active)) {
            event.preventDefault()
            last.focus()
          }
        } else if (active === last || !container.contains(active)) {
          event.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)

    return () => {
      window.cancelAnimationFrame(focusRaf)
      window.removeEventListener('keydown', handleKeyDown, true)
      const idx = openModalStack.lastIndexOf(modalId)
      if (idx !== -1) openModalStack.splice(idx, 1)
      unlockBodyScroll()
      if (previousFocus && previousFocus.isConnected) {
        window.requestAnimationFrame(() => {
          previousFocus.focus({ preventScroll: true })
        })
      }
    }
  }, [isOpen, modalId, containerRef, autoFocusContainer, closeOnEscape])
}
