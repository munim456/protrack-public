import { useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { db, explain, ROLES, STEPS, type Role } from './db'
import { Mark, useToast } from './ui'

/** The three step colours overprinted, like a press proof. */
const Proof = () => <svg className="proof" viewBox="0 0 600 600" aria-hidden="true"><g><circle cx="300" cy="200" r="170" fill="var(--c1)" /><circle cx="205" cy="365" r="170" fill="var(--c2)" /><circle cx="395" cy="365" r="170" fill="var(--c3)" /></g></svg>
function Frame({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return <div className="auth"><aside><Proof /><p className="brand"><Mark />ProTrack</p>
    <h2>Every order, from design to heat press.</h2>
    <div className="about"><p>One place for the whole floor. Orders move to the next person the moment a step is marked done, and every change is kept with a name and a time.</p>
      <ol className="line" aria-label="Production steps">{STEPS.map(s => <li key={s.key} className={'t-' + s.key}>{s.name}</li>)}</ol></div></aside>
    <section><div><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}{children}</div></section></div>
}
function useForm(fn: (v: Record<string, string>) => Promise<void>) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (busy) return
    setBusy(true); setError('')
    try { await fn(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>) } catch (x) { setError(typeof x === 'string' ? x : explain(x)) } finally { setBusy(false) }
  }
  return { error, busy, submit }
}
const ok = async (p: Promise<{ error: unknown }>) => { const { error } = await p; if (error) throw error }

export function AuthPages({ path, go }: { path: string; go: (p: string) => void }) {
  const to = (p: string) => ({ href: p, onClick: (e: MouseEvent) => { e.preventDefault(); go(p) } })
  if (path === '/create-account') return <SignUp to={to} />
  if (path === '/forgot-password') return <Forgot to={to} />
  return <SignIn to={to} />
}
type To = { to: (p: string) => { href: string; onClick: (e: MouseEvent) => void } }

function SignIn({ to }: To) {
  const f = useForm(v => ok(db.auth.signInWithPassword({ email: v.email.trim(), password: v.password })))
  return <Frame title="Sign in"><form onSubmit={f.submit}>
    <label>Email<input name="email" type="email" autoComplete="username" required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
    {f.error && <p className="error" role="alert">{f.error}</p>}
    <button className="go" disabled={f.busy}>{f.busy ? 'Signing in' : 'Sign in'}</button></form>
    <p className="links"><a {...to('/forgot-password')}>Forgot your password?</a><a {...to('/create-account')}>Create account</a></p></Frame>
}
function SignUp({ to }: To) {
  const [sent, setSent] = useState('')
  const f = useForm(async v => {
    if (v.password.length < 8) throw 'Choose a longer password, at least 8 characters.'
    if (v.password !== v.again) throw 'The two passwords do not match.'
    const { data, error } = await db.auth.signUp({ email: v.email.trim(), password: v.password, options: { emailRedirectTo: location.origin, data: { full_name: v.name.trim(), role: v.role } } })
    if (error) throw error
    if (!data.session) setSent(v.email)
  })
  if (sent) return <Frame title="Check your email" lead={`We sent a link to ${sent}. Open it to confirm your account. The owner then approves you.`}><p className="links"><a {...to('/')}>Back to sign in</a></p></Frame>
  return <Frame title="Create account" lead="The owner approves each new account."><form onSubmit={f.submit}>
    <label>Full name<input name="name" autoComplete="name" maxLength={120} required /></label>
    <label>Your job<select name="role" required defaultValue=""><option value="" disabled>Choose your job</option>{(['manager', 'designer', 'printer', 'heatpress'] as Role[]).map(r => <option key={r} value={r}>{ROLES[r]}</option>)}</select></label>
    <label>Email<input name="email" type="email" autoComplete="username" required /></label>
    <label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
    <label>Password again<input name="again" type="password" autoComplete="new-password" required /></label>
    {f.error && <p className="error" role="alert">{f.error}</p>}
    <button className="go" disabled={f.busy}>{f.busy ? 'Creating account' : 'Create account'}</button></form>
    <p className="links"><a {...to('/')}>Already have an account? Sign in</a></p></Frame>
}
function Forgot({ to }: To) {
  const [sent, setSent] = useState(false)
  const f = useForm(async v => { await ok(db.auth.resetPasswordForEmail(v.email.trim(), { redirectTo: location.origin })); setSent(true) })
  return <Frame title="Reset your password" lead={sent ? 'If that email has an account, a reset link is on its way. Open it on this device.' : 'Enter your email and we will send you a link.'}>
    {!sent && <form onSubmit={f.submit}><label>Email<input name="email" type="email" autoComplete="username" required /></label>
      {f.error && <p className="error" role="alert">{f.error}</p>}<button className="go" disabled={f.busy}>Send link</button></form>}
    <p className="links"><a {...to('/')}>Back to sign in</a></p></Frame>
}
export function NewPassword({ done }: { done: () => void }) {
  const toast = useToast()
  const f = useForm(async v => {
    if (v.password.length < 8) throw 'Choose a longer password, at least 8 characters.'
    if (v.password !== v.again) throw 'The two passwords do not match.'
    await ok(db.auth.updateUser({ password: v.password })); toast({ text: 'Password changed' }); done()
  })
  return <Frame title="Choose a new password"><form onSubmit={f.submit}>
    <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
    <label>New password again<input name="again" type="password" autoComplete="new-password" required /></label>
    {f.error && <p className="error" role="alert">{f.error}</p>}
    <button className="go" disabled={f.busy}>Save password</button></form><p className="links"><button className="quiet" onClick={done}>Cancel</button></p></Frame>
}
