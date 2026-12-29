// Stands in for db.ts in the design preview (vite --mode demo): sample data in memory, no server, nothing saved.
import { at, doneAt, STEPS, type Activity, type Order, type Role, type Staff, type Step, type Total } from './model'
import { dayOf, shift } from './util'
export * from './model'
export const demo = true, configured = true, PAGE = 50

const people: [string, Role | null, Role][] = [['Sample Owner', 'admin', 'admin'], ['Sample Manager', 'manager', 'manager'], ['Sample Designer', 'designer', 'designer'], ['Sample Printer', 'printer', 'printer'], ['Sample Heatpress', 'heatpress', 'heatpress'], ['Sample New Hire', null, 'printer']]
const iso = (hours: number) => new Date(Date.now() - hours * 36e5).toISOString()
const staff: Staff[] = people.map(([full_name, role, r], i) => ({ user_id: r + (role ? '' : '-new'), full_name, role, requested_role: r === 'admin' ? null : r, active: !!role, created_at: iso(role ? 900 - i : 3) }))
const names: string[] = [], orders: Order[] = [], log: Activity[] = []
const cust = (n: string) => { let i = names.findIndex(x => x.toLowerCase() === n.toLowerCase()); if (i < 0) i = names.push(n) - 1; return i + 1 }
let me = 'admin', listeners = new Set<() => void>(), signed: ((e: string, s: any) => void) | null = null
const note = (action: string, a: any, b: any, when = new Date().toISOString(), actor = me) => log.unshift({ id: log.length + 1, at: when, actor, action, order_id: a.order_no ? a.id : null, staff_id: a.user_id || null, before: b, after: { ...a } })
const tell = () => listeners.forEach(f => f())
const blank = { design_done_at: null, design_done_by: null, print_done_at: null, print_done_by: null, press_done_at: null, press_done_by: null, cancelled_at: null, cancelled_by: null }
const seed = (n: string, pieces: number, ago: number, steps: number, notes = '') => {
  const o: Order = { ...blank, id: crypto.randomUUID(), order_no: orders.length + 1, customer_id: cust(n), customers: { name: n }, pieces, notes, order_day: dayOf(Date.now() - ago * 36e5), created_at: iso(ago), created_by: 'manager' }
  note('order added', o, null, o.created_at, 'manager')
  STEPS.slice(0, steps).forEach((s, i) => { const t = iso(ago > 20 ? ago - [3, 9, 13][i] * (.6 + (orders.length % 4) * .25) : ago * (1 - (i + 1) / 4)); Object.assign(o, { [`${s.key}_done_at`]: t, [`${s.key}_done_by`]: s.role }); note(`${s.name.toLowerCase()} done`, o, null, t, s.role) })
  orders.push(o)
}
for (let d = 12; d > 1; d--) { seed(['Dhaka Runners', 'Lotus Events', 'Northside FC'][d % 3], 180 + ((d * 137) % 420), d * 24, 3); if (d % 2) seed('Class of 2027', 90 + d * 15, d * 24 - 1, 3) }
seed('Northside FC', 220, 26, 2, 'Name and number on the back'); seed('Lotus Events', 340, 25, 3)
seed('Riverside School', 100, 1.5, 3); seed('Hilltop Club', 150, 1.4, 1); seed('Dhaka Runners', 480, 1.2, 1, 'Navy fabric, white print'); seed('Bluebird Cafe', 36, .8, 0); seed('Class of 2027', 260, .5, 0)
log.sort((a, b) => b.at.localeCompare(a.at)).forEach((x, i) => (x.id = log.length - i))

const wait = <T,>(v: T) => new Promise<T>(r => setTimeout(() => r(structuredClone(v)), 60))
const refuse = (message: string, code = '55000') => { throw { code, message } }
const find = (id: string) => orders.find(o => o.id === id) || refuse('Order not found', 'P0002') as never
const change = (id: string, action: string, v: Partial<Order>) => { const o = find(id), b = { ...o }; Object.assign(o, v); note(action, o, b); tell(); return wait(null) }

