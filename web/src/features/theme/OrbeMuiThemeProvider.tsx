import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createTheme, ThemeProvider as MuiThemeProvider } from '@mui/material/styles'
import { useTheme } from './useTheme'
import type { ColorPalette } from './types'

type ResolvedMode = 'light' | 'dark'

const paletteColors: Record<ColorPalette, { light: string; dark: string }> = {
  obsidian: { light: '#2457D6', dark: '#82AAFF' },
  paper: { light: '#52633C', dark: '#B8CC91' },
  pulse: { light: '#5B3DF5', dark: '#B7A7FF' },
  blush: { light: '#A83F70', dark: '#F0A5C5' },
}

function useResolvedMode(theme: 'light' | 'dark' | 'system'): ResolvedMode {
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  )

  useEffect(() => {
    if (theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemPrefersDark(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])

  return theme === 'system' ? (systemPrefersDark ? 'dark' : 'light') : theme
}

/**
 * Bridges the existing Orbe theme state into MUI.
 * Orbe remains the single source of truth for appearance and palette preferences.
 * The bridge does not persist preferences or add a second theme state.
 */
export function OrbeMuiThemeProvider({ children }: { children: ReactNode }) {
  const { theme, colorPalette } = useTheme()
  const mode = useResolvedMode(theme)

  const muiTheme = useMemo(() => {
    const dark = mode === 'dark'
    const primary = paletteColors[colorPalette][mode]

    return createTheme({
      cssVariables: true,
      palette: {
        mode,
        primary: { main: primary },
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
        MuiButton: {
          styleOverrides: {
            root: { minHeight: 44, borderRadius: 10, boxShadow: 'none', textTransform: 'none' },
          },
        },
        MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44, borderRadius: 10 } } },
        MuiStack: { defaultProps: { useFlexGap: true } },
        MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
        MuiCard: {
          styleOverrides: {
            root: {
              border: '1px solid var(--orbe-border)',
              boxShadow: 'none',
              backgroundImage: 'none',
              backgroundColor: 'var(--orbe-surface)',
              color: 'var(--orbe-text)',
            },
          },
        },
        MuiPaper: {
          styleOverrides: {
            root: { backgroundColor: 'var(--orbe-surface)', color: 'var(--orbe-text)' },
            rounded: { borderRadius: 16 },
          },
        },
        MuiOutlinedInput: {
          styleOverrides: {
            root: {
              backgroundColor: 'var(--orbe-input-surface, var(--orbe-surface))',
              color: 'var(--orbe-text)',
            },
          },
        },
      },
    })
  }, [colorPalette, mode])

  return <MuiThemeProvider theme={muiTheme}>{children}</MuiThemeProvider>
}
