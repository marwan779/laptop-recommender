import React from 'react'

const COMMUNITY_SUFFIX = '[Community]'

interface CommunityPointTextProps {
  text: string
}

export const CommunityPointText: React.FC<CommunityPointTextProps> = ({ text }) => {
  const isCommunity = text.endsWith(COMMUNITY_SUFFIX)
  const cleanText = isCommunity ? text.slice(0, -COMMUNITY_SUFFIX.length).trimEnd() : text

  return (
    <span dir="auto">
      {cleanText}
      {isCommunity && (
        <span className="ms-1.5 inline-flex items-center rounded border border-[var(--border-strong)] bg-[var(--bg-overlay)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--text-secondary)]">
          [Community]
        </span>
      )}
    </span>
  )
}
