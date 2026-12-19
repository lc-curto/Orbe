import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Alert, Box, Button, Chip, Dialog, DialogActions as MuiDialogActions, DialogContent, DialogTitle, Divider, IconButton, InputAdornment, MenuItem, Paper, Stack, TextField, Typography, useMediaQuery } from '@mui/material'
import { createPortal } from 'react-dom'
import { OrbeDisclosure, OrbeFormToggle } from '../../../design-system/components'
import { OrbeIcon } from '../../../design-system/Icon'
import type { OrbeIconName } from '../../../design-system/Icon'
import { orbe } from '../../../design-system/tokens'
import { useCurrency } from '../../currency/useCurrency'
import { formatCurrency } from '../../currency/formatCurrency'
import { ApiError } from '../../../api/client'
import type { Account, Card, Category, Operation } from '../../../api/types'
import { createCardPurchase, createExpense, createIncome, createInstallmentPlan, createRecurrence, createTransfer, fetchAccounts, updateOperation, updateTransfer } from '../../../api/finance'
import './formStyles.css'

type FormKind = 'expense' | 'income' | 'transfer'
type FieldErrors = Record<string, string>

type FormContainerProps = {
  open: boolean
  title: string
  description?: string
  headerActions?: ReactNode
  children: ReactNode
  onClose: () => void
  dirty?: boolean
  submitting?: boolean
  fullScreen?: boolean
}

type SelectOption = {
  value: string
  label: string
  secondary?: string
  icon?: OrbeIconName
  disabled?: boolean
}

const formTokens = {
  '--orbe-form-primary': 'var(--orbe-primary)',
  '--orbe-form-primary-dark': 'color-mix(in srgb, var(--orbe-primary) 82%, var(--orbe-text))',
  '--orbe-form-primary-soft': 'var(--orbe-primary-soft, color-mix(in srgb, var(--orbe-primary) 12%, var(--orbe-surface)))',
  '--orbe-form-background': 'var(--orbe-bg)',
  '--orbe-form-surface': 'var(--orbe-surface)',
  '--orbe-form-input': 'var(--orbe-input-surface, var(--orbe-surface))',
  '--orbe-form-primary-button-text': 'var(--orbe-primary-button-text, var(--orbe-primary-foreground, white))',
  '--orbe-form-text': 'var(--orbe-text)',
  '--orbe-form-muted': 'var(--orbe-muted)',
  '--orbe-form-border': 'var(--orbe-border)',
  '--orbe-form-danger': 'var(--orbe-danger)',
  '--orbe-form-danger-soft': 'var(--orbe-danger-soft)',
  '--orbe-form-focus': 'var(--orbe-focus)',
  '--orbe-form-space-lg': `${orbe.space.lg}px`,
  '--orbe-form-space-xl': `${orbe.space.xl}px`,
  '--orbe-form-radius-control': `${orbe.radius.control}px`,
  '--orbe-form-radius-card': `${orbe.radius.card}px`,
} as CSSProperties

function useCloseGuard({ open, dirty = false, submitting = false, onClose }: Pick<FormContainerProps, 'open' | 'dirty' | 'submitting' | 'onClose'>) {
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (!open || submitting) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      if (dirty) setConfirming(true)
      else onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dirty, onClose, open, submitting])

  function requestClose() {
    if (submitting) return
    if (dirty) setConfirming(true)
    else onClose()
  }

  return { confirming, setConfirming, requestClose }
}

function useIsMobile() {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const update = () => setMobile(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return mobile
}

let bodyScrollLockCount = 0
let bodyOverflowBeforeLock = ''
let mainContentOverflowBeforeLock = ''
let mainContentElement: HTMLElement | null = null

function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return
    if (bodyScrollLockCount === 0) {
      bodyOverflowBeforeLock = document.body.style.overflow
      mainContentElement = document.querySelector<HTMLElement>('.main-content')
      mainContentOverflowBeforeLock = mainContentElement?.style.overflowY ?? ''
      document.body.style.overflow = 'hidden'
      if (mainContentElement) mainContentElement.style.overflowY = 'hidden'
    }
    bodyScrollLockCount += 1

    return () => {
      bodyScrollLockCount = Math.max(0, bodyScrollLockCount - 1)
      if (bodyScrollLockCount === 0) {
        document.body.style.overflow = bodyOverflowBeforeLock
        if (mainContentElement) mainContentElement.style.overflowY = mainContentOverflowBeforeLock
        bodyOverflowBeforeLock = ''
        mainContentOverflowBeforeLock = ''
        mainContentElement = null
      }
    }
  }, [locked])
}

function DialogActions({ onCancel, onConfirm, confirmLabel = 'Confirmar', danger = false }: { onCancel: () => void; onConfirm: () => void; confirmLabel?: string; danger?: boolean }) {
  return <div className="orbe-form-actions orbe-dialog-actions"><button type="button" className="orbe-button orbe-button-secondary" onClick={onCancel}>Cancelar</button><button type="button" className={`orbe-button ${danger ? 'orbe-button-danger' : 'orbe-button-primary'}`} onClick={onConfirm}>{confirmLabel}</button></div>
}

