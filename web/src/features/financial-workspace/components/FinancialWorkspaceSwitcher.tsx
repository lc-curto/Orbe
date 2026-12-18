import { ToggleButton, ToggleButtonGroup } from '@mui/material'
import type { MouseEvent } from 'react'

type FinancialWorkspaceView = 'movements' | 'route'

type Props = {
  value: FinancialWorkspaceView
  onNavigateToMovements?: () => void
  onNavigateToRoute?: () => void
}

export function FinancialWorkspaceSwitcher({
  value,
  onNavigateToMovements,
  onNavigateToRoute,
}: Props) {
  function handleChange(_event: MouseEvent<HTMLElement>, next: FinancialWorkspaceView | null) {
    if (!next || next === value) return
    if (next === 'movements') onNavigateToMovements?.()
    else onNavigateToRoute?.()
  }

  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      onChange={handleChange}
      aria-label="Alternar visão financeira"
      sx={{
        flex: '0 0 auto',
        p: 0.35,
        gap: 0.25,
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'action.hover',
        '& .MuiToggleButtonGroup-grouped': {
          border: 0,
          borderRadius: '8px !important',
          px: { xs: 1.1, sm: 1.4 },
          py: 0.55,
          minHeight: 32,
          color: 'text.secondary',
          fontSize: 12,
          fontWeight: 700,
          lineHeight: 1.2,
          textTransform: 'none',
          whiteSpace: 'nowrap',
        },
        '& .MuiToggleButtonGroup-grouped.Mui-selected': {
          bgcolor: 'background.paper',
          color: 'text.primary',
          boxShadow: 1,
          '&:hover': { bgcolor: 'background.paper' },
        },
      }}
    >
      <ToggleButton value="movements" aria-label="Abrir Movimentos">Movimentos</ToggleButton>
      <ToggleButton value="route" aria-label="Abrir Rota Financeira">Rota Financeira</ToggleButton>
    </ToggleButtonGroup>
  )
}
