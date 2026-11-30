import { useEffect, useState } from 'react'
import type { Account, CardInvoice, Operation } from '../../../api/types'
import { fetchPurchaseInstallments } from '../../../api/finance'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementName, stateLabel, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
import { ResponsiveFormContainer } from './MovementForm'
import '../styles/movement-details.css'

type DetailsTab = 'summary' | 'installments' | 'history' | 'notes'

const detailsTabs: Array<{ value: DetailsTab; label: string }> = [
  { value: 'summary', label: 'Resumo' },
  { value: 'installments', label: 'Prestações' },
  { value: 'history', label: 'Histórico' },
  { value: 'notes', label: 'Observações' },
]

function operationTypeName(operation: Operation) {
  if (operation.operation_type === 'PURCHASE') return 'Compra no cartão'
  if (operation.operation_type === 'CARD_OPENING_BALANCE') return 'Saldo inicial do cartão'
  if (operation.operation_type === 'ACCOUNT_OPENING_BALANCE') return 'Saldo inicial da conta'
  return typeLabel(operation.operation_type)
}

function operationStateName(operation: Operation) {
  if (operation.state === 'PARTIAL') return 'Parcial'
  return stateLabel(operation.state)
}

function operationDate(operation: Operation) {
  return operation.state === 'REALIZED'
    ? operation.effective_at ?? operation.transaction_at ?? operation.planned_at ?? null
    : operation.planned_at ?? operation.transaction_at ?? operation.effective_at ?? null
}

function formatDate(value: string | null | undefined) {
  if (!value) return 'Sem data'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Sem data'
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1, day))
    .replace(/ de /g, ' ')
}

function formatMonth(value: string | null | undefined) {
  if (!value) return '—'
  const [year, month] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month) return '—'
  return new Intl.DateTimeFormat('pt-PT', { month: 'short', year: 'numeric' }).format(new Date(year, month - 1, 1)).replace(/ de /g, ' ')
}

function accountName(operation: Operation) {
  return operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
}

