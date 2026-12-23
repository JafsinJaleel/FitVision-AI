import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { AvatarSandboxPage } from './modules/squat/avatar/index.js'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AvatarSandboxPage />
  </StrictMode>,
)