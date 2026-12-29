// Shared names and types. Nothing here talks to the network.

// Must match private.settings.time_zone in the database.
export const ZONE = 'Asia/Dhaka'

export type Role = 'admin' | 'manager' | 'designer' | 'printer' | 'heatpress'
export type Step = 'design' | 'print' | 'press'
export type Staff = { user_id: string; full_name: string; requested_role: Role | null; role: Role | null; active: boolean; created_at: string }
export type Order = {
  id: string; order_no: number; customer_id: number; pieces: number; notes: string; order_day: string; created_at: string; created_by: string
  design_done_at: string | null; design_done_by: string | null
  print_done_at: string | null; print_done_by: string | null
  press_done_at: string | null; press_done_by: string | null
  cancelled_at: string | null; cancelled_by: string | null
  customers: { name: string } | null
}
export type Total = { day: string; orders: number; pieces: number; completed_pieces: number; pending_pieces: number; finished_pieces: number }
export type Activity = { id: number; at: string; actor: string | null; action: string; order_id: string | null; staff_id: string | null; before: Record<string, any> | null; after: Record<string, any> | null }

export const ROLES: Record<Role, string> = { admin: 'Owner', manager: 'Manager', designer: 'Designer', printer: 'Printer Operator', heatpress: 'Heatpress Operator' }
export const STEPS: { key: Step; name: string; role: Role }[] = [
  { key: 'design', name: 'Design', role: 'designer' },
  { key: 'print', name: 'Print', role: 'printer' },
  { key: 'press', name: 'Heat press', role: 'heatpress' },
]
export const doneAt = (o: Order, s: Step) => o[`${s}_done_at`]
export const doneBy = (o: Order, s: Step) => o[`${s}_done_by`]
/** Index of the step the order is waiting on; 3 when finished. */
export const at = (o: Order) => { const i = STEPS.findIndex(s => !doneAt(o, s.key)); return i < 0 ? 3 : i }

// The database writes these messages for people to read; anything else gets a plain explanation.
const READABLE = ['42501', '22023', '55000', 'P0002']
export function explain(e: unknown): string {
  const x = e as { code?: string; message?: string; status?: number }
  if (x?.code && READABLE.includes(x.code) && !/permission denied|row-level/.test(x.message || '')) return x.message!
  if (x?.code === '42501') return 'Your account cannot do this.'
  if (x?.code === 'invalid_credentials') return 'That email and password do not match.'
  if (x?.code === 'email_address_not_authorized') return 'ProTrack cannot send email to this address yet. Tell the owner.'
  if (x?.code === 'email_address_invalid') return 'Check the email address.'
  if (x?.code === 'over_email_send_rate_limit') return 'Too many emails were sent in the last hour. Try again in an hour.'
  if (x?.code === 'email_not_confirmed') return 'Open the link in your confirmation email first, then sign in.'
  if (x?.code === 'user_already_exists') return 'That email already has an account. Sign in instead.'
  if (x?.code === 'weak_password') return 'Choose a longer password, at least 8 characters.'
  if (x?.code === 'same_password') return 'Choose a password you are not already using.'
  if (x?.code?.startsWith('over_')) return 'Too many tries. Wait a few minutes, then try again.'
  if (x?.code === 'signup_disabled') return 'New accounts are switched off. Ask the owner.'
  return navigator.onLine ? 'That did not work. Try again in a moment.' : 'You are offline. Check your connection and try again.'
}
