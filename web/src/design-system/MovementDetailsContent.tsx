import { Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'

export type MovementDetailField = {
  label: string
  value: string
}

type Props = {
  amount: string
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
      <Card
        variant="outlined"
        sx={{
          borderRadius: 3,
          borderColor: 'divider',
          borderLeft: 3,
          borderLeftColor: 'primary.main',
          boxShadow: 'none',
          bgcolor: 'action.hover',
        }}
      >
        <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
          <Stack spacing={1.5}>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 800, letterSpacing: '.1em', lineHeight: 1 }}>VALOR DO MOVIMENTO</Typography>
              <Chip size="small" label={status} color={statusColor} variant="outlined" sx={{ fontWeight: 750, bgcolor: 'background.paper' }} />
            </Stack>
            <Typography
              variant="h3"
              sx={{ fontWeight: 800, letterSpacing: '-.045em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}
            >
              {amount}
            </Typography>
            <Typography variant="caption" color="text.secondary">Valor registado nesta operação</Typography>
          </Stack>
        </CardContent>
      </Card>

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
