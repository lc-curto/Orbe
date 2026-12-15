import React from 'react'
import ReactDOM from 'react-dom/client'
import DesignSystemPreview from './DesignSystemPreview'
import '../features/theme/color-palettes.css'
import './preview.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DesignSystemPreview />
  </React.StrictMode>,
)
