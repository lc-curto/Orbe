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
  compact?: boolean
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
  compact = false,
  children,
}: Props) {
  const fields = [{ label: 'Data', value: date }, ...details.filter((field) => field.value.trim().length > 0)]

  return (
    <Stack spacing={{ xs: 2, sm: 2.5 }} sx={{ minWidth: 0 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          {kindLabel ? <Chip size="small" label={kindLabel} color="success" sx={{ fontWeight: 700, bgcolor: 'success.light', color: 'success.dark' }} /> : <Box />}
          {children}
        </Stack>
        <Typography variant="h4" sx={{ fontWeight: 650, letterSpacing: '-.035em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{amount}</Typography>
        {title && <Typography variant="h6" sx={{ fontWeight: 650, letterSpacing: '-.02em', lineHeight: 1.25 }}>{title}</Typography>}
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Chip size="small" label={status} color={statusColor} sx={{ fontWeight: 650 }} />
          <Typography variant="caption" color="text.secondary">{date}</Typography>
        </Stack>
      </Stack>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mt: .5 }} />
      <Box
        component="dl"
        sx={{
          m: 0,
          display: 'grid',
          gridTemplateColumns: compact ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))',
          columnGap: { xs: 2, sm: 2.5 },
          rowGap: 2.25,
          px: .25,
        }}
      >
        {fields.map((field) => (
          <Box key={field.label} sx={{ minWidth: 0, borderBottom: 1, borderColor: 'divider', pb: 1.25, gridColumn: field.label === 'Categoria' && compact ? '1 / -1' : 'auto' }}>
            <Typography component="dt" variant="overline" color="text.secondary" sx={{ fontSize: 10, fontWeight: 800, letterSpacing: '.09em', lineHeight: 1.2, mb: .65 }}>
              {field.label}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 700, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
              {field.value}
            </Typography>
          </Box>
        ))}
      </Box>
      {children}
    </Stack>
  )
}
