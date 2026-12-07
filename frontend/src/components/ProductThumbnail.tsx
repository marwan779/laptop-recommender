import React, { useState } from 'react'
import { Laptop } from 'lucide-react'

export interface ProductThumbnailProps {
  src?: string | null
  alt: string
  brand?: string
  className?: string
  fallbackClassName?: string
  compact?: boolean
  loading?: 'lazy' | 'eager'
}

/**
 * Renders a store product thumbnail with referrer-free loading and a crisp
 * hardware fallback instead of a broken-image icon or blank lightbox box.
 */
export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  brand,
  className = '',
  fallbackClassName = '',
  compact = false,
  loading = 'lazy',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const cleanSrc = typeof src === 'string' && src.trim().length > 0 ? src.trim() : null
  const isBroken = !cleanSrc || failedSrc === cleanSrc

  if (isBroken) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 w-full h-full text-[#475467] select-none ${fallbackClassName}`}
        role="img"
        aria-label={alt}
      >
        <Laptop
          className={compact ? 'w-4 h-4 opacity-70' : 'w-9 h-9 opacity-60'}
          strokeWidth={1.6}
          aria-hidden="true"
        />
        {!compact && brand && (
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider opacity-70 truncate max-w-[90%]">
            {brand}
          </span>
        )}
      </div>
    )
  }

  return (
    <img
      key={cleanSrc}
      src={cleanSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(cleanSrc)}
      className={className}
    />
  )
}
