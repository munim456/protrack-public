import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { addOrder, allStaff, at, cancelOrder, doneAt, doneBy, editOrder, explain, finishedToday, openOrders, PAGE, pastOrders, setStep, STEPS, watch, type Order, type Staff } from './db'
import { clock, dayName, dayOf, daysSince, num, parseLines, pcs, sum, when } from './util'
import { Floor } from './floor'
import { comingTo, hours, longestWaiting, waitingHours } from './stats'
import { Icon } from './icons'
import { Dialog, Empty, Failed, Tick, useAction, useLoad, useToast } from './ui'

const name = (o: Order) => o.customers?.name || 'Customer'

export type Start = { station?: number; add?: boolean; search?: string }
export function Orders({ me, start = {}, side }: { me: Staff; start?: Start; side?: HTMLElement | null }) {
  const boss = me.role === 'admin' || me.role === 'manager'
  const mine = STEPS.findIndex(s => s.role === me.role)
  const [tab, setTab] = useState<string>(boss ? 'open' : 'todo')
  const [station, setStation] = useState<number | null>(start.station ?? null)
  const [search, setSearch] = useState(start.search || '')
  const [sel, setSel] = useState<string | null>(null)
  const [adding, setAdding] = useState(me.role === 'manager' || !!start.add)   // the owner mostly watches, so their form stays folded away
  const past = tab === 'finished' || tab === 'cancelled'

  const open = useLoad(async () => { const [a, b] = await Promise.all([openOrders(), mine === 2 ? finishedToday() : []]); return [...a, ...b] }, [mine])
  const staff = useLoad(async () => boss ? allStaff() : [me], [boss, me])
  const people = useMemo(() => new Map((staff.data || []).map(s => [s.user_id, s.full_name])), [staff.data])
  const [bump, setBump] = useState(0)
  const reload = open.reload
  useEffect(() => {
    let t = 0
    const soon = () => { clearTimeout(t); t = window.setTimeout(() => { reload(); setBump(b => b + 1) }, 250) }
    const stop = watch('orders', 'orders', soon)
    const every = setInterval(soon, 60000)
    addEventListener('focus', soon); addEventListener('online', soon)
    return () => { clearTimeout(t); clearInterval(every); stop(); removeEventListener('focus', soon); removeEventListener('online', soon) }
  }, [reload])
  const changed = () => { reload(); setBump(b => b + 1) }

  const markedToday = (o: Order) => doneBy(o, STEPS[mine].key) === me.user_id && dayOf(doneAt(o, STEPS[mine].key)!) === dayOf()
  const todo = boss ? [] : (open.data || []).filter(o => at(o) === mine), marked = boss ? [] : (open.data || []).filter(markedToday)
  const live = (open.data || []).filter(o => at(o) < 3)
  const tabs = boss ? [['open', 'In production'], ['finished', 'Finished'], ['cancelled', 'Cancelled']] : [['todo', 'To do'], ['mine', 'Marked today'], ['open', 'All open']]
  const q = search.trim().toLowerCase()
  const list = (open.data || []).filter(o => {
    if (tab === 'todo' ? at(o) !== mine : tab === 'mine' ? !markedToday(o) : at(o) === 3) return false
    if (station !== null && at(o) !== station) return false
    return !q || name(o).toLowerCase().includes(q) || String(o.order_no) === q.replace('#', '')
  })
  const count: Record<string, number> = boss ? { open: live.length } : { todo: todo.length, mine: marked.length, open: live.length }
  const show = (k: string) => { setTab(k); setStation(null) }
  // Beside the list: what each person can plan around. The owner has the page menu there instead.
  const next = !open.data || me.role === 'admin' ? null : boss
    ? <Queue title="Waiting longest" list={longestWaiting(live, 5)} none="Nothing is waiting." note={o => `${STEPS[at(o)].name.toLowerCase()} for ${hours(waitingHours(o))}`} open={setSel} />
    : mine === 0 ? <Queue title="Waiting for print" list={live.filter(o => at(o) === 1)} none="Print has nothing waiting from you." note={o => `for ${hours(waitingHours(o))}`} />
      : <Queue title="Coming to you next" list={comingTo(live, mine)} none="Nothing is on its way to you." note={o => `at ${STEPS[at(o)].name.toLowerCase()}`} />
  const picked = (open.data || []).find(o => o.id === sel)

  return <>
    <div className="head first"><div><h1>{boss ? 'Orders' : STEPS[mine].name}</h1>{!boss && <p className="under">Mark each order done when your part is finished.</p>}</div>{boss && !adding && <button className="go" onClick={() => setAdding(true)}>Add order</button>}</div>
    {boss && adding && <AddOrders changed={changed} />}
    {boss || tab === 'open' ? <Floor list={live} station={past ? null : station} pick={i => { setStation(station === i && !past ? null : i); if (past || tab !== 'open') setTab('open') }} />
      : <section className={'mine c-' + STEPS[mine].key}><div><b>{num(sum(todo))}</b><span>{todo.length ? `pieces waiting for you, in ${num(todo.length)} ${todo.length === 1 ? 'order' : 'orders'}` : 'Nothing is waiting for you'}</span></div><div><b>{num(sum(marked))}</b><span>{mine === 2 ? 'finished today' : 'marked today, still in production'}</span></div></section>}
    <div className="tools"><div className={'tabs' + (side ? ' in-side' : '')} role="group" aria-label="Show">{tabs.map(([k, n]) => <button key={k} aria-pressed={tab === k} onClick={() => show(k)}>{n}</button>)}</div>
      <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Customer or order number" aria-label="Search orders" /></div>
    {past ? <Past key={tab} kind={tab as 'finished' | 'cancelled'} search={search} bump={bump} me={me} people={people} changed={changed} />
      : open.error && !open.data ? <Failed error={open.error} retry={reload} />
        : !open.data ? <p className="loading" role="status">Loading orders</p>
          : <>{open.error && <p className="stale" role="status">This list may be out of date. {open.error}</p>}
            {list.length ? <Rows orders={list} me={me} open={boss ? setSel : undefined} changed={changed} /> : <Nothing tab={tab} search={q} boss={boss} mine={mine} station={station} />}</>}
    {!boss && tab === 'todo' && next && <div className="panel phone">{next}</div>}
    {side && createPortal(<><div className="views" role="group" aria-label="Show">{tabs.map(([k, n]) => <button key={k} aria-pressed={tab === k} onClick={() => show(k)}><Icon name={n} /><span>{n}</span>{count[k] > 0 && <b>{num(count[k])}</b>}</button>)}</div>{next}</>, side)}
    {picked && <Detail key={picked.id} o={picked} me={me} people={people} close={() => setSel(null)} changed={changed} />}
  </>
}

