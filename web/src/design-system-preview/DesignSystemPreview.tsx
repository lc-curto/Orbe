import { useEffect, useRef, useState } from 'react'
import { ThemeProvider } from '../features/theme/ThemeProvider'
import { useTheme } from '../features/theme/useTheme'
import type { ColorPalette } from '../features/theme/types'
import { AppIcon, type AppIconName } from '../shared/components/AppIcon'
import { Button, Card } from '../design-system/primitives'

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
}> = [
  { id: 1, title: 'Salário', detail: 'Hoje · Conta principal', amount: '+ 2.450,00 €', kind: 'income', status: 'Realizado', icon: 'income' },
  { id: 2, title: 'Renda', detail: 'Ontem · Habitação', amount: '− 850,00 €', kind: 'expense', status: 'Realizado', icon: 'house' },
  { id: 3, title: 'Supermercado', detail: '15 dez · Cartão de crédito', amount: '− 74,35 €', kind: 'expense', status: 'Pendente', icon: 'expense' },
  { id: 4, title: 'Transferência', detail: '14 dez · Entre contas', amount: '250,00 €', kind: 'transfer', status: 'Realizado', icon: 'transfer' },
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
  const [activeNavigation, setActiveNavigation] = useState('Movimentos')
  const [feedback, setFeedback] = useState('')
  const [fabOpen, setFabOpen] = useState(false)
  const [creationType, setCreationType] = useState<'Despesa' | 'Receita' | 'Transferência' | null>(null)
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
              <button key={item.label} type="button" className={activeNavigation === item.label ? 'ds-side-link is-active' : 'ds-side-link'} onClick={() => setActiveNavigation(item.label)}>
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
                <button className="ds-period-button" type="button" onClick={notifyPrototype}>Dezembro 2026 <AppIcon name="chevronRight" size={15} /></button>
  
              </div>
            </header>

            <div className="ds-demo-notice">Dados demonstrativos — este protótipo não está ligado ao motor financeiro nem à API.</div>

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

              <section className="ds-content-grid">
                <Card className="ds-panel ds-transactions-panel" backgroundColor="var(--orbe-surface)" borderWidth={1} borderColor="var(--orbe-border)">
                  <div className="ds-panel-heading">
                    <div><h2>Atividade financeira</h2><p>Movimentos recentes</p></div>
                    <button className="ds-text-action" type="button" onClick={() => { setActiveFilter('Todos'); setFeedback('A lista demonstrativa está a mostrar todos os movimentos.') }}>Ver todos</button>
                  </div>
                  <div className="ds-filter-row" role="group" aria-label="Filtrar movimentos">
                    {['Todos', 'Pendentes', 'Realizados'].map((filter) => (
                      <button key={filter} type="button" className={activeFilter === filter ? 'ds-filter-chip is-active' : 'ds-filter-chip'} aria-pressed={activeFilter === filter} onClick={() => setActiveFilter(filter)}>{filter}</button>
                    ))}
                  </div>
                  <div className="ds-transaction-list">
                    {transactions.filter((transaction) => activeFilter === 'Todos' || transaction.status === (activeFilter === 'Pendentes' ? 'Pendente' : 'Realizado')).map((transaction) => (
                      <button className="ds-transaction-row" type="button" key={transaction.id} onClick={notifyPrototype}>
                        <span className={`ds-transaction-icon ds-transaction-icon--${transaction.kind}`}><AppIcon name={transaction.icon} size={18} /></span>
                        <span className="ds-transaction-copy"><strong>{transaction.title}</strong><small>{transaction.detail}</small></span>
                        <span className="ds-transaction-meta"><strong className={transaction.kind === 'income' ? 'ds-positive' : ''}>{transaction.amount}</strong><small className={transaction.status === 'Pendente' ? 'ds-pending' : 'ds-complete'}>{transaction.status}</small></span>
                      </button>
                    ))}
                  </div>
                </Card>

                <Card className="ds-panel ds-form-panel" backgroundColor="var(--orbe-surface)" borderWidth={1} borderColor="var(--orbe-border)">
                  <div className="ds-panel-heading"><div><h2>Componentes de formulário</h2><p>Campos e ações reutilizáveis</p></div></div>
                  <form className="ds-demo-form" onSubmit={(event) => { event.preventDefault(); notifyPrototype() }}>
                    <label className="ds-field"><span>Descrição</span><input type="text" defaultValue="Compra de supermercado" /></label>
                    <div className="ds-form-row">
                      <label className="ds-field"><span>Valor</span><input type="text" inputMode="decimal" defaultValue="74,35 €" /></label>
                      <label className="ds-field"><span>Tipo</span><select defaultValue="expense"><option value="expense">Despesa</option><option value="income">Receita</option><option value="transfer">Transferência</option></select></label>
                    </div>
                    <div className="ds-form-actions">
                      <Button className="ds-secondary-button" type="button" onClick={notifyPrototype} backgroundColor="var(--orbe-surface)" color="var(--orbe-text)" borderWidth={1} borderColor="var(--orbe-border)" borderRadius={10} paddingHorizontal={15}>Cancelar</Button>
                      <Button className="ds-primary-button" type="submit" backgroundColor="var(--orbe-primary)" color="var(--orbe-primary-foreground, #fff)" borderWidth={1} borderColor="transparent" borderRadius={10} paddingHorizontal={15}>Guardar exemplo</Button>
                    </div>
                  </form>
                  <div className="ds-component-divider" />
                  <div className="ds-component-samples">
                    <span className="ds-sample-label">Estados</span>
                    <div className="ds-status-row"><span className="ds-status ds-status--success">Realizado</span><span className="ds-status ds-status--pending">Pendente</span><span className="ds-status ds-status--neutral">Transferência</span></div>
                  </div>
                </Card>
              </section>

              <section className="ds-foundations">
                <div><span className="ds-eyebrow">FUNDAMENTOS</span><h2>Uma linguagem visual, vários contextos</h2><p>Botões, campos, cartões, estados e espaçamento usam os tokens semânticos existentes.</p></div>
                <div className="ds-foundation-actions">
                  <Button className="ds-primary-button" onClick={notifyPrototype} backgroundColor="var(--orbe-primary)" color="var(--orbe-primary-foreground, #fff)" borderWidth={1} borderColor="transparent" borderRadius={10} paddingHorizontal={15}>Ação principal</Button>
                  <Button className="ds-secondary-button" onClick={notifyPrototype} backgroundColor="var(--orbe-surface)" color="var(--orbe-text)" borderWidth={1} borderColor="var(--orbe-border)" borderRadius={10} paddingHorizontal={15}>Ação secundária</Button>
                  <Button className="ds-quiet-button" onClick={notifyPrototype} backgroundColor="transparent" color="var(--orbe-primary)" borderWidth={0} borderColor="transparent" borderRadius={10} paddingHorizontal={15}>Ação discreta</Button>
                </div>
              </section>
            </div>
          </div>

          <nav className="ds-bottom-nav" aria-label="Navegação móvel">
            {navigation.map((item) => (
              <button key={item.label} type="button" className={activeNavigation === item.label ? 'is-active' : ''} aria-current={activeNavigation === item.label ? 'page' : undefined} onClick={() => setActiveNavigation(item.label)}>
                <AppIcon name={item.icon} size={19} /><span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </section>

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
          <div className="ds-dialog-heading"><div><span className="ds-eyebrow">NOVO MOVIMENTO</span><h2 id="ds-create-title">Nova {creationType.toLocaleLowerCase('pt-PT')}</h2></div><button type="button" className="ds-icon-button" aria-label="Fechar" onClick={closeCreation}>×</button></div>
          <form className="ds-demo-form" onSubmit={(event) => { event.preventDefault(); closeCreation(); notifyPrototype() }}>
            <label className="ds-field"><span>Descrição</span><input required placeholder="Ex.: supermercado" /></label>
            <div className="ds-form-row"><label className="ds-field"><span>Valor</span><input required inputMode="decimal" placeholder="0,00 €" /></label><label className="ds-field"><span>Data</span><input required type="date" defaultValue="2026-12-15" /></label></div>
            {creationType === 'Transferência' ? <div className="ds-form-row"><label className="ds-field"><span>Conta de origem</span><select defaultValue="principal"><option value="principal">Conta principal</option><option>Poupança</option></select></label><label className="ds-field"><span>Conta de destino</span><select defaultValue="poupanca"><option value="poupanca">Poupança</option><option>Conta principal</option></select></label></div> : <label className="ds-field"><span>Conta</span><select defaultValue="principal"><option value="principal">Conta principal</option><option>Cartão de crédito</option></select></label>}
            <div className="ds-form-actions"><button className="ds-secondary-button" type="button" onClick={closeCreation}>Cancelar</button><button className="ds-primary-button" type="submit">Guardar exemplo</button></div>
          </form>
          <p className="ds-dialog-note">Demonstração de interface. Não cria nem altera dados financeiros.</p>
        </section>
      </div> : null}
      {feedback ? <div className="ds-feedback" role="status" aria-live="polite">{feedback}<button type="button" aria-label="Fechar mensagem" onClick={() => setFeedback('')}>×</button></div> : null}
      <footer className="ds-preview-footer">Protótipo isolado · componentes demonstrativos · sem alterações no comportamento financeiro</footer>
    </main>
  )
}

export default function DesignSystemPreview() {
  return <ThemeProvider><PreviewContent /></ThemeProvider>
}
