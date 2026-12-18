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
      <Card variant="outlined" sx={{ borderRadius: 2.5, boxShadow: 'none' }}>
        <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 700, mb: 0.5 }}>
                Valor do movimento
              </Typography>
              <Typography
                variant="h4"
                sx={{ fontWeight: 750, letterSpacing: '-.035em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}
              >
                {amount}
              </Typography>
            </Box>
            <Chip size="small" label={status} color={statusColor} variant="outlined" sx={{ fontWeight: 700 }} />
          </Stack>
        </CardContent>
      </Card>

      <Box
        component="dl"
        sx={{
          m: 0,
          display: 'grid',
          gridTemplateColumns: compact ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))',
          columnGap: 2,
          rowGap: 2,
        }}
      >
        {fields.map((field) => (
          <Box key={field.label} sx={{ minWidth: 0 }}>
            <Typography component="dt" variant="caption" color="text.secondary" sx={{ fontWeight: 650, mb: 0.5 }}>
              {field.label}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 650, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
              {field.value}
            </Typography>
          </Box>
        ))}
      </Box>
      {children}
    </Stack>
  )
}
