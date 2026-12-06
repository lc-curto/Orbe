export const orbe = {
  colors: {
    background: 'var(--orbe-bg)',
    surface: 'var(--orbe-surface)',
    surfaceMuted: 'var(--orbe-surface-muted)',
    primary: 'var(--orbe-primary)',
    primaryDark: 'var(--orbe-primary-dark)',
    primarySoft: 'var(--orbe-primary-soft)',
    text: 'var(--orbe-text)',
    textMuted: 'var(--orbe-muted)',
    border: 'var(--orbe-border)',
    success: 'var(--orbe-success)',
    successSoft: 'var(--orbe-success-soft)',
    danger: 'var(--orbe-danger)',
    dangerSoft: 'var(--orbe-danger-soft)',
    neutral: 'var(--orbe-muted)',
    focus: 'var(--orbe-focus)',
  },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 },
  radius: { control: 12, card: 20, large: 24, pill: 999 },
  size: { touch: 44, bottomBar: 74 },
  typography: { body: 14, label: 13, title: 18, headline: 28, amount: 36 },
} as const

export type MovementKind = 'income' | 'expense' | 'transfer'

export const movementTone: Record<MovementKind, { color: string; soft: string; sign: string }> = {
  income: { color: orbe.colors.success, soft: orbe.colors.successSoft, sign: '+' },
  expense: { color: orbe.colors.danger, soft: orbe.colors.dangerSoft, sign: '−' },
  transfer: { color: orbe.colors.primary, soft: orbe.colors.primarySoft, sign: '' },
}
