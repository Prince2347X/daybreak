// Case format (plain JSON): {id, title, parameters, original, mutant, baseline}.
// Each parameter names an inclusive range of safe integers (cents, counts, or time units).
// Expressions are numeric literals, ['arg', index], or [operator, ...operands]. Baseline
// vectors are {args: number[], expected: number|boolean}, where expected is the original result.

const operators = new Map(Object.entries({
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  min: (a, b) => Math.min(a, b),
  max: (a, b) => Math.max(a, b),
  ceil: a => Math.ceil(a),
  floor: a => Math.floor(a),
  round: a => Math.round(a)
}))

export function inDomain(item, args) {
  return Array.isArray(args) && args.length === item.parameters.length &&
    item.parameters.every(({ min, max }, i) =>
      Number.isSafeInteger(args[i]) && args[i] >= min && args[i] <= max)
}

function evaluate(expression, args) {
  if (Number.isFinite(expression)) return expression
  if (!Array.isArray(expression)) throw new TypeError('an expression must be a number or operator array')
  const [op, ...operands] = expression
  if (op === 'arg' && operands.length === 1 && Number.isInteger(operands[0]) &&
      operands[0] >= 0 && operands[0] < args.length) return args[operands[0]]
  const apply = operators.get(op)
  if (!apply || operands.length !== apply.length) throw new TypeError('unknown operator or wrong arity')
  const values = operands.map(operand => evaluate(operand, args))
  if (!values.every(Number.isFinite)) throw new TypeError('operator requires finite numeric operands')
  const result = apply(...values)
  if (typeof result !== 'boolean' && !Number.isFinite(result)) throw new RangeError('non-finite result')
  return result
}

/** Evaluate one version of a rule without loading or compiling any supplied code. */
export function runRule(item, version, args) {
  if (version !== 'original' && version !== 'mutant') throw new TypeError('unknown rule version')
  if (!inDomain(item, args)) throw new RangeError('arguments outside the rule domain')
  return evaluate(item[version], args)
}

const x = ['arg', 0]
const y = ['arg', 1]
const param = (name, min = 0, max = 1_000_000) => ({ name, min, max })
const caseOf = (id, title, parameters, original, mutant, ...vectors) => ({
  id, title, parameters, original, mutant,
  baseline: vectors.map(([args, expected]) => ({ args, expected }))
})
const boundary = (id, title, parameter, originalOp, mutantOp, limit, ...vectors) =>
  caseOf(id, title, [param(parameter)], [originalOp, x, limit], [mutantOp, x, limit],
    ...vectors.map(([arg, expected]) => [[arg], expected]))

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}

