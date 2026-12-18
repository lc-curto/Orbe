import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './app/App'
import { AuthProvider } from './api/AuthProvider'
import { CurrencyProvider } from './features/currency/CurrencyProvider'
import { ThemeProvider } from './features/theme/ThemeProvider'
import { OrbeMuiThemeProvider } from './features/theme/OrbeMuiThemeProvider'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <OrbeMuiThemeProvider>
        <CurrencyProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </CurrencyProvider>
      </OrbeMuiThemeProvider>
    </ThemeProvider>
  </React.StrictMode>,
)
