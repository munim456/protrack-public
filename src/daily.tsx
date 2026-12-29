import { useEffect, useState } from 'react'
import { demo, totals, watch } from './db'
import { dayName, dayOf, num, saveCsv, shift } from './util'
import { Failed, useLoad } from './ui'

export function Daily() {
  const today = dayOf()
  const [day, setDay] = useState(today)
  const [span, setSpan] = useState(14)
  const from = shift(today, 1 - span)
  const r = useLoad(() => totals(day < from ? day : from, today), [day < from ? day : from, today])
  const reload = r.reload
  useEffect(() => {
    const stop = watch('daily', 'orders', reload)
    const t = setInterval(reload, 60000)
    return () => { stop(); clearInterval(t) }
  }, [reload])
  if (r.error && !r.data) return <Failed error={r.error} retry={reload} />
  if (!r.data) return <p className="loading" role="status">Loading totals</p>
  const d = r.data.find(x => x.day === day) || { day, orders: 0, pieces: 0, completed_pieces: 0, pending_pieces: 0, finished_pieces: 0 }
  const list = r.data.filter(x => x.day >= from), max = Math.max(1, ...list.map(x => x.pieces))
  return <><div className="head first"><div><p className="under">Daily totals</p><h1>{dayName(day)}</h1></div><div className="step"><button aria-label="Previous day" onClick={() => setDay(shift(day, -1))}>Previous</button><input type="date" aria-label="Day" value={day} max={today} onChange={e => e.target.value && e.target.value <= today && setDay(e.target.value)} /><button disabled={day >= today} onClick={() => setDay(shift(day, 1))}>Next</button></div></div>
    <section className="panel"><div className="figures"><div><b>{num(d.pieces)}</b><span>pieces ordered in {num(d.orders)} {d.orders === 1 ? 'order' : 'orders'}</span></div><div><b>{num(d.completed_pieces)}</b><span>of those completed</span></div><div><b>{num(d.pending_pieces)}</b><span>of those still pending</span></div></div>
    <p className="under">Heat press finished {num(d.finished_pieces)} pieces on this day, including orders from earlier days.</p></section>
    <section className="panel"><div className="head"><div><h2>By day</h2><p className="key"><span><i className="k0" />Ordered</span><span><i className="k2" />Completed</span></p></div><div className="step"><select aria-label="Period" value={span} onChange={e => setSpan(Number(e.target.value))}><option value={14}>Last 14 days</option><option value={31}>Last 31 days</option><option value={90}>Last 90 days</option></select>
      {!demo && <button onClick={() => saveCsv(`protrack-daily-${today}.csv`, [['Day', 'Orders', 'Pieces ordered', 'Completed', 'Pending', 'Finished on this day'], ...list.map(x => [x.day, x.orders, x.pieces, x.completed_pieces, x.pending_pieces, x.finished_pieces])])}>Export CSV</button>}</div></div>
    <ul className="days">{list.map(x => <li key={x.day}><button aria-pressed={x.day === day} onClick={() => { setDay(x.day); scrollTo({ top: 0 }) }}><span>{dayName(x.day)}</span><i style={{ width: `${(x.pieces / max) * 100}%` }}><u style={{ width: x.pieces ? `${(x.completed_pieces / x.pieces) * 100}%` : 0 }} /></i><span className="r">{x.pieces ? `${num(x.completed_pieces)} of ${num(x.pieces)}` : 'No orders'}</span></button></li>)}</ul></section></>
}
