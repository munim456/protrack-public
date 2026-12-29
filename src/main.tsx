import { syncClock } from './time'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { App } from './App'
import { ToastHost } from './ui'
const start = () => createRoot(document.getElementById('root')!).render(<ToastHost><App /></ToastHost>)
syncClock().then(start)
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncClock() })
