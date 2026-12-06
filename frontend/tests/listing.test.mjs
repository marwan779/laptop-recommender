import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getAvailabilityState, isOfferAvailable } from '../src/utils/availability.ts'
import { safeExternalUrl } from '../src/utils/url.ts'

test('laptop cards distinguish placeholder prices from available offers', () => {
  assert.equal(getAvailabilityState(true, 100), 'coming_soon')
  assert.equal(getAvailabilityState(false, 5000), 'out_of_stock')
  assert.equal(getAvailabilityState(true, 5000), 'in_stock')
  assert.equal(isOfferAvailable({ in_stock: true, price_egp: NaN }), false)
})

test('retailer links accept web URLs and reject unsafe protocols', () => {
  assert.equal(safeExternalUrl(' https://example.com/laptop '), 'https://example.com/laptop')
  assert.equal(safeExternalUrl('javascript:alert(1)'), null)
  assert.equal(safeExternalUrl('//example.com/laptop'), null)
})
