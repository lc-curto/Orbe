import { Box, Chip, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'

export type MovementDetailField = {
  label: string
  value: string
}

type Props = {
  amount: string
  title?: string
  kindLabel?: string
  status: string
  date: string
  details: MovementDetailField[]
  statusColor?: 'default' | 'success' | 'warning' | 'error' | 'info'
  children?: ReactNode
}

/**
 * Shared presentation for movement details.
 * It contains no finance rules or API behavior; callers provide the fields
 * and compose operation-specific sections around it.
 */
export function MovementDetailsContent({
  amount,
  title,
  kindLabel,
  status,
  date,
  details,
  statusColor = 'default',
  children,
}: Props) {
  const fields = details.filter((field) => field.value.trim().length > 0)

  return (
    <Stack spacing={{ xs: 2, sm: 2.5 }} sx={{ minWidth: 0 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          {kindLabel ? <Chip size="small" label={kindLabel} color="success" sx={{ height: 23, px: .5, fontWeight: 700, bgcolor: 'var(--orbe-success-soft)', color: 'var(--orbe-success-text)', border: '1px solid var(--orbe-success-border)' }} /> : <Box />}
          {children}
        </Stack>
        <Typography variant="h5" sx={{ fontWeight: 650, letterSpacing: '-.03em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{amount}</Typography>
        {title && <Typography variant="subtitle1" sx={{ fontWeight: 650, letterSpacing: '-.015em', lineHeight: 1.3 }}>{title}</Typography>}
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Chip size="small" label={status} color={statusColor} sx={{ height: 23, px: .5, fontWeight: 650, bgcolor: statusColor === 'warning' ? 'var(--orbe-warning-soft)' : statusColor === 'success' ? 'var(--orbe-success-soft)' : statusColor === 'error' ? 'var(--orbe-danger-soft)' : statusColor === 'info' ? 'var(--orbe-primary-soft)' : 'var(--orbe-neutral-soft)', color: statusColor === 'warning' ? 'var(--orbe-warning)' : statusColor === 'success' ? 'var(--orbe-success-text)' : statusColor === 'error' ? 'var(--orbe-danger)' : statusColor === 'info' ? 'var(--orbe-primary)' : 'var(--orbe-muted)', border: '1px solid transparent' }} />
          <Typography variant="caption" color="text.secondary">{date}</Typography>
        </Stack>
      </Stack>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mt: .5 }} />
      <Stack spacing={1.5}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Informações</Typography>
        <Stack component="dl" spacing={1.5} sx={{ m: 0 }}>
          {fields.map((field) => (
            <Stack key={field.label} direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', gap: 2 }}>
              <Typography component="dt" variant="body2" color="text.secondary">{field.label}</Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 650, textAlign: 'right', overflowWrap: 'anywhere' }}>{field.value}</Typography>
            </Stack>
          ))}
        </Stack>
      </Stack>
    </Stack>
  )
}
