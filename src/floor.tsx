import type { Order } from './db'
import { hours, load } from './stats'
import { num } from './util'

const orders = (n: number) => `${num(n)} ${n === 1 ? 'order' : 'orders'}`
/** The production line: how much is waiting at each step, and how long the oldest has waited. */
export function Floor({ list, station = null, pick }: { list: Order[]; station?: number | null; pick?: (i: number) => void }) {
  const L = load(list), all = L.reduce((a, s) => a + s.pieces, 0)
  return <section className="floor" aria-label="Work waiting at each step">
    <div className="floor-top"><p><strong>{num(all)}</strong> pieces in production, {orders(L.reduce((a, s) => a + s.orders, 0))}</p></div>
    <div className="split" aria-hidden="true">{L.map(s => s.pieces > 0 && <i key={s.key} className={'c-' + s.key} style={{ flexGrow: s.pieces }} />)}</div>
    <div className="stations">{L.map((s, i) => { const inside = <><span className="n"><i className={'dot c-' + s.key} />{s.name}</span><b>{num(s.pieces)}</b><span>{s.orders ? `pcs in ${orders(s.orders)}` : 'Nothing waiting'}</span>{s.orders > 0 && <span className="wait">Longest wait {hours(s.oldest)}</span>}</>
      return pick ? <button key={s.key} aria-pressed={station === i} onClick={() => pick(i)}>{inside}</button> : <div key={s.key}>{inside}</div> })}</div>
  </section>
}
