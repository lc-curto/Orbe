import { PageHeader } from '../../../shared/components/PageHeader'
import { useEffect, useState, type FormEvent } from 'react'
import type { AuthUser, Category } from '../../../api/types'
import { archiveCategory, createCategory, fetchCategories, updateCategory } from '../../../api/finance'
import { AppIcon } from '../../../shared/components/AppIcon'
import type { AppIconName } from '../../../shared/components/AppIcon'
import { useCurrency } from '../../currency/useCurrency'
import type { CurrencySymbol } from '../../currency/types'
import { useTheme } from '../../theme/useTheme'
import type { ThemeMode } from '../../theme/types'
import { colorPaletteOptions } from '../../theme/colorPalettes'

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
  const [showArchived, setShowArchived] = useState(false)
  const [items, setItems] = useState<Category[]>(categories)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => setItems(categories), [categories])
  useEffect(() => {
    let active = true
    if (showArchived) {
      void fetchCategories(true).then((result) => { if (active) setItems(result) }).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as categorias arquivadas.')
      })
    } else {
      setItems(categories)
    }
    return () => { active = false }
  }, [showArchived, categories])

  async function submitNewCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || !classification) return
    setBusy(true)
    setError(null)
    try {
      await createCategory({ name: name.trim(), nature, classification })
      setName('')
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
      if (showArchived) setItems(await fetchCategories(true))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a categoria.')
    } finally {
      setBusy(false)
    }
  }

  async function archive(category: Category) {
    if (!window.confirm(`Arquivar a categoria "${category.name}"? O histórico financeiro será preservado.`)) return
    setBusy(true)
    setError(null)
    try {
      await archiveCategory(category.id)
      if (showArchived) setItems(await fetchCategories(true))
      else setItems((current) => current.filter((item) => item.id !== category.id))
      onCategoriesChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível arquivar a categoria.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="settings-content-stack">
    <section className="settings-category-form">
      <div className="settings-preference-copy"><h3>Nova categoria personalizada</h3><p>Define a natureza e a classificação. A classificação é obrigatória.</p></div>
      <form className="settings-category-create-form" onSubmit={(event) => void submitNewCategory(event)}>
        <label className="settings-select-label"><span>Nome</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required placeholder="Ex.: Supermercado" /></label>
        <div className="settings-category-form-fields">
          <label className="settings-select-label"><span>Natureza</span><select value={nature} onChange={(event) => setNature(event.target.value as 'EXPENSE' | 'INCOME')}><option value="EXPENSE">Despesa</option><option value="INCOME">Receita</option></select></label>
          <label className="settings-select-label"><span>Classificação</span><select value={classification} required onChange={(event) => setClassification(event.target.value as 'FIXED' | 'VARIABLE' | '')}><option value="">Selecionar classificação</option><option value="FIXED">Fixa</option><option value="VARIABLE">Variável</option></select></label>
        </div>
        <button type="submit" className="settings-category-primary-button" disabled={busy || !name.trim() || !classification}>{busy ? 'A guardar…' : 'Adicionar categoria'}</button>
      </form>
    </section>
    <div className="settings-category-toolbar">
      <div><h3>Categorias existentes</h3><p>As categorias padrão são protegidas. As personalizadas podem ser editadas ou arquivadas.</p></div>
      <label className="settings-category-archived-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /><span>Mostrar arquivadas</span></label>
    </div>
    {error ? <p className="settings-category-error" role="alert">{error}</p> : null}
    {items.length ? <div className="settings-category-list">
      {items.map((item) => <div className="settings-category-item settings-category-managed" key={item.id}>
        {editingId === item.id ? <div className="settings-category-edit">
          <label className="settings-select-label"><span>Nome</span><input value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={120} /></label>
          <label className="settings-select-label"><span>Classificação</span><select value={editClassification} required onChange={(event) => setEditClassification(event.target.value as 'FIXED' | 'VARIABLE' | '')}><option value="">Selecionar classificação</option><option value="FIXED">Fixa</option><option value="VARIABLE">Variável</option></select></label>
          <div className="settings-category-actions"><button type="button" onClick={() => void saveEdit(item.id)} disabled={busy || !editName.trim() || !editClassification}>Guardar</button><button type="button" className="secondary" onClick={() => setEditingId(null)} disabled={busy}>Cancelar</button></div>
        </div> : <>
          <div className="settings-category-item-main"><strong className="settings-category-item-name">{item.name}</strong><span className="settings-category-item-type">{item.nature === 'EXPENSE' ? 'Despesa' : 'Receita'} · {item.classification === 'FIXED' ? 'Fixa' : item.classification === 'VARIABLE' ? 'Variável' : 'Sem classificação'}</span><span className={item.is_system ? 'settings-category-origin system' : 'settings-category-origin'}>{item.is_system ? 'Padrão do sistema' : 'Personalizada'}{item.status === 'ARCHIVED' ? ' · Arquivada' : ''}</span></div>
          {!item.is_system && item.status !== 'ARCHIVED' ? <div className="settings-category-actions"><button type="button" onClick={() => beginEdit(item)}>Editar</button><button type="button" className="secondary danger" onClick={() => void archive(item)} disabled={busy}>Arquivar</button></div> : null}
        </>}
      </div>)}
    </div> : <div className="settings-empty-state"><AppIcon name="tag" size={24} /><strong>Sem categorias</strong><p>Não existem categorias para apresentar nesta seleção.</p></div>}
    <p className="settings-note">Categorias antigas sem classificação são apresentadas como “Sem classificação”. Ao editá-las, define explicitamente se são fixas ou variáveis. Arquivar preserva as referências e o histórico financeiro.</p>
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
