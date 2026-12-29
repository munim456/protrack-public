import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { App } from './App'
import { become } from './demo'
import { ToastHost } from './ui'

const VIEWS = [['admin', 'Owner'], ['manager', 'Manager'], ['designer', 'Designer'], ['printer', 'Printer'], ['heatpress', 'Heat press'], ['', 'Sign-in page']]
function Preview() {
  const [as, setAs] = useState('admin')
  return <><div className="preview"><span>Design preview with sample orders. Nothing here is saved.</span><label>See it as<select value={as} onChange={e => { setAs(e.target.value); become(e.target.value || null) }}>{VIEWS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div><App /></>
}
createRoot(document.getElementById('root')!).render(<ToastHost><Preview /></ToastHost>)
