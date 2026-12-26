import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/vt323'
import './index.css'
import './app.css'
import App from './App.tsx'
import { loadTildeFont } from './fonts.ts'

void loadTildeFont()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
