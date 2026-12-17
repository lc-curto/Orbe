import React from 'react'
import ReactDOM from 'react-dom/client'
import DesignSystemPreview from './DesignSystemPreview'
import { AuthProvider } from '../api/AuthProvider'
import { CurrencyProvider } from '../features/currency/CurrencyProvider'
import { ThemeProvider } from '../features/theme/ThemeProvider'
import '../features/theme/color-palettes.css'
import './preview.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <CurrencyProvider>
        <AuthProvider>
          <DesignSystemPreview />
        </AuthProvider>
      </CurrencyProvider>
    </ThemeProvider>
  </React.StrictMode>,
)