function Queue({ title, list, none, note, open }: { title: string; list: Order[]; none: string; note: (o: Order) => string; open?: (id: string) => void }) {
  const line = (o: Order): ReactNode => <><i className={'dot c-' + STEPS[at(o)].key} /><strong>{name(o)}</strong><small>{pcs(o.pieces)}, {note(o)}</small></>
  return <section className="queue"><h2>{title}</h2>{list.length ? <><ul>{list.slice(0, 5).map(o => <li key={o.id}>{open ? <button onClick={() => open(o.id)}>{line(o)}</button> : <div>{line(o)}</div>}</li>)}</ul>
    {list.length > 5 && <p>and {num(list.length - 5)} more, {pcs(sum(list.slice(5)))}</p>}</> : <p>{none}</p>}</section>
}

function Nothing({ tab, search, boss, mine, station }: { tab: string; search: string; boss: boolean; mine: number; station: number | null }) {
  if (search) return <Empty title="No order matches">Check the spelling, or clear the search.</Empty>
  if (station !== null) return <Empty title={`Nothing at ${STEPS[station].name.toLowerCase()}`}>No order is waiting on this step.</Empty>
  if (tab === 'mine') return <Empty title="Nothing marked today">Orders you mark done show up here, so you can undo a mistake.</Empty>
  if (tab === 'todo') return <Empty title="All caught up">{mine === 0 ? 'New orders show up here by themselves.' : `Orders show up here once ${STEPS[mine - 1].name.toLowerCase()} is done.`}</Empty>
  return <Empty title="No orders in production">{boss ? 'Add a customer and the number of pieces above.' : 'New orders show up here by themselves.'}</Empty>
}

