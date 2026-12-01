import { useCallback, useEffect, useRef } from 'react'

export interface InteractionTelemetrySnapshot {
  pointerEvents: number
  keyboardEvents: number
  elapsedMs: number
  webdriver: boolean
}

const pageTelemetry = {
  pointerEvents: 0,
  keyboardEvents: 0,
  startedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
  initialized: false,
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

export function ensurePageTelemetryListener(): void {
  if (pageTelemetry.initialized || typeof window === 'undefined') return
  pageTelemetry.initialized = true

  const onPointer = () => {
    if (pageTelemetry.pointerEvents < 1000) pageTelemetry.pointerEvents += 1
  }
  const onKey = () => {
    if (pageTelemetry.keyboardEvents < 1000) pageTelemetry.keyboardEvents += 1
  }

  window.addEventListener('pointermove', onPointer, { passive: true })
  window.addEventListener('pointerdown', onPointer, { passive: true })
  window.addEventListener('touchstart', onPointer, { passive: true })
  window.addEventListener('keydown', onKey, { passive: true })
}

export function getPageTelemetrySnapshot(): InteractionTelemetrySnapshot {
  ensurePageTelemetryListener()
  return {
    pointerEvents: pageTelemetry.pointerEvents,
    keyboardEvents: pageTelemetry.keyboardEvents,
    elapsedMs: Math.max(0, Math.round(nowMs() - pageTelemetry.startedAt)),
    webdriver: typeof navigator !== 'undefined' && Boolean(navigator.webdriver),
  }
}

export function formatTelemetryHeader(snap: InteractionTelemetrySnapshot): string {
  return `p=${snap.pointerEvents};k=${snap.keyboardEvents};t=${snap.elapsedMs};w=${snap.webdriver ? 1 : 0}`
}

export function isSuspiciousBotTelemetry(snap: InteractionTelemetrySnapshot): boolean {
  if (snap.webdriver) return true
  // Accessible: allow keyboard-only, touch-only, or pointer users; flag only instant zero-input submits
  return snap.elapsedMs < 350 && snap.pointerEvents === 0 && snap.keyboardEvents === 0
}

/**
 * Passively tracks pointer, touch, keyboard, and timing signals while `active` is true.
 * Accessible for keyboard-only and touch-only users; pairs with Cloudflare Turnstile.
 */
export function useInteractionTelemetry(active = true) {
  const pointerRef = useRef(0)
  const keyboardRef = useRef(0)
  const openedAtRef = useRef(nowMs())

  useEffect(() => {
    ensurePageTelemetryListener()
    if (!active) return

    pointerRef.current = 0
    keyboardRef.current = 0
    openedAtRef.current = nowMs()

    const onPointer = () => {
      if (pointerRef.current < 1000) pointerRef.current += 1
    }
    const onKey = () => {
      if (keyboardRef.current < 1000) keyboardRef.current += 1
    }

    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })
    window.addEventListener('touchstart', onPointer, { passive: true })
    window.addEventListener('keydown', onKey, { passive: true })

    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('touchstart', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [active])

  const getSnapshot = useCallback((): InteractionTelemetrySnapshot => {
    return {
      pointerEvents: pointerRef.current,
      keyboardEvents: keyboardRef.current,
      elapsedMs: Math.max(0, Math.round(nowMs() - openedAtRef.current)),
      webdriver: typeof navigator !== 'undefined' && Boolean(navigator.webdriver),
    }
  }, [])

  return { getSnapshot }
}
