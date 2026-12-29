import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configured, countWaiting, db, demo, getMe, ROLES, watch, type Staff } from './db'
import { AuthPages, NewPassword } from './auth'
import { Orders, type Start } from './orders'
import { Overview } from './overview'
import { Customers } from './customers'
import { Icon } from './icons'
import { Install } from './install'
import { Daily } from './daily'
import { StaffPage } from './staff'
import { History } from './history'
import { Dialog, Empty, Mark } from './ui'
import { initials } from './util'

const PAGES = [{ path: '/', name: 'Overview' }, { path: '/orders', name: 'Orders' }, { path: '/customers', name: 'Customers' }, { path: '/daily', name: 'Daily totals' }, { path: '/staff', name: 'Staff' }, { path: '/history', name: 'History' }]
const DOCK = 4   // pages in the phone's bottom bar; the rest are under More

export function usePath() {
  const [path, set] = useState(demo ? '/' : location.pathname)
  useEffect(() => { const f = () => set(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  const go = useCallback((to: string) => { if (!demo) history.pushState(null, '', to); set(to); scrollTo(0, 0) }, [])
  return [path, go] as const
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>()
  const [me, setMe] = useState<Staff | null | undefined>()
  const [failed, setFailed] = useState(false)
  const [recover, setRecover] = useState(false)
  const [account, setAccount] = useState(false)
  const [side, setSide] = useState<HTMLElement | null>(null)
  const [more, setMore] = useState(false)
  const [waiting, setWaiting] = useState(0)
  const [start, setStart] = useState<Start>({})
  const [path, go] = usePath()
  const uid = session?.user.id

  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, s) => { if (event === 'PASSWORD_RECOVERY') setRecover(true); if (event === 'SIGNED_OUT') { setMe(undefined); setRecover(false); setAccount(false) } setSession(s) })
    return () => data.subscription.unsubscribe()
  }, [])
  const loadMe = useCallback(async () => {
    if (!uid) return
    try { const s = await getMe(uid); setMe(s); setFailed(false); if (s?.active && s.role === 'admin') setWaiting(await countWaiting()) } catch { setFailed(true) }
  }, [uid])
  useEffect(() => {
    if (!uid) return
    loadMe()
    const stop = watch('staff-' + uid, 'staff', loadMe)
    const t = setInterval(loadMe, 60000)
    addEventListener('focus', loadMe)
    return () => { stop(); clearInterval(t); removeEventListener('focus', loadMe) }
  }, [uid, loadMe])

  if (!configured) return <Empty title="ProTrack is not connected yet">Add the Supabase address and publishable key, then build the site again.</Empty>
  if (session === undefined) return <div className="boot" role="status">Loading ProTrack</div>
  if (!session) return <AuthPages path={path} go={go} />
  if (recover) return <NewPassword done={() => { setRecover(false); go('/') }} />
  if (me === undefined) return <div className="boot" role="status">{failed ? <>Could not reach ProTrack. <button onClick={loadMe}>Try again</button></> : 'Loading ProTrack'}</div>
  const out = () => db.auth.signOut({ scope: 'local' })
  if (!me?.active || !me.role) return <div className="hold"><p className="brand"><Mark />ProTrack</p>
    <h1>{me?.role ? 'Your account is switched off' : 'Waiting for the owner'}</h1>
    <p>{me?.role ? 'Ask the owner to switch it back on.' : `Thanks, ${me?.full_name || 'you'}. The owner needs to approve your account before you can see orders. This page opens by itself once they do.`}</p>
    <button onClick={out}>Sign out</button></div>

  const boss = me.role === 'admin'
  const pages = boss ? PAGES : [{ path: '/', name: 'Orders' }]
  const page = pages.find(p => p.path === path) || pages[0]
  const to = (path: string, with_: Start = {}) => { setStart(with_); setMore(false); go(path) }
  const link = (p: { path: string; name: string }) => <a key={p.path} href={p.path} onClick={(e: MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); to(p.path) }} aria-current={p === page ? 'page' : undefined}><Icon name={p.name} /><span>{p.name}</span>{p.path === '/staff' && waiting > 0 && <b aria-label={`${waiting} waiting for approval`}>{waiting}</b>}</a>
  const mine = <button className="me" onClick={() => setAccount(true)}><i aria-hidden="true">{initials(me.full_name)}</i><span><strong>{me.full_name}</strong><small>{ROLES[me.role]}</small></span></button>
  return <div className={'app' + (boss ? ' boss' : '')}>
    <header className="side"><a className="brand" href="/" onClick={e => { e.preventDefault(); to('/') }}><Mark />ProTrack</a>
      {boss && <nav aria-label="Pages">{pages.map(link)}</nav>}{!boss && <div className="slot" ref={setSide} />}{mine}</header>
    <main key={me.user_id + me.role + page.path}>
      {page.name === 'Overview' && <Overview waiting={waiting} go={to} open={s => to('/orders', s)} />}
      {page.name === 'Orders' && <Orders key={JSON.stringify(start)} me={me} start={start} side={boss ? null : side} />}
      {page.path === '/customers' && <Customers add={() => to('/orders', { add: true })} />}
      {page.path === '/daily' && <Daily />}{page.path === '/staff' && <StaffPage me={me} changed={loadMe} />}{page.path === '/history' && <History />}</main>
    {boss && <nav className="dock" aria-label="Pages">{pages.slice(0, DOCK).map(link)}<button aria-current={pages.indexOf(page) >= DOCK ? 'page' : undefined} onClick={() => setMore(true)}><Icon name="More" /><span>More</span>{waiting > 0 && <b aria-label={`${waiting} waiting for approval`}>{waiting}</b>}</button></nav>}
    {more && <Dialog title="More" onClose={() => setMore(false)}><nav className="sheet-nav" aria-label="More pages">{pages.slice(DOCK).map(link)}</nav></Dialog>}
    {account && <Dialog title="Your account" onClose={() => setAccount(false)}><dl><dt>Name</dt><dd>{me.full_name}</dd><dt>Role</dt><dd>{ROLES[me.role]}</dd><dt>Email</dt><dd>{session.user.email}</dd></dl><Install />
      <div className="acts"><button onClick={() => { setAccount(false); setRecover(true) }}>Change password</button><button onClick={out}>Sign out</button></div></Dialog>}
  </div>
}
