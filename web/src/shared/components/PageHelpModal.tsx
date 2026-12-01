import { useEffect, useRef } from 'react'

export type HelpPage = 'dashboard' | 'movements' | 'reports'

const helpContent: Record<HelpPage, { title: string; description: string }> = {
  dashboard: {
    title: 'Dashboard',
    description: 'Acompanhe o saldo disponível, os ganhos e gastos do mês. Veja também os movimentos recentes e um resumo das suas contas e cartões.',
  },
  movements: {
    title: 'Movimentos',
    description: 'Consulte e organize os seus gastos, rendimentos e transferências. Pesquise, filtre, confirme movimentos e acompanhe as programações.',
  },
  reports: {
    title: 'Relatórios',
    description: 'Veja o que já aconteceu num mês: receitas, despesas por categoria e evolução diária. Compras no cartão entram pela categoria escolhida no registo; o pagamento da fatura não conta como uma nova despesa.',
  },
}

export function PageHelpModal({ page, onClose }: { page: HelpPage; onClose: () => void }) {
  const dialogRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const content = helpContent[page]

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

  return <div className="page-help-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section ref={dialogRef} className="page-help-dialog" role="dialog" aria-modal="true" aria-labelledby="page-help-title">
      <header className="page-help-header">
        <h2 id="page-help-title">{content.title}</h2>
        <button ref={closeButtonRef} type="button" className="page-help-close" aria-label="Fechar ajuda" onClick={onClose}>×</button>
      </header>
      <div className="page-help-content">
        <p>{content.description}</p>
      </div>
    </section>
  </div>
}
