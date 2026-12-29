import { useEffect, useState } from 'react'
import { allCustomers, allOrders, at, demo, STEPS } from './db'
import { customerTotals } from './stats'
import { dayName, dayOf, num, pcs, saveCsv } from './util'
import { Dialog, Empty, Failed, useLoad } from './ui'

const SORTS = { pieces: 'Most pieces', last: 'Latest order', open: 'Most in production', name: 'Name' }
export function Customers({ add }: { add: () => void }) {
  const r = useLoad(async () => { const [o, c] = await Promise.all([allOrders(), allCustomers()]); return { orders: o, rows: customerTotals(o, c) } }, [])
  const [search, setSearch] = useState(''); const [sort, setSort] = useState<keyof typeof SORTS>('pieces'); const [sel, setSel] = useState<number | null>(null); const [show, setShow] = useState(100)
  const reload = r.reload
  useEffect(() => { addEventListener('focus', reload); return () => removeEventListener('focus', reload) }, [reload])
  if (r.error && !r.data) return <Failed error={r.error} retry={reload} />
  if (!r.data) return <p className="loading" role="status">Loading customers</p>
  const q = search.trim().toLowerCase(), { rows, orders } = r.data
  const list = rows.filter(c => c.name.toLowerCase().includes(q)).sort((a, b) => (sort === 'name' ? 0 : sort === 'last' ? b.last.localeCompare(a.last) : b[sort] - a[sort]) || a.name.localeCompare(b.name))
  const c = rows.find(x => x.id === sel), theirs = c ? orders.filter(o => o.customer_id === c.id).sort((a, b) => b.order_no - a.order_no) : []
  return <><div className="head first"><div><h1>Customers</h1><p className="under">{num(rows.length)} {rows.length === 1 ? 'customer' : 'customers'}. New ones are saved by themselves when an order is added.</p></div>
    {!demo && rows.length > 0 && <button onClick={() => saveCsv(`protrack-customers-${dayOf()}.csv`, [['Customer', 'Orders', 'Pieces', 'In production', 'Latest order'], ...list.map(x => [x.name, x.orders, x.pieces, x.open, x.last])])}>Export CSV</button>}</div>
    {!rows.length ? <div className="panel"><Empty title="No customers yet">Add an order and its customer is saved here.</Empty><button className="go" onClick={add}>Add order</button></div> : <>
      <div className="tools"><input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Customer name" aria-label="Search customers" /><select aria-label="Sort by" value={sort} onChange={e => setSort(e.target.value as keyof typeof SORTS)}>{Object.entries(SORTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
      <div className="panel flush">{list.length ? <table className="data"><thead><tr><th>Customer</th><th>Orders</th><th>Pieces</th><th>In production</th><th>Latest order</th></tr></thead>
        <tbody>{list.slice(0, show).map(x => <tr key={x.id}><td><button onClick={() => setSel(x.id)}>{x.name}</button></td><td data-l="Orders">{num(x.orders)}</td><td data-l="Pieces">{num(x.pieces)}</td><td data-l="In production">{num(x.open)}</td><td data-l="Latest order">{x.last ? dayName(x.last) : 'None'}</td></tr>)}</tbody></table>
        : <Empty title="No customer matches">Check the spelling, or clear the search.</Empty>}</div>
      {list.length > show && <button className="more" onClick={() => setShow(show + 100)}>Show more</button>}</>}
    {c && <Dialog title={c.name} onClose={() => setSel(null)}><dl className="kpis small"><div><dt>Pieces</dt><dd>{num(c.pieces)}</dd></div><div><dt>Orders</dt><dd>{num(c.orders)}</dd></div><div><dt>In production</dt><dd>{num(c.open)}</dd></div></dl>
      <ul className="lines">{theirs.slice(0, 20).map(o => { const i = at(o as any); return <li key={o.id}><div><strong>#{o.order_no}, {pcs(o.pieces)}</strong><small>{dayName(o.order_day)}</small></div><div className="r"><strong>{o.cancelled_at ? 'Cancelled' : i === 3 ? 'Finished' : <><i className={'dot c-' + STEPS[i].key} />{STEPS[i].name}</>}</strong></div></li> })}</ul>
      {theirs.length > 20 && <p className="hint">Showing the latest 20 of {num(theirs.length)} orders.</p>}</Dialog>}</>
}
