import type { ReactNode } from 'react'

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
    <div className="cards-payment-modal-backdrop" onClick={(event) => {
      if (event.target === event.currentTarget && !closeDisabled) onClose()
    }}>
      <section
        className={`cards-payment-modal${variant === 'danger' ? ' cards-payment-reversal-modal' : ''}`}
        role={variant === 'danger' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <header>
          <h2 id={titleId}>{title}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} disabled={closeDisabled} autoFocus>×</button>
        </header>
        <div className="cards-payment-modal-scroll">{children}</div>
      </section>
    </div>
  )
}
