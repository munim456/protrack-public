import { ZONE } from './db'

const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
export const dayOf = (t: string | number | Date = Date.now()) => ymd.format(new Date(t))
export const shift = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
export const daysSince = (day: string) => Math.round((Date.parse(dayOf()) - Date.parse(day)) / 864e5)
export function dayName(day: string) {
  const n = daysSince(day)
  if (n === 0) return 'Today'
  if (n === 1) return 'Yesterday'
  return new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', ...(day.slice(0, 4) !== dayOf().slice(0, 4) && { year: 'numeric' }) })
}
export const clock = (t: string) => new Date(t).toLocaleTimeString('en-US', { timeZone: ZONE, hour: 'numeric', minute: '2-digit' })
export const when = (t: string) => (dayOf(t) === dayOf() ? clock(t) : dayName(dayOf(t)))
export const num = (n: number) => Number(n).toLocaleString('en-US')
export const pcs = (n: number) => `${num(n)} pcs`
export const sum = (L: { pieces: number }[]) => L.reduce((a, o) => a + o.pieces, 0)

export const initials = (name: string) => { const w = name.trim().split(/\s+/).filter(Boolean); return ((w[0]?.[0] || '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() || '?' }

export type Line = { customer: string; pieces: number }
/** Reads "Riverside School 100 pcs, Hilltop Club 150". Returns the first part it can't read as `bad`. */
export function parseLines(text: string): { lines: Line[]; bad?: string } {
  const lines: Line[] = []
  for (const part of text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(.*?\D)[\s:=-]*?(\d+)\s*(?:pcs?|pieces?|পিস)?\.?$/i)
    const customer = m?.[1].replace(/[\s:=-]+$/, '')
    if (!m || !customer || !Number(m[2])) return { lines, bad: customer || part }
    lines.push({ customer, pieces: Number(m[2]) })
  }
  return { lines }
}
export function saveCsv(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => { const s = String(v); return `"${(/^[=+\-@\t]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"` }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }))
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
