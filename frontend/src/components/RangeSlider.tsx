import React, { useCallback, useRef, useState } from 'react'

interface RangeSliderProps {
  id?: string
  min: number
  max: number
  step?: number
  value: number
  onChange: (value: number) => void
  ariaLabel: string
  ariaValueText?: string
  className?: string
  fill: string
}

interface TouchDragState {
  pointerId: number
  startX: number
  startY: number
  startValue: number
  travel: number
  isRtl: boolean
  status: 'pending' | 'active'
}

const DRAG_LOCK_THRESHOLD_PX = 6

/**
 * Shared range slider that prevents accidental track-tap/scroll value jumps on
 * coarse touch screens by requiring an intentional horizontal drag starting from
 * the thumb handle, while preserving click-anywhere and keyboard behavior on desktop.
 */
export const RangeSlider: React.FC<RangeSliderProps> = ({
  id,
  min,
  max,
  step = 1,
  value,
  onChange,
  ariaLabel,
  ariaValueText,
  className = 'tile-range',
  fill,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<TouchDragState | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const span = Math.max(1, max - min)
  const clampedValue = Math.min(max, Math.max(min, value))
  const ratio = (clampedValue - min) / span

  const finishDrag = useCallback((target?: HTMLElement, pointerId?: number) => {
    dragRef.current = null
    setIsDragging(false)
    if (target && pointerId !== undefined) {
      try {
        if (target.hasPointerCapture(pointerId)) {
          target.releasePointerCapture(pointerId)
        }
      } catch {
        // Ignore if capture was already released by the browser.
      }
    }
  }, [])

  const handleThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const wrap = wrapRef.current
    if (!wrap) return

    const rect = wrap.getBoundingClientRect()
    const travel = Math.max(1, rect.width - 20)
    const isRtl = getComputedStyle(wrap).direction === 'rtl'

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startValue: clampedValue,
      travel,
      isRtl,
      status: 'pending',
    }
  }

  const handleThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY

    if (drag.status === 'pending') {
      if (Math.abs(dy) >= DRAG_LOCK_THRESHOLD_PX && Math.abs(dy) >= Math.abs(dx)) {
        // Vertical scroll gesture: abort immediately so page scroll continues untouched.
        dragRef.current = null
        return
      }
      if (Math.abs(dx) < DRAG_LOCK_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) {
        return
      }
      drag.status = 'active'
      setIsDragging(true)
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore on browsers where pointer capture is unavailable mid-gesture.
      }
    }

    const effectiveDx = drag.isRtl ? -dx : dx
    const rawNext = drag.startValue + (effectiveDx / drag.travel) * span
    const clamped = Math.min(max, Math.max(min, rawNext))
    const stepped = min + Math.round((clamped - min) / step) * step
    const nextValue = Math.min(max, Math.max(min, Number(stepped.toFixed(6))))

    if (nextValue !== clampedValue) {
      onChange(nextValue)
    }
  }

  const handleThumbPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    finishDrag(e.currentTarget, e.pointerId)
  }

  return (
    <div
      ref={wrapRef}
      className="tile-range-wrap"
      data-dragging={isDragging ? 'true' : undefined}
    >
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={clampedValue}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={ariaLabel}
        aria-valuetext={ariaValueText}
        className={className}
        style={{ ['--fill' as string]: fill }}
      />
      <div
        aria-hidden="true"
        className="tile-range-touch-handle"
        style={{ insetInlineStart: `calc(${ratio} * (100% - 20px) - 12px)` }}
        onPointerDown={handleThumbPointerDown}
        onPointerMove={handleThumbPointerMove}
        onPointerUp={handleThumbPointerEnd}
        onPointerCancel={handleThumbPointerEnd}
      />
    </div>
  )
}

export default RangeSlider
