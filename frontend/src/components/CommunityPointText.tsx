import React from 'react'

const COMMUNITY_SUFFIX = '[Community]'

interface CommunityPointTextProps {
  text: string
  lang?: 'ar' | 'en'
}

export const CommunityPointText: React.FC<CommunityPointTextProps> = ({ text, lang }) => {
  const isCommunity = text.endsWith(COMMUNITY_SUFFIX)
  const cleanText = isCommunity ? text.slice(0, -COMMUNITY_SUFFIX.length).trimEnd() : text
  const isAr = lang ? lang === 'ar' : document.documentElement.getAttribute('lang') === 'ar'

  return (
    <span dir="auto">
      {cleanText}
      {isCommunity && (
        <span className="ms-1.5 inline-flex items-center rounded border border-[var(--border-strong)] bg-[var(--bg-overlay)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
          {isAr ? 'مستخدمون' : 'Community'}
        </span>
      )}
    </span>
  )
}
