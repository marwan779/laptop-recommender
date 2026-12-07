import React, { useState } from 'react'
import {
  ExternalLink,
  CheckCircle,
  AlertTriangle,
  Store,
  ChevronDown,
  ChevronUp,
  Search,
  Scale,
  Check,
  Plus,
} from 'lucide-react'
import type { RankedLaptop } from '../types/api'
import {
  buildCardStoreOffers,
  computeStoreSavings,
  extractQuickSpecs,
  formatCardTitle,
  formatShortLaptopName,
} from '../utils/laptopSummary'
import { isPlaceholderPrice, isValidDisplayPrice } from '../utils/availability'
import { formatEgp, formatNumber } from '../utils/formatters'
import { safeExternalUrl } from '../utils/url'
import { useUserSession } from '../context/UserSessionContext'
import { ProductThumbnail } from './ProductThumbnail'
import { CommunityPointText } from './CommunityPointText'
import { ShareButton } from './ShareButton'
import { WishlistButton } from './WishlistButton'

interface LaptopCardProps {
  laptop: RankedLaptop
  lang: 'ar' | 'en'
  onSelect: (laptop: RankedLaptop) => void
  isCompared?: boolean
  compareDisabled?: boolean
  onToggleCompare?: (laptop: RankedLaptop) => void
}

const egp = (value: number) => value.toLocaleString('en-US')

