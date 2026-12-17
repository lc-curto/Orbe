import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ThemeProvider as MuiThemeProvider, createTheme } from '@mui/material/styles'
import { useTheme } from './useTheme'
import type { ColorPalette } from './types'

const paletteColors: Record<ColorPalette, { light: string; dark: string }> = {
  obsidian: { light: '#2457D6', dark: '#82AAFF' },
  paper: { light: '#52633C', dark: '#B8CC91' },
  pulse: { light: '#5B3DF5', dark: '#B7A7FF' },
  blush: { light: '#A83F70', dark: '#F0A5C5' },
}

function useResolvedTheme(theme: 'light' | 'dark' | 'system') {
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') return 'dark'
    return 'light'
  })

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      setResolved(theme === 'system' ? (media.matches ? 'dark' : 'light') : theme)
    }
    update()
    if (theme !== 'system') return
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])

  return resolved
}

/**
 * Bridges Orbe's existing theme state into MUI.
 * Orbe ThemeProvider remains the single source of truth for user preferences,
 * persistence and semantic CSS tokens.
 */
export function OrbeMuiThemeProvider({ children }: { children: ReactNode }) {
  const { theme, colorPalette } = useTheme()
  const resolvedTheme = useResolvedTheme(theme)
  const muiTheme = useMemo(() => {
    const dark = resolvedTheme === 'dark'
    return createTheme({
      cssVariables: true,
      palette: {
        mode: resolvedTheme,
        primary: { main: paletteColors[colorPalette][dark ? 'dark' : 'light'] },
        success: { main: dark ? '#75D6A7' : '#18794E' },
        error: { main: dark ? '#FF9AAA' : '#B4233B' },
        warning: { main: dark ? '#FFD27A' : '#8A5A00' },
        background: {
          default: dark ? '#0B1118' : '#F3F5F8',
          paper: dark ? '#141E29' : '#FFFFFF',
        },
        text: {
          primary: dark ? '#F3F6FA' : '#172334',
          secondary: dark ? '#B5C2D0' : '#536174',
        },
        divider: dark ? '#344454' : '#D8E0EA',
      },
      shape: { borderRadius: 12 },
      typography: {
        fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        button: { textTransform: 'none', fontWeight: 700 },
      },
      components: {
        MuiButton: { styleOverrides: { root: { minHeight: 40, borderRadius: 10, boxShadow: 'none' } } },
        MuiIconButton: { styleOverrides: { root: { borderRadius: 10 } } },
        MuiCard: { styleOverrides: { root: { border: '1px solid var(--orbe-border)', boxShadow: 'none', backgroundImage: 'none', backgroundColor: 'var(--orbe-surface)', color: 'var(--orbe-text)' } } },
        MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: 'var(--orbe-input-surface, var(--orbe-surface))', color: 'var(--orbe-text)' } } },
        MuiChip: { styleOverrides: { root: { fontWeight: 700 } } },
        MuiPaper: { styleOverrides: { root: { backgroundColor: 'var(--orbe-surface)', color: 'var(--orbe-text)' }, rounded: { borderRadius: 16 } } },
      },
    })
  }, [resolvedTheme, colorPalette])

  return <MuiThemeProvider theme={muiTheme}>{children}</MuiThemeProvider>
}
