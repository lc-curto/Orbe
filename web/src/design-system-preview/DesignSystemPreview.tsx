import { useEffect, useRef, useState } from 'react'
import { ThemeProvider } from '../features/theme/ThemeProvider'
import { useTheme } from '../features/theme/useTheme'
import type { ColorPalette } from '../features/theme/types'
import { AppIcon, type AppIconName } from '../shared/components/AppIcon'
import { Card } from '../design-system/primitives'

type PreviewViewport = 'mobile' | 'tablet' | 'desktop'
type MovementStatus = 'Realizado' | 'Pendente'

const transactions: Array<{
  id: number
  title: string
  detail: string
  amount: string
  kind: 'income' | 'expense' | 'transfer'
  status: MovementStatus
  icon: AppIconName
  operation: 'account' | 'card' | 'installment' | 'transfer'
  account?: string
  card?: string
  dueDate?: string
  invoice?: string
  installment?: string
  totalAmount?: string
  paymentMethod?: string
}> = [
  { id: 1, title: 'Salário', detail: 'Hoje · Conta principal', amount: '+ 2.450,00 €', kind: 'income', status: 'Realizado', icon: 'income', operation: 'account', account: 'Conta principal', paymentMethod: 'Transferência bancária' },
  { id: 2, title: 'Renda', detail: 'Ontem · Habitação', amount: '− 850,00 €', kind: 'expense', status: 'Realizado', icon: 'house', operation: 'account', account: 'Conta à ordem', paymentMethod: 'Débito bancário' },
  { id: 3, title: 'Supermercado', detail: '15 dez · Visa Gold · Fatura janeiro', amount: '− 74,35 €', kind: 'expense', status: 'Pendente', icon: 'creditCard', operation: 'card', card: 'Visa Gold', invoice: 'Janeiro de 2027', dueDate: '10 jan 2027', totalAmount: '74,35 €', paymentMethod: 'Compra a crédito' },
  { id: 4, title: 'Portátil', detail: '12 dez · Visa Gold · 3/12 prestações', amount: '− 89,90 €', kind: 'expense', status: 'Pendente', icon: 'creditCard', operation: 'installment', card: 'Visa Gold', invoice: 'Janeiro de 2027', dueDate: '10 jan 2027', installment: '3 de 12', totalAmount: '1.078,80 €', paymentMethod: 'Compra parcelada no cartão' },
  { id: 5, title: 'Seguro automóvel', detail: '10 dez · Conta principal · 2/4 prestações', amount: '− 62,50 €', kind: 'expense', status: 'Pendente', icon: 'expense', operation: 'installment', account: 'Conta principal', dueDate: '20 dez 2026', installment: '2 de 4', totalAmount: '250,00 €', paymentMethod: 'Pagamento a prazo pela conta' },
  { id: 6, title: 'Transferência', detail: '14 dez · Entre contas', amount: '250,00 €', kind: 'transfer', status: 'Realizado', icon: 'transfer', operation: 'transfer', account: 'Conta principal → Poupança' },
]

const palettes: Array<{ value: ColorPalette; label: string }> = [
  { value: 'obsidian', label: 'Obsidian' },
  { value: 'paper', label: 'Paper' },
  { value: 'pulse', label: 'Pulse' },
  { value: 'blush', label: 'Blush' },
]

const navigation: Array<{ label: string; icon: AppIconName }> = [
  { label: 'Início', icon: 'home' },
  { label: 'Movimentos', icon: 'activity' },
  { label: 'Rota', icon: 'route' },
  { label: 'Contas', icon: 'wallet' },
  { label: 'Mais', icon: 'more' },
]

