import { expect, test } from 'vitest'
import { getAvailabilityState, isOfferAvailable } from '../utils/availability'
import { safeExternalUrl } from '../utils/url'

test('laptop cards distinguish placeholder prices from available offers', () => {
  expect(getAvailabilityState(true, 100)).toBe('coming_soon')
  expect(getAvailabilityState(false, 5000)).toBe('out_of_stock')
  expect(getAvailabilityState(true, 5000)).toBe('in_stock')
  expect(isOfferAvailable({ in_stock: true, price_egp: NaN })).toBe(false)
})

test('retailer links accept web URLs and reject unsafe protocols', () => {
  expect(safeExternalUrl(' https://example.com/laptop ')).toBe('https://example.com/laptop')
  expect(safeExternalUrl('javascript:alert(1)')).toBe(null)
  expect(safeExternalUrl('//example.com/laptop')).toBe(null)
})
