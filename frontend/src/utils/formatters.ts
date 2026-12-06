export type AppLang = 'ar' | 'en'

/** Locale tags using Western Arabic numerals (0–9) in both languages per Design System rules. */
export function getNumericLocale(lang: AppLang): string {
  return lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US'
}

export function formatNumber(
  value: number,
  lang: AppLang,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(getNumericLocale(lang), options).format(value)
}

export function formatEgp(amount: number, lang: AppLang): string {
  return formatNumber(Math.round(amount), lang)
}

export function formatDateTime(
  iso: string | Date,
  lang: AppLang,
  options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  },
): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(d.getTime())) return typeof iso === 'string' ? iso : ''
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', options).format(d)
}

export function formatShortDate(iso: string | Date, lang: AppLang): string {
  return formatDateTime(iso, lang, { day: 'numeric', month: 'short' })
}