function PreviewContent() {
  const { theme, setTheme, colorPalette, setColorPalette } = useTheme()
  const [viewport, setViewport] = useState<PreviewViewport>('desktop')
  const [activeFilter, setActiveFilter] = useState('Todos')
  const [searchTerm, setSearchTerm] = useState('')
  const [activeNavigation, setActiveNavigation] = useState('Movimentos')
  const [feedback, setFeedback] = useState('')
  const [fabOpen, setFabOpen] = useState(false)
  const [creationType, setCreationType] = useState<'Despesa' | 'Receita' | 'Transferência' | null>(null)
  const [selectedMovement, setSelectedMovement] = useState<typeof transactions[number] | null>(null)
  const dialogRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!fabOpen) return
    const closeMenuOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setFabOpen(false) }
    document.addEventListener('keydown', closeMenuOnEscape)
    return () => document.removeEventListener('keydown', closeMenuOnEscape)
  }, [fabOpen])

  useEffect(() => {
    if (!creationType) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCreationType(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    dialogRef.current?.querySelector<HTMLElement>('input, select, button')?.focus()
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      previousFocus?.focus()
    }
  }, [creationType])

  useEffect(() => {
    if (!selectedMovement) return
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedMovement(null) }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [selectedMovement])

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const notifyPrototype = () => setFeedback('Protótipo visual: nenhuma operação financeira foi criada.')
  const openCreation = (type: 'Despesa' | 'Receita' | 'Transferência') => { setCreationType(type); setFabOpen(false) }
  const closeCreation = () => setCreationType(null)

  return (
    <main className="ds-preview-root">
      <header className="ds-preview-toolbar">
        <div className="ds-preview-brand">
          <span className="ds-brand-mark">O</span>
          <span><strong>Orbe</strong><small>Design System · Protótipo</small></span>
        </div>
        <div className="ds-preview-controls">
          <div className="ds-viewport-switch" role="group" aria-label="Simular largura do dispositivo">
            {(['mobile', 'tablet', 'desktop'] as const).map((size) => (
              <button key={size} type="button" className={viewport === size ? 'is-active' : ''} aria-pressed={viewport === size} onClick={() => setViewport(size)}>
                {size === 'mobile' ? 'Mobile' : size === 'tablet' ? 'Tablet' : 'Desktop'}
              </button>
            ))}
          </div>
          <label className="ds-palette-control">
            <span>Identidade</span>
            <select value={colorPalette} onChange={(event) => setColorPalette(event.target.value as ColorPalette)} aria-label="Identidade visual">
              {palettes.map((palette) => <option key={palette.value} value={palette.value}>{palette.label}</option>)}
            </select>
          </label>
          <button type="button" className="ds-theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}>
            <AppIcon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
            <span>{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
          </button>
        </div>
      </header>

      <section className={`ds-preview-stage ds-preview-stage--${viewport}`} aria-label={`Pré-visualização ${viewport}`}>
        <div className="ds-app-frame">
          <aside className="ds-sidebar" aria-label="Navegação principal">
            <div className="ds-sidebar-brand"><span className="ds-brand-mark">O</span><strong>Orbe</strong></div>
            <span className="ds-nav-caption">PRINCIPAL</span>
            {navigation.slice(0, 3).map((item) => (
              <button key={item.label} type="button" className={activeNavigation === item.label ? 'ds-side-link is-active' : 'ds-side-link'} aria-label={item.label} title={item.label} onClick={() => setActiveNavigation(item.label)}>
                <AppIcon name={item.icon} size={18} /><span>{item.label}</span>
              </button>
            ))}
            <span className="ds-nav-caption ds-nav-caption--spaced">GESTÃO FINANCEIRA</span>
            <button type="button" className={activeNavigation === 'Contas' ? 'ds-side-link is-active' : 'ds-side-link'} onClick={() => setActiveNavigation('Contas')}><AppIcon name="wallet" size={18} /><span>Contas</span></button>
            <button type="button" className="ds-side-link" onClick={() => setActiveNavigation('Cartões')}><AppIcon name="creditCard" size={18} /><span>Cartões</span></button>
            <div className="ds-sidebar-footer"><span className="ds-avatar">LC</span><span><strong>Lucas Curto</strong><small>Conta de demonstração</small></span></div>
          </aside>

          <div className="ds-workspace">
            <header className="ds-page-header">
              <div>
                <span className="ds-eyebrow">GESTÃO FINANCEIRA</span>
                <h1>Movimentos</h1>
              </div>
              <div className="ds-header-actions">
                <button className="ds-icon-button" type="button" aria-label="Notificações" onClick={notifyPrototype}><AppIcon name="bell" /></button>
                <button className="ds-period-button" type="button" aria-label="Selecionar período: dezembro de 2026" title="Selecionar período" onClick={notifyPrototype}><AppIcon name="calendar" size={16}/><span>Dezembro 2026</span><AppIcon name="chevronRight" size={15} /></button>
  
              </div>
            </header>

            <div className="ds-page-content">
              <section className="ds-kpi-grid" aria-label="Indicadores demonstrativos">
                <Card className="ds-kpi-card" backgroundColor="var(--orbe-surface)" borderWidth={1} borderColor="var(--orbe-border)">
                  <span className="ds-kpi-label">Receitas</span><strong className="ds-kpi-value ds-positive">4.250,00 €</strong><span className="ds-kpi-foot">No período selecionado</span>
                </Card>
                <Card className="ds-kpi-card" backgroundColor="var(--orbe-surface)" borderWidth={1} borderColor="var(--orbe-border)">
                  <span className="ds-kpi-label">Despesas</span><strong className="ds-kpi-value">2.180,00 €</strong><span className="ds-kpi-foot">No período selecionado</span>
                </Card>
                <Card className="ds-kpi-card ds-kpi-result" backgroundColor="var(--orbe-surface)" borderWidth={1} borderColor="var(--orbe-border)">
                  <span className="ds-kpi-label">Resultado</span><strong className="ds-kpi-value ds-positive">+ 2.070,00 €</strong><span className="ds-kpi-foot">Diferença demonstrativa</span>
                </Card>
              </section>

              <section className="ds-movements-section">
                <Card className="ds-panel ds-transactions-panel" backgroundColor="var(--orbe-surface)" borderWidth={1} borderColor="var(--orbe-border)">
                  <div className="ds-panel-heading">
                    <div><h2>Todos os movimentos</h2><p>Acompanhe as operações financeiras.</p></div>
                    <span className="ds-results-count">{transactions.length} movimentos</span>
                  </div>
                  <div className="ds-list-toolbar">
                    <label className="ds-search-field">
                      <AppIcon name="search" size={17}/>
                      <input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Pesquisar movimentos" aria-label="Pesquisar movimentos"/>
                    </label>
                    <button className="ds-filter-button" type="button" aria-label="Limpar filtros" title="Limpar filtros" onClick={() => { setActiveFilter('Todos'); setSearchTerm('') }}><AppIcon name="filter" size={16}/></button>
                  </div>
                  <div className="ds-filter-row" role="group" aria-label="Filtrar movimentos por estado">
                    {['Todos', 'Pendentes', 'Realizados'].map((filter) => (
                      <button key={filter} type="button" className={activeFilter === filter ? 'ds-filter-chip is-active' : 'ds-filter-chip'} aria-pressed={activeFilter === filter} onClick={() => setActiveFilter(filter)}>{filter}</button>
                    ))}
                  </div>
                  <div className="ds-transaction-list">
                    {transactions.filter((transaction) => (activeFilter === 'Todos' || transaction.status === (activeFilter === 'Pendentes' ? 'Pendente' : 'Realizado')) && (transaction.title + ' ' + transaction.detail).toLocaleLowerCase('pt-PT').includes(searchTerm.toLocaleLowerCase('pt-PT'))).map((transaction) => (
                      <button className="ds-transaction-row" type="button" key={transaction.id} onClick={() => setSelectedMovement(transaction)} aria-label={`Ver detalhes de ${transaction.title}`}>
                        <span className={`ds-transaction-icon ds-transaction-icon--${transaction.kind}`}><AppIcon name={transaction.icon} size={18} /></span>
                        <span className="ds-transaction-copy"><strong>{transaction.title}</strong><small>{transaction.detail}</small></span>
                        <span className="ds-transaction-meta"><strong className={transaction.kind === 'income' ? 'ds-positive' : ''}>{transaction.amount}</strong><small className={transaction.status === 'Pendente' ? 'ds-pending' : 'ds-complete'}>{transaction.status}</small></span>
                      </button>
                    ))}
                    {transactions.filter((transaction) => (activeFilter === 'Todos' || transaction.status === (activeFilter === 'Pendentes' ? 'Pendente' : 'Realizado')) && (transaction.title + ' ' + transaction.detail).toLocaleLowerCase('pt-PT').includes(searchTerm.toLocaleLowerCase('pt-PT'))).length === 0 ? <p className="ds-empty-state">Nenhum movimento corresponde à pesquisa ou ao filtro selecionado.</p> : null}
                  </div>
                </Card>
              </section>
            </div>
          </div>

          <nav className="ds-bottom-nav" aria-label="Navegação móvel">
            {navigation.map((item) => (
              <button key={item.label} type="button" className={activeNavigation === item.label ? 'is-active' : ''} aria-current={activeNavigation === item.label ? 'page' : undefined} aria-label={item.label} title={item.label} onClick={() => setActiveNavigation(item.label)}>
                <AppIcon name={item.icon} size={19} /><span>{item.label}</span>
              </button>
            ))}
          </nav>
      <div className="ds-fab-wrap">
        {fabOpen ? <div className="ds-fab-menu" role="menu" aria-label="Criar movimento">
          <button type="button" role="menuitem" onClick={() => openCreation('Despesa')}><AppIcon name="expense" size={17}/> Nova despesa</button>
          <button type="button" role="menuitem" onClick={() => openCreation('Receita')}><AppIcon name="income" size={17}/> Nova receita</button>
          <button type="button" role="menuitem" onClick={() => openCreation('Transferência')}><AppIcon name="transfer" size={17}/> Nova transferência</button>
        </div> : null}
        <button className={fabOpen ? "ds-fab is-open" : "ds-fab"} type="button" aria-label={fabOpen ? 'Fechar criação de movimento' : 'Criar movimento'} aria-expanded={fabOpen} aria-haspopup="menu" onClick={() => setFabOpen((open) => !open)}><AppIcon name="plus" size={24}/></button>
      </div>
      {creationType ? <div className="ds-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCreation() }}>
        <section ref={dialogRef} className="ds-create-dialog" role="dialog" aria-modal="true" aria-labelledby="ds-create-title" tabIndex={-1}>
          <div className="ds-dialog-heading"><div><span className="ds-eyebrow">NOVO MOVIMENTO</span><h2 id="ds-create-title">Nova {creationType.toLocaleLowerCase('pt-PT')}</h2></div><button type="button" className="ds-icon-button" aria-label="Fechar" title="Fechar" onClick={closeCreation}><AppIcon name="close" size={18}/></button></div>
          <form className="ds-demo-form" onSubmit={(event) => { event.preventDefault(); closeCreation(); notifyPrototype() }}>
            <label className="ds-field"><span>Descrição</span><input required placeholder="Ex.: supermercado" /></label>
            <div className="ds-form-row"><label className="ds-field"><span>Valor</span><input required inputMode="decimal" placeholder="0,00 €" /></label><label className="ds-field"><span>Data</span><input required type="date" defaultValue="2026-12-15" /></label></div>
            {creationType === 'Transferência' ? <div className="ds-form-row"><label className="ds-field"><span>Conta de origem</span><select defaultValue="principal"><option value="principal">Conta principal</option><option>Poupança</option></select></label><label className="ds-field"><span>Conta de destino</span><select defaultValue="poupanca"><option value="poupanca">Poupança</option><option>Conta principal</option></select></label></div> : <label className="ds-field"><span>Conta</span><select defaultValue="principal"><option value="principal">Conta principal</option><option>Cartão de crédito</option></select></label>}
            <div className="ds-form-actions"><button className="ds-secondary-button" type="button" aria-label="Cancelar" onClick={closeCreation}><AppIcon name="chevronLeft" size={16}/></button><button className="ds-primary-button" type="submit" aria-label="Guardar exemplo"><AppIcon name="income" size={16}/></button></div>
          </form>
          <p className="ds-dialog-note">Demonstração de interface. Não cria nem altera dados financeiros.</p>
        </section>
      </div> : null}
      {selectedMovement ? <div className="ds-dialog-backdrop ds-detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedMovement(null) }}>
        <section className="ds-create-dialog ds-movement-detail" role="dialog" aria-modal="true" aria-labelledby="ds-detail-title">
          <div className="ds-dialog-heading">
            <div><span className="ds-eyebrow">DETALHE DO MOVIMENTO</span><h2 id="ds-detail-title">{selectedMovement.title}</h2></div>
            <button type="button" className="ds-icon-button ds-close-button" aria-label="Fechar detalhes" title="Fechar" onClick={() => setSelectedMovement(null)}><AppIcon name="close" size={18}/></button>
          </div>
          <div className="ds-detail-amount">
            <span className={selectedMovement.kind === 'income' ? 'ds-positive' : ''}>{selectedMovement.amount}</span>
            <small className={selectedMovement.status === 'Pendente' ? 'ds-pending' : 'ds-complete'}>{selectedMovement.status}</small>
          </div>
          <dl className="ds-detail-fields">
            <div><dt><AppIcon name="calendar" size={15}/> Data</dt><dd>{selectedMovement.detail.split(' · ')[0]}</dd></div>
            {selectedMovement.card ? <div><dt><AppIcon name="creditCard" size={15}/> Cartão</dt><dd>{selectedMovement.card}</dd></div> : null}
            {selectedMovement.account ? <div><dt><AppIcon name="wallet" size={15}/> Conta</dt><dd>{selectedMovement.account}</dd></div> : null}
            {selectedMovement.invoice ? <div><dt><AppIcon name="calendar" size={15}/> Fatura</dt><dd>{selectedMovement.invoice}</dd></div> : null}
            {selectedMovement.dueDate ? <div><dt><AppIcon name="calendar" size={15}/> Vencimento</dt><dd>{selectedMovement.dueDate}</dd></div> : null}
            {selectedMovement.installment ? <div><dt><AppIcon name="activity" size={15}/> Prestação</dt><dd>{selectedMovement.installment}</dd></div> : null}
            {selectedMovement.totalAmount ? <div><dt><AppIcon name="tag" size={15}/> Valor total</dt><dd>{selectedMovement.totalAmount}</dd></div> : null}
            {selectedMovement.paymentMethod ? <div><dt><AppIcon name="creditCard" size={15}/> Modalidade</dt><dd>{selectedMovement.paymentMethod}</dd></div> : null}
            <div><dt><AppIcon name="activity" size={15}/> Tipo</dt><dd>{selectedMovement.kind === 'income' ? 'Receita' : selectedMovement.kind === 'expense' ? 'Despesa' : 'Transferência'}</dd></div>
            <div><dt><AppIcon name="tag" size={15}/> Referência</dt><dd>MV-{String(selectedMovement.id).padStart(5, '0')}</dd></div>
          </dl>
          <div className="ds-detail-actions">
            <button type="button" className="ds-secondary-button" onClick={() => { setSelectedMovement(null); setFeedback('Edição demonstrativa: o formulário de edição será apresentado nesta etapa do produto.') }}><AppIcon name="edit" size={16}/> Editar</button>
            {selectedMovement.status === 'Pendente' ? <button type="button" className="ds-primary-button" onClick={() => { setSelectedMovement(null); setFeedback('Ação demonstrativa: operação pendente selecionada para liquidação.') }}><AppIcon name="shield" size={16}/> Liquidar</button> : null}
            <button type="button" className="ds-icon-button ds-danger-action" aria-label="Eliminar movimento" title="Eliminar" onClick={() => { setSelectedMovement(null); setFeedback('Ação demonstrativa: pedido de eliminação do movimento.') }}><AppIcon name="trash" size={16}/></button>
          </div>
          <p className="ds-dialog-note">Dados demonstrativos. As ações não alteram o motor financeiro.</p>
        </section>
      </div> : null}
        </div>
      </section>

      {feedback ? <div className="ds-feedback" role="status" aria-live="polite">{feedback}<button type="button" aria-label="Fechar mensagem" onClick={() => setFeedback('')}>×</button></div> : null}
      <footer className="ds-preview-footer">Protótipo isolado · componentes demonstrativos · sem alterações no comportamento financeiro</footer>
    </main>
  )
}

export default function DesignSystemPreview() {
  return <ThemeProvider><PreviewContent /></ThemeProvider>
}
