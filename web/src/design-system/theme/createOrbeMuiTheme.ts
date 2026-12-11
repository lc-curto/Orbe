import { createTheme, type PaletteMode } from '@mui/material/styles'

/**
 * MUI is the component layer for Orbe.
 * The existing palette CSS variables remain the single source of truth for
 * all user-selectable color palettes and light/dark appearance modes.
 */
export function createOrbeMuiTheme(mode: PaletteMode) {
  return createTheme({
    palette: {
      mode,
      primary: {
        main: 'var(--orbe-primary)',
        dark: 'var(--orbe-primary-dark)',
        light: 'var(--orbe-primary-soft)',
        contrastText: 'var(--orbe-primary-button-text, #fff)',
      },
      secondary: {
        main: 'var(--orbe-accent)',
        contrastText: 'var(--orbe-accent-foreground, #fff)',
      },
      success: {
        main: 'var(--orbe-success)',
        light: 'var(--orbe-success-soft)',
      },
      error: {
        main: 'var(--orbe-danger)',
        light: 'var(--orbe-danger-soft)',
      },
      warning: {
        main: 'var(--orbe-warning)',
        light: 'var(--orbe-warning-soft)',
      },
      background: {
        default: 'var(--orbe-bg)',
        paper: 'var(--orbe-surface)',
      },
      text: {
        primary: 'var(--orbe-text)',
        secondary: 'var(--orbe-muted)',
      },
      divider: 'var(--orbe-border)',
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
