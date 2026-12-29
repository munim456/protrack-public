import { useEffect, useState } from 'react'
import { activity, allStaff, customerNames, recentOrders, ROLES, STEPS, totals, watch, at, type Order, type Total } from './db'
import { change, compare, hours, longestWaiting, niceMax, output, pace, waitingHours } from './stats'
import { dayName, dayOf, num, pcs, shift, sum, when } from './util'
import { describe } from './history'
import { Floor } from './floor'
import { Failed, useLoad } from './ui'

export function Overview({ waiting, open, go }: { waiting: number; open: (o: { station?: number; add?: boolean; search?: string }) => void; go: (to: string) => void }) {
  const today = dayOf(), month = shift(today, -29)
  const r = useLoad(async () => {
    const [orders, days, staff, log, names] = await Promise.all([recentOrders(month), totals(month, today), allStaff(), activity(), customerNames()])
    return { orders, days, staff, log, names: new Map(names.map(c => [c.id, c.name])) }
  }, [today])
  const reload = r.reload
  useEffect(() => {
    let t = 0
    const soon = () => { clearTimeout(t); t = window.setTimeout(reload, 800) }
    const stop = watch('overview', 'orders', soon), every = setInterval(reload, 300000)
    addEventListener('focus', soon); addEventListener('online', soon)
    return () => { clearTimeout(t); clearInterval(every); stop(); removeEventListener('focus', soon); removeEventListener('online', soon) }
  }, [reload])
  const date = new Date(today + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const head = <div className="head first"><div><h1>Overview</h1><p className="under">{date}</p></div><button className="go" onClick={() => open({ add: true })}>Add order</button></div>
  if (r.error && !r.data) return <>{head}<Failed error={r.error} retry={reload} /></>
  if (!r.data) return <>{head}<p className="loading" role="status">Loading overview</p></>

  const { orders, days, staff, log, names } = r.data
  const t = days.find(d => d.day === today), week = compare(days, 'pieces', today, 7), out = compare(days, 'finished_pieces', today, 7)
  const doneToday = orders.filter(o => o.press_done_at && dayOf(o.press_done_at) === today)
  const late = longestWaiting(orders, 6), speed = pace(orders), work = output(orders, staff, today)
  const people = new Map(staff.map(s => [s.user_id, s.full_name]))
  const by = new Map<number, { name: string; pieces: number; orders: number }>()
  for (const o of orders) if (o.order_day >= month) { const c = by.get(o.customer_id) || { name: o.customers?.name || 'Customer', pieces: 0, orders: 0 }; c.pieces += o.pieces; c.orders++; by.set(o.customer_id, c) }
  const top = [...by.values()].sort((a, b) => b.pieces - a.pieces).slice(0, 6)
  const slowest = Math.max(...speed.steps.map(s => s.hours || 0), .01)
  return <>{head}
    {r.error && <p className="stale" role="status">These figures may be out of date. {r.error}</p>}
    {waiting > 0 && <p className="notice"><span>{waiting === 1 ? '1 person is' : `${waiting} people are`} waiting for you to approve their account.</span><button onClick={() => go('/staff')}>Review</button></p>}
    <Floor list={orders} pick={i => open({ station: i })} />
    <dl className="kpis">
      <div><dt>Ordered today</dt><dd>{num(t?.pieces || 0)}</dd><p>pcs in {num(t?.orders || 0)} {t?.orders === 1 ? 'order' : 'orders'}</p></div>
      <div><dt>Finished today</dt><dd>{num(sum(doneToday))}</dd><p>pcs in {num(doneToday.length)} {doneToday.length === 1 ? 'order' : 'orders'}</p></div>
      <div><dt>Ordered in 7 days</dt><dd>{num(week.now)}</dd><p>{change(week.now, week.before)}</p></div>
      <div><dt>Finished in 7 days</dt><dd>{num(out.now)}</dd><p>{change(out.now, out.before)}</p></div>
    </dl>
    <div className="grid">
      <Chart days={days.filter(d => d.day > shift(today, -14)).sort((a, b) => a.day.localeCompare(b.day))} />
      <section className="panel narrow"><h2>Time at each step</h2><p className="under">{speed.count ? `The usual time over the last 30 days, from ${num(speed.count)} finished ${speed.count === 1 ? 'order' : 'orders'}.` : 'Shows up once an order is finished.'}</p>
        {speed.count > 0 && <><p className="total"><b>{hours(speed.total)}</b><span>from order to finished</span></p>
          <ul className="bars">{speed.steps.map(s => <li key={s.key}><span>{s.name}</span><strong>{hours(s.hours)}</strong><i><u className={'c-' + s.key} style={{ width: `${Math.max(1, ((s.hours || 0) / slowest) * 100)}%` }} /></i></li>)}</ul></>}</section>
      <section className="panel"><h2>Waiting longest</h2>{late.length ? <ul className="lines">{late.map(o => <Late key={o.id} o={o} open={() => open({ search: String(o.order_no) })} />)}</ul> : <p className="none">Nothing is waiting. Every order is finished.</p>}</section>
      <section className="panel"><h2>Staff today</h2>{work.length ? <ul className="lines">{work.map(w => <li key={w.id}><div><strong>{w.name}</strong><small>{w.role ? ROLES[w.role] : ''}</small></div><div className="r"><strong>{w.pieces ? pcs(w.pieces) : '0 pcs'}</strong><small>{w.orders ? `${num(w.orders)} marked done` : 'Nothing marked yet'}</small></div></li>)}</ul> : <p className="none">Approve a designer, printer or heat press operator to see their work here.</p>}</section>
      <section className="panel"><h2>Top customers</h2><p className="under">By pieces ordered in the last 30 days.</p>{top.length ? <ul className="bars">{top.map(c => <li key={c.name}><span>{c.name}</span><strong>{pcs(c.pieces)}</strong><i><u style={{ width: `${(c.pieces / top[0].pieces) * 100}%` }} /></i></li>)}</ul> : <p className="none">Shows up with your first order.</p>}
        <button className="quiet" onClick={() => go('/customers')}>All customers</button></section>
      <section className="panel"><h2>Latest activity</h2>{log.length ? <ol className="lines feed">{log.slice(0, 7).map(x => <li key={x.id}><span>{x.action !== 'staff signed up' && <strong>{x.actor ? people.get(x.actor) || 'Someone' : 'Supabase dashboard'} </strong>}{describe(x, id => names.get(id) || 'a customer')}</span><time dateTime={x.at}>{when(x.at)}</time></li>)}</ol> : <p className="none">Every change to an order shows up here.</p>}
        <button className="quiet" onClick={() => go('/history')}>Full history</button></section>
    </div></>
}

const Late = ({ o, open }: { o: Order; open: () => void }) => { const s = STEPS[at(o)]
  return <li><button onClick={open}><div><strong>{o.customers?.name}</strong><small>#{o.order_no}, {pcs(o.pieces)}</small></div><div className="r"><strong><i className={'dot c-' + s.key} />{s.name}</strong><small>for {hours(waitingHours(o))}</small></div></button></li> }

/** Two weeks of pieces ordered next to pieces finished. Hover, tap or tab to a day for its numbers. */
function Chart({ days }: { days: Total[] }) {
  const [on, setOn] = useState<number | null>(null)
  const max = niceMax(Math.max(...days.map(d => Math.max(d.pieces, d.finished_pieces)), 0)), d = on === null ? null : days[on]
  const short = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
  return <section className="panel wide"><div className="chart-head"><h2>Ordered and finished, last 14 days</h2><p className="key"><span><i className="k1" />Ordered</span><span><i className="k2" />Finished</span></p></div>
    <div className="chart" onMouseLeave={() => setOn(null)}>
      {[1, .5, 0].map(f => <span key={f} className="gl" style={{ bottom: `${f * 100}%` }}><em>{num(max * f)}</em></span>)}
      <div className="cols">{days.map((x, i) => <button key={x.day} className={on === i ? 'on' : ''} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)} aria-label={`${dayName(x.day)}: ${num(x.pieces)} pieces ordered, ${num(x.finished_pieces)} finished`}>
        <i className="k1" style={{ height: `${(x.pieces / max) * 100}%` }} /><i className="k2" style={{ height: `${(x.finished_pieces / max) * 100}%` }} /></button>)}</div>
      {d && on !== null && <div className="tip" style={{ left: `${((on + .5) / days.length) * 100}%`, translate: on < 4 ? '-12% 0' : on > days.length - 5 ? '-88% 0' : '-50% 0' }}><strong>{dayName(d.day)}</strong><span><i className="k1" /><b>{num(d.pieces)}</b> ordered</span><span><i className="k2" /><b>{num(d.finished_pieces)}</b> finished</span></div>}
    </div>
    <div className="xs" aria-hidden="true">{days.map((x, i) => <span key={x.day}>{(days.length - 1 - i) % 2 === 0 ? short(x.day) : ''}</span>)}</div>
    <details><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>Ordered</th><th>Finished</th></tr></thead><tbody>{[...days].reverse().map(x => <tr key={x.day}><td>{dayName(x.day)}</td><td>{num(x.pieces)}</td><td>{num(x.finished_pieces)}</td></tr>)}</tbody></table></details>
  </section>
}