export function MovementDetailsModal({ operation, accounts, invoices = [], onClose, onEditOperation, onConfirmOperation }: {
  operation: Operation
  accounts: Account[]
  invoices?: CardInvoice[]
  onClose: () => void
  onEditOperation: (operation: Operation) => void
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
}) {
  const { symbol } = useCurrency()
  const [activeTab, setActiveTab] = useState<DetailsTab>('summary')
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [confirmationDirty, setConfirmationDirty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [allocationPageState, setAllocationPageState] = useState({ operationId: operation.id, page: 1 })
  const allocationPage = allocationPageState.operationId === operation.id ? allocationPageState.page : 1
  const allocationPageSize = 10
  const allocationQueryKey = `${operation.id}:${allocationPage}`
  const [allocationResult, setAllocationResult] = useState<{ key: string; data?: Awaited<ReturnType<typeof fetchPurchaseInstallments>>; error?: string }>({ key: '' })
  const isTransfer = operation.operation_type === 'TRANSFER'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const visibleDetailsTabs = detailsTabs.filter(({ value }) => value !== 'installments' || isPurchase)
  const isPurchaseCredit = ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const isExpense = operation.operation_type === 'EXPENSE'
  const isIncome = operation.operation_type === 'INCOME'
  const canEdit = isTransfer
    ? ['PENDING', 'PARTIAL', 'REALIZED'].includes(operation.state)
    : (isExpense || isIncome) && ['PENDING', 'REALIZED'].includes(operation.state)
  const canConfirm = (isExpense || isIncome) && operation.state === 'PENDING'
  const typeName = operationTypeName(operation)
  const dateLabel = operation.state === 'REALIZED' ? 'Data efetiva' : 'Data prevista'
  const transferLegs = operation.transfer_legs ?? []
  const outgoing = transferLegs.find((leg) => leg.direction === 'OUT')
  const incoming = transferLegs.find((leg) => leg.direction === 'IN')
  const creditEntries = (operation.entries ?? [])
    .filter((entry) => entry.invoice_id && entry.invoice)
    .sort((left, right) => (left.invoice?.due_date ?? '').localeCompare(right.invoice?.due_date ?? ''))
  const creditPageCount = Math.max(1, Math.ceil(creditEntries.length / allocationPageSize))
  const currentAllocationPage = Math.min(allocationPage, creditPageCount)
  const visibleCreditEntries = creditEntries.slice((currentAllocationPage - 1) * allocationPageSize, currentAllocationPage * allocationPageSize)
  const allocationData = allocationResult.key === allocationQueryKey ? allocationResult.data ?? null : null
  const allocationError = allocationResult.key === allocationQueryKey ? allocationResult.error ?? null : null
  const allocationLoading = isPurchase && allocationResult.key !== allocationQueryKey

  useEffect(() => {
    if (!isPurchase || activeTab !== 'installments') return
    const controller = new AbortController()
    void fetchPurchaseInstallments({ purchaseOperationId: operation.id, page: allocationPage, perPage: allocationPageSize }, controller.signal)
      .then((data) => setAllocationResult({ key: allocationQueryKey, data }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setAllocationResult({ key: allocationQueryKey, error: error instanceof Error ? error.message : 'Não foi possível carregar as prestações.' })
        }
      })
    return () => controller.abort()
  }, [isPurchase, activeTab, operation.id, allocationPage, allocationQueryKey])

  function editOperation() {
    onClose()
    onEditOperation(operation)
  }

  return <ResponsiveFormContainer
    open
    title={movementName(operation) || typeName}
    description="Detalhe do movimento"
    onClose={onClose}
    dirty={confirmationDirty}
    submitting={submitting}
  >
    <div className="movement-details-content">
      <nav className="movement-details-tabs" role="tablist" aria-label="Detalhes do movimento" onKeyDown={(event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
        event.preventDefault()
        const currentIndex = visibleDetailsTabs.findIndex((tab) => tab.value === activeTab)
        const direction = event.key === 'ArrowRight' ? 1 : -1
        const nextTab = visibleDetailsTabs[(currentIndex + direction + visibleDetailsTabs.length) % visibleDetailsTabs.length].value
        setActiveTab(nextTab)
        event.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${nextTab}"]`)?.focus()
      }}>
        {visibleDetailsTabs.map(({ value: tab, label }) => <button
          key={tab}
          type="button"
          role="tab"
          id={`movement-details-tab-${tab}`}
          aria-selected={activeTab === tab}
          tabIndex={activeTab === tab ? 0 : -1}
          data-tab={tab}
          aria-controls={`movement-details-panel-${tab}`}
          className={activeTab === tab ? 'active' : ''}
          onClick={() => setActiveTab(tab)}
        >{label}{tab === 'installments' && operation.installments_count ? ` (${operation.installments_count})` : ''}</button>)}
      </nav>
      <section id="movement-details-panel-summary" role="tabpanel" aria-labelledby="movement-details-tab-summary" hidden={activeTab !== 'summary'}>
        <div className="movement-details-stats">
          <div><span>Valor do movimento</span><strong>{formatCurrency(operation.amount, symbol)}</strong></div>
          <div><span>Estado</span><strong>{operationStateName(operation)}</strong></div>
          <div><span>Tipo</span><strong>{typeName}</strong></div>
          {isPurchase ? <div><span>Prestações</span><strong>{operation.installments_count === 1 ? 'Compra única' : `${operation.installments_count ?? '—'}x`}</strong></div> : null}
        </div>
        <dl className="movement-details-fields">
          <div><dt>Descrição</dt><dd>{movementName(operation) || typeName}</dd></div>
          <div><dt>Categoria</dt><dd>{operation.category?.name ?? 'Sem categoria disponível'}</dd></div>
          <div><dt>{dateLabel}</dt><dd>{formatDate(operationDate(operation))}</dd></div>
          {operation.transaction_at && operation.transaction_at !== operationDate(operation) ? <div><dt>Data da operação</dt><dd>{formatDate(operation.transaction_at)}</dd></div> : null}
          {accountName(operation) ? <div><dt>Conta efetiva</dt><dd>{accountName(operation)}</dd></div> : null}
          {operation.planned_account?.name ? <div><dt>Conta prevista</dt><dd>{operation.planned_account.name}</dd></div> : null}
        </dl>
        {isTransfer ? <div className="movement-details-related">
          <h3>Contas da transferência</h3>
          <p><span>Origem</span><strong>{outgoing?.account?.name ?? (outgoing ? `Conta #${outgoing.account_id}` : 'Não disponível')}</strong></p>
          <p><span>Destino</span><strong>{incoming?.account?.name ?? (incoming ? `Conta #${incoming.account_id}` : 'Não disponível')}</strong></p>
          <p><span>Estado da saída</span><strong>{outgoing ? stateLabel(outgoing.state) : 'Não disponível'}</strong></p>
          <p><span>Estado da entrada</span><strong>{incoming ? stateLabel(incoming.state) : 'Não disponível'}</strong></p>
        </div> : null}

        {isPurchaseCredit ? creditEntries.length ? <div className="movement-details-related">
          <h3>Crédito associado à fatura ({creditEntries.length})</h3>
          {visibleCreditEntries.map((entry, index) => {
            const invoice = invoices.find((item) => item.id === entry.invoice_id) ?? entry.invoice
            const itemNumber = (currentAllocationPage - 1) * allocationPageSize + index + 1
            return <p key={entry.id}><span>{invoice?.card?.name ?? 'Cartão'} · {formatDate(invoice?.period_start)} · Venc. {formatDate(invoice?.due_date)}{creditEntries.length > 1 ? ` · ${itemNumber}/${creditEntries.length}` : ''}</span><strong>{formatCurrency(entry.amount, symbol)}</strong></p>
          })}
          {creditPageCount > 1 ? <nav className="movement-details-allocation-pagination" aria-label="Paginação dos créditos associados">
            <span>{(currentAllocationPage - 1) * allocationPageSize + 1}–{Math.min(currentAllocationPage * allocationPageSize, creditEntries.length)} de {creditEntries.length}</span>
            <button type="button" disabled={currentAllocationPage <= 1} onClick={() => setAllocationPageState((current) => ({ operationId: operation.id, page: Math.max(1, (current.operationId === operation.id ? current.page : 1) - 1) }))}>Anterior</button>
            <span>Página {currentAllocationPage} de {creditPageCount}</span>
            <button type="button" disabled={currentAllocationPage >= creditPageCount} onClick={() => setAllocationPageState((current) => ({ operationId: operation.id, page: Math.min(creditPageCount, (current.operationId === operation.id ? current.page : 1) + 1) }))}>Seguinte</button>
          </nav> : null}
          <p className="movement-details-info">Este crédito está associado à compra original{operation.source_operation_id ? ` #${operation.source_operation_id}` : ''} e não é rendimento comum.</p>
        </div> : <p className="movement-details-info">Não foram devolvidas alocações de crédito para esta operação.</p> : null}
        {confirmationOpen && canConfirm ? <OperationConfirmationForm
          operation={operation}
          accounts={accounts}
          onConfirm={onConfirmOperation}
          onCancel={() => { setConfirmationOpen(false); setConfirmationDirty(false) }}
          onSuccess={onClose}
          onSubmittingChange={setSubmitting}
          onDirtyChange={setConfirmationDirty}
        /> : null}
      </section>

      <section id="movement-details-panel-installments" role="tabpanel" aria-labelledby="movement-details-tab-installments" hidden={activeTab !== 'installments'}>
        {isPurchase ? <div className="movement-details-related">
          <h3>Prestações por fatura {allocationData ? `(${allocationData.meta.total_items})` : ''}</h3>
          {allocationLoading ? <p className="movement-details-info" role="status">A carregar prestações…</p> : null}
          {allocationError ? <p className="movement-details-info" role="alert">{allocationError}</p> : null}
          {allocationData?.items.map((entry, index) => {
            const invoice = invoices.find((item) => item.id === entry.invoice_id) ?? entry.invoice
            const installmentNumber = (allocationPage - 1) * allocationPageSize + index + 1
            return <p className="movement-details-installment-row" key={entry.id}><span>{invoice?.card?.name ?? 'Cartão'} · Fatura {formatMonth(invoice?.period_start)} · Venc. {formatDate(invoice?.due_date)}{allocationData.meta.total_items > 1 ? ` · ${installmentNumber}/${allocationData.meta.total_items}` : ''}</span><strong>{formatCurrency(entry.amount, symbol)}</strong></p>
          })}
          {allocationData && allocationData.meta.total_items === 0 ? <p className="movement-details-info">Não existem alocações associadas a esta compra.</p> : null}
          {allocationData && allocationData.meta.last_page > 1 ? <nav className="movement-details-allocation-pagination" aria-label="Paginação das alocações por fatura">
            <span aria-live="polite">{allocationData.meta.from ?? 0}–{allocationData.meta.to ?? 0} de {allocationData.meta.total_items}</span>
            <button type="button" disabled={allocationPage <= 1 || allocationLoading} onClick={() => setAllocationPageState((current) => ({ operationId: operation.id, page: Math.max(1, (current.operationId === operation.id ? current.page : 1) - 1) }))}>Anterior</button>
            <span>Página {allocationData.meta.current_page} de {allocationData.meta.last_page}</span>
            <button type="button" disabled={allocationPage >= allocationData.meta.last_page || allocationLoading} onClick={() => setAllocationPageState((current) => ({ operationId: operation.id, page: Math.min(allocationData.meta.last_page, (current.operationId === operation.id ? current.page : 1) + 1) }))}>Seguinte</button>
          </nav> : null}
          <p className="movement-details-info">Compra de {operation.installments_count === 1 ? 'uma única prestação' : `${operation.installments_count ?? '—'} prestações`}. O valor total original é apresentado acima; cada prestação corresponde à alocação da respetiva fatura.</p>
        </div> : null}
      </section>
      <section id="movement-details-panel-history" role="tabpanel" aria-labelledby="movement-details-tab-history" hidden={activeTab !== 'history'} className="movement-details-empty">
        {operation.source_operation_id ? <p>Este movimento está relacionado com a operação de origem #{operation.source_operation_id}.</p> : null}
        <p>O read model atual não disponibiliza o histórico de eventos e alterações deste movimento.</p>
      </section>
      <section id="movement-details-panel-notes" role="tabpanel" aria-labelledby="movement-details-tab-notes" hidden={activeTab !== 'notes'} className={operation.notes ? 'movement-details-notes' : 'movement-details-empty'}>
        {operation.notes ? <p>{operation.notes}</p> : <p>Não existem observações registadas para este movimento.</p>}
      </section>
      <footer className="movement-details-actions">
        {canEdit ? <button type="button" className="orbe-button orbe-button-secondary" onClick={editOperation}>Editar movimento</button> : null}
        {canConfirm ? <button type="button" className="orbe-button orbe-button-primary" onClick={() => { setActiveTab('summary'); setConfirmationOpen(true) }} disabled={confirmationOpen || submitting}>{isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'}</button> : null}
      </footer>
    </div>
  </ResponsiveFormContainer>
}
