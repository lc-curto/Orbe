import { createContext } from 'react'
import type { ColorPalette, ThemeMode } from './types'

export type ThemeContextValue = {
  theme: ThemeMode
  setTheme: (theme: ThemeMode) => void
  colorPalette: ColorPalette
  setColorPalette: (palette: ColorPalette) => void
}

export const THEME_STORAGE_KEY = 'orbe.theme'
export const COLOR_PALETTE_STORAGE_KEY = 'orbe.color-palette'

export const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => undefined,
  colorPalette: 'navy-gold',
  setColorPalette: () => undefined,
})