function CloseGuard({ confirming, setConfirming, onClose }: { confirming: boolean; setConfirming: (value: boolean) => void; onClose: () => void }) {
  if (!confirming) return null
  return createPortal(<div className="orbe-confirm-backdrop" role="presentation" style={formTokens}><div className="orbe-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="orbe-confirm-title"><h2 id="orbe-confirm-title">Tem alterações por guardar</h2><p>Se sair agora, as alterações não serão guardadas.</p><DialogActions onCancel={() => setConfirming(false)} onConfirm={onClose} confirmLabel="Sair sem guardar" danger /></div></div>, document.body)
}

export function FormModal({ open, title, description, headerActions, children, onClose, dirty, submitting, fullScreen }: FormContainerProps) {
  const guard = useCloseGuard({ open, dirty, submitting, onClose })
  if (!open) return null
  return createPortal(<div className={`orbe-form-backdrop ${fullScreen ? 'orbe-form-fullscreen' : ''}`} role="presentation" style={formTokens} onMouseDown={(event) => { if (event.target === event.currentTarget) guard.requestClose() }}><section className="orbe-form-container orbe-form-modal" role="dialog" aria-modal="true" aria-labelledby="orbe-form-title"><FormHeader title={title} description={description} headerActions={headerActions} onClose={guard.requestClose} /><div className="orbe-form-scroll">{children}</div><CloseGuard {...guard} onClose={onClose} /></section></div>, document.body)
}

export function FormSheet(props: FormContainerProps) {
  const guard = useCloseGuard(props)
  if (!props.open) return null
  return createPortal(<div className="orbe-form-backdrop" role="presentation" style={formTokens} onMouseDown={(event) => { if (event.target === event.currentTarget) guard.requestClose() }}><section className="orbe-form-container orbe-form-sheet" role="dialog" aria-modal="true" aria-labelledby="orbe-form-title"><div className="orbe-sheet-handle" aria-hidden="true" /><FormHeader title={props.title} description={props.description} headerActions={props.headerActions} onClose={guard.requestClose} /><div className="orbe-form-scroll">{props.children}</div><CloseGuard {...guard} onClose={props.onClose} /></section></div>, document.body)
}

export function FullScreenForm(props: FormContainerProps) {
  return <FormModal {...props} fullScreen />
}

export function ResponsiveFormContainer(props: FormContainerProps) {
  const mobile = useIsMobile()
  useBodyScrollLock(props.open)
  if (!props.open) return null
  if (props.fullScreen) return <FullScreenForm {...props} />
  return mobile ? <FormSheet {...props} /> : <FormModal {...props} />
}

export function MultiStepForm({ open, title, description, steps, onClose, onComplete, dirty, submitting = false, initialStep = 0 }: { open: boolean; title: string; description?: string; steps: Array<{ title: string; content: ReactNode }>; onClose: () => void; onComplete: () => void; dirty?: boolean; submitting?: boolean; initialStep?: number }) {
  const [step, setStep] = useState(initialStep)
  const mobile = useIsMobile()
  const guard = useCloseGuard({ open, dirty, submitting, onClose })
  useBodyScrollLock(open)
  if (!open || !steps.length) return null
  const current = Math.min(Math.max(step, 0), steps.length - 1)
  const last = current === steps.length - 1
  const content = <><div className="orbe-step-meta"><span>Etapa {current + 1} de {steps.length}</span><div className="orbe-step-progress" aria-label={`Etapa ${current + 1} de ${steps.length}`}>{steps.map((item, index) => <span key={item.title} className={index <= current ? 'is-active' : ''} />)}</div><h3>{steps[current].title}</h3></div><div className="orbe-form-step-content">{steps[current].content}</div><footer className="orbe-form-actions"><button type="button" className="orbe-button orbe-button-secondary" onClick={() => current > 0 ? setStep(current - 1) : guard.requestClose()} disabled={submitting}>{current > 0 ? 'Voltar' : 'Cancelar'}</button><button type="button" className="orbe-button orbe-button-primary" onClick={() => last ? onComplete() : setStep(current + 1)} disabled={submitting}>{last ? 'Concluir' : 'Continuar'}</button></footer></>
  const container = <section className="orbe-form-container orbe-form-fullscreen-container" role="dialog" aria-modal="true" aria-labelledby="orbe-form-title"><FormHeader title={title} description={description} onClose={guard.requestClose} /><div className="orbe-form-scroll">{content}</div><CloseGuard {...guard} onClose={onClose} /></section>
  return createPortal(<div className={`orbe-form-backdrop orbe-form-fullscreen ${mobile ? 'orbe-form-fullscreen-mobile' : ''}`} role="presentation" style={formTokens}>{container}</div>, document.body)
}

function FormHeader({ title, description, headerActions, onClose }: { title: string; description?: string; headerActions?: ReactNode; onClose: () => void }) {
  return <header className="orbe-form-header"><div><h2 id="orbe-form-title">{title}</h2>{description ? <p>{description}</p> : null}</div><div className="orbe-form-header-controls">{headerActions}<button type="button" className="orbe-icon-close" aria-label="Fechar" onClick={onClose}>×</button></div></header>
}

export function FormField({ label, name, error, required, children }: { label: string; name: string; error?: string; required?: boolean; children: ReactNode }) {
  return <div className={`orbe-field ${error ? 'has-error' : ''}`}><label htmlFor={name}>{label}{required ? <span aria-hidden="true"> *</span> : null}</label>{children}{error ? <p className="orbe-field-error" role="alert">{error}</p> : null}</div>
}

export function TextInput({ id, value, onChange, placeholder, maxLength, disabled }: { id: string; value: string; onChange: (value: string) => void; placeholder?: string; maxLength?: number; disabled?: boolean }) {
  return <input id={id} name={id} className="orbe-input" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} maxLength={maxLength} disabled={disabled} />
}

export function Textarea({ id, value, onChange, maxLength, disabled }: { id: string; value: string; onChange: (value: string) => void; maxLength?: number; disabled?: boolean }) {
  return <textarea id={id} name={id} className="orbe-input orbe-textarea" value={value} onChange={(event) => onChange(event.target.value)} maxLength={maxLength} disabled={disabled} />
}

export function MoneyInput({ id, value, onChange, disabled }: { id: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { symbol } = useCurrency()
  return <div className="orbe-money-input"><span aria-hidden="true">{symbol}</span><input id={id} name={id} className="orbe-input orbe-money-input-control" inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} onBlur={() => onChange(normalizeMoney(value))} placeholder="0,00" disabled={disabled} /></div>
}

function dateFromOffset(offset: number) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function DateInput({ id, value, onChange, disabled, max, min }: { id: string; value: string; onChange: (value: string) => void; disabled?: boolean; max?: string; min?: string }) {
  const shortcuts = [{ label: 'Hoje', value: dateFromOffset(0) }, { label: 'Ontem', value: dateFromOffset(-1) }]
  return <div className="orbe-date-control"><input id={id} name={id} className="orbe-input" type="date" value={value} min={min} max={max} onChange={(event) => onChange(event.target.value)} disabled={disabled} /><div className="orbe-date-shortcuts" aria-label="Atalhos de data">{shortcuts.filter((shortcut) => (!min || shortcut.value >= min) && (!max || shortcut.value <= max)).map((shortcut) => <button key={shortcut.label} type="button" className={`orbe-shortcut ${value === shortcut.value ? 'is-selected' : ''}`} onClick={() => onChange(shortcut.value)} disabled={disabled}>{shortcut.label}</button>)}</div></div>
}

function OptionList({ id, value, onChange, options, emptyMessage }: { id: string; value: string; onChange: (value: string) => void; options: SelectOption[]; emptyMessage: string }) {
  if (!options.length) return <div className="orbe-option-empty" role="status">{emptyMessage}</div>
  return <div className="orbe-option-list" role="listbox" aria-label={id}>{options.map((option) => <button key={option.value} type="button" role="option" aria-selected={value === option.value} className={`orbe-option ${value === option.value ? 'is-selected' : ''}`} onClick={() => onChange(option.value)} disabled={option.disabled}><span className="orbe-option-icon">{option.icon ? <OrbeIcon name={option.icon} size={17} color="currentColor" /> : <span aria-hidden="true">•</span>}</span><span className="orbe-option-copy"><strong>{option.label}</strong>{option.secondary ? <small>{option.secondary}</small> : null}</span>{value === option.value ? <span className="orbe-option-check" aria-hidden="true">✓</span> : null}</button>)}</div>
}

export function CategoryList({ id = 'category', value, onChange, options, emptyMessage = 'Não existem categorias disponíveis.' }: { id?: string; value: string; onChange: (value: string) => void; options: SelectOption[]; emptyMessage?: string }) {
  return <OptionList id={id} value={value} onChange={onChange} options={options} emptyMessage={emptyMessage} />
}

