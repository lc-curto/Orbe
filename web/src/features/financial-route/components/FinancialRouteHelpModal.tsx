import { useEffect, useRef } from 'react'
import { AppIcon } from '../../../shared/components/AppIcon'

const coverageStates = [
  { color: 'risk', title: 'Risco', description: 'Saldo negativo ou obrigações sem cobertura.' },
  { color: 'attention', title: 'Atenção', description: 'Saldo positivo, mas ainda insuficiente para cobrir os gastos fixos pendentes.' },
  { color: 'protected', title: 'Protegido', description: 'Gastos fixos cobertos; gastos variáveis estimados ainda não totalmente cobertos.' },
  { color: 'comfortable', title: 'Confortável', description: 'Gastos fixos e variáveis estimados cobertos.' },
] as const

export function FinancialRouteHelpModal({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const dialog = dialogRef.current
      if (!dialog) return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [onClose])

  return <div className="route-help-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section ref={dialogRef} className="route-help-dialog" role="dialog" aria-modal="true" aria-labelledby="route-help-dialog-title">
      <header className="route-help-dialog-header">
        <h2 id="route-help-dialog-title">Rota Financeira</h2>
        <button ref={closeButtonRef} type="button" className="route-help-close-pill" onClick={onClose}>
          <AppIcon name="info" size={16} />
          <span>Fechar</span>
        </button>
      </header>

      <div className="route-help-content">
        <div className="route-help-content-heading">
          <h3>Como funciona a Rota</h3>
          <button type="button" className="route-help-close-x" aria-label="Fechar ajuda" onClick={onClose}>×</button>
        </div>
        <p className="route-help-intro">A Rota Financeira apresenta a evolução diária do saldo, considerando os movimentos e a cobertura dos gastos fixos e variáveis previstos para o mês.</p>

        <div className="route-help-divider" />

        <h3 className="route-help-legend-title">Como interpretar as cores</h3>
        <ul className="route-help-coverage-list">
          {coverageStates.map((state) => <li key={state.color} className="route-help-coverage-item">
            <span className={`route-help-coverage-dot route-help-coverage-dot--${state.color}`} aria-hidden="true" />
            <div>
              <h4>{state.title}</h4>
              <p>{state.description}</p>
            </div>
          </li>)}
        </ul>

        <div className="route-help-divider route-help-divider--footer" />
        <p className="route-help-footnote">A cor é aplicada somente ao valor do saldo. A zebra da tabela permanece independente.</p>
      </div>
    </section>
  </div>
}
