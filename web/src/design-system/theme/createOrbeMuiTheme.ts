import { createTheme, type PaletteMode } from '@mui/material/styles'

export type OrbeMuiPaletteColors = {
  primary: string
  primaryDark: string
  primaryLight: string
  primaryContrastText: string
  secondary: string
  secondaryDark: string
  secondaryLight: string
  secondaryContrastText: string
  success: string
  successDark: string
  successLight: string
  successContrastText: string
  error: string
  errorDark: string
  errorLight: string
  errorContrastText: string
  warning: string
  warningDark: string
  warningLight: string
  warningContrastText: string
  background: string
  surface: string
  text: string
  muted: string
  divider: string
}

const fallbackColors: OrbeMuiPaletteColors = {
  primary: '#2457D6',
  primaryDark: '#1E49B7',
  primaryLight: '#E6EDFF',
  primaryContrastText: '#FFFFFF',
  secondary: '#3E5F8A',
  secondaryDark: '#304A6C',
  secondaryLight: '#E8EDF4',
  secondaryContrastText: '#FFFFFF',
  success: '#18794E',
  successDark: '#145C3C',
  successLight: '#E7F5EC',
  successContrastText: '#FFFFFF',
  error: '#B4233B',
  errorDark: '#8F1D30',
  errorLight: '#FDECEF',
  errorContrastText: '#FFFFFF',
  warning: '#8A5A00',
  warningDark: '#684400',
  warningLight: '#FFF3D6',
  warningContrastText: '#FFFFFF',
  background: '#F3F5F8',
  surface: '#FFFFFF',
  text: '#172334',
  muted: '#536174',
  divider: '#D8E0EA',
}

/**
 * MUI palette values must be concrete CSS colors. CSS variables are resolved
 * by ThemeProvider after the selected Orbe data attributes have been applied.
 * CSS variables remain in component style overrides where the browser resolves
 * them as ordinary CSS declarations.
 */
export function createOrbeMuiTheme(mode: PaletteMode, colors: OrbeMuiPaletteColors = fallbackColors) {
  return createTheme({
    palette: {
      mode,
      primary: {
        main: colors.primary,
        dark: colors.primaryDark,
        light: colors.primaryLight,
        contrastText: colors.primaryContrastText,
      },
      secondary: {
        main: colors.secondary,
        dark: colors.secondaryDark,
        light: colors.secondaryLight,
        contrastText: colors.secondaryContrastText,
      },
      success: {
        main: colors.success,
        dark: colors.successDark,
        light: colors.successLight,
        contrastText: colors.successContrastText,
      },
      error: {
        main: colors.error,
        dark: colors.errorDark,
        light: colors.errorLight,
        contrastText: colors.errorContrastText,
      },
      warning: {
        main: colors.warning,
        dark: colors.warningDark,
        light: colors.warningLight,
        contrastText: colors.warningContrastText,
      },
      background: {
        default: colors.background,
        paper: colors.surface,
      },
      text: {
        primary: colors.text,
        secondary: colors.muted,
      },
      divider: colors.divider,
    },
    shape: {
      borderRadius: 12,
    },
    typography: {
      fontFamily: 'Inter, Roboto, "Helvetica Neue", Arial, sans-serif',
      button: {
        fontWeight: 600,
        textTransform: 'none',
      },
      h1: { fontWeight: 750 },
      h2: { fontWeight: 700 },
      h3: { fontWeight: 700 },
      h4: { fontWeight: 650 },
      h5: { fontWeight: 650 },
      h6: { fontWeight: 650 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: 'var(--orbe-bg)',
            color: 'var(--orbe-text)',
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            minHeight: 44,
            borderRadius: 'var(--orbe-radius-control, 12px)',
            boxShadow: 'none',
          },
          contained: {
            boxShadow: 'none',
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            minWidth: 40,
            minHeight: 40,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
            backgroundColor: 'var(--orbe-surface)',
            color: 'var(--orbe-text)',
            borderColor: 'var(--orbe-border)',
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            border: '1px solid var(--orbe-border)',
            borderRadius: 'var(--orbe-radius-card, 20px)',
            boxShadow: 'none',
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: 'var(--orbe-surface)',
            color: 'var(--orbe-text)',
            border: '1px solid var(--orbe-border)',
            borderRadius: '16px',
            backgroundImage: 'none',
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 'var(--orbe-radius-control, 12px)',
            backgroundColor: 'var(--orbe-input-surface, var(--orbe-surface))',
            color: 'var(--orbe-text)',
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: 'var(--orbe-border)',
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: 'var(--orbe-border-strong)',
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: 'var(--orbe-focus)',
            },
          },
        },
      },
    },
  })
}
