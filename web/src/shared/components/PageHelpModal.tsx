import { useEffect, useRef } from 'react'

export type HelpPage = 'dashboard' | 'movements' | 'reports'

type HelpItem = { label: string; text: string }
type HelpSection = { heading: string; items: HelpItem[] }
type HelpContent = { title: string; intro: string; sections: HelpSection[] }

const helpContent: Record<HelpPage, HelpContent> = {
  dashboard: {
    title: 'Dashboard',
    intro: 'Uma visão rápida da tua situação financeira. Aqui acompanhas o saldo atual e o que aconteceu no mês, sem precisares de abrir cada área.',
    sections: [
      {
        heading: 'Como interpretar os indicadores',
        items: [
          { label: 'Saldo disponível', text: 'Soma do saldo atual das contas ativas. Cartões de crédito não são contas disponíveis.' },
          { label: 'Ganhos', text: 'Rendimentos realizados no mês selecionado.' },
          { label: 'Gastos', text: 'Despesas realizadas no mês selecionado.' },
        ],
      },
      {
        heading: 'O que encontras nesta página',
        items: [
          { label: 'Gastos por categoria', text: 'Mostra como as despesas realizadas se distribuem pelas categorias do mês.' },
          { label: 'Cartões', text: 'Apresenta o valor em aberto da fatura em destaque.' },
          { label: 'Últimos movimentos', text: 'Atividade recente para consulta rápida; abre Movimentos para pesquisar, filtrar ou ver a lista completa.' },
        ],
      },
      {
        heading: 'Estados dos movimentos',
        items: [
          { label: 'Pendente', text: 'Está previsto ou aguarda confirmação; ainda não representa um movimento concluído.' },
          { label: 'Pago / Realizado', text: 'Foi confirmado e registado na conta ou no cartão correspondente.' },
        ],
      },
    ],
  },
  movements: {
    title: 'Movimentos',
    intro: 'Regista e acompanha o dinheiro que entra, sai ou é transferido. Usa esta página para consultar o histórico e tratar movimentos que ainda precisam de ação.',
    sections: [
      {
        heading: 'Resumo do mês',
        items: [
          { label: 'Ganhos', text: 'Total dos rendimentos realizados no mês selecionado.' },
          { label: 'Gastos', text: 'Total das despesas realizadas no mês selecionado.' },
          { label: 'Resultado', text: 'Ganhos menos gastos. Um valor positivo significa que entrou mais do que saiu; negativo significa o contrário.' },
        ],
      },
      {
        heading: 'Consultar e organizar',
        items: [
          { label: 'Pesquisa e filtros', text: 'Procura por descrição e filtra por estado, tipo, conta ou categoria.' },
          { label: 'Paginação', text: 'A lista apresenta 25 movimentos por página. Usa os controlos no fim para continuar.' },
          { label: 'Programações', text: 'Consulta movimentos recorrentes e as suas ocorrências previstas.' },
        ],
      },
      {
        heading: 'Estados',
        items: [
          { label: 'Pendente', text: 'Ainda não foi confirmado; não entra nos valores realizados do resumo.' },
          { label: 'Realizado', text: 'Foi confirmado e tem efeito financeiro registado.' },
          { label: 'Cancelado', text: 'Foi anulado e não deve ser tratado como movimento ativo.' },
          { label: 'Programação ativa / pausada / terminada', text: 'Ativa cria ocorrências; pausada fica suspensa; terminada não gera novas ocorrências.' },
        ],
      },
      {
        heading: 'Compras no cartão',
        items: [
          { label: 'Compra e prestação', text: 'A compra é apresentada no contexto da fatura/mês correspondente; confirma o valor e a prestação indicada.' },
          { label: 'Pagamento da fatura', text: 'Liquida o valor devido no cartão. Não é uma nova compra.' },
        ],
      },
    ],
  },
  reports: {
    title: 'Relatórios',
    intro: 'Ajuda-te a perceber o que aconteceu num mês e onde gastaste dinheiro. Os relatórios mostram operações realizadas, não previsões.',
    sections: [
      {
        heading: 'Indicadores e gráficos',
        items: [
          { label: 'Evolução do mês', text: 'Mostra receitas e despesas realizadas por dia, na data efetiva da operação. Podes consultar os valores diários.' },
          { label: 'Despesas por categoria', text: 'Apresenta até cinco categorias com maior despesa e a percentagem de cada uma no total.' },
          { label: 'Resumo do mês', text: 'Receitas realizadas menos despesas realizadas. É o resultado do período, não o saldo da conta.' },
        ],
      },
      {
        heading: 'O que é contabilizado',
        items: [
          { label: 'Receitas', text: 'Rendimentos realizados no mês.' },
          { label: 'Despesas', text: 'Despesas realizadas e compras no cartão. A compra usa a categoria escolhida no registo e é contabilizada uma vez pelo valor total na data da compra.' },
          { label: 'Não incluído', text: 'Movimentos pendentes, transferências, saldo inicial de conta e pagamento de fatura do cartão. O pagamento da fatura não duplica a despesa da compra.' },
        ],
      },
      {
        heading: 'Período e estados',
        items: [
          { label: 'Mês selecionado', text: 'Podes consultar meses anteriores e o mês atual. Meses futuros ficam bloqueados até começarem.' },
          { label: 'Sem operações', text: 'Significa que não há receitas ou despesas realizadas elegíveis para o mês; movimentos pendentes podem existir noutras páginas.' },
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
            {section.items.map((item) => <li key={item.label}><strong>{item.label}</strong><span>{item.text}</span></li>)}
          </ul>
        </section>)}
      </div>
    </section>
  </div>
}