export const items = freeze([
  boundary('trial-expiry', 'Trial access ends at 14 elapsed days', 'elapsedDays', '<', '<=', 14, [1, true], [15, false]),
  boundary('seat-limit', 'Team plan includes exactly 25 seats', 'requestedSeats', '<=', '<', 25, [25, true], [26, false]),
  boundary('minimum-charge', 'Invoice meets the card minimum at 50 cents', 'subtotalCents', '>=', '>', 50, [49, false], [80, true]),
  boundary('overage-alert', 'Notify only above the 10,000-event allowance', 'eventsThisCycle', '>', '>=', 10_000, [10_000, false], [10_001, true]),
  boundary('coupon-expiry', 'Coupon is invalid starting on its expiration day', 'daysSinceIssue', '<', '<=', 30, [0, true], [31, false]),
  boundary('refund-window', 'Self-serve refunds include day seven', 'elapsedDays', '<=', '<', 7, [1, true], [8, false]),
  boundary('export-retention', 'A report can be downloaded for less than 90 days', 'reportAgeDays', '<', '<=', 90, [89, true], [90, false]),
  boundary('storage-upgrade', 'Recommend an upgrade starting at 1,024 MiB', 'usedMiB', '>=', '>', 1_024, [0, false], [1_025, true]),
  boundary('collection-grace', 'Dunning starts at three days overdue', 'daysOverdue', '>=', '>', 3, [2, false], [3, true]),
  boundary('invoice-lock', 'Editing closes at 60 minutes after issuance', 'minutesSinceIssue', '<', '<=', 60, [0, true], [120, false]),
  boundary('renewal-reminder', 'Renewal reminders start five days before renewal', 'daysUntilRenewal', '<=', '<', 5, [0, true], [14, false]),
  boundary('api-burst', 'Requests through the 120th in a minute are allowed', 'requestsInMinute', '<=', '<', 120, [120, true], [121, false]),
  boundary('payout-floor', 'Credits can be paid out starting at 2,000 cents', 'balanceCents', '>=', '>', 2_000, [1_999, false], [3_000, true]),
  boundary('idempotency-ttl', 'Duplicate invoice requests are cached for less than 24 hours', 'elapsedHours', '<', '<=', 24, [12, true], [48, false]),
  boundary('upload-quota', 'An upload may reach exactly 500 MiB', 'uploadMiB', '<=', '<', 500, [499, true], [501, false]),
  boundary('low-credit-alert', 'Alert only below 100 remaining credits', 'remainingCredits', '<', '<=', 100, [99, true], [100, false]),
  boundary('sandbox-quota', 'Suspend a sandbox only above 500 events', 'dailyEvents', '>', '>=', 500, [0, false], [600, true]),
  boundary('discount-tier', 'Volume discount starts at 100 billable licenses', 'licenses', '>=', '>', 100, [50, false], [200, true]),
  boundary('usage-close', 'Late usage can arrive for less than 48 hours', 'hoursAfterCycle', '<', '<=', 48, [47, true], [48, false]),
  boundary('seat-release', 'Deactivated seats can be restored through day 14', 'daysDeactivated', '<=', '<', 14, [0, true], [16, false]),
  caseOf('compute-block', 'Compute time is charged in started 15-minute blocks', [param('minutes')],
    ['ceil', ['/', x, 15]], ['floor', ['/', x, 15]], [[0], 0], [[30], 2]),
  caseOf('backup-block', 'Backup storage is charged in started GiB blocks', [param('storedMiB')],
    ['ceil', ['/', x, 1_024]], ['round', ['/', x, 1_024]], [[511], 1], [[2_048], 2]),
  caseOf('metered-overage', 'Bill only events beyond the included allowance', [param('events'), param('includedEvents')],
    ['max', 0, ['-', x, y]], ['max', 0, ['-', x, ['-', y, 1]]], [[12, 15], 0], [[0, 20], 0]),
  caseOf('credit-cap', 'Apply credits up to the full invoice subtotal', [param('availableCents'), param('subtotalCents')],
    ['min', x, y], ['min', x, ['max', 0, ['-', y, 1]]], [[25, 100], 25], [[100, 100], 100]),
  caseOf('proration', 'Prorated monthly price is rounded to the nearest cent', [param('priceCents'), param('daysUsed', 0, 30)],
    ['round', ['/', ['*', x, y], 30]], ['floor', ['/', ['*', x, y], 30]], [[3_000, 15], 1_500], [[2_999, 0], 0]),
  caseOf('carryover-cap', 'Carry over unused usage up to 500 credits', [param('unusedCredits')],
    ['min', x, 500], ['min', x, 499], [[499], 499], [[12], 12]),
  caseOf('prepaid-balance', 'Prepaid balance after use cannot go negative', [param('prepaidCredits'), param('usedCredits')],
    ['max', 0, ['-', x, y]], ['-', x, y], [[300, 300], 0], [[300, 200], 100]),
  caseOf('tax-rounding', 'Sales tax at 8.25% rounds to the nearest cent', [param('taxableCents')],
    ['round', ['/', ['*', x, 825], 10_000]], ['ceil', ['/', ['*', x, 825], 10_000]], [[100], 8], [[0], 0])
])
