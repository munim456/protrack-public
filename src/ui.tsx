import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { explain } from './db'

export const Mark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="6" fill="currentColor" /><path d="M7 23V9h5v7l6-4v4l7-4v11z" fill="none" stroke="var(--mark-line, #fff)" strokeWidth="2.4" strokeLinejoin="round" /></svg>
)
export const Tick = () => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>

type Note = { text: string; bad?: boolean; undo?: () => Promise<unknown> }
const Toasts = createContext<(n: Note) => void>(() => {})
export const useToast = () => useContext(Toasts)
export function ToastHost({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null)
  const timer = useRef(0)
  const show = useCallback((n: Note) => { clearTimeout(timer.current); setNote(n); timer.current = window.setTimeout(() => setNote(null), n.undo || n.bad ? 8000 : 4000) }, [])
  return <Toasts.Provider value={show}>{children}
    <div className={'toast' + (note?.bad ? ' bad' : '')} role={note?.bad ? 'alert' : 'status'} hidden={!note}>{note && <><span>{note.text}</span>
      {note.undo && <button onClick={() => { const u = note.undo!; setNote(null); u().catch(e => show({ text: explain(e), bad: true })) }}>Undo</button>}</>}</div>
  </Toasts.Provider>
}

/** Runs one action at a time and shows what went wrong in plain words. */
export function useAction() {
  const toast = useToast()
  const [busy, setBusy] = useState('')
  const lock = useRef(false)
  const go = useCallback(async (id: string, fn: () => Promise<unknown>) => {
    if (lock.current) return
    lock.current = true; setBusy(id)
    try { await fn() } catch (e) { toast({ text: explain(e), bad: true }) } finally { lock.current = false; setBusy('') }
  }, [toast])
  return { busy, go }
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose() }} onClick={e => { if (e.target === ref.current) onClose() }} aria-label={title}>
    <div className="sheet"><header><h2>{title}</h2><button className="quiet" onClick={onClose}>Close</button></header>{children}</div>
  </dialog>
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h2>{title}</h2><p>{children}</p></div>
export const Failed = ({ error, retry }: { error: string; retry: () => void }) => <div className="empty"><h2>Could not load this page</h2><p>{error}</p><button onClick={retry}>Try again</button></div>

/** Loads data, reloads when `deps` change, and keeps the old data on screen meanwhile. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const turn = useRef(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    const mine = ++turn.current
    try { const d = await load(); if (mine === turn.current) { setData(d); setError('') } } catch (e) { if (mine === turn.current) setError(explain(e)) }
  }, deps)
  useEffect(() => { reload() }, [reload])
  return { data, error, reload }
}
