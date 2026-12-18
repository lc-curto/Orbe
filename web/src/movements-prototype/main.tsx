import React from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider } from '../features/theme/ThemeProvider'
import { OrbeMuiThemeProvider } from '../features/theme/OrbeMuiThemeProvider'
import { CurrencyProvider } from '../features/currency/CurrencyProvider'
import MovementsInteractivePrototype from './MovementsInteractivePrototype'
import '../features/theme/color-palettes.css'
import './prototype.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <OrbeMuiThemeProvider>
        <CurrencyProvider>
          <MovementsInteractivePrototype />
        </CurrencyProvider>
      </OrbeMuiThemeProvider>
    </ThemeProvider>
  </React.StrictMode>,
)
