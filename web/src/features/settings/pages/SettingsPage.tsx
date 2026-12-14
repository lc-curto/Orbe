import { PageHeader } from '../../../shared/components/PageHeader'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { AuthUser, Category } from '../../../api/types'
import { createCategory, deleteCategory, fetchCategories, updateCategory } from '../../../api/finance'
import { AppIcon } from '../../../shared/components/AppIcon'
import type { AppIconName } from '../../../shared/components/AppIcon'
import { useCurrency } from '../../currency/useCurrency'
import type { CurrencySymbol } from '../../currency/types'
import { useTheme } from '../../theme/useTheme'
import type { ThemeMode } from '../../theme/types'
import { colorPaletteOptions } from '../../theme/colorPalettes'
import { ResponsiveFormContainer } from '../../movements/components/MovementForm'

type Props = { user: AuthUser; categories: Category[]; onCategoriesChanged: () => void }
type SettingsCategory = 'preferences' | 'account' | 'security' | 'data' | 'about' | 'categories'
type CategoryItem = { id: SettingsCategory; title: string; description: string; icon: AppIconName }

const settingsCategories: CategoryItem[] = [
  { id: 'preferences', title: 'Preferências', description: 'Moeda e aparência', icon: 'settings' },
  { id: 'categories', title: 'Categorias', description: 'Classificação e organização', icon: 'tag' },
  { id: 'account', title: 'Conta', description: 'Perfil e dados de acesso', icon: 'user' },
  { id: 'security', title: 'Segurança', description: 'Proteção da conta', icon: 'shield' },
  { id: 'data', title: 'Dados e privacidade', description: 'Exportação e cópias de segurança', icon: 'database' },
  { id: 'about', title: 'Sobre o Orbe', description: 'Informação da aplicação', icon: 'info' },
]

const currencyOptions: Array<{ value: CurrencySymbol; label: string }> = [
  { value: '$', label: 'Dólar americano (USD · $)' },
  { value: '€', label: 'Euro (EUR · €)' },
  { value: '¥', label: 'Iene japonês (JPY · ¥)' },
  { value: '£', label: 'Libra esterlina (GBP · £)' },
  { value: 'CN¥', label: 'Yuan chinês (CNY · CN¥)' },
  { value: 'CHF', label: 'Franco suíço (CHF)' },
  { value: 'CA$', label: 'Dólar canadiano (CAD · CA$)' },
  { value: 'A$', label: 'Dólar australiano (AUD · A$)' },
  { value: 'HK$', label: 'Dólar de Hong Kong (HKD · HK$)' },
  { value: 'R$', label: 'Real brasileiro (BRL · R$)' },
]

const themeOptions: Array<{ value: ThemeMode; label: string; icon: AppIconName }> = [
  { value: 'light', label: 'Claro', icon: 'sun' },
  { value: 'dark', label: 'Escuro', icon: 'moon' },
  { value: 'system', label: 'Sistema', icon: 'monitor' },
]

function SettingsNavItem({ item, selected, onSelect }: { item: CategoryItem; selected: boolean; onSelect: () => void }) {
  return <button type="button" className="settings-nav-item" aria-current={selected ? 'page' : undefined} onClick={onSelect}>
    <AppIcon name={item.icon} size={20} />
    <span className="settings-nav-item-copy"><strong>{item.title}</strong><small>{item.description}</small></span>
    <AppIcon name="chevronRight" size={18} />
  </button>
}

function SettingsProfile({ user, onSelect }: { user: AuthUser; onSelect?: () => void }) {
  const content = <>
    <span className="settings-profile-avatar" aria-hidden="true"><AppIcon name="user" size={22} /></span>
    <span className="settings-profile-copy"><strong>{user.name}</strong><small>{user.email}</small></span>
    <AppIcon name="chevronRight" size={18} />
  </>
  return onSelect
    ? <button type="button" className="settings-profile-card settings-profile-button" onClick={onSelect}>{content}</button>
    : <div className="settings-profile-card">{content}</div>
}

