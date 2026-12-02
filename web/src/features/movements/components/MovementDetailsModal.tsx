import { useState } from 'react'
import type { Account, CardInvoice, Operation } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementName, stateLabel, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
import { ResponsiveFormContainer } from './MovementForm'
import { PurchaseRefundDialog } from './PurchaseRefundDialog'
import { PurchaseCancellationDialog } from './PurchaseCancellationDialog'
import type { PurchaseRefundInput } from '../../../api/finance'
import '../styles/movement-details.css'

type DetailsTab = 'summary' | 'history' | 'notes'

const detailsTabs: Array<{ value: DetailsTab; label: string }> = [
  { value: 'summary', label: 'Resumo' },
  { value: 'history', label: 'Histórico' },
  { value: 'notes', label: 'Observações' },
]

function operationTypeName(operation: Operation) {
  if (operation.operation_type === 'PURCHASE') return 'Compra no cartão'
  if (operation.operation_type === 'PURCHASE_REFUND') return 'Devolução de compra'
  if (operation.operation_type === 'PURCHASE_REVERSAL') return 'Compra anulada'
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

function accountName(operation: Operation) {
  return operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
}

export function MovementDetailsModal({ operation, accounts, invoices = [], onClose, onEditOperation, onConfirmOperation, onCancelPurchase, onRefundPurchase }: {
  operation: Operation
  accounts: Account[]
  invoices?: CardInvoice[]
  onClose: () => void
  onEditOperation: (operation: Operation) => void
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancelPurchase?: (purchaseId: number, idempotencyKey: string) => Promise<void>
  onRefundPurchase?: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
}) {
  const { symbol } = useCurrency()
  const [activeTab, setActiveTab] = useState<DetailsTab>('summary')
  const [installmentPage, setInstallmentPage] = useState(0)
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [confirmationDirty, setConfirmationDirty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [refundOpen, setRefundOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const isTransfer = operation.operation_type === 'TRANSFER'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const isPurchaseRefund = operation.operation_type === 'PURCHASE_REFUND'
  const isPurchaseCredit = ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const isExpense = operation.operation_type === 'EXPENSE'
  const isIncome = operation.operation_type === 'INCOME'
  const canEdit = isTransfer
    ? ['PENDING', 'PARTIAL', 'REALIZED'].includes(operation.state)
    : (isExpense || isIncome) && ['PENDING', 'REALIZED'].includes(operation.state)
  const canConfirm = (isExpense || isIncome) && operation.state === 'PENDING'
  const allocations = operation.purchase_allocations ?? []
  const installmentPageSize = 5
  const installmentPageCount = Math.max(1, Math.ceil(allocations.length / installmentPageSize))
  const currentInstallmentPage = Math.min(installmentPage, installmentPageCount - 1)
  const visibleAllocations = allocations.slice(currentInstallmentPage * installmentPageSize, (currentInstallmentPage + 1) * installmentPageSize)
  const today = new Date()
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const canRefund = isPurchase && operation.state === 'REALIZED' && !operation.has_purchase_reversal && Number(operation.amount) - Number(operation.refunded_amount ?? 0) - Number(operation.pending_refund_amount ?? 0) > 0 && Boolean(onRefundPurchase)
  const canCancel = isPurchase && operation.state === 'REALIZED' && !operation.has_purchase_reversal && Number(operation.refunded_amount ?? 0) === 0 && Number(operation.pending_refund_amount ?? 0) === 0 && allocations.length > 0 && allocations.every((allocation) => allocation.invoice && ['OPEN', 'PLANNED'].includes(allocation.invoice.cycle_state.toUpperCase()) && allocation.invoice.period_end.slice(0, 10) >= localToday) && Boolean(onCancelPurchase)
  const typeName = operationTypeName(operation)
  const dateLabel = operation.state === 'REALIZED' ? 'Data efetiva' : 'Data prevista'
  const transferLegs = operation.transfer_legs ?? []
  const outgoing = transferLegs.find((leg) => leg.direction === 'OUT')
  const incoming = transferLegs.find((leg) => leg.direction === 'IN')
  const creditEntries = (operation.entries ?? [])
    .filter((entry) => entry.invoice_id && entry.invoice)
    .sort((left, right) => (left.invoice?.due_date ?? '').localeCompare(right.invoice?.due_date ?? ''))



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
        const currentIndex = detailsTabs.findIndex((tab) => tab.value === activeTab)
        const direction = event.key === 'ArrowRight' ? 1 : -1
        const nextTab = detailsTabs[(currentIndex + direction + detailsTabs.length) % detailsTabs.length].value
        setActiveTab(nextTab)
        event.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${nextTab}"]`)?.focus()
      }}>
        {detailsTabs.map(({ value: tab, label }) => <button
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
        >{label}</button>)}
      </nav>
      <section id="movement-details-panel-summary" role="tabpanel" aria-labelledby="movement-details-tab-summary" hidden={activeTab !== 'summary'}>
        <div className="movement-details-overview">
          <div className="movement-details-amount">
            <span>{isPurchaseRefund ? 'Valor devolvido' : isPurchaseCredit ? 'Valor do crédito' : isPurchase ? 'Valor da prestação' : isTransfer ? 'Valor transferido' : isIncome ? 'Valor recebido' : 'Valor da despesa'}</span>
            <strong>{formatCurrency(isPurchase ? (allocations[0]?.amount ?? operation.amount) : operation.amount, symbol)}</strong>
          </div>
          <div className="movement-details-overview-meta">
            <span className={`movement-details-state movement-details-state-${operation.state.toLowerCase()}`}>{operationStateName(operation)}</span>
            <span className="movement-details-type">{typeName}</span>
          </div>
        </div>
        <dl className="movement-details-fields">
          <div className="movement-details-field-description"><dt>Descrição</dt><dd>{movementName(operation) || typeName}</dd></div>
          {isPurchase ? null : <>
            <div><dt>Categoria</dt><dd>{operation.category?.name ?? 'Sem categoria disponível'}</dd></div>
            <div><dt>{dateLabel}</dt><dd>{formatDate(operationDate(operation))}</dd></div>
            {operation.transaction_at && operation.transaction_at !== operationDate(operation) ? <div><dt>Data da operação</dt><dd>{formatDate(operation.transaction_at)}</dd></div> : null}
            {accountName(operation) ? <div><dt>Conta efetiva</dt><dd>{accountName(operation)}</dd></div> : null}
            {operation.planned_account?.name ? <div><dt>Conta prevista</dt><dd>{operation.planned_account.name}</dd></div> : null}
          </>}
        </dl>
        {isPurchase ? <section className="movement-details-purchase-plan" aria-label="Plano de pagamento">
          <header className="movement-details-purchase-plan-header">
            <div><h3>Plano de pagamento</h3><span>{allocations.length} {allocations.length === 1 ? 'prestação' : 'prestações'}</span></div>
            <span className="movement-details-purchase-card">{allocations.find((allocation) => allocation.invoice?.card?.name)?.invoice?.card?.name ?? 'Cartão'}</span>
          </header>
          <div className="movement-details-installments" role="list" aria-label="Prestações da compra">
            {visibleAllocations.map((allocation, visibleIndex) => {
              const index = currentInstallmentPage * installmentPageSize + visibleIndex
              const invoice = invoices.find((item) => item.id === allocation.invoice_id) ?? allocation.invoice
              const invoiceDate = invoice?.period_end ?? invoice?.period_start
              const invoiceMonth = invoiceDate ? new Intl.DateTimeFormat('pt-PT', { month: 'short', year: 'numeric' }).format(new Date(`${invoiceDate.slice(0, 10)}T00:00:00`)).replace('.', '') : 'Fatura associada'
              return <div className="movement-details-installment" role="listitem" key={allocation.id}>
                <div className="movement-details-installment-main">
                  <span className="movement-details-installment-number">Prestação {String(index + 1).padStart(2, '0')}</span>
                  <strong className="movement-details-installment-amount">{formatCurrency(allocation.amount, symbol)}</strong>
                </div>
                <div className="movement-details-installment-meta">
                  <span className="movement-details-installment-invoice">Fatura {invoiceMonth}</span>
                  <span className="movement-details-installment-due">{invoice?.due_date ? `Vencimento ${formatDate(invoice.due_date)}` : 'Vencimento não disponível'}</span>
                </div>
              </div>
            })}
          </div>
          {allocations.length > installmentPageSize ? <nav className="movement-details-installment-pagination" aria-label="Navegação das prestações">
            <span>{currentInstallmentPage * installmentPageSize + 1}–{Math.min((currentInstallmentPage + 1) * installmentPageSize, allocations.length)} de {allocations.length}</span>
            <div className="movement-details-installment-page-controls">
              <label> Página <select aria-label="Página das prestações" value={currentInstallmentPage} onChange={(event) => setInstallmentPage(Number(event.target.value))}>{Array.from({ length: installmentPageCount }, (_, page) => <option key={page} value={page}>{page + 1} de {installmentPageCount}</option>)}</select></label>
              <button type="button" className="orbe-button orbe-button-secondary" onClick={() => setInstallmentPage((page) => Math.max(0, page - 1))} disabled={currentInstallmentPage === 0}>Anterior</button>
              <button type="button" className="orbe-button orbe-button-secondary" onClick={() => setInstallmentPage((page) => Math.min(installmentPageCount - 1, page + 1))} disabled={currentInstallmentPage >= installmentPageCount - 1}>Seguinte</button>
            </div>
          </nav> : null}
          <div className="movement-details-purchase-extra">
            <div><dt>Valor total da compra</dt><dd>{formatCurrency(operation.amount, symbol)}</dd></div>
            <div><dt>Categoria</dt><dd>{operation.category?.name ?? 'Sem categoria disponível'}</dd></div>
            <div><dt>{dateLabel}</dt><dd>{formatDate(operationDate(operation))}</dd></div>
            {operation.transaction_at && operation.transaction_at !== operationDate(operation) ? <div><dt>Data da operação</dt><dd>{formatDate(operation.transaction_at)}</dd></div> : null}
          </div>
        </section> : null}
        {isTransfer ? <div className="movement-details-related">
          <h3>Contas da transferência</h3>
          <p><span>Origem</span><strong>{outgoing?.account?.name ?? (outgoing ? `Conta #${outgoing.account_id}` : 'Não disponível')}</strong></p>
          <p><span>Destino</span><strong>{incoming?.account?.name ?? (incoming ? `Conta #${incoming.account_id}` : 'Não disponível')}</strong></p>
          <p><span>Estado da saída</span><strong>{outgoing ? stateLabel(outgoing.state) : 'Não disponível'}</strong></p>
          <p><span>Estado da entrada</span><strong>{incoming ? stateLabel(incoming.state) : 'Não disponível'}</strong></p>
        </div> : null}

        {isPurchaseCredit ? creditEntries.length ? <div className="movement-details-related">
          <h3>Crédito associado à fatura ({creditEntries.length})</h3>
          {creditEntries.map((entry) => {
            const invoice = invoices.find((item) => item.id === entry.invoice_id) ?? entry.invoice
            return <p key={entry.id}><span>{invoice?.card?.name ?? 'Cartão'} · {formatDate(invoice?.period_start)} · Venc. {formatDate(invoice?.due_date)}</span><strong>{formatCurrency(entry.amount, symbol)}</strong></p>
          })}
          <p className="movement-details-info">Este crédito está associado à compra original{operation.source_operation_id ? ` #${operation.source_operation_id}` : ''} e não é rendimento comum.</p>
        </div> : isPurchaseRefund && accountName(operation) ? <p className="movement-details-info">Devolução recebida na conta {accountName(operation)}. Este valor não é rendimento comum.</p> : <p className="movement-details-info">Este crédito está relacionado com uma compra e não é rendimento comum.</p> : null}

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


      <section id="movement-details-panel-history" role="tabpanel" aria-labelledby="movement-details-tab-history" hidden={activeTab !== 'history'} className="movement-details-empty">
        {operation.source_operation_id ? <p>Este movimento está relacionado com a operação de origem #{operation.source_operation_id}.</p> : null}
        <p>O read model atual não disponibiliza o histórico de eventos e alterações deste movimento.</p>
      </section>
      <section id="movement-details-panel-notes" role="tabpanel" aria-labelledby="movement-details-tab-notes" hidden={activeTab !== 'notes'} className={operation.notes ? 'movement-details-notes' : 'movement-details-empty'}>
        {operation.notes ? <p>{operation.notes}</p> : <p>Não existem observações registadas para este movimento.</p>}
      </section>
      <footer className="movement-details-actions">
        {canEdit ? <button type="button" className="orbe-button orbe-button-secondary" onClick={editOperation}>Editar movimento</button> : null}
        {canRefund ? <button type="button" className="orbe-button orbe-button-primary" onClick={() => setRefundOpen(true)}>Devolver compra</button> : null}
        {canCancel ? <button type="button" className="orbe-button orbe-button-secondary" onClick={() => setCancelOpen(true)}>Anular compra</button> : null}
        {canConfirm ? <button type="button" className="orbe-button orbe-button-primary" onClick={() => { setActiveTab('summary'); setConfirmationOpen(true) }} disabled={confirmationOpen || submitting}>{isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'}</button> : null}
      </footer>
      {refundOpen && canRefund && onRefundPurchase ? <PurchaseRefundDialog open purchase={operation} cardId={allocations[0]?.invoice?.card_id ?? null} accounts={accounts} onClose={() => setRefundOpen(false)} onConfirm={onRefundPurchase} /> : null}
      {cancelOpen && canCancel && onCancelPurchase ? <PurchaseCancellationDialog open purchaseId={operation.id} purchase={operation} onClose={() => setCancelOpen(false)} onConfirm={onCancelPurchase} /> : null}
    </div>
  </ResponsiveFormContainer>
}
