// Works out every figure on the owner's pages from plain rows. No network and no screen here, so it can all be tested.
import { at, doneAt, doneBy, STEPS, type Order, type Staff, type Step, type Total } from './model'
import { dayOf, shift, sum } from './util'

export type Slim = Pick<Order, 'id' | 'order_no' | 'customer_id' | 'pieces' | 'order_day' | 'created_at' | 'design_done_at' | 'print_done_at' | 'press_done_at' | 'cancelled_at'>
const HOUR = 36e5

export const inProduction = <T extends Order>(L: T[]) => L.filter(o => !o.cancelled_at && at(o) < 3)

/** When the order arrived at the step it is waiting on now. */
export const arrivedAt = (o: Order) => { const i = at(o); return i === 0 ? o.created_at : doneAt(o, STEPS[Math.min(i, 3) - 1].key)! }
export const waitingHours = (o: Order, now = Date.now()) => Math.max(0, (now - Date.parse(arrivedAt(o))) / HOUR)

/** What is waiting at each step, the longest wait first. */
export const load = (orders: Order[], now = Date.now()) => STEPS.map((s, i) => {
  const L = orders.filter(o => !o.cancelled_at && at(o) === i)
  return { ...s, orders: L.length, pieces: sum(L), oldest: L.length ? Math.max(...L.map(o => waitingHours(o, now))) : 0 }
})
export const longestWaiting = (orders: Order[], n: number, now = Date.now()) =>
  inProduction(orders).sort((a, b) => waitingHours(b, now) - waitingHours(a, now)).slice(0, n)

/** Work on its way to a step: what is at the step just before it comes first, the oldest first within a step. */
export const comingTo = (orders: Order[], step: number) => inProduction(orders).filter(o => at(o) < step).sort((a, b) => at(b) - at(a) || arrivedAt(a).localeCompare(arrivedAt(b)))

export function median(L: number[]): number | null {
  if (!L.length) return null
  const s = [...L].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const between = (from: string, to: string) => Math.max(0, (Date.parse(to) - Date.parse(from)) / HOUR)
/** The usual hours an order spends at each step and in total. The middle value, so one forgotten order does not distort it. */
export function pace(orders: Order[]) {
  const L = orders.filter(o => !o.cancelled_at && o.press_done_at && o.print_done_at && o.design_done_at)
  const from: Record<Step, (o: Order) => string> = { design: o => o.created_at, print: o => o.design_done_at!, press: o => o.print_done_at! }
  return { count: L.length, total: median(L.map(o => between(o.created_at, o.press_done_at!))), steps: STEPS.map(s => ({ ...s, hours: median(L.map(o => between(from[s.key](o), doneAt(o, s.key)!))) })) }
}

/** Who marked what on one day, busiest first. Working staff with nothing marked stay on the list. */
export function output(orders: Order[], staff: Staff[], day: string) {
  const by = new Map<string, { orders: number; pieces: number }>()
  for (const o of orders) if (!o.cancelled_at) for (const s of STEPS) {
    const t = doneAt(o, s.key), who = doneBy(o, s.key)
    if (!t || !who || dayOf(t) !== day) continue
    const x = by.get(who) || { orders: 0, pieces: 0 }
    by.set(who, { orders: x.orders + 1, pieces: x.pieces + o.pieces })
  }
  return staff.filter(s => by.has(s.user_id) || (s.active && STEPS.some(x => x.role === s.role)))
    .map(s => ({ id: s.user_id, name: s.full_name, role: s.role, ...(by.get(s.user_id) || { orders: 0, pieces: 0 }) }))
    .sort((a, b) => b.pieces - a.pieces || a.name.localeCompare(b.name))
}

/** Adds up `days` days ending on `end`, and the same number of days before that. */
export function compare(totals: Total[], key: 'pieces' | 'finished_pieces' | 'orders', end: string, days: number) {
  const add = (to: string) => { const from = shift(to, 1 - days); return totals.reduce((a, t) => t.day >= from && t.day <= to ? a + t[key] : a, 0) }
  return { now: add(end), before: add(shift(end, -days)) }
}
/** Plain words for a change. A percentage of nothing means nothing, so that case gets words instead. */
export function change(now: number, before: number) {
  if (!before) return now ? 'Nothing in the 7 days before' : 'Nothing yet'
  const p = Math.round(((now - before) / before) * 100)
  return p === 0 ? 'Same as the 7 days before' : `${Math.abs(p).toLocaleString('en-US')}% ${p > 0 ? 'more' : 'less'} than the 7 days before`
}

export type Customer = { id: number; name: string; created_at?: string }
export function customerTotals(orders: Slim[], customers: Customer[]) {
  const by = new Map(customers.map(c => [c.id, { ...c, orders: 0, pieces: 0, open: 0, last: '' }]))
  for (const o of orders) {
    const c = by.get(o.customer_id)
    if (!c || o.cancelled_at) continue
    c.orders++; c.pieces += o.pieces
    if (!o.press_done_at) c.open += o.pieces
    if (o.order_day > c.last) c.last = o.order_day
  }
  return [...by.values()]
}

/** "40 min", "5 h", "2 days": short enough for a phone. */
export function hours(h: number | null) {
  if (h === null) return 'No data yet'
  if (h < 59.5 / 60) return `${Math.max(1, Math.round(h * 60))} min`
  if (h < 48) return `${h < 10 ? Math.round(h * 10) / 10 : Math.round(h)} h`
  return `${Math.round(h / 24)} days`
}
/** A round number at or above the largest value, for the top of a chart. */
export function niceMax(n: number) {
  if (n <= 4) return 4
  const p = 10 ** Math.floor(Math.log10(n)), m = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find(x => x * p >= n)!
  return m * p
}
