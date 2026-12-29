import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { explain } from '../../src/model'
import { describe as words } from '../../src/history'
import { Floor } from '../../src/floor'

describe('error messages are plain', () => {
  it('shows what the database wrote for people', () => { expect(explain({ code: '55000', message: 'The next step is already done' })).toBe('The next step is already done') })
  afterEach(() => { vi.unstubAllGlobals() })
  it('hides technical text', () => { vi.stubGlobal('navigator', { onLine: true }); expect(explain({ code: '42501', message: 'new row violates row-level security policy' })).toBe('Your account cannot do this.'); expect(explain({ code: 'XX000', message: 'internal' })).toBe('That did not work. Try again in a moment.') })
  it('says so when the phone is offline', () => { vi.stubGlobal('navigator', { onLine: false }); expect(explain(new TypeError('Failed to fetch'))).toMatch(/offline/) })
  it('explains sign-in problems', () => { expect(explain({ code: 'invalid_credentials' })).toMatch(/do not match/); expect(explain({ code: 'over_request_rate_limit' })).toMatch(/Too many tries/) })
})

describe('history in words', () => {
  const x = (action: string, after: object, before: object | null = null, staff_id: string | null = null) => words({ id: 1, at: '', actor: 'a', action, order_id: null, staff_id, before, after } as any, () => 'Riverside')
  it('describes orders', () => {
    expect(x('order added', { order_no: 3, customer_id: 1, pieces: 1200 })).toBe('added #3 Riverside, 1,200 pcs')
    expect(x('order edited', { order_no: 3, customer_id: 1, pieces: 45, notes: '' }, { customer_id: 1, pieces: 40, notes: '' })).toBe('edited #3 Riverside: pieces from 40 to 45')
    expect(x('print undone', { order_no: 3, customer_id: 1 })).toBe('undid print on #3 Riverside')
  })
  it('describes staff', () => { expect(x('staff changed', { full_name: 'Rina', role: 'printer', active: true }, { role: null, active: false }, 's')).toBe('approved Rina, Printer Operator') })
})

describe('the production line', () => {
  it('shows an empty floor without breaking', () => { const h = renderToStaticMarkup(<Floor list={[]} />); expect(h.match(/Nothing waiting/g)).toHaveLength(3); expect(h).toContain('0 orders') })
})

describe('a wrong computer clock', () => {
  const real = Date.now
  afterEach(() => { Date.now = real; vi.unstubAllGlobals(); vi.resetModules() })
  const start = async (hoursSlow: number, reply?: () => Promise<Response>) => {
    const right = real(); Date.now = () => right - hoursSlow * 36e5
    vi.stubGlobal('fetch', reply || (async () => new Response(null, { headers: { date: new Date(right).toUTCString() } })))
    const { syncClock } = await import('../../src/time'); await syncClock(); return Math.abs(Date.now() - right)
  }
  it('is corrected from the server', async () => { expect(await start(6)).toBeLessThan(2000) })
  it('is left alone when it is right', async () => { expect(await start(0)).toBe(0) })
  it('does not stop the site when offline', async () => { expect(await start(6, async () => { throw new Error('offline') })).toBe(6 * 36e5) })
})