function AddOrders({ changed }: { changed: () => void }) {
  const toast = useToast()
  const [customer, setCustomer] = useState(''); const [pieces, setPieces] = useState(''); const [notes, setNotes] = useState('')
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  const ids = useRef(new Map<string, string>())     // a retry after a lost connection sends the same id, so no order is added twice
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return
    if (!customer.trim()) { setError('Enter the customer.'); first.current?.focus(); return }
    let lines = [{ customer: customer.trim(), pieces: Number(pieces) }]
    if (!pieces.trim()) { const r = parseLines(customer); if (r.bad) { setError(`Enter the pieces for ${r.bad}.`); return } lines = r.lines }
    if (!lines.length || lines.some(l => !Number.isInteger(l.pieces) || l.pieces < 1)) { setError('Pieces must be a whole number, 1 or more.'); return }
    setBusy(true); setError('')
    const left = [...lines]
    try {
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i], k = `${i}|${l.customer}|${l.pieces}|${notes}`
        if (!ids.current.has(k)) ids.current.set(k, crypto.randomUUID())
        await addOrder(ids.current.get(k)!, l.customer, l.pieces, notes)
        left.shift()
      }
      ids.current.clear(); setCustomer(''); setPieces(''); setNotes(''); first.current?.focus()
      toast({ text: lines.length > 1 ? `${lines.length} orders added` : `${lines[0].customer} added` })
    } catch (x) { setError(explain(x) + (left.length < lines.length ? ' Some were saved. Press Add order again to finish; nothing is added twice.' : '')) }
    setBusy(false); changed()
  }
  return <form className="add" onSubmit={submit} noValidate>
    <label className="c">Customer<input ref={first} value={customer} onChange={e => { setCustomer(e.target.value); setError('') }} maxLength={2000} autoComplete="off"
      onPaste={e => { const t = e.clipboardData.getData('text').trim(); if (t.includes('\n')) { e.preventDefault(); setCustomer(t.replace(/\s*\n+\s*/g, ', ')) } }} /></label>
    <label className="p">Pieces<input value={pieces} onChange={e => { setPieces(e.target.value); setError('') }} type="number" inputMode="numeric" min={1} /></label>
    <label className="o">Notes (optional)<input value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} autoComplete="off" /></label>
    <button className="go" disabled={busy}>{busy ? 'Adding' : 'Add order'}</button>
    {error ? <p className="error" role="alert">{error}</p> : <p className="hint">For several at once, type them under Customer: Riverside School 100, Hilltop Club 150</p>}
  </form>
}

function Track({ o }: { o: Order }) {
  const now = at(o)
  return <ol className="track">{STEPS.map((s, i) => { const t = doneAt(o, s.key)
    return <li key={s.key} className={`t-${s.key} ${t ? 'done' : i === now && !o.cancelled_at ? 'now' : ''}`}><i>{t && <Tick />}</i><span>{s.name}</span><small>{t ? when(t) : i === now && !o.cancelled_at ? 'Here now' : '\u00a0'}</small></li> })}</ol>
}

function Rows({ orders, me, open, changed }: { orders: Order[]; me: Staff; open?: (id: string) => void; changed: () => void }) {
  const toast = useToast(); const { busy, go } = useAction()
  const mine = STEPS.findIndex(s => s.role === me.role)
  const mark = (o: Order, done: boolean) => go(o.id, async () => {
    const s = STEPS[mine]
    await setStep(o.id, s.key, done); changed()
    toast({ text: `${name(o)}: ${s.name.toLowerCase()} ${done ? 'done' : 'is not done'}`, undo: async () => { await setStep(o.id, s.key, !done); changed() } })
  })
  return <ul className="rows panel">{orders.map(o => { const late = daysSince(o.order_day), i = at(o)
    const undo = mine >= 0 && i === mine + 1 && doneBy(o, STEPS[mine].key) === me.user_id
    const body = <><span className="no">#{o.order_no}</span><strong>{name(o)}</strong><span className="q">{pcs(o.pieces)}</span></>
    return <li key={o.id}><div className="who">{open ? <button className="name" onClick={() => open(o.id)}>{body}</button> : <div className="name">{body}</div>}
      <p>{i < 3 && late > 0 && !o.cancelled_at && <em>{late === 1 ? 'Since yesterday' : `${late} days old`}</em>}{o.notes && <span>{o.notes}</span>}</p></div>
      <Track o={o} />
      {mine >= 0 && <div className="do">{i === mine ? <button className="go" disabled={busy === o.id} onClick={() => mark(o, true)}>{STEPS[mine].name} done</button> : undo ? <button disabled={busy === o.id} onClick={() => mark(o, false)}>Undo</button> : null}</div>}</li> })}</ul>
}