export const LaptopCard: React.FC<LaptopCardProps> = ({
  laptop,
  lang,
  onSelect,
  isCompared = false,
  compareDisabled = false,
  onToggleCompare,
}) => {
  const isAr = lang === 'ar'
  const { openProsConsModal } = useUserSession()
  const [showStores, setShowStores] = useState(false)

  const pros = isAr ? laptop.pros_ar : laptop.pros_en
  const cons = isAr ? laptop.cons_ar : laptop.cons_en
  const whyList = isAr ? laptop.why_recommended_ar : laptop.why_recommended_en
  const quickSpecs = extractQuickSpecs(laptop.title)
  const hasValidPrice = isValidDisplayPrice(laptop.effective_price_egp)
  const isComingSoon = isPlaceholderPrice(laptop.effective_price_egp)
  const savings = computeStoreSavings(laptop)
  const showSavings = hasValidPrice && savings.storeCount >= 2 && savings.savingsEgp >= 200
  const { offers: orderedOffers, hasCheaperOutOfStock } = buildCardStoreOffers(laptop)
  const availableOffers = orderedOffers.filter((o) => o.isAvailable)
  const unavailableOffers = orderedOffers.filter((o) => !o.isAvailable)

  return (
    <article className="result-card">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="rank-chip">
              {laptop.rank === 1
                ? isAr
                  ? '#1 الأفضل لك'
                  : '#1 Best for you'
                : `#${laptop.rank}`}
            </span>
            <span className="brand-chip">{laptop.brand}</span>
            {!hasValidPrice && (
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[12px] font-semibold ${
                  isComingSoon
                    ? 'border-[var(--warning)] bg-[var(--warning-dim)] text-[var(--warning)]'
                    : 'border-[var(--danger)] bg-[var(--danger-dim)] text-[var(--danger)]'
                }`}
              >
                {isComingSoon ? (isAr ? 'قريباً' : 'Coming soon') : isAr ? 'غير متوفر' : 'Out of stock'}
              </span>
            )}
          </div>
          <h3 dir="auto" className="model">
            {formatCardTitle(laptop.brand, laptop.laptop_family, laptop.laptop_model)}
          </h3>
        </div>

        <span className="topsis-badge shrink-0">
          <span className="pct num">{laptop.topsis_match_score.toFixed(0)}%</span>
          <span className="lbl">{isAr ? 'تطابق' : 'Fit'}</span>
        </span>
      </div>

      {/* Hero row */}
      <div className="rc-media">
        <div className="studio-well">
          <ProductThumbnail
            src={laptop.thumbnail_url}
            alt={laptop.title}
            brand={laptop.brand}
            className="w-full h-full object-contain"
          />
        </div>

        <div className="min-w-0 space-y-2.5">
          {quickSpecs.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {quickSpecs.map((chip) => (
                <span
                  key={chip}
                  dir="ltr"
                  title={chip}
                  className="inline-flex items-center max-w-full truncate rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-[11.5px] font-mono tabular-nums text-[var(--text-secondary)]"
                >
                  {chip}
                </span>
              ))}
            </div>
          ) : (
            <p dir="auto" className="text-[13px] leading-[1.6] text-[var(--text-secondary)] line-clamp-2">
              {laptop.title}
            </p>
          )}
        </div>
      </div>

      {whyList && whyList.length > 0 && (
        <ul className="spec-bullets">
          {whyList.slice(0, 2).map((item, idx) => (
            <li key={idx}>
              <span dir="auto" className="line-clamp-2">
                {item}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Price & savings */}
      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-3 space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <div>
            <div className="micro">
              {hasValidPrice
                ? hasCheaperOutOfStock
                  ? isAr
                    ? 'أقل سعر متوفر حالياً'
                    : 'Lowest price in stock'
                  : isAr
                  ? 'أقل سعر حالي'
                  : 'Current lowest price'
                : isAr
                ? 'حالة التوفر'
                : 'Availability'}
            </div>
            {hasValidPrice ? (
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-[24px] font-bold tabular-nums text-[var(--gold-bright)]">
                  {formatEgp(laptop.effective_price_egp, lang)}
                </span>
                <span className="text-[12px] text-[var(--text-muted)]">{isAr ? 'ج.م' : 'EGP'}</span>
              </div>
            ) : (
              <div className={`font-display text-[18px] font-bold ${isComingSoon ? 'text-[var(--warning)]' : 'text-[var(--danger)]'}`}>
                {isComingSoon
                  ? isAr
                    ? 'قريباً / السعر غير محدد'
                    : 'Coming soon'
                  : isAr
                  ? 'غير متوفر حالياً'
                  : 'Out of stock'}
              </div>
            )}
            <div className="text-[12px] text-[var(--text-secondary)]">
              {hasValidPrice
                ? hasCheaperOutOfStock
                  ? isAr
                    ? 'أقل سعر متوفر في:'
                    : 'Lowest in stock at:'
                  : isAr
                  ? 'أقل سعر في:'
                  : 'Lowest at:'
                : isAr
                ? 'المتجر:'
                : 'Store:'}{' '}
              <strong className="text-[var(--text-primary)]">{laptop.cheapest_store}</strong>
            </div>
          </div>

          {showSavings && (
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)] bg-[var(--success-dim)] px-2.5 py-1 text-[12px] font-semibold text-[var(--success)]">
                {isAr ? `وفّر ${egp(savings.savingsEgp)} ج.م` : `Save ${egp(savings.savingsEgp)} EGP`}
              </span>
              <p className="text-[12px] text-[var(--text-muted)] tabular-nums">
                {isAr
                  ? `متوفر في ${savings.storeCount} متاجر (حتى ${egp(savings.maxPrice)} ج.م)`
                  : `Available at ${savings.storeCount} stores (up to ${egp(savings.maxPrice)} EGP)`}
              </p>
            </div>
          )}
        </div>

        {orderedOffers.length > 1 && (
          <div>
            <button
              type="button"
              onClick={() => setShowStores(!showStores)}
              className="collapse-toggle"
              aria-expanded={showStores}
            >
              <span className="ct-left">
                <Store className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>
                  {showStores
                    ? isAr
                      ? 'إخفاء أسعار المتاجر'
                      : 'Hide store prices'
                    : isAr
                    ? `كل أسعار المتاجر (${orderedOffers.length})`
                    : `All store prices (${orderedOffers.length})`}
                </span>
              </span>
              <span className="ct-state">
                {showStores ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>

            {showStores && (
              <div className="mt-1.5 space-y-2">
                {availableOffers.length > 0 && (
                  <ul className="space-y-1.5">
                    {availableOffers.map((off) => (
                      <li
                        key={off.storeKey}
                        className="flex items-center justify-between gap-2 text-[12px] py-0.5"
                      >
                        <span className="flex items-center gap-1.5 min-w-0 text-[var(--text-primary)] font-medium">
                          <span className="truncate">{off.storeName}</span>
                          {off.isCheapest && (
                            <span className="best-chip">
                              {hasCheaperOutOfStock
                                ? isAr
                                  ? 'الأرخص المتوفر'
                                  : 'Best available'
                                : isAr
                                ? 'الأرخص'
                                : 'Cheapest'}
                            </span>
                          )}
                        </span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)] font-semibold shrink-0">
                          {formatEgp(off.priceEgp, lang)} {isAr ? 'ج.م' : 'EGP'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {unavailableOffers.length > 0 && (
                  <div className="pt-1.5 border-t border-[var(--border-subtle)] space-y-1">
                    <div className="text-[11px] font-medium text-[var(--text-muted)]">
                      {isAr ? 'غير متوفر حالياً في:' : 'Currently out of stock at:'}
                    </div>
                    <ul className="space-y-1">
                      {unavailableOffers.map((off) => (
                        <li
                          key={off.storeKey}
                          className="flex items-center justify-between gap-2 text-[12px] py-0.5 opacity-70"
                        >
                          <span className="flex items-center gap-1.5 min-w-0 text-[var(--text-secondary)]">
                            <span className="truncate">{off.storeName}</span>
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10.5px] font-semibold shrink-0 ${
                                off.isComingSoon
                                  ? 'border-[var(--warning)] bg-[var(--warning-dim)] text-[var(--warning)]'
                                  : 'border-[var(--danger)] bg-[var(--danger-dim)] text-[var(--danger)]'
                              }`}
                            >
                              {off.isComingSoon
                                ? isAr
                                  ? 'قريباً'
                                  : 'Coming soon'
                                : isAr
                                ? 'غير متوفر'
                                : 'Out of stock'}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-[var(--text-muted)] line-through shrink-0">
                            {isValidDisplayPrice(off.priceEgp)
                              ? `${formatEgp(off.priceEgp, lang)} ${isAr ? 'ج.م' : 'EGP'}`
                              : isAr
                              ? 'غير محدد'
                              : 'N/A'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Honest tradeoffs */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11.5px] text-[var(--text-secondary)]">
            {isAr
              ? 'هل تمتلك هذا الجهاز؟ شارك ميزة أو عيباً من تجربتك لمساعدة المشترين.'
              : 'Own this laptop? Help buyers by sharing a real-world pro or con.'}
          </p>
          <button
            type="button"
            onClick={() =>
              openProsConsModal(
                {
                  canonicalId: laptop.canonical_id,
                  laptopTitle: formatShortLaptopName(
                    laptop.title,
                    laptop.brand,
                    (laptop as any).laptop_family,
                    (laptop as any).laptop_model,
                  ),
                },
                'submit',
              )
            }
              className="btn btn-secondary btn-sm min-h-[40px] px-3 text-[12px] inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--gold)]" strokeWidth={2.2} />
            <span>{isAr ? 'أضف ميزة أو عيب' : 'Add Pros / Cons'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="pc pros">
          <h4>
            <CheckCircle className="w-3.5 h-3.5" strokeWidth={2} />
            <span>{isAr ? 'نقاط القوة' : 'Strengths'}</span>
          </h4>
          <ul>
            {(pros || []).map((pro, i) => (
              <li key={i}>
                <span className="mk">✓</span>
                <CommunityPointText text={pro} lang={lang} />
              </li>
            ))}
            {(pros || []).length === 0 && (
              <li>
                <span className="mk">·</span>
                <span className="text-[var(--text-muted)]">
                  {isAr ? 'لا توجد نقاط قوة مسجلة بعد' : 'No recorded strengths yet'}
                </span>
              </li>
            )}
          </ul>
        </div>

        <div className="pc cons">
          <h4>
            <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2} />
            <span>{isAr ? 'خد بالك — التنازلات' : 'Watch out — tradeoffs'}</span>
          </h4>
          <ul>
            {(cons || []).map((con, i) => (
              <li key={i}>
                <span className="mk">!</span>
                <CommunityPointText text={con} lang={lang} />
              </li>
            ))}
            {(cons || []).length === 0 && (
              <li>
                <span className="mk">·</span>
                <span className="text-[var(--text-muted)]">
                  {isAr
                    ? 'لا توجد عيوب شائعة مسجلة في المراجعات'
                    : 'No common flaws recorded in reviews'}
                </span>
              </li>
            )}
          </ul>
        </div>
        </div>
      </div>

      <p className="text-[12px] text-[var(--text-muted)]">
        {laptop.reviews_evidence_count > 0
          ? isAr
            ? `مبني على ${formatNumber(laptop.reviews_evidence_count, lang)} مراجعة حقيقية`
            : `Based on ${formatNumber(laptop.reviews_evidence_count, lang)} real reviews`
          : isAr
          ? 'بيانات مواصفات المتاجر فقط — بدون مراجعات مجتمع بعد'
          : 'Store spec data only — no community reviews yet'}
      </p>

      {/* Actions */}
      <div className="rc-foot">
        {safeExternalUrl(laptop.cheapest_offer_url) && (
          <a
            href={safeExternalUrl(laptop.cheapest_offer_url)!}
            target="_blank"
            rel="noopener noreferrer"
            className={`btn btn-sm flex-1 min-h-[42px] ${hasValidPrice ? 'btn-primary' : 'btn-secondary'}`}
          >
            <span>
              {hasValidPrice
                ? isAr
                  ? `اعرض السعر في ${laptop.cheapest_store}`
                  : `View price at ${laptop.cheapest_store}`
                : isAr
                ? `تحقق في ${laptop.cheapest_store}`
                : `Check at ${laptop.cheapest_store}`}
            </span>
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={2} />
          </a>
        )}

        <div className="foot-btns flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSelect(laptop)}
            className="btn btn-secondary btn-sm min-h-[42px]"
          >
            <Search className="w-3.5 h-3.5" strokeWidth={2} />
            <span>{isAr ? 'المواصفات والمراجعة الكاملة' : 'Full specs & reviews'}</span>
          </button>

          {onToggleCompare && (
            <button
              type="button"
              onClick={() => onToggleCompare(laptop)}
              disabled={!isCompared && compareDisabled}
              aria-pressed={isCompared}
              className={`btn btn-sm min-h-[42px] ${
                isCompared
                  ? 'border border-[var(--gold)] bg-[var(--gold-dim)] text-[var(--gold-bright)]'
                  : 'btn-secondary'
              }`}
              title={
                !isCompared && compareDisabled
                  ? isAr
                    ? 'الحد الأقصى 3 أجهزة للمقارنة'
                    : 'Compare up to 3 laptops'
                  : undefined
              }
            >
              {isCompared ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : <Scale className="w-3.5 h-3.5" strokeWidth={2} />}
              <span>{isAr ? 'قارن' : 'Compare'}</span>
            </button>
          )}

          <ShareButton
            canonicalId={laptop.canonical_id}
            title={formatCardTitle(laptop.brand, laptop.laptop_family, laptop.laptop_model)}
            priceEgp={laptop.effective_price_egp}
            cheapestStore={laptop.cheapest_store}
            lang={lang}
          />

          <WishlistButton
            canonicalId={laptop.canonical_id}
            titleSnapshot={formatCardTitle(laptop.brand, laptop.laptop_family, laptop.laptop_model)}
            addedPriceEgp={laptop.effective_price_egp}
            thumbnailUrlSnapshot={laptop.thumbnail_url}
            lang={lang}
            className="min-h-[42px]"
          />
        </div>
      </div>
    </article>
  )
}