export const db = { auth: {
  onAuthStateChange(cb: (e: any, s: any) => void) { signed = cb; setTimeout(() => cb('SIGNED_IN', { user: { id: me, email: '' } })); return { data: { subscription: { unsubscribe() {} } } } },
  async signInWithPassword(_: unknown): Promise<any> { become(me); return { error: null } }, async signUp(_: unknown): Promise<any> { return { data: { session: null }, error: null } },
  async resetPasswordForEmail(..._: unknown[]): Promise<any> { return { error: null } }, async updateUser(_: unknown): Promise<any> { return { error: null } }, async signOut(_?: unknown) { signed?.('SIGNED_OUT', null) } } }
export function become(id: string | null) { if (id) me = id; signed?.(id ? 'SIGNED_IN' : 'SIGNED_OUT', id ? { user: { id: me, email: '' } } : null) }
export const watch = (_n: string, _t: string, fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
export const getMe = (uid: string) => wait(staff.find(s => s.user_id === uid) || null)
export const countWaiting = () => wait(staff.filter(s => !s.role).length)
export const customerNames = () => wait(names.map((name, i) => ({ id: i + 1, name })))
export const recentOrders = (day: string) => wait(orders.filter(o => !o.cancelled_at && (!o.press_done_at || dayOf(o.press_done_at) >= day)))
export const allOrders = () => wait(orders)
export const allCustomers = () => wait(names.map((name, i) => ({ id: i + 1, name, created_at: orders.find(o => o.customer_id === i + 1)!.created_at })))
export const allStaff = () => wait(staff)
export const openOrders = () => wait(orders.filter(o => at(o) < 3 && !o.cancelled_at))
export const finishedToday = () => wait(orders.filter(o => o.press_done_by === me && dayOf(o.press_done_at!) === dayOf()))
export function pastOrders(kind: 'finished' | 'cancelled', search: string, page: number) {
  const q = search.trim().toLowerCase(), k = kind === 'finished' ? 'press_done_at' : 'cancelled_at'
  return wait(orders.filter(o => o[k] && (kind === 'cancelled' || !o.cancelled_at) && (!q || o.customers!.name.toLowerCase().includes(q) || String(o.order_no) === q.replace('#', ''))).sort((a, b) => b[k]!.localeCompare(a[k]!)).slice(page * PAGE, page * PAGE + PAGE + 1))
}
export function addOrder(id: string, customer: string, pieces: number, notes = '') { if (!orders.some(o => o.id === id)) { const o: Order = { ...blank, id, order_no: orders.length + 1, customer_id: cust(customer), customers: { name: customer }, pieces, notes, order_day: dayOf(), created_at: new Date().toISOString(), created_by: me }; orders.push(o); note('order added', o, null); tell() } return wait(null) }
export const editOrder = (id: string, customer: string, pieces: number, notes: string) => change(id, 'order edited', { customer_id: cust(customer), customers: { name: customer }, pieces, notes })
export const cancelOrder = (id: string, c: boolean) => change(id, c ? 'order cancelled' : 'order restored', { cancelled_at: c ? new Date().toISOString() : null, cancelled_by: c ? me : null })
export async function setStep(id: string, step: Step, done: boolean) {
  const o = find(id), i = STEPS.findIndex(s => s.key === step)
  if (!!doneAt(o, step) === done) return
  if (!done && i < 2 && doneAt(o, STEPS[i + 1].key)) refuse('The next step is already done')
  return change(id, `${STEPS[i].name.toLowerCase()} ${done ? 'done' : 'undone'}`, { [`${step}_done_at`]: done ? new Date().toISOString() : null, [`${step}_done_by`]: done ? me : null })
}
export async function setStaff(user: string, role: Role, active: boolean) { const s = staff.find(x => x.user_id === user)!, b = { ...s }; Object.assign(s, { role, active }); note('staff changed', s, b); tell(); return wait(null) }
export function totals(from: string, to: string) {
  const out: Total[] = []
  for (let d = to; d >= from; d = shift(d, -1)) { const L = orders.filter(o => o.order_day === d && !o.cancelled_at), n = (x: Order[]) => x.reduce((a, o) => a + o.pieces, 0), c = n(L.filter(o => o.press_done_at)); out.push({ day: d, orders: L.length, pieces: n(L), completed_pieces: c, pending_pieces: n(L) - c, finished_pieces: n(orders.filter(o => o.press_done_at && !o.cancelled_at && dayOf(o.press_done_at) === d)) }) }
  return wait(out)
}
export const activity = (before?: number) => wait(log.filter(x => !before || x.id < before).slice(0, PAGE))
