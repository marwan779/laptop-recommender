import { describe, expect, it } from 'vitest'
import {
  getAvailabilityState,
  isOfferAvailable,
  isPlaceholderPrice,
  isValidDisplayPrice,
} from '../utils/availability'
import { formatDateTime, formatEgp, formatNumber, formatShortDate, getNumericLocale } from '../utils/formatters'
import { safeExternalUrl } from '../utils/url'
import {
  getDisplayTierInfo,
  getPortabilityTierInfo,
  getSiliconTierInfo,
  getUpgradeabilityTierInfo,
} from '../utils/hardwareTiers'
import {
  buildCardStoreOffers,
  computeStoreSavings,
  extractQuickSpecs,
  formatCardTitle,
  formatShortLaptopName,
  getSortComparator,
  sortOffersInStockFirst,
} from '../utils/laptopSummary'
import { EMPTY_METRIC_FILTERS, getScoreTier, toMetricQuery } from '../config/metricFilters'
import { getPersonaFilterDefaults, PERSONA_CATEGORIES } from '../config/personas'
import type { RankedLaptop } from '../types/api'

describe('availability utils', () => {
  it('validates display and placeholder prices and availability states', () => {
    expect(isValidDisplayPrice(5000)).toBe(true)
    expect(isValidDisplayPrice(4999)).toBe(false)
    expect(isValidDisplayPrice(null)).toBe(false)
    expect(isPlaceholderPrice(1)).toBe(true)
    expect(isPlaceholderPrice(0)).toBe(false)
    expect(isPlaceholderPrice(5000)).toBe(false)

    expect(isOfferAvailable({ in_stock: true, price_egp: 25000 })).toBe(true)
    expect(isOfferAvailable({ in_stock: false, price_egp: 25000 })).toBe(false)
    expect(isOfferAvailable({ in_stock: true, price_egp: 100 })).toBe(false)

    expect(getAvailabilityState(true, 100)).toBe('coming_soon')
    expect(getAvailabilityState(false, 25000)).toBe('out_of_stock')
    expect(getAvailabilityState(true, 25000)).toBe('in_stock')
  })
})

describe('formatters & url utils', () => {
  it('formats numbers, currency, and dates with Western digits', () => {
    expect(getNumericLocale('ar')).toBe('ar-EG-u-nu-latn')
    expect(getNumericLocale('en')).toBe('en-US')
    expect(formatNumber(1234, 'en')).toContain('1,234')
    expect(formatEgp(45999.6, 'en')).toBe('46,000')
    expect(formatDateTime('invalid-date', 'en')).toBe('invalid-date')
    expect(formatShortDate('2026-12-07T10:00:00Z', 'en')).toMatch(/Dec|7/)
    expect(formatShortDate('2026-12-07T10:00:00Z', 'ar')).toBeTruthy()
  })

  it('allows only http/https external urls', () => {
    expect(safeExternalUrl('https://lappick.site/laptop/1')).toBe('https://lappick.site/laptop/1')
    expect(safeExternalUrl('http://localhost:3000')).toBe('http://localhost:3000/')
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull()
    expect(safeExternalUrl('  ')).toBeNull()
    expect(safeExternalUrl('not-a-url')).toBeNull()
  })
})

describe('hardwareTiers utils', () => {
  it('maps silicon, display, portability, and upgradeability tiers in en and ar', () => {
    expect(getSiliconTierInfo(null, false)).toBeNull()
    expect(getSiliconTierInfo('HEAVILY_CAPPED_GPU', false)?.title).toContain('Heavily Capped')
    expect(getSiliconTierInfo('MODERATELY_CAPPED_GPU', true)?.title).toContain('Moderate TGP')
    expect(getSiliconTierInfo('FULL_POWER_GPU', false)?.title).toContain('High-Power Uncapped Chassis')
    expect(getSiliconTierInfo('INTEGRATED_SOC', false)?.title).toContain('iGPU')
    expect(getSiliconTierInfo('UNKNOWN_TGP_DGPU', true)?.title).toContain('TGP')
    expect(getSiliconTierInfo('CUSTOM_PROFILE', false)?.title).toBe('Custom Profile')

    expect(getDisplayTierInfo(null, false)).toBeNull()
    expect(getDisplayTierInfo('100% sRGB OLED', false)?.title).toContain('Creator')
    expect(getDisplayTierInfo('45% NTSC', true)?.title).toContain('45% NTSC')
    expect(getDisplayTierInfo('IPS_PANEL', false)?.title).toContain('Ips Panel')

    expect(getPortabilityTierInfo(null, false)).toBeNull()
    expect(getPortabilityTierInfo('ULTRA_LIGHT', false)?.title).toContain('Ultra-Portable')
    expect(getPortabilityTierInfo('BALANCED', true)?.title).toContain('متوازن')
    expect(getPortabilityTierInfo('DESKTOP_REPLACEMENT', false)?.title).toContain('Desktop Replacement')
    expect(getPortabilityTierInfo('OTHER', false)?.title).toBe('Other')

    expect(getUpgradeabilityTierInfo(null, false)).toBeNull()
    expect(getUpgradeabilityTierInfo('MAXIMUM_DUAL', false)?.title).toContain('Dual RAM')
    expect(getUpgradeabilityTierInfo('PARTIAL', true)?.title).toContain('متوسطة')
    expect(getUpgradeabilityTierInfo('SOLDERED', false)?.title).toContain('Soldered')
    expect(getUpgradeabilityTierInfo('OTHER', false)?.title).toBe('Other')
  })
})

