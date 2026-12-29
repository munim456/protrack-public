import { useState } from 'react'
import { activity, allStaff, customerNames, PAGE, ROLES, type Activity } from './db'
import { clock, dayName, dayOf, num } from './util'
import { Empty, Failed, useAction, useLoad } from './ui'

const WORDS: Record<string, string> = { 'order added': 'added', 'order edited': 'edited', 'order cancelled': 'cancelled', 'order restored': 'restored', 'design done': 'marked design done on', 'design undone': 'undid design on', 'print done': 'marked print done on', 'print undone': 'undid print on', 'heat press done': 'marked heat press done on', 'heat press undone': 'undid heat press on' }

/** One change in plain words, without the person's name. */
export function describe(x: Activity, cust: (id: number) => string) {
  const b = x.before || {}, a = x.after || {}
  if (x.staff_id) {
    const n = a.full_name
    if (x.action === 'staff signed up') return `${n} created an account`
    const what = !b.active && a.active ? (b.role ? 'switched on' : 'approved') : b.active && !a.active ? 'switched off' : !a.active ? 'declined' : 'changed the role of'
    return `${what} ${n}${a.active ? `, ${ROLES[a.role as keyof typeof ROLES]}` : ''}`
  }
  const parts = [b.pieces !== a.pieces && `pieces from ${num(b.pieces)} to ${num(a.pieces)}`, b.customer_id !== a.customer_id && `customer from ${cust(b.customer_id)}`, b.notes !== a.notes && 'notes'].filter(Boolean)
  return `${WORDS[x.action] || x.action} #${a.order_no} ${cust(a.customer_id)}${x.action === 'order added' ? `, ${num(a.pieces)} pcs` : x.action === 'order edited' ? `: ${parts.join(', ')}` : ''}`
}

export function History() {
  const [more, setMore] = useState<Activity[]>([]); const [end, setEnd] = useState(false); const { busy, go } = useAction()
  const r = useLoad(async () => { const [a, s, c] = await Promise.all([activity(), allStaff(), customerNames()]); return { a, s: new Map(s.map(x => [x.user_id, x.full_name])), c: new Map(c.map(x => [x.id, x.name])) } }, [])
  if (r.error && !r.data) return <Failed error={r.error} retry={r.reload} />
  if (!r.data) return <p className="loading" role="status">Loading history</p>
  const { s, c } = r.data, rows = [...r.data.a, ...more], cust = (id: number) => c.get(id) || 'a customer'
  const days = [...new Set(rows.map(x => dayOf(x.at)))]
  return <><div className="head first"><div><h1>History</h1><p className="under">Every change, who made it and when. Nobody can edit or delete this list.</p></div></div>
    {!rows.length && <Empty title="Nothing yet">Changes to orders and staff show up here.</Empty>}
    {days.map(d => <section className="group panel" key={d}><h2>{dayName(d)}</h2><ol className="log">{rows.filter(x => dayOf(x.at) === d).map(x => <li key={x.id}><time dateTime={x.at}>{clock(x.at)}</time><span>{x.action !== 'staff signed up' && <strong>{x.actor ? s.get(x.actor) || 'Someone' : 'Supabase dashboard'} </strong>}{describe(x, cust)}</span></li>)}</ol></section>)}
    {!end && rows.length >= PAGE && <button className="more" disabled={!!busy} onClick={() => go('more', async () => { const n = await activity(rows[rows.length - 1].id); setMore([...more, ...n]); if (n.length < PAGE) setEnd(true) })}>Show more</button>}</>
}
