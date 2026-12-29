import { useState } from 'react'
import { allStaff, ROLES, setStaff, type Role, type Staff } from './db'
import { dayName, dayOf } from './util'
import { Empty, Failed, useAction, useLoad, useToast } from './ui'

export function StaffPage({ me, changed }: { me: Staff; changed: () => void }) {
  const r = useLoad(allStaff, [me]); const toast = useToast(); const { busy, go } = useAction()
  const [roles, setRoles] = useState<Record<string, Role>>({})
  if (r.error && !r.data) return <Failed error={r.error} retry={r.reload} />
  if (!r.data) return <p className="loading" role="status">Loading staff</p>
  const save = (s: Staff, role: Role, active: boolean, text: string) => go(s.user_id, async () => {
    await setStaff(s.user_id, role, active); await r.reload(); changed()
    toast({ text, undo: s.role ? async () => { await setStaff(s.user_id, s.role!, s.active); await r.reload(); changed() } : undefined })
  })
  const pick = (s: Staff, value: Role, on: (r: Role) => void) => <select aria-label={`Role for ${s.full_name}`} value={value} disabled={busy === s.user_id} onChange={e => on(e.target.value as Role)}>{(Object.keys(ROLES) as Role[]).map(k => <option key={k} value={k}>{ROLES[k]}</option>)}</select>
  const wait = r.data.filter(s => !s.role), on = r.data.filter(s => s.role && s.active), off = r.data.filter(s => s.role && !s.active)
  return <><div className="head first"><div><h1>Staff</h1><p className="under">Who can use ProTrack, and which step they mark done.</p></div></div>
    <section className="group panel"><h2>Waiting for approval</h2>{wait.length ? <ul className="people">{wait.map(s => { const role = roles[s.user_id] || s.requested_role || 'designer'
      return <li key={s.user_id}><div><strong>{s.full_name}</strong><small>{s.requested_role ? `Asked to be ${ROLES[s.requested_role]}` : 'Did not choose a job'}, {dayName(dayOf(s.created_at)).replace(/^[TY]/, c => c.toLowerCase())}</small></div>{pick(s, role, v => setRoles({ ...roles, [s.user_id]: v }))}<span className="acts"><button className="go" disabled={busy === s.user_id} onClick={() => save(s, role, true, `${s.full_name} approved as ${ROLES[role]}`)}>Approve</button><button disabled={busy === s.user_id} onClick={() => save(s, role, false, `${s.full_name} declined`)}>Decline</button></span></li> })}</ul>
      : <Empty title="Nobody is waiting">Staff create an account on the sign-in page. They show up here for you to approve.</Empty>}</section>
    <section className="group panel"><h2>Working now</h2><ul className="people">{on.map(s => <li key={s.user_id}><div><strong>{s.full_name}</strong><small>{s.user_id === me.user_id ? 'You' : `Joined ${dayName(dayOf(s.created_at)).replace(/^[TY]/, c => c.toLowerCase())}`}</small></div>{s.user_id === me.user_id ? <span>{ROLES[s.role!]}</span> : pick(s, s.role!, v => save(s, v, true, `${s.full_name} is now ${ROLES[v]}`))}<span className="acts">{s.user_id !== me.user_id && <button className="danger" disabled={busy === s.user_id} onClick={() => save(s, s.role!, false, `${s.full_name} switched off`)}>Switch off</button>}</span></li>)}</ul></section>
    {off.length > 0 && <section className="group panel"><h2>Switched off</h2><ul className="people">{off.map(s => <li key={s.user_id}><div><strong>{s.full_name}</strong><small>Cannot see or change anything</small></div><span>{ROLES[s.role!]}</span><span className="acts"><button disabled={busy === s.user_id} onClick={() => save(s, s.role!, true, `${s.full_name} switched on`)}>Switch on</button></span></li>)}</ul></section>}</>
}