export function AccountList({ id = 'account', value, onChange, options, emptyMessage = 'Não existem contas disponíveis.' }: { id?: string; value: string; onChange: (value: string) => void; options: SelectOption[]; emptyMessage?: string }) {
  return <OptionList id={id} value={value} onChange={onChange} options={options} emptyMessage={emptyMessage} />
}

export function SelectInput({ id, value, onChange, options, placeholder, disabled }: { id: string; value: string; onChange: (value: string) => void; options: SelectOption[]; placeholder: string; disabled?: boolean }) {
  return <select id={id} name={id} className="orbe-input orbe-select-input" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled || options.length === 0}>
    <option value="" disabled>{placeholder}</option>
    {options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.secondary ? `${option.label} · ${option.secondary}` : option.label}</option>)}
  </select>
}

export function FormErrorSummary({ errors }: { errors: FieldErrors }) {
  const messages = Object.values(errors)
  if (!messages.length) return null
  return <div className="orbe-error-summary" role="alert"><strong>Verifica os campos do formulário.</strong><ul>{messages.map((message) => <li key={message}>{message}</li>)}</ul></div>
}

export function FormActions({ onCancel, loading = false, disabled = false, submitLabel = 'Guardar' }: { onCancel: () => void; loading?: boolean; disabled?: boolean; submitLabel?: string }) {
  return <footer className="orbe-form-actions"><button type="button" className="orbe-button orbe-button-secondary" onClick={onCancel} disabled={loading}>Cancelar</button><button type="submit" className="orbe-button orbe-button-primary" disabled={loading || disabled}>{loading ? 'A guardar…' : submitLabel}</button></footer>
}

export function FormLayout({ children, onSubmit }: { children: ReactNode; onSubmit: (event: FormEvent) => void }) {
  return <form onSubmit={onSubmit} noValidate>{children}</form>
}

export function LoadingState({ label = 'A carregar…' }: { label?: string }) {
  return <div className="orbe-state" role="status"><span className="orbe-spinner" aria-hidden="true" />{label}</div>
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="orbe-state orbe-state-error" role="alert"><strong>Não foi possível carregar.</strong><span>{message}</span>{onRetry ? <button type="button" className="orbe-button orbe-button-secondary" onClick={onRetry}>Tentar novamente</button> : null}</div>
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="orbe-state"><strong>{title}</strong><span>{description}</span>{action}</div>
}

export function ConfirmDialog({ open, title, description, onConfirm, onCancel, confirmLabel = 'Confirmar', danger = false }: { open: boolean; title: string; description: string; onConfirm: () => void; onCancel: () => void; confirmLabel?: string; danger?: boolean }) {
  useBodyScrollLock(open)
  const mobile = useIsMobile()
  if (!open) return null
  return createPortal(<div className={`orbe-confirm-backdrop ${mobile ? 'orbe-confirm-mobile' : ''}`} role="presentation" style={formTokens} onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}><div className="orbe-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="orbe-confirm-title"><h2 id="orbe-confirm-title">{title}</h2><p>{description}</p><DialogActions onCancel={onCancel} onConfirm={onConfirm} confirmLabel={confirmLabel} danger={danger} /></div></div>, document.body)
}

export function Toast({ message, type = 'info' }: { message: string; type?: 'info' | 'error' }) {
  return <div className={`orbe-form-toast ${type}`} role="status" aria-live="polite" style={formTokens}>{message}</div>
}

function today() { return dateFromOffset(0) }
function parseMoney(value: string) {
  const clean = value.trim().replace(/[€$£]/g, '').replace(/CHF/g, '').replace(/\s/g, '')
  if (!clean || /^-/.test(clean) || /[^\d.,]/.test(clean)) return ''
  if (/^\d{1,3}\.\d{3},\d{1,4}$/.test(clean)) return clean.replace(/\./g, '').replace(',', '.')
  if (/^\d{1,3},\d{3}\.\d{1,4}$/.test(clean)) return clean.replace(/,/g, '')
  if (/^\d+,\d{1,4}$/.test(clean)) return clean.replace(',', '.')
  if (/^\d+\.\d{1,4}$/.test(clean)) return clean
  if (/^\d+$/.test(clean)) return `${clean}.00`
  return ''
}

function normalizeMoney(value: string) {
  const parsed = parseMoney(value)
  if (!parsed) return ''
  const [whole, fraction = ''] = parsed.split('.')
  let minorUnits = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))
  if ((fraction[2] ?? '0') >= '5') minorUnits += 1n
  return `${minorUnits / 100n}.${String(minorUnits % 100n).padStart(2, '0')}`
}

function installmentSummary(amount: string, count: string, symbol: string): string | null {
  const normalized = normalizeMoney(amount)
  const installmentCount = Number(count)
  if (!normalized || !Number.isSafeInteger(installmentCount) || installmentCount < 2) return null

  const [whole, fraction = '00'] = normalized.split('.')
  const totalCents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2))
  const countBigInt = BigInt(installmentCount)
  if (totalCents < countBigInt) return null

  const average = (Number(totalCents) / installmentCount / 100).toLocaleString('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const total = Number(normalized).toLocaleString('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

  return `Total ${total} ${symbol} · ${installmentCount} prestações · média aproximada ${average} ${symbol}`
}

function validMoney(value: string) {
  const normalized = normalizeMoney(value)
  if (!normalized) return false
  const [whole, fraction] = normalized.split('.')
  return !/^0+$/.test(whole) || !/^0+$/.test(fraction ?? '')
}