function SettingsPageTitle({ title }: { title: string }) {
  return <header className="settings-category-header"><h2>{title}</h2></header>
}

function PreferencesContent() {
  const { symbol, setSymbol } = useCurrency()
  const { theme, setTheme, colorPalette, setColorPalette } = useTheme()

  return <div className="settings-content-stack">
    <section className="settings-preference-group" aria-labelledby="settings-currency-title">
      <div className="settings-preference-copy"><h3 id="settings-currency-title">Moeda de apresentação</h3><p>Altera apenas o símbolo apresentado; não converte valores.</p></div>
      <label className="settings-select-label" htmlFor="settings-currency">
        <span>Símbolo</span>
        <select id="settings-currency" value={symbol} onChange={(event) => setSymbol(event.target.value as CurrencySymbol)}>
          {currencyOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
    </section>
    <section className="settings-preference-group" aria-labelledby="settings-appearance-title">
      <div className="settings-preference-copy"><h3 id="settings-appearance-title">Aparência</h3><p>Escolhe como o Orbe é apresentado neste dispositivo.</p></div>
      <div className="settings-theme-options" role="group" aria-label="Tema da interface">
        {themeOptions.map((option) => <button key={option.value} type="button" className="settings-theme-option" aria-pressed={theme === option.value} onClick={() => setTheme(option.value)}><AppIcon name={option.icon} size={18} /><span>{option.label}</span></button>)}
      </div>
    </section>
    <section className="settings-preference-group" aria-labelledby="settings-color-palette-title">
      <div className="settings-preference-copy"><h3 id="settings-color-palette-title">Paleta de cores</h3><p>Personaliza as cores da interface sem alterar o modo claro ou escuro.</p></div>
      <div className="settings-color-palette-grid" role="group" aria-label="Paleta de cores">
        {colorPaletteOptions.map((option) => <button key={option.value} type="button" className="settings-color-palette" aria-label={option.label} aria-pressed={colorPalette === option.value} onClick={() => setColorPalette(option.value)}>
          <span className="settings-color-palette-swatches" aria-hidden="true">{option.swatches.map((color) => <span key={color} style={{ backgroundColor: color }} />)}</span>
          <strong>{option.label}</strong><small>{option.description}</small>
        </button>)}
      </div>
    </section>
    <p className="settings-note">Moeda, modo de aparência e paleta são preferências locais deste navegador. A moeda altera apenas o símbolo; não modifica os dados financeiros.</p>
  </div>
}

function CategoryManagement({ categories, onCategoriesChanged }: { categories: Category[]; onCategoriesChanged: () => void }) {
  const [name, setName] = useState('')
  const [nature, setNature] = useState<'EXPENSE' | 'INCOME'>('EXPENSE')
  const [classification, setClassification] = useState<'FIXED' | 'VARIABLE' | ''>('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editClassification, setEditClassification] = useState<'FIXED' | 'VARIABLE' | ''>('')
  const [activeNature, setActiveNature] = useState<'EXPENSE' | 'INCOME'>('EXPENSE')
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [archivedItems, setArchivedItems] = useState<Category[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pendingRemoval, setPendingRemoval] = useState<Category | null>(null)

  const activeItems = showArchived ? archivedItems.filter((item) => item.status === 'ARCHIVED') : categories.filter((item) => item.status === 'ACTIVE')
  const expenseCount = categories.filter((item) => item.nature === 'EXPENSE').length
  const incomeCount = categories.filter((item) => item.nature === 'INCOME').length
  const visibleItems = useMemo(() => activeItems
    .filter((item) => item.nature === activeNature)
    .filter((item) => item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt')), [activeItems, activeNature, search])

  useEffect(() => {
    let active = true
    if (showArchived) {
      void fetchCategories(true).then((result) => { if (active) setArchivedItems(result) }).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as categorias arquivadas.')
      })
    }
    return () => { active = false }
  }, [showArchived, categories])

  async function submitNewCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || !classification) {
      setError('Preenche o nome e seleciona uma classificação para criar a categoria.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await createCategory({ name: name.trim(), nature, classification })
      setName('')
      setClassification('')
      setFormOpen(false)
      onCategoriesChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível criar a categoria.')
    } finally {
      setBusy(false)
    }
  }

  function beginEdit(category: Category) {
    setEditingId(category.id)
    setEditName(category.name)
    setEditClassification(category.classification ?? '')
    setError(null)
  }

  async function saveEdit(categoryId: number) {
    if (!editName.trim() || !editClassification) return
    setBusy(true)
    setError(null)
    try {
      await updateCategory(categoryId, { name: editName.trim(), classification: editClassification })
      setEditingId(null)
      onCategoriesChanged()
      if (showArchived) setArchivedItems(await fetchCategories(true))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a categoria.')
    } finally {
      setBusy(false)
    }
  }

  async function removeOrArchive() {
    if (!pendingRemoval || busy) return
    const category = pendingRemoval
    const usageCount = (category.operations_count ?? 0)
      + (category.recurrence_schedules_count ?? 0)
      + (category.recurrence_occurrences_count ?? 0)
      + (category.installment_plans_count ?? 0)
    setBusy(true)
    setError(null)
    try {
      await deleteCategory(category.id)
      setPendingRemoval(null)
      if (showArchived) setArchivedItems(await fetchCategories(true))
      onCategoriesChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : usageCount > 0 ? 'Não foi possível arquivar a categoria.' : 'Não foi possível excluir a categoria.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="settings-content-stack category-management">
    <div className="category-management-heading">
      <div><h3>Organiza as tuas categorias</h3><p>Classifica despesas e receitas para manter a tua visão financeira organizada.</p></div>
      <button type="button" className="category-new-button" onClick={() => setFormOpen((open) => !open)} aria-expanded={formOpen}>
        <AppIcon name={formOpen ? 'chevronLeft' : 'plus'} size={18} />{formOpen ? 'Fechar' : 'Nova categoria'}
      </button>
    </div>

    <div className="category-summary" aria-label="Resumo de categorias">
      <div className="category-summary-card"><span>Total</span><strong>{categories.length}</strong></div>
      <div className="category-summary-card"><span>Despesas</span><strong>{expenseCount}</strong></div>
      <div className="category-summary-card"><span>Receitas</span><strong>{incomeCount}</strong></div>
    </div>

    {formOpen ? <section className="settings-category-form category-create-panel" aria-labelledby="category-create-title">
      <div className="settings-preference-copy"><h3 id="category-create-title">Nova categoria</h3><p>Define a natureza e a classificação. A classificação é obrigatória.</p></div>
      <form className="settings-category-create-form" onSubmit={(event) => void submitNewCategory(event)}>
        <label className="settings-select-label"><span>Nome</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required placeholder="Ex.: Supermercado" /></label>
        <div className="settings-category-form-fields">
          <label className="settings-select-label"><span>Natureza</span><select value={nature} onChange={(event) => setNature(event.target.value as 'EXPENSE' | 'INCOME')}><option value="EXPENSE">Despesa</option><option value="INCOME">Receita</option></select></label>
          <label className="settings-select-label"><span>Classificação</span><select value={classification} required onChange={(event) => setClassification(event.target.value as 'FIXED' | 'VARIABLE' | '')}><option value="">Selecionar classificação</option><option value="FIXED">Fixa</option><option value="VARIABLE">Variável</option></select></label>
        </div>
        <button type="submit" className="settings-category-primary-button" disabled={busy}>{busy ? 'A guardar…' : 'Adicionar categoria'}</button>
      </form>
    </section> : null}

    <div className="category-controls">
      <div className="category-tabs" role="group" aria-label="Filtrar por natureza">
        <button type="button" className={activeNature === 'EXPENSE' ? 'active expense' : ''} aria-pressed={activeNature === 'EXPENSE'} onClick={() => setActiveNature('EXPENSE')}>Despesas <span>{expenseCount}</span></button>
        <button type="button" className={activeNature === 'INCOME' ? 'active income' : ''} aria-pressed={activeNature === 'INCOME'} onClick={() => setActiveNature('INCOME')}>Receitas <span>{incomeCount}</span></button>
      </div>
      <label className="category-search"><AppIcon name="tag" size={18} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar categoria…" aria-label="Pesquisar categoria" /></label>
    </div>

    <div className="settings-category-toolbar category-list-toolbar">
      <div><h3>{showArchived ? 'Categorias arquivadas' : 'Categorias existentes'}</h3><p>As categorias sem utilização podem ser editadas ou excluídas. As já utilizadas são arquivadas para preservar o histórico.</p></div>
      <label className="settings-category-archived-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /><span>Mostrar arquivadas</span></label>
    </div>
    {error ? <p className="settings-category-error" role="alert">{error}</p> : null}
    {visibleItems.length ? <div className="category-card-grid">
      {visibleItems.map((item) => <article className="category-card" key={item.id}>
        {editingId === item.id ? <div className="settings-category-edit category-card-edit">
          <label className="settings-select-label"><span>Nome</span><input value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={120} /></label>
          <label className="settings-select-label"><span>Classificação</span><select value={editClassification} required onChange={(event) => setEditClassification(event.target.value as 'FIXED' | 'VARIABLE' | '')}><option value="">Selecionar classificação</option><option value="FIXED">Fixa</option><option value="VARIABLE">Variável</option></select></label>
          <div className="settings-category-actions"><button type="button" onClick={() => void saveEdit(item.id)} disabled={busy || !editName.trim() || !editClassification}>Guardar</button><button type="button" className="secondary" onClick={() => setEditingId(null)} disabled={busy}>Cancelar</button></div>
        </div> : <>
          <div className="category-card-top">
            <span className={item.nature === 'EXPENSE' ? 'category-card-icon expense' : 'category-card-icon income'}><AppIcon name={item.nature === 'EXPENSE' ? 'expense' : 'income'} size={21} /></span>
            <div className="category-card-copy"><strong>{item.name}</strong><span>{item.classification === 'FIXED' ? (item.nature === 'EXPENSE' ? 'Despesa fixa' : 'Receita fixa') : item.classification === 'VARIABLE' ? (item.nature === 'EXPENSE' ? 'Despesa variável' : 'Receita variável') : 'Sem classificação'}</span></div>
            <span className={item.status === 'ARCHIVED' ? 'category-status archived' : 'category-status'}>{item.status === 'ARCHIVED' ? 'Arquivada' : 'Ativa'}</span>
          </div>
          <div className="category-card-footer">
            <span className={item.is_system ? 'category-origin system' : 'category-origin'}>{item.is_system ? 'Predefinida' : 'Personalizada'} · {((item.operations_count ?? 0) + (item.recurrence_schedules_count ?? 0) + (item.recurrence_occurrences_count ?? 0) + (item.installment_plans_count ?? 0)) > 0 ? ((item.operations_count ?? 0) + (item.recurrence_schedules_count ?? 0) + (item.recurrence_occurrences_count ?? 0) + (item.installment_plans_count ?? 0)) + ' utilização(ões)' : 'Não utilizada'}</span>
            {item.status === 'ACTIVE' ? <div className="category-card-actions">
              {((item.operations_count ?? 0) + (item.recurrence_schedules_count ?? 0) + (item.recurrence_occurrences_count ?? 0) + (item.installment_plans_count ?? 0)) === 0 ? <button type="button" onClick={() => beginEdit(item)} aria-label={`Editar ${item.name}`} title="Editar"><AppIcon name="settings" size={16} /><span>Editar</span></button> : null}
              <button type="button" className="danger" onClick={() => { setError(null); setPendingRemoval(item) }} disabled={busy} aria-label={`${((item.operations_count ?? 0) + (item.recurrence_schedules_count ?? 0) + (item.recurrence_occurrences_count ?? 0) + (item.installment_plans_count ?? 0)) > 0 ? 'Arquivar' : 'Excluir'} ${item.name}`} title={((item.operations_count ?? 0) + (item.recurrence_schedules_count ?? 0) + (item.recurrence_occurrences_count ?? 0) + (item.installment_plans_count ?? 0)) > 0 ? 'Arquivar' : 'Excluir'}><AppIcon name="tag" size={16} /><span>{((item.operations_count ?? 0) + (item.recurrence_schedules_count ?? 0) + (item.recurrence_occurrences_count ?? 0) + (item.installment_plans_count ?? 0)) > 0 ? 'Arquivar' : 'Excluir'}</span></button>
            </div> : null}
          </div>
        </>}
      </article>)}
    </div> : <div className="settings-empty-state"><AppIcon name="tag" size={24} /><strong>{search ? 'Nenhuma categoria encontrada' : 'Sem categorias nesta seleção'}</strong><p>{search ? 'Experimenta alterar os termos da pesquisa.' : 'Ainda não existem categorias para apresentar nesta natureza.'}</p></div>}
    <p className="settings-note">Categorias antigas sem classificação são apresentadas como “Sem classificação”. Ao editá-las, define explicitamente se são fixas ou variáveis. Arquivar preserva as referências e o histórico financeiro.</p>
    <ResponsiveFormContainer
      open={pendingRemoval !== null}
      title={pendingRemoval && ((pendingRemoval.operations_count ?? 0) + (pendingRemoval.recurrence_schedules_count ?? 0) + (pendingRemoval.recurrence_occurrences_count ?? 0) + (pendingRemoval.installment_plans_count ?? 0)) > 0 ? 'Arquivar categoria' : 'Excluir categoria'}
      description={pendingRemoval?.name}
      onClose={() => { if (!busy) { setPendingRemoval(null); setError(null) } }}
      submitting={busy}
    >
      <div className="settings-category-removal-form">
        <p>{pendingRemoval && ((pendingRemoval.operations_count ?? 0) + (pendingRemoval.recurrence_schedules_count ?? 0) + (pendingRemoval.recurrence_occurrences_count ?? 0) + (pendingRemoval.installment_plans_count ?? 0)) > 0
          ? 'Esta categoria já está associada a movimentos ou planeamentos financeiros. Será arquivada e continuará disponível no histórico, sem poder ser usada em novos movimentos.'
          : 'Esta categoria ainda não foi utilizada. Será excluída permanentemente. Esta ação não pode ser desfeita.'}</p>
        {error ? <p className="settings-category-error" role="alert">{error}</p> : null}
        <div className="orbe-form-actions">
          <button type="button" className="orbe-button orbe-button-secondary" onClick={() => { setPendingRemoval(null); setError(null) }} disabled={busy}>Cancelar</button>
          <button type="button" className={`orbe-button ${pendingRemoval && ((pendingRemoval.operations_count ?? 0) + (pendingRemoval.recurrence_schedules_count ?? 0) + (pendingRemoval.recurrence_occurrences_count ?? 0) + (pendingRemoval.installment_plans_count ?? 0)) > 0 ? 'orbe-button-primary' : 'orbe-button-danger'}`} onClick={() => void removeOrArchive()} disabled={busy || !pendingRemoval}>
            {busy ? 'A processar…' : pendingRemoval && ((pendingRemoval.operations_count ?? 0) + (pendingRemoval.recurrence_schedules_count ?? 0) + (pendingRemoval.recurrence_occurrences_count ?? 0) + (pendingRemoval.installment_plans_count ?? 0)) > 0 ? 'Confirmar arquivo' : 'Excluir categoria'}
          </button>
        </div>
      </div>
    </ResponsiveFormContainer>
  </div>
}

function SettingsCategoryContent({ category, user, categories, onCategoriesChanged }: { category: SettingsCategory; user: AuthUser; categories: Category[]; onCategoriesChanged: () => void }) {
  if (category === 'preferences') return <PreferencesContent />
  if (category === 'categories') return <CategoryManagement categories={categories} onCategoriesChanged={onCategoriesChanged} />
  if (category === 'account') return <div className="settings-content-stack">
    <section className="settings-detail-card"><span className="settings-detail-label">Nome</span><strong>{user.name}</strong></section>
    <section className="settings-detail-card"><span className="settings-detail-label">Email</span><strong className="settings-break-word">{user.email}</strong></section>
    <p className="settings-note">Os dados de perfil e as opções de acesso são geridos pela tua conta.</p>
  </div>
  if (category === 'security') return <div className="settings-content-stack"><section className="settings-information-panel"><span className="settings-information-icon"><AppIcon name="shield" size={22} /></span><div><h3>Segurança da conta</h3><p>As opções de segurança e autenticação são geridas pela conta.</p></div></section></div>
  if (category === 'data') return <div className="settings-content-stack"><section className="settings-information-panel"><span className="settings-information-icon"><AppIcon name="database" size={22} /></span><div><h3>Exportação e cópias de segurança</h3><p>Exportação, cópias de segurança e restauro ainda não estão disponíveis no Orbe.</p><span className="settings-status">Indisponível</span></div></section></div>
  return <div className="settings-content-stack"><section className="settings-detail-card"><span className="settings-detail-label">Aplicação</span><strong>Orbe</strong><span>Gestão financeira pessoal</span></section><section className="settings-detail-card"><span className="settings-detail-label">Plataforma</span><strong>Web</strong></section></div>
}

export function SettingsPage({ user, categories, onCategoriesChanged }: Props) {
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('preferences')
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches)
  const activeItem = settingsCategories.find((item) => item.id === activeCategory) ?? settingsCategories[0]

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1024px)')
    const updateViewport = () => setIsMobile(media.matches)
    updateViewport()
    media.addEventListener('change', updateViewport)
    return () => media.removeEventListener('change', updateViewport)
  }, [])

  const selectCategory = (category: SettingsCategory) => {
    setActiveCategory(category)
    setMobileDetailOpen(isMobile)
    if (isMobile) window.scrollTo({ top: 0, behavior: 'auto' })
  }

  const returnToOverview = () => {
    setMobileDetailOpen(false)
    setActiveCategory('preferences')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  return <section className="settings-page" aria-labelledby="settings-page-title">
    {(!isMobile || !mobileDetailOpen) ? <PageHeader title="Configurações" titleId="settings-page-title" className="settings-page-header" /> : null}
    {isMobile
      ? mobileDetailOpen
        ? <div className="settings-mobile-detail">
            <div className="settings-mobile-back"><button type="button" onClick={returnToOverview} aria-label="Voltar às configurações"><AppIcon name="chevronLeft" size={20} /><span>Configurações</span></button></div>
            <SettingsPageTitle title={activeItem.title} />
            <SettingsCategoryContent category={activeCategory} user={user} categories={categories} onCategoriesChanged={onCategoriesChanged} />
          </div>
        : <div className="settings-mobile-overview">
            <SettingsProfile user={user} onSelect={() => selectCategory('account')} />
            <nav className="settings-mobile-category-list" aria-label="Categorias de configurações">
              {settingsCategories.map((item) => <SettingsNavItem key={item.id} item={item} selected={false} onSelect={() => selectCategory(item.id)} />)}
            </nav>
          </div>
      : <div className="settings-desktop-layout">
          <aside className="settings-sidebar" aria-label="Navegação de configurações">
            <SettingsProfile user={user} onSelect={() => selectCategory('account')} />
            <nav className="settings-sidebar-nav">{settingsCategories.map((item) => <SettingsNavItem key={item.id} item={item} selected={activeCategory === item.id} onSelect={() => selectCategory(item.id)} />)}</nav>
          </aside>
          <div className="settings-category-panel"><SettingsPageTitle title={activeItem.title} /><SettingsCategoryContent category={activeCategory} user={user} categories={categories} onCategoriesChanged={onCategoriesChanged} /></div>
        </div>}
  </section>
}
