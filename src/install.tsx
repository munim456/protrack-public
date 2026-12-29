import { useEffect, useState } from 'react'
import { demo } from './db'

// Browsers offer to install the site once, soon after it opens, so the offer is kept until someone asks for it.
type Offer = Event & { prompt: () => Promise<unknown> }
let offer: Offer | null = null
if (!demo) addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as Offer; dispatchEvent(new Event('can-install')) })

export function Install() {
  const [ready, setReady] = useState(!!offer)
  useEffect(() => { const f = () => setReady(true); addEventListener('can-install', f); return () => removeEventListener('can-install', f) }, [])
  if (demo || matchMedia('(display-mode: standalone)').matches) return null
  const apple = /iPhone|iPad/.test(navigator.userAgent)
  return <div className="install"><strong>Keep ProTrack on your home screen</strong>
    {ready ? <><p>It opens full screen, like any other app.</p><button onClick={() => { offer?.prompt(); offer = null; setReady(false) }}>Install app</button></>
      : <p>{apple ? 'In Safari, tap Share, then Add to Home Screen.' : 'Open your browser menu, then choose Install app or Add to Home screen.'}</p>}</div>
}
