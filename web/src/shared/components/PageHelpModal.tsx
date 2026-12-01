import { useEffect, useRef } from 'react'

export type HelpPage = 'dashboard' | 'movements' | 'reports'

type HelpItem = { symbol: string; tone: 'blue' | 'green' | 'red' | 'amber' | 'purple'; label: string; text: string }
type HelpSection = { heading: string; items: HelpItem[] }
type HelpContent = { title: string; intro: string; sections: HelpSection[] }

const helpContent: Record<HelpPage, HelpContent> = {
  dashboard: {
    title: 'Dashboard',
    intro: 'O teu resumo financeiro: saldo de hoje e atividade do mês atual.',
    sections: [
      {
        heading: 'Os números',
        items: [
          { symbol: '€', tone: 'blue', label: 'Saldo disponível', text: 'Saldo atual somado das contas ativas. Não inclui cartões.' },
          { symbol: '↑', tone: 'green', label: 'Ganhos', text: 'Entradas realizadas neste mês.' },
          { symbol: '↓', tone: 'red', label: 'Gastos', text: 'Saídas realizadas neste mês, incluindo compras no cartão.' },
        ],
      },
      {
        heading: 'Também podes ver',
        items: [
          { symbol: '◉', tone: 'purple', label: 'Categorias', text: 'Onde gastaste neste mês.' },
          { symbol: '▣', tone: 'amber', label: 'Cartões', text: 'Valor em aberto da fatura em destaque.' },
        ],
      },
    ],
  },
  movements: {
    title: 'Movimentos',
    intro: 'Regista, consulta e trata entradas, gastos e transferências.',
    sections: [
      {
        heading: 'Resumo',
        items: [
          { symbol: '↑', tone: 'green', label: 'Ganhos', text: 'Entradas realizadas no mês escolhido.' },
          { symbol: '↓', tone: 'red', label: 'Gastos', text: 'Despesas realizadas no mês escolhido.' },
          { symbol: '=', tone: 'blue', label: 'Resultado', text: 'Ganhos menos gastos — não é o saldo da conta.' },
        ],
      },
      {
        heading: 'Ações e estados',
        items: [
          { symbol: '⌕', tone: 'purple', label: 'Pesquisa e filtros', text: 'Encontra movimentos por descrição, estado, tipo, conta ou categoria.' },
          { symbol: '●', tone: 'amber', label: 'Pendente', text: 'Aguarda confirmação.' },
          { symbol: '✓', tone: 'green', label: 'Realizado', text: 'Foi confirmado e registado.' },
          { symbol: '×', tone: 'red', label: 'Cancelado', text: 'Foi anulado. Programações podem estar ativas, pausadas ou terminadas.' },
        ],
      },
      {
        heading: 'Cartões',
        items: [
          { symbol: '▣', tone: 'blue', label: 'Compra', text: 'Conta como gasto na compra; usa a categoria escolhida.' },
          { symbol: '✓', tone: 'green', label: 'Pagar fatura', text: 'Liquida a dívida do cartão, não é uma nova compra.' },
        ],
      },
    ],
  },
  reports: {
    title: 'Relatórios',
    intro: 'Percebe o que aconteceu no período e onde gastaste.',
    sections: [
      {
        heading: 'Lê os gráficos',
        items: [
          { symbol: '↗', tone: 'blue', label: 'Evolução', text: 'Receitas e despesas realizadas por dia.' },
          { symbol: '◉', tone: 'purple', label: 'Categorias', text: 'Até 5 categorias com maior despesa e a sua parte do total.' },
          { symbol: '±', tone: 'green', label: 'Resultado', text: 'Receitas menos despesas; não é o saldo da conta.' },
        ],
      },
      {
        heading: 'O que entra no cálculo',
        items: [
          { symbol: '✓', tone: 'green', label: 'Inclui', text: 'Receitas, despesas e compras no cartão, na data da compra e na categoria escolhida.' },
          { symbol: '−', tone: 'red', label: 'Não inclui', text: 'Pendentes, transferências, saldo inicial ou pagamento da fatura (evita duplicar).' },
          { symbol: '◷', tone: 'amber', label: 'Período', text: 'Meses anteriores e mês atual. Meses futuros estão bloqueados.' },
        ],
      },
    ],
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
        <p className="page-help-intro">{content.intro}</p>
        {content.sections.map((section) => <section className="page-help-section" key={section.heading}>
          <h3>{section.heading}</h3>
          <ul>
            {section.items.map((item) => <li key={item.label}>
              <span className={`page-help-symbol page-help-symbol--${item.tone}`} aria-hidden="true">{item.symbol}</span>
              <span className="page-help-item-copy"><strong>{item.label}</strong><span>{item.text}</span></span>
            </li>)}
          </ul>
        </section>)}
      </div>
    </section>
  </div>
}
