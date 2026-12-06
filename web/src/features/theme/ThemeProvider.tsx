import { useEffect, useState, type ReactNode } from 'react'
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

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(readSavedTheme)
  const [colorPalette, setColorPalette] = useState<ColorPalette>(readSavedColorPalette)

  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = () => {
      const resolvedTheme = resolveTheme(theme, media.matches)
      root.dataset.theme = resolvedTheme
      root.style.colorScheme = resolvedTheme
    }

    applyTheme()
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // A preferência mantém-se na sessão se o armazenamento local estiver indisponível.
    }

    if (theme !== 'system') return
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme])

  useEffect(() => {
    document.documentElement.dataset.colorTheme = colorPalette
    try { window.localStorage.setItem(COLOR_PALETTE_STORAGE_KEY, colorPalette) } catch {
      // A preferência mantém-se na sessão se o armazenamento local estiver indisponível.
    }
  }, [colorPalette])

  return <ThemeContext.Provider value={{ theme, setTheme, colorPalette, setColorPalette }}>{children}</ThemeContext.Provider>
}
