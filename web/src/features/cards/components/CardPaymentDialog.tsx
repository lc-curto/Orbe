import type { ReactNode } from 'react'
import { Dialog, DialogTitle, DialogContent, IconButton } from '@mui/material'

type Props = {
  title: string
  titleId: string
  descriptionId?: string
  closeDisabled?: boolean
  variant?: 'default' | 'danger'
  onClose: () => void
  children: ReactNode
}

/** Shared dialog shell for card-invoice payment and payment reversal flows. */
export function CardPaymentDialog({
  title,
  titleId,
  descriptionId,
  closeDisabled = false,
  variant = 'default',
  onClose,
  children,
}: Props) {
  return (
    <Dialog
      open
      onClose={(_, reason) => { if (!closeDisabled && (reason === 'backdropClick' || reason === 'escapeKeyDown')) onClose() }}
      fullWidth
      maxWidth="sm"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      PaperProps={{ className: `cards-payment-modal${variant === 'danger' ? ' cards-payment-reversal-modal' : ''} ` }}
    >
      <DialogTitle id={titleId} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {title}
        <IconButton aria-label="Fechar" onClick={onClose} disabled={closeDisabled} autoFocus>×</IconButton>
      </DialogTitle>
      <DialogContent className="cards-payment-modal-scroll">{children}</DialogContent>
    </Dialog>
  )
}
