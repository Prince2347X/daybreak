import { test } from 'node:test'
import assert from 'node:assert/strict'
import { items, runRule } from '../src/lab.mjs'

const survivorBoundaries = new Map([
  ['trial-expiry', [[14], false]], ['minimum-charge', [[50], true]],
  ['coupon-expiry', [[30], false]], ['refund-window', [[7], true]],
  ['storage-upgrade', [[1024], true]], ['invoice-lock', [[60], false]],
  ['renewal-reminder', [[5], true]], ['payout-floor', [[2000], true]],
  ['idempotency-ttl', [[24], false]], ['upload-quota', [[500], true]],
  ['sandbox-quota', [[500], false]], ['discount-tier', [[100], true]],
  ['seat-release', [[14], true]], ['compute-block', [[1], 1]],
  ['metered-overage', [[10, 10], 0]], ['proration', [[59, 1], 2]],
  ['carryover-cap', [[500], 500]], ['prepaid-balance', [[99, 100], 0]]
])

test('catalog has unique rules, passing original baselines, and a real witness for every mutant', () => {
  assert.ok(items.length >= 26)
  assert.equal(new Set(items.map(item => item.id)).size, items.length)
  assert.equal(new Set(items.map(item => item.title)).size, items.length)
  assert.deepEqual(JSON.parse(JSON.stringify(items)), items)
  let killed = 0
  for (const item of items) {
    assert.notDeepEqual(item.original, item.mutant, item.id)
    for (const { args, expected } of item.baseline) {
      assert.equal(runRule(item, 'original', args), expected, item.id)
    }
    if (item.baseline.some(({ args, expected }) => runRule(item, 'mutant', args) !== expected)) {
      killed++
    } else {
      assert.ok(survivorBoundaries.has(item.id), `missing witness for ${item.id}`)
      const [args, expected] = survivorBoundaries.get(item.id)
      assert.equal(runRule(item, 'original', args), expected, item.id)
      assert.notEqual(runRule(item, 'mutant', args), expected, item.id)
    }
  }
  assert.ok(killed > 0 && killed < items.length)
})

test('interpreter rejects out-of-domain vectors, unknown operations and non-finite results', () => {
  const item = items[0]
  for (const args of [[], [-1], [1.5], [NaN], ['14'], [14, 0], new Array(1)]) {
    assert.throws(() => runRule(item, 'original', args), RangeError)
  }
  for (const original of ['source text', ['constructor', 1], ['+', 1], ['arg', 2]]) {
    assert.throws(() => runRule({ ...item, original }, 'original', [14]), TypeError)
  }
  assert.throws(() => runRule({ ...item, original: ['/', 1, 0] }, 'original', [14]), RangeError)
})
