import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { CssBaseline, ThemeProvider as MuiThemeProvider } from '@mui/material'
import { createOrbeMuiTheme, type OrbeMuiPaletteColors } from '../../design-system/theme/createOrbeMuiTheme'
import { COLOR_PALETTE_STORAGE_KEY, ThemeContext, THEME_STORAGE_KEY } from './themeContext'
import { isColorPalette, type ColorPalette, type ThemeMode } from './types'

function readSavedTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'system'
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system'
  } catch {
    return 'system'
  }
}

const legacyPaletteMap: Record<string, ColorPalette> = {
  'navy-gold': 'obsidian',
  'mint-coral': 'blush',
  'cream-olive': 'paper',
}

function readSavedColorPalette(): ColorPalette {
  if (typeof window === 'undefined') return 'obsidian'
  try {
    const saved = window.localStorage.getItem(COLOR_PALETTE_STORAGE_KEY)
    if (isColorPalette(saved)) return saved
    return saved ? legacyPaletteMap[saved] ?? 'obsidian' : 'obsidian'
  } catch {
    return 'obsidian'
  }
}

function resolveTheme(theme: ThemeMode, prefersDark: boolean): 'light' | 'dark' {
  return theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme
}

function readMuiPaletteColors(): OrbeMuiPaletteColors {
  const root = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback
  const primary = read('--orbe-primary', '#2457D6')
  const secondary = read('--orbe-accent', '#3E5F8A')
  const success = read('--orbe-success', '#18794E')
  const error = read('--orbe-danger', '#B4233B')
  const warning = read('--orbe-warning', '#8A5A00')

  return {
    primary,
    primaryDark: read('--orbe-primary-dark', primary),
    primaryLight: read('--orbe-primary-soft', primary),
    primaryContrastText: read('--orbe-primary-button-text', '#FFFFFF'),
    secondary,
    secondaryDark: read('--orbe-accent-dark', secondary),
    secondaryLight: read('--orbe-accent-soft', secondary),
    secondaryContrastText: read('--orbe-accent-foreground', '#FFFFFF'),
    success,
    successDark: read('--orbe-success-dark', success),
    successLight: read('--orbe-success-soft', success),
    successContrastText: read('--orbe-success-foreground', '#FFFFFF'),
    error,
    errorDark: read('--orbe-danger-dark', error),
    errorLight: read('--orbe-danger-soft', error),
    errorContrastText: read('--orbe-danger-foreground', '#FFFFFF'),
    warning,
    warningDark: read('--orbe-warning-dark', warning),
    warningLight: read('--orbe-warning-soft', warning),
    warningContrastText: read('--orbe-warning-foreground', '#FFFFFF'),
    background: read('--orbe-bg', '#F3F5F8'),
    surface: read('--orbe-surface', '#FFFFFF'),
    text: read('--orbe-text', '#172334'),
    muted: read('--orbe-muted', '#536174'),
    divider: read('--orbe-border', '#D8E0EA'),
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(readSavedTheme)
  const [colorPalette, setColorPalette] = useState<ColorPalette>(readSavedColorPalette)
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const resolvedTheme = resolveTheme(theme, systemPrefersDark)
  const [muiTheme, setMuiTheme] = useState(() => createOrbeMuiTheme('light'))

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolvedTheme
    root.dataset.colorTheme = colorPalette
    root.style.colorScheme = resolvedTheme

    // Resolve the active CSS palette only after both selectors are applied.
    // This keeps MUI's palette values concrete and synchronized with all 8
    // Orbe appearance combinations before the browser paints the update.
    // This layout-effect update is intentional: MUI must receive the computed CSS
    // colors after the data attributes change and before the browser paints.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMuiTheme(createOrbeMuiTheme(resolvedTheme, readMuiPaletteColors()))
  }, [resolvedTheme, colorPalette])

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
      window.localStorage.setItem(COLOR_PALETTE_STORAGE_KEY, colorPalette)
    } catch {
      // Preferences remain active for this session if local storage is unavailable.
    }
  }, [theme, colorPalette])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemPreference = () => setSystemPrefersDark(media.matches)
    updateSystemPreference()
    media.addEventListener('change', updateSystemPreference)
    return () => media.removeEventListener('change', updateSystemPreference)
  }, [])

  return <ThemeContext.Provider value={{ theme, setTheme, colorPalette, setColorPalette }}>
    <MuiThemeProvider theme={muiTheme}>
      <CssBaseline />
      {children}
    </MuiThemeProvider>
  </ThemeContext.Provider>
}
