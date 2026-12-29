// Factory computers often have a wrong clock. That would show the wrong day and keep an expired sign-in,
// so the site asks its own server for the time and corrects Date.now() for everything, sign-in included.
const real = Date.now.bind(Date)
let off = 0
Date.now = () => real() + off
export async function syncClock() {
  try {
    const t = real(), r = await fetch('/favicon.svg', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(2500) })
    const server = Date.parse(r.headers.get('date') || ''), d = server - (t + real()) / 2
    if (server) off = Math.abs(d) > 30000 ? d : 0
  } catch { /* offline or slow: keep the last correction */ }
}