export function MovementForm({
  kind,
  accounts: accountRecords,
  cards: cardRecords,
  categories: categoryRecords,
  onClose,
  onSuccess,
}: {
  kind: FormKind
  accounts: Account[]
  cards: Card[]
  categories: Category[]
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const { symbol } = useCurrency()
  const [latestAccounts, setLatestAccounts] = useState(accountRecords)

  useEffect(() => {
    let active = true
    fetchAccounts()
      .then((result) => { if (active) setLatestAccounts(result) })
      .catch(() => { if (active) setLatestAccounts(accountRecords) })
    return () => { active = false }
  }, [accountRecords])

  const [description, setDescription] = useState('')
  const [notes, setNotes] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [account, setAccount] = useState('')
  const [date, setDate] = useState(today)
  const [expenseDate, setExpenseDate] = useState(today)
  const [entryMode, setEntryMode] = useState<'single' | 'recurrence'>('single')
  const [frequency, setFrequency] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('MONTHLY')
  const [endAt, setEndAt] = useState('')
  const [destination, setDestination] = useState('')
  const [operationState, setOperationState] = useState<'REALIZED' | 'PENDING'>(kind === 'expense' ? 'REALIZED' : 'PENDING')
  const [paymentMethod, setPaymentMethod] = useState<'account' | 'card'>('account')
  const [accountMode, setAccountMode] = useState<'immediate' | 'future' | 'installments'>('immediate')
  const [plannedAccount, setPlannedAccount] = useState('')
  const [selectedCard, setSelectedCard] = useState('')
  const [purchaseType, setPurchaseType] = useState<'single' | 'installments'>('single')
  const [installmentCount, setInstallmentCount] = useState('2')
  const [firstInstallmentPaid, setFirstInstallmentPaid] = useState(false)
  const [firstPaidAccount, setFirstPaidAccount] = useState('')
  const [firstPaidDate, setFirstPaidDate] = useState(today)
   const [moreOptionsOpen, setMoreOptionsOpen] = useState(false)
   const [errors, setErrors] = useState<FieldErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const idempotencyKey = useRef(`orbe-movement-${window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`)
  const installmentPlanIdempotency = useRef({ fingerprint: '', key: '' })
  const isTransfer = kind === 'transfer'
  const isRecurring = !isTransfer && entryMode === 'recurrence'
  const title = kind === 'expense' ? 'Novo gasto' : kind === 'income' ? 'Novo rendimento' : 'Nova transferência'
  const nature = kind === 'income' ? 'INCOME' : 'EXPENSE'
  const accounts: SelectOption[] = useMemo(
    () => latestAccounts.filter((item) => item.status === 'ACTIVE').map((item) => ({
      value: String(item.id),
      label: item.name,
      secondary: item.current_balance === null || item.current_balance === undefined
        ? 'Saldo indisponível'
        : formatCurrency(item.current_balance, symbol),
    })),
    [latestAccounts, symbol],
  )
  const cards: SelectOption[] = useMemo(
    () => cardRecords.filter((item) => item.status === 'ACTIVE').map((item) => ({ value: String(item.id), label: item.name, secondary: `Disponível ${formatCurrency(item.summary.available_amount, symbol)}` })),
    [cardRecords, symbol],
  )
  const categories: SelectOption[] = useMemo(
    () => categoryRecords.filter((item) => item.status === 'ACTIVE' && item.nature === nature).map((item) => ({
      value: String(item.id),
      label: item.name,
    })),
    [categoryRecords, nature],
  )
  const unsupportedNotes = !isTransfer && Boolean(notes.trim()) && !(kind === 'expense' && !isRecurring && paymentMethod === 'card')
  const blockedUntilBackend = unsupportedNotes
  const dirty = Boolean(description || notes || amount || category || account || plannedAccount || selectedCard || destination || endAt
    || entryMode !== 'single' || frequency !== 'MONTHLY' || paymentMethod !== 'account' || accountMode !== 'immediate'
    || purchaseType !== 'single' || installmentCount !== '2' || firstInstallmentPaid || firstPaidAccount || firstPaidDate !== today()
    || (kind === 'income' ? operationState !== 'PENDING' : kind === 'expense' ? operationState !== 'REALIZED' : false)
    || date !== today() || expenseDate !== today())

  function toggleRecurrence(enabled: boolean) {
    setEntryMode(enabled ? 'recurrence' : 'single')
    if (enabled) {
      // Preserve the expense date as the first recurrence date without overwriting an income date.
      if (kind === 'expense') setDate(expenseDate)
      setAccount('')
      setOperationState('PENDING')
    } else {
      setFrequency('MONTHLY')
      setEndAt('')
      setOperationState(kind === 'expense' && paymentMethod === 'account' && accountMode === 'immediate' ? 'REALIZED' : 'PENDING')
    }
  }

  function toggleRealized(enabled: boolean) {
    setOperationState(enabled ? 'REALIZED' : 'PENDING')
    if (!enabled) setAccount('')
  }

  function validate() {
    const next: FieldErrors = {}
    if (isTransfer) {
      if (!account) next.account = 'Seleciona uma conta de origem.'
      if (!destination) next.destination = 'Seleciona uma conta de destino.'
      if (account && destination && account === destination) next.destination = 'A conta de origem e a conta de destino devem ser diferentes.'
     } else {
      if (!description.trim()) next.description = 'Introduz uma descrição.'
      if (!category) next.category = 'Seleciona uma categoria.'
      if (kind === 'expense' && !expenseDate) next.expenseDate = 'Introduz a data do gasto.'
      if (isRecurring) {
        const firstOccurrenceDate = kind === 'expense' ? expenseDate : date
        if (!firstOccurrenceDate) next.date = 'Introduz a data da primeira ocorrência.'
        if (endAt && firstOccurrenceDate && endAt < firstOccurrenceDate) next.endAt = 'A data de fim não pode ser anterior à primeira ocorrência.'
      } else {
        if (kind === 'expense') {
          if (paymentMethod === 'account' && accountMode === 'immediate' && !account) next.account = 'Seleciona a conta usada para pagar.'
          if (paymentMethod === 'account' && accountMode === 'future' && !plannedAccount) next.plannedAccount = 'Seleciona a conta prevista para o pagamento.'
          if (paymentMethod === 'account' && accountMode === 'installments') {
            if (date && expenseDate && date < expenseDate) next.date = 'O primeiro vencimento não pode ser anterior à data do gasto.'
            if (!/^\d+$/.test(installmentCount) || !Number.isSafeInteger(Number(installmentCount)) || Number(installmentCount) < 2 || Number(installmentCount) > 120) next.installmentCount = 'Introduz um número inteiro entre 2 e 120 prestações.'
            if (firstInstallmentPaid && !firstPaidAccount) next.firstPaidAccount = 'Seleciona a conta usada para pagar a primeira prestação.'
            if (firstInstallmentPaid && !firstPaidDate) next.firstPaidDate = 'Introduz a data efetiva do pagamento.'
            if (firstInstallmentPaid && firstPaidDate < expenseDate) next.firstPaidDate = 'A data do pagamento não pode ser anterior à data do gasto.'
          }
          if (paymentMethod === 'card' && !selectedCard) next.selectedCard = 'Seleciona um cartão ativo.'
          if (paymentMethod === 'card' && purchaseType === 'installments' && (!/^\d+$/.test(installmentCount) || !Number.isSafeInteger(Number(installmentCount)) || Number(installmentCount) < 2)) next.installmentCount = 'Introduz um número inteiro de prestações igual ou superior a 2.'
        } else if (operationState === 'REALIZED' && !account) next.account = 'Seleciona uma conta para o rendimento recebido.'
        if (!date) next.date = 'Introduz uma data válida.'
      }
    }
    if (!validMoney(amount)) next.amount = 'O valor deve ser superior a zero.'
    setErrors(next)
    if (next.endAt) setMoreOptionsOpen(true)
     return Object.keys(next).length === 0
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting || !validate()) return
    setSubmitting(true)
    setErrors({})
    try {
      const normalizedAmount = normalizeMoney(amount)
      if (blockedUntilBackend) {
        setErrors({ form: unsupportedNotes ? 'As notas estão desenhadas na interface, mas ainda não são persistidas pela API.' : 'Esta modalidade está preparada na interface, mas ainda não pode ser guardada. Falta implementar o contrato financeiro no backend.' })
        return
      }
      if (isRecurring) {
        await createRecurrence({
          nature,
          amount: normalizedAmount,
          category_id: Number(category),
          description: description.trim(),
          frequency,
          first_occurrence_at: kind === 'expense' ? expenseDate : date,
          end_at: endAt || undefined,
          idempotency_key: idempotencyKey.current,
        })
        onSuccess(kind === 'income' ? 'Programação de rendimento criada.' : 'Programação de gasto criada.')
      } else if (isTransfer) {
        const effectiveAt = today()
        await createTransfer({
          amount: normalizedAmount,
          description: description.trim() || undefined,
          idempotency_key: idempotencyKey.current,
          legs: {
            out: { account_id: Number(account), state: 'REALIZED', effective_at: effectiveAt },
            in: { account_id: Number(destination), state: 'REALIZED', effective_at: effectiveAt },
          },
        })
        onSuccess('Transferência registada com sucesso.')
      } else if (kind === 'expense' && paymentMethod === 'card') {
        await createCardPurchase({
          card_id: Number(selectedCard),
          amount: normalizedAmount,
          purchased_at: expenseDate,
          installments_count: purchaseType === 'single' ? 1 : Number(installmentCount),
          category_id: Number(category),
          description: description.trim(),
          notes: notes.trim() || undefined,
          idempotency_key: idempotencyKey.current,
        })
        onSuccess('Compra no cartão registada com sucesso.')
      } else if (kind === 'expense' && paymentMethod === 'account' && accountMode === 'installments') {
        const planInput = {
          total_amount: normalizedAmount,
          installments_count: Number(installmentCount),
          first_due_at: date,
          incurred_at: expenseDate,
          category_id: Number(category),
          description: description.trim(),
          first_installment_paid: firstInstallmentPaid,
          ...(firstInstallmentPaid ? { account_id: Number(firstPaidAccount), paid_at: firstPaidDate } : {}),
        }
        const fingerprint = JSON.stringify(planInput)
        if (installmentPlanIdempotency.current.fingerprint !== fingerprint || !installmentPlanIdempotency.current.key) {
          installmentPlanIdempotency.current = {
            fingerprint,
            key: `orbe-installment-plan-${window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
          }
        }
        await createInstallmentPlan({ ...planInput, idempotency_key: installmentPlanIdempotency.current.key })
        installmentPlanIdempotency.current = { fingerprint: '', key: '' }
        onSuccess('Despesa parcelada criada com sucesso.')
      } else {
        const input = {
          amount: normalizedAmount,
          category_id: Number(category),
          description: description.trim(),
          state: operationState,
          ...(operationState === 'REALIZED'
            ? { account_id: Number(account), effective_at: date }
            : {
                planned_at: date,
                ...(kind === 'expense' && accountMode === 'future' ? { planned_account_id: Number(plannedAccount) } : {}),
              }),
          ...(kind === 'expense' ? { transaction_at: expenseDate } : {}),
          idempotency_key: idempotencyKey.current,
        }
        if (kind === 'income') await createIncome(input)
        else await createExpense(input)
        onSuccess(operationState === 'PENDING'
          ? kind === 'income' ? 'Rendimento pendente criado.' : 'Gasto pendente criado.'
          : kind === 'income' ? 'Rendimento registado com sucesso.' : 'Gasto registado com sucesso.')
      }
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.errors).length > 0) {
        const fieldMap: Record<string, string> = {
          amount: 'amount',
          category_id: 'category',
          account_id: 'account',
          'legs.out.account_id': 'account',
          'legs.in.account_id': 'destination',
           effective_at: 'date',
          planned_at: 'date',
          planned_account_id: 'plannedAccount',
          transaction_at: 'expenseDate',
          purchased_at: 'expenseDate',
          card_id: 'selectedCard',
          installments_count: 'installmentCount',
          notes: 'notes',
          first_occurrence_at: 'date',
          end_at: 'endAt',
          financial: 'form',
        }
        const next: FieldErrors = {}
        Object.entries(error.errors).forEach(([key, messages]) => {
          const field = fieldMap[key] ?? 'form'
          next[field] = messages[0] ?? error.message
        })
        setErrors(next)
        if (next.endAt) setMoreOptionsOpen(true)
       } else {
        setErrors({ form: error instanceof Error ? error.message : 'Não foi possível guardar o movimento. Tenta novamente.' })
      }
    } finally {
      setSubmitting(false)
    }
  }

   return <ResponsiveFormContainer open title={title} description={isTransfer ? 'Regista uma transferência entre contas.' : kind === 'expense' ? 'Regista o gasto e define como será pago.' : 'Regista o rendimento e indica se já foi recebido.'} onClose={onClose} dirty={dirty} submitting={submitting}>
    <form className="orbe-movement-form" onSubmit={submit} noValidate>
      <FormErrorSummary errors={errors} />
      {isTransfer ? <>
        <FormField label="Valor" name="amount" required error={errors.amount}>
          <MoneyInput id="amount" value={amount} onChange={setAmount} disabled={submitting} />
        </FormField>
        <FormField label="Conta de origem" name="account" required error={errors.account}>
          <SelectInput id="account" value={account} onChange={(value) => { setAccount(value); if (value === destination) setDestination('') }} options={accounts} placeholder={accounts.length ? "Selecionar conta de origem" : "Não existem contas ativas."} disabled={submitting} />
        </FormField>
        <div className="orbe-transfer-direction" aria-hidden="true"><span />↓<span /></div>
        <FormField label="Conta de destino" name="destination" required error={errors.destination}>
          <SelectInput id="destination" value={destination} onChange={setDestination} options={accounts.filter((item) => item.value !== account)} placeholder={accounts.length === 0 ? "Não existem contas ativas." : account ? "Selecionar conta de destino" : "Seleciona primeiro a origem"} disabled={submitting || !account} />
        </FormField>
        <FormField label="Observações (opcional)" name="description" error={errors.description}>
          <Textarea id="description" value={description} onChange={setDescription} maxLength={500} disabled={submitting} />
        </FormField>
      </> : <>
        <FormField label="Descrição" name="description" required error={errors.description}>
          <TextInput id="description" value={description} onChange={setDescription} maxLength={500} placeholder={kind === 'income' ? 'Ex.: Salário' : 'Ex.: Supermercado'} disabled={submitting} />
        </FormField>
        <FormField label="Valor" name="amount" required error={errors.amount}>
          <MoneyInput id="amount" value={amount} onChange={setAmount} disabled={submitting} />
        </FormField>
        <FormField label="Categoria" name="category" required error={errors.category}>
          <SelectInput id="category" value={category} onChange={setCategory} options={categories} placeholder={categories.length ? "Selecionar categoria" : `Não existem categorias ativas de ${kind === "income" ? "rendimento" : "gasto"}.`} disabled={submitting} />
        </FormField>
        {kind === 'expense' ? <FormField label="Data do gasto" name="expenseDate" required error={errors.expenseDate}>
          <DateInput id="expenseDate" value={expenseDate} onChange={(value) => { setExpenseDate(value); if (isRecurring) setDate(value) }} max={today()} disabled={submitting} />
        </FormField> : null}
        {kind === 'income' || (isRecurring && kind !== 'expense') ? <FormField label={isRecurring ? 'Primeira ocorrência' : operationState === 'REALIZED' ? 'Data efetiva' : 'Data prevista'} name="date" required error={errors.date}>
          <DateInput id="date" value={date} onChange={setDate} max={kind === 'income' && !isRecurring && operationState === 'REALIZED' ? today() : undefined} disabled={submitting} />
        </FormField> : null}
        {kind === 'expense' ? <OrbeFormToggle id="entryModeRecurrence" label="Programar recorrência" description="Repetir este gasto com uma frequência definida." checked={isRecurring} onChange={toggleRecurrence} disabled={submitting} /> : null}
        {kind === 'expense' && isRecurring ? <>
          <FormField label="Periodicidade" name="frequency" required>
            <SelectInput id="frequency" value={frequency} onChange={(value) => setFrequency(value as 'DAILY' | 'WEEKLY' | 'MONTHLY')} options={[{ value: 'DAILY', label: 'Diária' }, { value: 'WEEKLY', label: 'Semanal' }, { value: 'MONTHLY', label: 'Mensal' }]} placeholder="Selecionar periodicidade" disabled={submitting} />
          </FormField>
          <FormField label="Data de fim (opcional)" name="endAt" error={errors.endAt}>
            <DateInput id="endAt" value={endAt} onChange={setEndAt} min={expenseDate} disabled={submitting} />
          </FormField>
        </> : null}
        {!isRecurring && kind === 'expense' ? <section className="orbe-expense-payment" aria-label="Forma de pagamento">
          <div className="orbe-form-section-title">Como será pago?</div>
          <div className="orbe-choice-grid orbe-choice-grid-two" role="radiogroup" aria-label="Forma de pagamento">
            {([{ value: 'account', label: 'Conta', detail: 'Banco ou dinheiro' }, { value: 'card', label: 'Cartão', detail: 'Compra no crédito' }] as const).map((option) => <button key={option.value} type="button" role="radio" aria-checked={paymentMethod === option.value} className={`orbe-choice-card ${paymentMethod === option.value ? 'is-selected' : ''}`} onClick={() => { setPaymentMethod(option.value); setAccount(''); setPlannedAccount(''); setSelectedCard(''); setFirstInstallmentPaid(false) }} disabled={submitting}><strong>{option.label}</strong><span>{option.detail}</span></button>)}
          </div>
          {paymentMethod === 'account' ? <>
            <div className="orbe-form-section-title">Modalidade</div>
            <div className="orbe-choice-grid orbe-choice-grid-three" role="radiogroup" aria-label="Modalidade de pagamento">
              {([{ value: 'immediate', label: 'Imediato', detail: 'Pago agora' }, { value: 'future', label: 'Data futura', detail: 'Pago depois' }, { value: 'installments', label: 'Prestações', detail: 'Pago em partes' }] as const).map((option) => <button key={option.value} type="button" role="radio" aria-checked={accountMode === option.value} className={`orbe-choice-card ${accountMode === option.value ? 'is-selected' : ''}`} onClick={() => { setAccountMode(option.value); setAccount(''); setPlannedAccount(''); setFirstInstallmentPaid(false); setOperationState(option.value === 'immediate' ? 'REALIZED' : 'PENDING') }} disabled={submitting}><strong>{option.label}</strong><span>{option.detail}</span></button>)}
            </div>
            {accountMode === 'immediate' ? <>
              <FormField label="Conta usada para pagar" name="account" required error={errors.account}><SelectInput id="account" value={account} onChange={setAccount} options={accounts} placeholder={accounts.length ? 'Selecionar conta' : 'Não existem contas ativas.'} disabled={submitting} /></FormField>
              <FormField label="Data do pagamento" name="date" required error={errors.date}><DateInput id="date" value={date} onChange={setDate} max={today()} disabled={submitting} /></FormField>
            </> : accountMode === 'future' ? <>
              <FormField label="Conta prevista para pagar" name="plannedAccount" required error={errors.plannedAccount}><SelectInput id="plannedAccount" value={plannedAccount} onChange={setPlannedAccount} options={accounts} placeholder={accounts.length ? 'Selecionar conta prevista' : 'Não existem contas ativas.'} disabled={submitting} /></FormField>
              <FormField label="Data prevista de pagamento" name="date" required error={errors.date}><DateInput id="date" value={date} onChange={setDate} disabled={submitting} /></FormField>
            </> : <>
              <FormField label="Quantidade de prestações" name="installmentCount" required error={errors.installmentCount}><input id="installmentCount" name="installmentCount" className="orbe-input" type="number" inputMode="numeric" min={2} max={120} step={1} value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} placeholder="Ex.: 12" disabled={submitting} /></FormField>
              <p className="orbe-form-helper" aria-live="polite">{installmentSummary(amount, installmentCount, symbol) ?? 'Introduz a quantidade de prestações para ver o resumo.'}.</p>
              <FormField label="Vencimento da primeira prestação" name="date" required error={errors.date}><DateInput id="date" value={date} onChange={setDate} min={expenseDate} disabled={submitting} /></FormField>
              <OrbeFormToggle id="firstInstallmentPaid" label="Já paguei a primeira prestação" description="Regista também o pagamento efetivo da primeira prestação." checked={firstInstallmentPaid} onChange={(checked) => { setFirstInstallmentPaid(checked); setFirstPaidAccount('') }} disabled={submitting} />
              {firstInstallmentPaid ? <>
                <FormField label="Conta usada no pagamento" name="firstPaidAccount" required error={errors.firstPaidAccount}><SelectInput id="firstPaidAccount" value={firstPaidAccount} onChange={setFirstPaidAccount} options={accounts} placeholder={accounts.length ? 'Selecionar conta usada' : 'Não existem contas ativas.'} disabled={submitting} /></FormField>
                <FormField label="Data efetiva do pagamento" name="firstPaidDate" required error={errors.firstPaidDate}><DateInput id="firstPaidDate" value={firstPaidDate} onChange={setFirstPaidDate} min={expenseDate} max={today()} disabled={submitting} /></FormField>
              </> : null}
            </>}
          </> : <>
            <FormField label="Cartão de crédito" name="selectedCard" required error={errors.selectedCard}><SelectInput id="selectedCard" value={selectedCard} onChange={setSelectedCard} options={cards} placeholder={cards.length ? 'Selecionar cartão' : 'Não existem cartões ativos.'} disabled={submitting} /></FormField>
            <div className="orbe-choice-grid orbe-choice-grid-two" role="radiogroup" aria-label="Tipo de compra">
              {([{ value: 'single', label: 'Compra única' }, { value: 'installments', label: 'Compra parcelada' }] as const).map((option) => <button key={option.value} type="button" role="radio" aria-checked={purchaseType === option.value} className={`orbe-choice-card ${purchaseType === option.value ? 'is-selected' : ''}`} onClick={() => setPurchaseType(option.value)} disabled={submitting}><strong>{option.label}</strong></button>)}
            </div>
            {purchaseType === 'installments' ? <><FormField label="Quantidade de prestações" name="installmentCount" required error={errors.installmentCount}><input id="cardInstallmentCount" name="installmentCount" className="orbe-input" type="number" inputMode="numeric" min={2} step={1} value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} placeholder="Ex.: 12" disabled={submitting} /></FormField><p className="orbe-form-helper" aria-live="polite">{installmentSummary(amount, installmentCount, symbol) ?? 'Introduz a quantidade de prestações para ver o resumo da compra.'}.</p></> : null}
            <p className="orbe-form-helper">O Orbe deverá distribuir a compra pelas faturas conforme o ciclo do cartão. Não é necessário escolher faturas ou vencimentos.</p>
          </>}
        </section> : null}
        {!isRecurring && kind === 'income' ? <>
          <OrbeFormToggle id="operationStateRealized" label="Já foi recebido?" description="Confirma que este rendimento já entrou na conta." checked={operationState === 'REALIZED'} onChange={toggleRealized} disabled={submitting} />
          {operationState === 'REALIZED' ? <FormField label="Conta onde foi recebido" name="account" required error={errors.account}><SelectInput id="account" value={account} onChange={setAccount} options={accounts} placeholder={accounts.length ? 'Selecionar conta' : 'Não existem contas ativas.'} disabled={submitting} /></FormField> : null}
        </> : null}
        <OrbeDisclosure title="Mais opções" description={kind === 'income' ? 'Recorrência e notas opcionais' : 'Notas opcionais'} open={moreOptionsOpen} onOpenChange={setMoreOptionsOpen}>
          {kind === 'income' ? <>
            <OrbeFormToggle id="entryModeRecurrence" label="Programar recorrência" description="Criar este rendimento com frequência definida." checked={isRecurring} onChange={toggleRecurrence} disabled={submitting} />
            {isRecurring ? <>
              <FormField label="Periodicidade" name="frequency" required>
                <SelectInput id="frequency" value={frequency} onChange={(value) => setFrequency(value as 'DAILY' | 'WEEKLY' | 'MONTHLY')} options={[{ value: 'DAILY', label: 'Diária' }, { value: 'WEEKLY', label: 'Semanal' }, { value: 'MONTHLY', label: 'Mensal' }]} placeholder="Selecionar periodicidade" disabled={submitting} />
              </FormField>
              <FormField label="Data de fim (opcional)" name="endAt" error={errors.endAt}>
                <DateInput id="endAt" value={endAt} onChange={setEndAt} disabled={submitting} />
              </FormField>
            </> : null}
          </> : null}
          <FormField label="Notas (opcional)" name="notes">
            <Textarea id="notes" value={notes} onChange={setNotes} maxLength={2000} disabled={submitting} />
          </FormField>
        </OrbeDisclosure>
      </>}
      {blockedUntilBackend ? <p className="orbe-form-blocked-note" role="status">As notas ainda não são guardadas pela API.</p> : null}
      <FormActions onCancel={onClose} loading={submitting} disabled={blockedUntilBackend} submitLabel={isRecurring ? 'Criar programação' : isTransfer ? 'Guardar transferência' : kind === 'income' ? 'Guardar rendimento' : 'Guardar gasto'} />
    </form>
  </ResponsiveFormContainer>
}


function editDate(value?: string | null): string {
  return value ? value.slice(0, 10) : today()
}

export function EditMovementForm({ operation, categories: categoryRecords, onClose, onSuccess }: {
  operation: Operation
  categories: Category[]
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const { symbol } = useCurrency()
  const mobile = useMediaQuery('(max-width: 767px)')
  const isTransfer = operation.operation_type === 'TRANSFER'
  const nature = operation.operation_type === 'INCOME' ? 'INCOME' : 'EXPENSE'
  const outgoing = operation.transfer_legs?.find((leg) => leg.direction === 'OUT')
  const incoming = operation.transfer_legs?.find((leg) => leg.direction === 'IN')
  const [description, setDescription] = useState(operation.description ?? '')
  const [amount, setAmount] = useState(normalizeMoney(String(operation.amount)))
  const [category, setCategory] = useState(String(operation.category?.id ?? ''))
  // Settlement state, account and effective payment/receipt date stay immutable. Pending movements can edit their planned date.
  const state: 'REALIZED' | 'PENDING' = operation.state === 'REALIZED' ? 'REALIZED' : 'PENDING'
  const account = String(operation.account_id ?? operation.account?.id ?? '')
  const effectiveDate = editDate(operation.effective_at)
  const [plannedDate, setPlannedDate] = useState(editDate(operation.planned_at))
  const [transactionDate, setTransactionDate] = useState(editDate(operation.transaction_at))
  const plannedAccount = String(operation.planned_account_id ?? '')
  const outState: 'REALIZED' | 'PENDING' = outgoing?.state === 'REALIZED' ? 'REALIZED' : 'PENDING'
  const inState: 'REALIZED' | 'PENDING' = incoming?.state === 'REALIZED' ? 'REALIZED' : 'PENDING'
  const outDate = outState === 'REALIZED' ? outgoing?.effective_at : outgoing?.planned_at
  const inDate = inState === 'REALIZED' ? incoming?.effective_at : incoming?.planned_at
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const categoryOptions = categoryRecords
    .filter((item) => item.status === 'ACTIVE' && item.nature === nature)
    .map((item) => ({ value: String(item.id), label: item.name }))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!validMoney(amount)) {
      setError('O valor deve ser superior a zero.')
      return
    }
    if (isTransfer && (!outgoing || !incoming || outgoing.account_id === incoming.account_id)) {
      setError('Não foi possível carregar as duas contas desta transferência.')
      return
    }
    if (!isTransfer && (!description.trim() || !category)) {
      setError('Preenche a descrição e seleciona uma categoria.')
      return
    }
    if (!isTransfer && state === 'REALIZED' && !account) {
      setError('O movimento não tem uma conta efetiva disponível para preservar.')
      return
    }
    if (!isTransfer && state === 'REALIZED' && (!operation.effective_at || effectiveDate > today())) {
      setError('A data efetiva original não está disponível ou é inválida.')
      return
    }
    if (!isTransfer && state === 'PENDING' && !plannedDate) {
      setError('Indica a data prevista deste movimento.')
      return
    }
    if (!isTransfer && state === 'PENDING' && plannedDate !== editDate(operation.planned_at) && plannedDate < today()) {
      setError('A nova data prevista não pode ser anterior a hoje.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      if (isTransfer && outgoing && incoming) {
        await updateTransfer(operation.id, {
          amount: normalizeMoney(amount),
          description: description.trim() || undefined,
          legs: {
            out: {
              account_id: outgoing.account_id,
              state: outState,
              ...(outState === 'REALIZED'
                ? { effective_at: outDate ?? undefined }
                : { planned_at: outDate ?? undefined }),
            },
            in: {
              account_id: incoming.account_id,
              state: inState,
              ...(inState === 'REALIZED'
                ? { effective_at: inDate ?? undefined }
                : { planned_at: inDate ?? undefined }),
            },
          },
        })
        onSuccess('Transferência atualizada.')
      } else {
        await updateOperation(operation.id, {
          amount: normalizeMoney(amount),
          category_id: Number(category),
          description: description.trim(),
          state,
          ...(state === 'REALIZED'
            ? { account_id: Number(account), effective_at: effectiveDate }
            : {
                planned_at: plannedDate,
                ...(nature === 'EXPENSE' && plannedAccount
                  ? { planned_account_id: Number(plannedAccount) }
                  : {}),
              }),
          ...(nature === 'EXPENSE' ? { transaction_at: transactionDate } : {}),
        })
        onSuccess('Movimento atualizado.')
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível atualizar o movimento.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      fullScreen={mobile}
      scroll="paper"
      onClose={() => { if (!submitting) onClose() }}
      sx={{
        '& .MuiDialog-paper': {
          width: '100%',
          maxWidth: 560,
          m: { xs: 0, sm: 2 },
          borderRadius: { xs: 0, sm: 3 },
          maxHeight: { xs: '100%', sm: 'calc(100% - 32px)' },
          backgroundImage: 'none',
        },
      }}
    >
      <Box
        component="form"
        onSubmit={(event) => void submit(event)}
        noValidate
        sx={{ display: 'flex', flexDirection: 'column', minHeight: mobile ? '100dvh' : 0 }}
      >
        <DialogTitle component="div" sx={{ px: { xs: 2.25, sm: 3 }, py: 2.25, borderBottom: 1, borderColor: 'divider' }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" sx={{ fontSize: 19, fontWeight: 700, letterSpacing: '-.025em' }}>
                Editar movimento
              </Typography>
              <Typography variant="body2" sx={{ mt: 0.4, color: 'text.secondary', fontSize: 12.5 }}>
                {isTransfer
                  ? 'Altera o valor ou a descrição. As contas e datas da transferência são preservadas.'
                  : state === 'PENDING'
                    ? 'Altera os dados e a data prevista. Não regista o pagamento ou recebimento.'
                    : 'Altera os dados do movimento sem modificar o pagamento ou recebimento já registado.'}
              </Typography>
            </Box>
            <IconButton
              aria-label="Fechar edição"
              onClick={onClose}
              disabled={submitting}
              size="small"
              sx={{ flex: '0 0 auto', border: 1, borderColor: 'divider' }}
            >
              <Typography component="span" sx={{ fontSize: 22, lineHeight: 1 }}>×</Typography>
            </IconButton>
          </Stack>
        </DialogTitle>

        <DialogContent dividers sx={{ px: { xs: 2.25, sm: 3 }, py: 2.5, borderColor: 'divider' }}>
          <Stack spacing={2.25}>
            {error ? <Alert severity="error">{error}</Alert> : null}

            <Paper variant="outlined" sx={{ p: { xs: 1.75, sm: 2 }, borderRadius: 2.5, boxShadow: 'none' }}>
              <Stack spacing={1.5}>
                <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                  <Chip
                    size="small"
                    label={isTransfer ? 'TRANSFERÊNCIA' : nature === 'EXPENSE' ? 'DESPESA' : 'RENDIMENTO'}
                    sx={{ height: 24, borderRadius: 1.5, fontSize: 10.5, fontWeight: 750, letterSpacing: '.045em' }}
                  />
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {isTransfer ? 'Valor da transferência' : 'Valor do movimento'}
                  </Typography>
                </Stack>
                <TextField
                  fullWidth
                  required
                  label="Valor"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  onBlur={() => setAmount(normalizeMoney(amount))}
                  disabled={submitting}
                  placeholder="0,00"
                  helperText={!isTransfer && state === 'REALIZED'
                    ? 'O valor já realizado não pode ser alterado. Para corrigir o efeito financeiro, usa Reverter pagamento/recebimento.'
                    : undefined}
                  slotProps={{
                    input: {
                      startAdornment: <InputAdornment position="start">{symbol}</InputAdornment>,
                      readOnly: !isTransfer && state === 'REALIZED',
                    },
                    htmlInput: { inputMode: 'decimal', 'aria-label': 'Valor do movimento' },
                  }}
                />
              </Stack>
            </Paper>

            <TextField
              fullWidth
              required={!isTransfer}
              label="Descrição"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={submitting}
              slotProps={{ htmlInput: { maxLength: 500 } }}
              helperText={isTransfer ? 'Descrição opcional.' : 'Identifica este movimento na listagem.'}
            />

            {!isTransfer ? (
              <>
                <TextField
                  fullWidth
                  select
                  required
                  label="Categoria"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  disabled={submitting}
                  helperText="A categoria deve corresponder à natureza do movimento."
                >
                  {categoryOptions.map((option) => (
                    <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
                  ))}
                  {categoryOptions.length === 0 ? <MenuItem value="" disabled>Não existem categorias ativas.</MenuItem> : null}
                </TextField>

                {nature === 'EXPENSE' ? (
                  <TextField
                    fullWidth
                    type="date"
                    label="Data da despesa"
                    value={transactionDate}
                    onChange={(event) => setTransactionDate(event.target.value)}
                    disabled={submitting}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today() } }}
                    helperText="Data original do gasto. Não altera a data de pagamento."
                  />
                ) : null}

                {state === 'PENDING' ? (
                  <TextField
                    fullWidth
                    required
                    type="date"
                    label="Data prevista"
                    value={plannedDate}
                    onChange={(event) => setPlannedDate(event.target.value)}
                    disabled={submitting}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: today() } }}
                    helperText="Define quando o movimento está previsto. Não regista pagamento nem recebimento."
                  />
                ) : null}
              </>
            ) : (
              <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2.5, boxShadow: 'none' }}>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 700 }}>Contas da transferência</Typography>
                <Stack spacing={1.25} divider={<Divider flexItem />}>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}>
                    <Typography variant="body2" color="text.secondary">Origem</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right' }}>
                      {outgoing?.account?.name ?? (outgoing ? `Conta #${outgoing.account_id}` : 'Não disponível')}
                    </Typography>
                  </Stack>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}>
                    <Typography variant="body2" color="text.secondary">Destino</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right' }}>
                      {incoming?.account?.name ?? (incoming ? `Conta #${incoming.account_id}` : 'Não disponível')}
                    </Typography>
                  </Stack>
                </Stack>
                <Alert severity="info" sx={{ mt: 1.5 }}>
                  A edição não altera contas, estado nem datas efetivas da transferência.
                </Alert>
              </Paper>
            )}
          </Stack>
        </DialogContent>

        <MuiDialogActions sx={{ px: { xs: 2.25, sm: 3 }, py: 2, gap: 1, borderTop: 1, borderColor: 'divider' }}>
          <Button
            variant="outlined"
            color="inherit"
            onClick={onClose}
            disabled={submitting}
            sx={{ flex: 1, minWidth: 0, minHeight: 46, borderColor: 'divider', textTransform: 'none', fontWeight: 650 }}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={submitting || !validMoney(amount) || (!isTransfer && (!description.trim() || !category))}
            sx={{ flex: 1, minWidth: 0, minHeight: 46, textTransform: 'none', fontWeight: 700, boxShadow: 'none' }}
          >
            {submitting ? 'A guardar…' : 'Guardar alterações'}
          </Button>
        </MuiDialogActions>
      </Box>
    </Dialog>
  )
}