describe('laptopSummary utils', () => {
  it('sorts offers in-stock first and detects cheaper out-of-stock', () => {
    const offers = [
      { store_key: 'elbadr', store_name: 'El Badr', price_egp: 56666, in_stock: false, is_cheapest: false, product_url: 'https://a' },
      { store_key: 'sigma', store_name: 'Sigma', price_egp: 69999, in_stock: true, is_cheapest: true, product_url: 'https://b' },
      { store_key: 'soon', store_name: 'Soon', price_egp: 100, in_stock: false, is_cheapest: false, product_url: 'https://c' },
    ]
    const sorted = sortOffersInStockFirst(offers)
    expect(sorted[0].store_key).toBe('sigma')
    expect(sorted[1].store_key).toBe('elbadr')
    expect(sorted[2].store_key).toBe('soon')

    const built = buildCardStoreOffers({
      offers,
      prices_by_store: {},
      urls_by_store: {},
      cheapest_store: 'Sigma',
      effective_price_egp: 69999,
    })
    expect(built.hasCheaperOutOfStock).toBe(true)
    expect(built.offers[0].isCheapest).toBe(true)

    const fallbackBuilt = buildCardStoreOffers({
      offers: [],
      prices_by_store: { elbadr: 50000, sigma: 60000 },
      urls_by_store: { sigma: 'https://sigma.test' },
      cheapest_store: 'sigma',
      effective_price_egp: 60000,
    })
    expect(fallbackBuilt.hasCheaperOutOfStock).toBe(true)
    expect(fallbackBuilt.offers[0].storeKey).toBe('sigma')
  })

  it('computes store savings, extracts specs, sorts laptops, and formats titles', () => {
    const savings = computeStoreSavings({
      effective_price_egp: 50000,
      cheapest_store: 'sigma',
      prices_by_store: { sigma: 50000, elbadr: 55000 },
      offers: [],
    })
    expect(savings.storeCount).toBe(2)
    expect(savings.savingsEgp).toBe(5000)

    expect(extractQuickSpecs('')).toEqual([])
    const specs = extractQuickSpecs('15.6 inch 144Hz Core i7-13620H RTX 4060 8GB 1TB 16GB DDR5')
    expect(specs).toContain('RTX 4060')
    expect(specs).toContain('1TB')
    expect(specs).toContain('16GB DDR5')

    const makeLaptop = (rank: number, price: number, batt: number, therm: number, disp: number): RankedLaptop =>
      ({
        canonical_id: `c${rank}`,
        rank,
        effective_price_egp: price,
        aspect_scores: {
          real_battery_and_reliability_score: batt,
          thermals_score: therm,
          acoustics_score: 70,
          build_and_hinges_score: 70,
          keyboard_and_trackpad_score: 70,
        },
        topsis_inputs: { display_score: disp },
      }) as RankedLaptop

    const list = [makeLaptop(2, 40000, 90, 60, 85), makeLaptop(1, 50000, 70, 95, 70)]
    expect([...list].sort(getSortComparator('best'))[0].rank).toBe(1)
    expect([...list].sort(getSortComparator('cheapest'))[0].effective_price_egp).toBe(40000)
    expect([...list].sort(getSortComparator('battery'))[0].rank).toBe(2)
    expect([...list].sort(getSortComparator('thermals'))[0].rank).toBe(1)
    expect([...list].sort(getSortComparator('display'))[0].rank).toBe(2)

    expect(formatCardTitle('Lenovo', 'Lenovo Legion', 'Legion 5 Pro')).toBe('Legion 5 Pro')
    expect(formatCardTitle('Lenovo', 'IdeaPad Gaming 3', '3')).toBe('IdeaPad Gaming 3 3')
    expect(formatShortLaptopName('Dell Dell XPS 13 - i7', 'Dell', null, null)).toBe('Dell')
    expect(formatShortLaptopName('XPS 13 - i7', null, null, null)).toBe('XPS 13')
  })
})

describe('metricFilters and personas config', () => {
  it('builds metric query and resolves score tiers & persona defaults', () => {
    const query = toMetricQuery({ ...EMPTY_METRIC_FILTERS, min_cpu_score: 75, min_gpu_score: 80 })
    expect(query).toEqual({ min_cpu_score: 75, min_gpu_score: 80 })

    expect(getScoreTier(0, 'en').label).toBe('Any')
    expect(getScoreTier(85, 'en').label).toContain('Exceptional')
    expect(getScoreTier(65, 'ar').label).toContain('جيد جداً')
    expect(getScoreTier(40, 'en').label).toBe('Acceptable')

    expect(PERSONA_CATEGORIES.length).toBeGreaterThanOrEqual(4)
    const aiDefaults = getPersonaFilterDefaults('tech_ai_ml')
    expect(aiDefaults.requireDgpu).toBe(true)
    expect(aiDefaults.metrics.min_gpu_score).toBe(75)
  })
})
