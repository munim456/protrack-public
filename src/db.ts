import { createClient } from '@supabase/supabase-js'
import type { Activity, Order, Role, Staff, Step, Total } from './model'
import type { Customer, Slim } from './stats'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined
export const configured = !!url && !!key
export const db = createClient(url || 'http://localhost', key || 'missing', { auth: { flowType: 'pkce' } })

export * from './model'
export const demo = false

export async function run<T>(q: PromiseLike<{ data: T | null; error: any }>): Promise<T> {
  const { data, error } = await q
  if (error) throw error
  return data as T
}

const ORDER = '*, customers!inner(name)'
export const openOrders = () => run<Order[]>(db.from('orders').select(ORDER).is('press_done_at', null).is('cancelled_at', null).order('created_at').limit(1000))
/** Heat press can still see what they finished today, so they can undo it. */
export const finishedToday = () => run<Order[]>(db.from('orders').select(ORDER).not('press_done_at', 'is', null).order('press_done_at', { ascending: false }).limit(200))
export const PAGE = 50
export function pastOrders(kind: 'finished' | 'cancelled', search: string, page: number) {
  const col = kind === 'finished' ? 'press_done_at' : 'cancelled_at'
  let q = db.from('orders').select(ORDER).not(col, 'is', null)
  if (kind === 'finished') q = q.is('cancelled_at', null)
  const s = search.trim()
  if (/^#?\d+$/.test(s)) q = q.eq('order_no', Number(s.replace('#', '')))
  else if (s) q = q.ilike('customers.name', `%${s.replace(/[\\%_]/g, '\\$&')}%`)
  return run<Order[]>(q.order(col, { ascending: false }).range(page * PAGE, page * PAGE + PAGE))
}
/** The server sends at most 1,000 rows at a time, so long lists are read in pages. */
async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: any; error: any }>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; ; i += 1000) { const L = await run<T[]>(page(i, i + 999)); out.push(...L); if (L.length < 1000) return out }
}
/** Everything in production, plus what was finished since the start of `day`. */
export const recentOrders = (day: string) => every<Order>((a, b) => db.from('orders').select(ORDER).is('cancelled_at', null).or(`press_done_at.is.null,press_done_at.gte.${day}T00:00:00+06:00`).order('order_no').range(a, b))
export const allOrders = () => every<Slim>((a, b) => db.from('orders').select('id, order_no, customer_id, pieces, order_day, created_at, design_done_at, print_done_at, press_done_at, cancelled_at').order('order_no').range(a, b))
export const allCustomers = () => every<Customer>((a, b) => db.from('customers').select('id, name, created_at').order('id').range(a, b))
export const addOrder = (id: string, customer: string, pieces: number, notes = '') => run(db.rpc('add_order', { p_id: id, p_customer: customer, p_pieces: pieces, p_notes: notes }))
export const editOrder = (id: string, customer: string, pieces: number, notes: string) => run(db.rpc('edit_order', { p_id: id, p_customer: customer, p_pieces: pieces, p_notes: notes }))
export const cancelOrder = (id: string, cancel: boolean) => run(db.rpc('cancel_order', { p_id: id, p_cancel: cancel }))
export const setStep = (id: string, step: Step, done: boolean) => run(db.rpc('set_step', { p_id: id, p_step: step, p_done: done }))
export const setStaff = (user: string, role: Role, active: boolean) => run(db.rpc('set_staff', { p_user: user, p_role: role, p_active: active }))
export const allStaff = () => run<Staff[]>(db.from('staff').select('*').order('created_at'))
export const totals = (from: string, to: string) => run<Total[]>(db.rpc('daily_totals', { p_from: from, p_to: to }))
export const activity = (before?: number) => { let q = db.from('activity').select('*').order('id', { ascending: false }).limit(PAGE); if (before) q = q.lt('id', before); return run<Activity[]>(q) }
export const getMe = (uid: string) => run<Staff | null>(db.from('staff').select('*').eq('user_id', uid).maybeSingle())
export async function countWaiting() { const { count } = await db.from('staff').select('user_id', { count: 'exact', head: true }).is('role', null); return count || 0 }
export const customerNames = () => run<{ id: number; name: string }[]>(db.from('customers').select('id, name').order('id', { ascending: false }).limit(1000))
export function watch(name: string, table: 'orders' | 'staff', fn: () => void) {
  const ch = db.channel(name).on('postgres_changes', { event: '*', schema: 'public', table }, fn).subscribe()
  return () => { db.removeChannel(ch) }
}
