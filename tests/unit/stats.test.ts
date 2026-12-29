import { describe, expect, it } from 'vitest'
import { at, type Order, type Staff, type Total } from '../../src/model'
import { change, comingTo, compare, customerTotals, hours, inProduction, load, longestWaiting, median, niceMax, output, pace, waitingHours } from '../../src/stats'

const T = (h: number) => new Date(Date.UTC(2026, 11, 29) + h * 36e5).toISOString(), NOW = Date.parse(T(12))
let n = 0
const order = (o: Partial<Order> & { steps?: number[] } = {}): Order => { const [d, p, h] = o.steps || []; n++
  return { id: String(n), order_no: n, customer_id: 1, pieces: 10, notes: '', order_day: '2026-12-29', created_at: T(0), created_by: 'm', design_done_at: d === undefined ? null : T(d), design_done_by: d === undefined ? null : 'des', print_done_at: p === undefined ? null : T(p), print_done_by: p === undefined ? null : 'pri', press_done_at: h === undefined ? null : T(h), press_done_by: h === undefined ? null : 'pre', cancelled_at: null, cancelled_by: null, customers: { name: 'C' }, ...o } }
const person = (user_id: string, role: Staff['role'], active = true): Staff => ({ user_id, full_name: user_id, role, requested_role: null, active, created_at: T(0) })

describe('where an order is', () => {
  it('waits on the first step that is not done', () => { expect([order(), order({ steps: [1] }), order({ steps: [1, 2] }), order({ steps: [1, 2, 3] })].map(at)).toEqual([0, 1, 2, 3]) })
  it('leaves finished and cancelled orders out of production', () => { expect(inProduction([order(), order({ steps: [1, 2, 3] }), order({ cancelled_at: T(1) })])).toHaveLength(1) })
  it('counts waiting from when the order reached the step', () => {
    expect(waitingHours(order(), NOW)).toBe(12)
    expect(waitingHours(order({ steps: [9] }), NOW)).toBe(3)
    expect(waitingHours(order({ created_at: T(20) }), NOW)).toBe(0)   // a clock a little ahead never shows a negative wait
  })
  it('adds up each step', () => {
    const L = load([order({ pieces: 5 }), order({ pieces: 7, created_at: T(6) }), order({ pieces: 100, steps: [2] }), order({ pieces: 1000, steps: [1, 2, 3] }), order({ pieces: 9, cancelled_at: T(1) })], NOW)
    expect(L.map(s => [s.orders, s.pieces, s.oldest])).toEqual([[2, 12, 12], [1, 100, 10], [0, 0, 0]])
  })
  it('shows what is on its way to a step, nearest first and then oldest', () => {
    const far = order(), late = order({ steps: [5] }), soon = order({ steps: [2] }), here = order({ steps: [1, 2] }), gone = order({ steps: [1, 2, 3] }), off = order({ steps: [1], cancelled_at: T(2) })
    expect(comingTo([far, late, soon, here, gone, off], 2)).toEqual([soon, late, far]); expect(comingTo([far, late], 1)).toEqual([far]); expect(comingTo([far], 0)).toEqual([])
  })
  it('lists the longest wait first and does not reorder the original list', () => {
    const a = order({ steps: [11] }), b = order(), c = order({ steps: [5] }), L = [a, b, c]
    expect(longestWaiting(L, 2, NOW)).toEqual([b, c]); expect(L).toEqual([a, b, c])
  })
})

describe('usual time', () => {
  it('finds the middle value', () => { expect(median([])).toBeNull(); expect(median([9, 1, 5])).toBe(5); expect(median([1, 3])).toBe(2) })
  it('measures each step and ignores one forgotten order', () => {
    const p = pace([order({ steps: [1, 3, 6] }), order({ steps: [1, 3, 6] }), order({ steps: [1, 3, 600] }), order({ steps: [1] }), order({ steps: [1, 2, 3], cancelled_at: T(4) })])
    expect(p.count).toBe(3); expect(p.total).toBe(6); expect(p.steps.map(s => s.hours)).toEqual([1, 2, 3])
  })
  it('says nothing when nothing is finished', () => { expect(pace([order()])).toMatchObject({ count: 0, total: null }) })
})

describe('staff output', () => {
  const staff = [person('own', 'admin'), person('man', 'manager'), person('des', 'designer'), person('pri', 'printer'), person('pre', 'heatpress'), person('off', 'printer', false), person('new', null, false)]
  it('credits each person for the day in Dhaka and keeps idle operators on the list', () => {
    const out = output([order({ pieces: 30, steps: [1, 2] }), order({ pieces: 5, steps: [3] }), order({ pieces: 99, steps: [19] })], staff, '2026-12-29')   // 19:00 UTC is already the 30th in Dhaka
    expect(out.map(x => [x.id, x.orders, x.pieces])).toEqual([['des', 2, 35], ['pri', 1, 30], ['pre', 0, 0]])
  })
  it('counts the owner when they mark a step themselves', () => { expect(output([order({ steps: [1], design_done_by: 'own' })], staff, '2026-12-29')[0]).toMatchObject({ id: 'own', orders: 1 }) })
  it('ignores cancelled orders', () => { expect(output([order({ steps: [1], cancelled_at: T(2) })], staff, '2026-12-29').every(x => x.pieces === 0)).toBe(true) })
})

describe('comparing weeks', () => {
  const day = (d: string, pieces: number): Total => ({ day: d, orders: 1, pieces, completed_pieces: 0, pending_pieces: pieces, finished_pieces: 0 })
  it('uses seven days and the seven before, with no day counted twice', () => {
    expect(compare([day('2026-12-29', 1), day('2026-12-23', 2), day('2026-12-22', 4), day('2026-12-16', 8), day('2026-12-15', 16)], 'pieces', '2026-12-29', 7)).toEqual({ now: 3, before: 12 })
  })
  it('puts the change in words', () => {
    expect(change(150, 100)).toBe('50% more than the 7 days before'); expect(change(50, 100)).toBe('50% less than the 7 days before')
    expect(change(100, 100)).toBe('Same as the 7 days before'); expect(change(5, 0)).toBe('Nothing in the 7 days before'); expect(change(0, 0)).toBe('Nothing yet')
  })
})

describe('customers', () => {
  it('adds up orders, pieces and open pieces, without cancelled ones', () => {
    const r = customerTotals([order({ pieces: 10, order_day: '2026-12-20', steps: [1, 2, 3] }), order({ pieces: 4 }), order({ pieces: 99, cancelled_at: T(1) }), order({ customer_id: 77 })], [{ id: 1, name: 'A' }, { id: 2, name: 'B' }])
    expect(r).toEqual([{ id: 1, name: 'A', orders: 2, pieces: 14, open: 4, last: '2026-12-29' }, { id: 2, name: 'B', orders: 0, pieces: 0, open: 0, last: '' }])
  })
})

describe('display', () => {
  it('writes short durations', () => { expect([null, 0, .5, 1.26, 9.96, 13.4, 47, 72].map(hours)).toEqual(['No data yet', '1 min', '30 min', '1.3 h', '10 h', '13 h', '47 h', '3 days']) })
  it('never prints 60 minutes', () => { expect(hours(.996)).toBe('1 h') })
  it('rounds the top of the chart up', () => { expect([0, 4, 7, 100, 101, 1026, 2400, 9999].map(niceMax)).toEqual([4, 4, 8, 100, 150, 1500, 3000, 10000]) })
})