function Past({ kind, search, bump, me, people, changed }: { kind: 'finished' | 'cancelled'; search: string; bump: number; me: Staff; people: Map<string, string>; changed: () => void }) {
  const [term, setTerm] = useState(search); const [pages, setPages] = useState(1); const [sel, setSel] = useState<string | null>(null)
  useEffect(() => { const t = setTimeout(() => { setTerm(search); setPages(1) }, 300); return () => clearTimeout(t) }, [search])
  const r = useLoad(async () => { const P = await Promise.all(Array.from({ length: pages }, (_, i) => pastOrders(kind, term, i))); return { rows: [...new Map(P.flatMap(p => p.slice(0, PAGE)).map(o => [o.id, o])).values()], more: P[P.length - 1].length > PAGE } }, [kind, term, pages, bump])
  if (r.error && !r.data) return <Failed error={r.error} retry={r.reload} />
  if (!r.data) return <p className="loading" role="status">Loading orders</p>
  const o = r.data.rows.find(x => x.id === sel)
  return <>{r.data.rows.length ? <Rows orders={r.data.rows} me={me} open={setSel} changed={changed} /> : <Empty title={term ? 'No order matches' : kind === 'finished' ? 'Nothing finished yet' : 'Nothing cancelled'}>{term ? 'Check the spelling, or clear the search.' : kind === 'finished' ? 'Orders move here once heat press is done.' : 'Cancelled orders are kept here and can be restored.'}</Empty>}
    {r.data.more && <button className="more" onClick={() => setPages(p => p + 1)}>Show more</button>}
    {o && <Detail key={o.id} o={o} me={me} people={people} close={() => setSel(null)} changed={changed} />}</>
}

function Detail({ o, me, people, close, changed }: { o: Order; me: Staff; people: Map<string, string>; close: () => void; changed: () => void }) {
  const toast = useToast(); const { busy, go } = useAction()
  const [edit, setEdit] = useState(false); const [error, setError] = useState('')
  const who = (id: string | null) => (id && people.get(id)) || 'Someone'
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const v = new FormData(e.currentTarget), c = String(v.get('customer')).trim(), p = Number(v.get('pieces'))
    if (!c) return setError('Enter the customer.')
    if (!Number.isInteger(p) || p < 1) return setError('Pieces must be a whole number, 1 or more.')
    go('save', async () => { await editOrder(o.id, c, p, String(v.get('notes'))); changed(); close(); toast({ text: 'Changes saved' }) })
  }
  const cancel = (yes: boolean) => go('cancel', async () => { await cancelOrder(o.id, yes); changed(); close(); toast({ text: `#${o.order_no} ${yes ? 'cancelled' : 'restored'}`, undo: async () => { await cancelOrder(o.id, !yes); changed() } }) })
  const step = (i: number, done: boolean) => go('step', async () => { await setStep(o.id, STEPS[i].key, done); changed() })
  const n = at(o)
  return <Dialog title={`Order #${o.order_no}`} onClose={close}>{edit ? <form onSubmit={save} noValidate>
    <label>Customer<input name="customer" defaultValue={name(o)} maxLength={120} /></label><label>Pieces<input name="pieces" type="number" inputMode="numeric" min={1} defaultValue={o.pieces} /></label><label>Notes<textarea name="notes" defaultValue={o.notes} maxLength={2000} rows={3} /></label>
    {error && <p className="error" role="alert">{error}</p>}<div className="acts"><button type="button" onClick={() => setEdit(false)}>Back</button><button className="go" disabled={!!busy}>Save changes</button></div></form>
    : <><p className="big">{name(o)}<span>{pcs(o.pieces)}</span></p><Track o={o} /><dl><dt>Added</dt><dd>{dayName(o.order_day)}, {clock(o.created_at)}, {who(o.created_by)}</dd>
      {STEPS.filter(s => doneAt(o, s.key)).map(s => <div key={s.key}><dt>{s.name}</dt><dd>{dayName(dayOf(doneAt(o, s.key)!))}, {clock(doneAt(o, s.key)!)}, {who(doneBy(o, s.key))}</dd></div>)}
      {o.cancelled_at && <div><dt>Cancelled</dt><dd>{dayName(dayOf(o.cancelled_at))}, {clock(o.cancelled_at)}, {who(o.cancelled_by)}</dd></div>}{o.notes && <div><dt>Notes</dt><dd>{o.notes}</dd></div>}</dl>
      <div className="acts">{o.cancelled_at ? <button className="go" disabled={!!busy} onClick={() => cancel(false)}>Restore order</button> : <>
        <button onClick={() => setEdit(true)}>Edit</button>
        {me.role === 'admin' && n < 3 && <button disabled={!!busy} onClick={() => step(n, true)}>Mark {STEPS[n].name.toLowerCase()} done</button>}
        {me.role === 'admin' && n > 0 && <button disabled={!!busy} onClick={() => step(n - 1, false)}>Undo {STEPS[n - 1].name.toLowerCase()}</button>}
        <button className="danger" disabled={!!busy} onClick={() => cancel(true)}>Cancel order</button></>}</div></>}</Dialog>
}
