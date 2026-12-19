import { apiRequest } from './client'
import type { Account, ApiEnvelope, Card, CardInvoice, Category, DashboardReadModel, FinancialRouteReadModel, Installment, InstallmentPage, InstallmentPlan, InstallmentPlanPage, Operation, OperationPage, PurchaseInstallmentsPage, RecurrenceOccurrence, RecurrenceSchedule } from './types'

export type CreateCardInput = {
  name: string
  credit_limit: string
  closing_day: number
  due_day: number
  opening_balance: string
  distributions: Array<{ invoice_month: string; amount: string }>
  reconstructions?: Array<{
    invoice_month: string
    items: Array<{
      description: string
      purchase_amount: string
      installments_count: number
      current_installment_number: number
      current_amount: string
      schedule: Array<{ number: number; amount: string }>
    }>
  }>
}

export type OpeningBalanceReconstructionUpdate = { description?: string; purchase_amount?: string; installments_count?: number; current_installment_number?: number; current_amount?: string; schedule?: Array<{ number: number; amount: string }> }

export type OpeningBalanceReconstructionCreateInput = {
  description: string
  purchase_amount: string
  installments_count: number
  current_installment_number: number
  current_amount: string
  schedule: Array<{ number: number; amount: string }>
}

export async function createCardOpeningBalanceReconstruction(cardId: number, invoiceId: number, items: OpeningBalanceReconstructionCreateInput[]): Promise<void> {
  await apiRequest(`/cards/${cardId}/opening-balance/reconstructions`, {
    method: 'POST',
    body: JSON.stringify({ invoice_id: invoiceId, items }),
  })
}

export async function updateOpeningBalanceReconstruction(id: number, input: OpeningBalanceReconstructionUpdate): Promise<void> {
  await apiRequest(`/opening-balance-reconstructions/${id}`, { method: 'PATCH', body: JSON.stringify(input) })
}

export async function cancelOpeningBalanceReconstruction(id: number): Promise<void> {
  await apiRequest(`/opening-balance-reconstructions/${id}`, { method: 'DELETE' })
}

export async function createCard(input: CreateCardInput): Promise<Card> {
  return apiRequest<Card>('/cards', { method: 'POST', body: JSON.stringify(input) })
}

export type UpdateCardInput = Pick<CreateCardInput, 'name' | 'credit_limit' | 'closing_day' | 'due_day'>

export async function updateCard(cardId: number, input: UpdateCardInput): Promise<Card> {
  return apiRequest<Card>(`/cards/${cardId}`, { method: 'PATCH', body: JSON.stringify(input) })
}

export type UpdateCardOpeningBalanceInput = {
  declared_amount: string
  distributions: Array<{ invoice_month: string; amount: string }>
}

export async function createCardOpeningBalance(cardId: number, input: UpdateCardOpeningBalanceInput): Promise<void> {
  await apiRequest(`/cards/${cardId}/opening-balance`, { method: 'POST', body: JSON.stringify(input) })
}

export async function updateCardOpeningBalance(cardId: number, input: UpdateCardOpeningBalanceInput): Promise<void> {
  await apiRequest(`/cards/${cardId}/opening-balance`, { method: 'PATCH', body: JSON.stringify(input) })
}

export async function fetchCards(): Promise<Card[]> {
  return apiRequest<Card[]>('/cards')
}

export async function fetchCard(cardId: number): Promise<Card> {
  return apiRequest<Card>(`/cards/${cardId}`)
}

export async function fetchInvoices(): Promise<CardInvoice[]> {
  return apiRequest<CardInvoice[]>('/invoices')
}

export type PurchaseInstallmentsQuery = {
  cardId?: number
  invoiceId?: number
  purchaseOperationId?: number
  page?: number
  perPage?: number
}

export async function fetchPurchaseInstallments(query: PurchaseInstallmentsQuery = {}, signal?: AbortSignal): Promise<PurchaseInstallmentsPage> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    per_page: String(query.perPage ?? 25),
  })
  if (query.cardId) params.set('card_id', String(query.cardId))
  if (query.invoiceId) params.set('invoice_id', String(query.invoiceId))
  if (query.purchaseOperationId) params.set('purchase_operation_id', String(query.purchaseOperationId))
  return apiRequest<PurchaseInstallmentsPage>(`/installments?${params.toString()}`, { signal })
}

export async function fetchOperations(signal?: AbortSignal): Promise<Operation[]> {
  return apiRequest<Operation[]>('/operations', { signal })
}

export async function fetchDashboardReadModel(month: string, signal?: AbortSignal): Promise<DashboardReadModel> {
  return apiRequest<DashboardReadModel>(`/dashboard?month=${encodeURIComponent(month)}`, { signal })
}

export type OperationsSummary = { income: string; expenses: string }

export async function fetchOperationsSummary(month: string, signal?: AbortSignal): Promise<OperationsSummary> {
  return apiRequest<OperationsSummary>(`/operations/summary?month=${encodeURIComponent(month)}`, { signal })
}

export type OperationsPageQuery = {
  month?: string
  date?: string
  page: number
  perPage?: number
  state?: string
  type?: string
  accountId?: string
  categoryId?: string
  search?: string
  invoiceId?: number
}

export async function fetchOperationsPage(query: OperationsPageQuery, signal?: AbortSignal): Promise<OperationPage> {
  const params = new URLSearchParams({
    page: String(query.page),
    per_page: String(query.perPage ?? 25),
  })
  if (query.month) params.set('month', query.month)
  if (query.date) params.set('date', query.date)
  if (query.state) params.set('state', query.state)
  if (query.type) params.set('type', query.type)
  if (query.accountId) params.set('account_id', query.accountId)
  if (query.categoryId) params.set('category_id', query.categoryId)
  if (query.search?.trim()) params.set('search', query.search.trim())
  if (query.invoiceId) params.set('invoice_id', String(query.invoiceId))
  return apiRequest<OperationPage>(`/operations/page?${params.toString()}`, { signal })
}

export async function fetchOperationsForMonth(month: string, signal?: AbortSignal): Promise<Operation[]> {
  const operations: Operation[] = []
  let page = 1
  while (true) {
    const result = await fetchOperationsPage({ month, page, perPage: 100 }, signal)
    if (signal?.aborted) return []
    operations.push(...result.items)
    if (page >= result.meta.last_page) return operations
    page += 1
  }
}

export async function fetchFinancialRouteReadModel(month: string, signal?: AbortSignal, months = 24): Promise<FinancialRouteReadModel> {
  return apiRequest<FinancialRouteReadModel>(`/financial-route?month=${encodeURIComponent(month)}&months=${months}`, { signal })
}

export async function generateRecurrenceSchedule(scheduleId: number, until: string, signal?: AbortSignal): Promise<RecurrenceSchedule> {
  return apiRequest<RecurrenceSchedule>(`/recurrences/${scheduleId}/generate`, {
    method: 'POST',
    body: JSON.stringify({ until }),
    signal,
  })
}

export async function materializeRecurrenceOccurrence(occurrenceId: number, input: { account_id: number; effective_at: string }): Promise<RecurrenceOccurrence> {
  return apiRequest<RecurrenceOccurrence>(`/recurrence-occurrences/${occurrenceId}/materialize`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function fetchAccounts(): Promise<Account[]> {
  return apiRequest<Account[]>('/accounts')
}

export async function fetchCategories(includeArchived = false): Promise<Category[]> {
  return apiRequest<Category[]>(includeArchived ? '/categories?include_archived=true' : '/categories')
}

export type CategoryWriteInput = {
  name: string
  nature: 'EXPENSE' | 'INCOME'
  classification: 'FIXED' | 'VARIABLE'
}

export async function createCategory(input: CategoryWriteInput): Promise<Category> {
  return apiRequest<Category>('/categories', { method: 'POST', body: JSON.stringify(input) })
}

export async function updateCategory(categoryId: number, input: Partial<Pick<CategoryWriteInput, 'name' | 'classification'>>): Promise<Category> {
  return apiRequest<Category>(`/categories/${categoryId}`, { method: 'PATCH', body: JSON.stringify(input) })
}

export type DeleteCategoryResult = { id: number; status: 'DELETED' | 'ARCHIVED'; action: 'DELETED' | 'ARCHIVED' }

export async function deleteCategory(categoryId: number): Promise<DeleteCategoryResult> {
  return apiRequest<DeleteCategoryResult>(`/categories/${categoryId}`, { method: 'DELETE' })
}

const RECURRENCE_SCHEDULE_CACHE_TTL_MS = 30_000
let recurrenceSchedulesCache: { data: RecurrenceSchedule[]; loadedAt: number } | null = null
let recurrenceSchedulesRequest: Promise<RecurrenceSchedule[]> | null = null

function invalidateRecurrenceSchedulesCache(): void {
  recurrenceSchedulesCache = null
  recurrenceSchedulesRequest = null
}

export async function fetchRecurrences(signal?: AbortSignal): Promise<RecurrenceSchedule[]> {
  // Requests with an AbortSignal belong to the caller's lifecycle and must not
  // share a promise that another consumer could cancel.
  if (signal) return apiRequest<RecurrenceSchedule[]>('/recurrences', { signal })

  if (recurrenceSchedulesCache && Date.now() - recurrenceSchedulesCache.loadedAt < RECURRENCE_SCHEDULE_CACHE_TTL_MS) {
    return recurrenceSchedulesCache.data
  }

  if (!recurrenceSchedulesRequest) {
    const request = apiRequest<RecurrenceSchedule[]>('/recurrences')
      .then((schedules) => {
        recurrenceSchedulesCache = { data: schedules, loadedAt: Date.now() }
        return schedules
      })
      .finally(() => {
        if (recurrenceSchedulesRequest === request) recurrenceSchedulesRequest = null
      })
    recurrenceSchedulesRequest = request
  }

  return recurrenceSchedulesRequest
}

export async function fetchRecurrenceOccurrences(scheduleId: number): Promise<RecurrenceOccurrence[]> {
  return apiRequest<RecurrenceOccurrence[]>(`/recurrences/${scheduleId}/occurrences`)
}

export type FinanceReadResult = {
  cards: Card[]
  invoices: CardInvoice[]
  accounts: Account[]
  categories: Category[]
  recurrences: RecurrenceSchedule[]
}

export async function fetchFinanceReadModel(): Promise<FinanceReadResult> {
  const [cards, invoices, accounts, categories, recurrences] = await Promise.all([
    fetchCards(),
    fetchInvoices(),
    fetchAccounts(),
    fetchCategories(),
    fetchRecurrences(),
  ])
  return { cards, invoices, accounts, categories, recurrences }
}

export type FinanceApiContract = ApiEnvelope<FinanceReadResult>


export type OperationWriteInput = {
  amount: string
  category_id: number
  description?: string
  state: 'REALIZED' | 'PENDING'
  account_id?: number
  effective_at?: string
  planned_at?: string
  planned_account_id?: number
  transaction_at?: string
  idempotency_key?: string
}

export type OperationUpdateInput = {
  amount: string
  category_id: number
  description?: string
  planned_at?: string
  planned_account_id?: number
  transaction_at?: string
}

export type TransferLegWriteInput = {
  account_id: number
  state: 'REALIZED' | 'PENDING'
  effective_at?: string
  planned_at?: string
}

export type TransferWriteInput = {
  amount: string
  description?: string
  idempotency_key?: string
  legs: {
    out: TransferLegWriteInput
    in: TransferLegWriteInput
  }
}

export type ConfirmOperationInput = {
  account_id: number
  effective_at: string
}

export async function confirmOperation(operationId: number, input: ConfirmOperationInput): Promise<Operation> {
  return apiRequest<Operation>(`/operations/${operationId}/confirm`, { method: 'POST', body: JSON.stringify(input) })
}

export async function reverseOperationPayment(operationId: number, idempotencyKey: string): Promise<Operation> {
  return apiRequest<Operation>(`/operations/${operationId}/reverse-payment`, {
    method: 'POST',
    body: JSON.stringify({ idempotency_key: idempotencyKey }),
  })
}

export type CardPurchaseWriteInput = {
  card_id: number
  amount: string
  purchased_at: string
  installments_count: number
  category_id: number
  notes?: string
  description?: string
  idempotency_key?: string
}

export async function createCardPurchase(input: CardPurchaseWriteInput): Promise<Operation> {
  return apiRequest<Operation>('/purchases', { method: 'POST', body: JSON.stringify(input) })
}

export type PurchaseRefundInput = {
  amount: string
  destination_type: 'INVOICE' | 'ACCOUNT'
  destination_id: number
  refunded_at: string
  idempotency_key: string
  installment_plan_action?: 'KEEP' | 'REDUCED' | 'CANCELLED'
}

export async function cancelCardPurchaseRefund(refundId: number): Promise<Operation> {
  return apiRequest<Operation>(`/purchase-refunds/${refundId}/cancel`, { method: 'POST' })
}

export async function refundCardPurchase(purchaseId: number, input: PurchaseRefundInput): Promise<Operation> {
  return apiRequest<Operation>(`/purchases/${purchaseId}/refunds`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function cancelCardPurchase(purchaseId: number, idempotencyKey: string): Promise<Operation> {
  return apiRequest<Operation>(`/purchases/${purchaseId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ idempotency_key: idempotencyKey }),
  })
}

export async function createExpense(input: OperationWriteInput): Promise<Operation> {
  return apiRequest<Operation>('/expenses', { method: 'POST', body: JSON.stringify(input) })
}

export async function createIncome(input: OperationWriteInput): Promise<Operation> {
  return apiRequest<Operation>('/incomes', { method: 'POST', body: JSON.stringify(input) })
}

export async function createTransfer(input: TransferWriteInput): Promise<Operation> {
  return apiRequest<Operation>('/transfers', { method: 'POST', body: JSON.stringify(input) })
}

export async function updateOperation(operationId: number, input: OperationUpdateInput): Promise<Operation> {
  return apiRequest<Operation>(`/operations/${operationId}`, { method: 'PATCH', body: JSON.stringify(input) })
}

export async function cancelPendingOperation(operationId: number): Promise<Operation> {
  return apiRequest<Operation>(`/operations/${operationId}/cancel`, { method: 'POST' })
}

export async function cancelTransfer(operationId: number): Promise<Operation> {
  return apiRequest<Operation>(`/transfers/${operationId}/cancel`, { method: 'POST' })
}

export async function updateTransfer(operationId: number, input: TransferWriteInput): Promise<Operation> {
  return apiRequest<Operation>(`/transfers/${operationId}`, { method: 'PATCH', body: JSON.stringify(input) })
}


export type RecurrenceWriteInput = {
  nature: 'EXPENSE' | 'INCOME'
  amount: string
  category_id: number
  description?: string
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'
  first_occurrence_at: string
  end_at?: string
  idempotency_key?: string
}

export async function createRecurrence(input: RecurrenceWriteInput): Promise<RecurrenceSchedule> {
  const recurrence = await apiRequest<RecurrenceSchedule>('/recurrences', { method: 'POST', body: JSON.stringify(input) })
  invalidateRecurrenceSchedulesCache()
  return recurrence
}

export type RecurrenceOccurrenceUpdateInput = {
  amount: string
  category_id: number
  description: string
  scheduled_at?: string
}

export async function updateRecurrenceOccurrence(occurrenceId: number, input: RecurrenceOccurrenceUpdateInput, andFollowing = false): Promise<RecurrenceOccurrence> {
  const suffix = andFollowing ? '/and-following' : ''
  return apiRequest<RecurrenceOccurrence>(`/recurrence-occurrences/${occurrenceId}${suffix}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export async function cancelRecurrenceOccurrence(occurrenceId: number, andFollowing = false): Promise<RecurrenceOccurrence> {
  const suffix = andFollowing ? '/cancel-and-following' : '/cancel'
  return apiRequest<RecurrenceOccurrence>(`/recurrence-occurrences/${occurrenceId}${suffix}`, { method: 'POST' })
}


export type CardInvoicePaymentInput = {
  account_id: number
  amount: string
  paid_at: string
  idempotency_key: string
}

export type CardInvoicePayment = {
  allocation_id: number
  amount: string
  reversed_amount: string
  reversible_amount: string
  reversals: Array<{ operation_id: number; amount: string; effective_at: string | null }>
  payment: {
    id: number
    amount: string
    paid_at: string | null
    account: string | null
  }
}

export async function payCardInvoice(invoiceId: number, input: CardInvoicePaymentInput): Promise<Operation> {
  return apiRequest<Operation>(`/invoices/${invoiceId}/payments`, { method: 'POST', body: JSON.stringify(input) })
}

export async function fetchCardInvoicePayments(invoiceId: number, signal?: AbortSignal): Promise<CardInvoicePayment[]> {
  return apiRequest<CardInvoicePayment[]>(`/invoices/${invoiceId}/payments`, { signal })
}

export async function reverseCardInvoicePayment(invoiceId: number, paymentId: number, idempotencyKey: string): Promise<unknown> {
  return apiRequest(`/invoices/${invoiceId}/payments/${paymentId}/reversal`, {
    method: 'POST',
    body: JSON.stringify({ idempotency_key: idempotencyKey }),
  })
}


export type InstallmentPlanWriteInput = {
  total_amount: string
  installments_count: number
  first_due_at: string
  incurred_at: string
  category_id: number
  description?: string
  first_installment_paid: boolean
  account_id?: number
  paid_at?: string
  idempotency_key: string
}

export async function createInstallmentPlan(input: InstallmentPlanWriteInput): Promise<InstallmentPlan> {
  return apiRequest<InstallmentPlan>('/installment-plans', { method: 'POST', body: JSON.stringify(input) })
}

export async function fetchInstallmentPlans(query: { page?: number; perPage?: number; state?: string } = {}, signal?: AbortSignal): Promise<InstallmentPlanPage> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    per_page: String(query.perPage ?? 25),
  })
  if (query.state) params.set('state', query.state)
  return apiRequest<InstallmentPlanPage>(`/installment-plans?${params.toString()}`, { signal })
}

export async function updateInstallmentPlan(planId: number, input: { remaining_amount: string; next_due_at: string; idempotency_key: string }): Promise<InstallmentPlan> {
  return apiRequest<InstallmentPlan>(`/installment-plans/${planId}`, { method: 'PATCH', body: JSON.stringify(input) })
}

export async function fetchInstallmentPlan(planId: number, signal?: AbortSignal): Promise<InstallmentPlan> {
  return apiRequest<InstallmentPlan>(`/installment-plans/${planId}`, { signal })
}

export async function fetchInstallments(planId: number, query: { page?: number; perPage?: number; state?: string } = {}, signal?: AbortSignal): Promise<InstallmentPage> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    per_page: String(query.perPage ?? 25),
  })
  if (query.state) params.set('state', query.state)
  return apiRequest<InstallmentPage>(`/installment-plans/${planId}/installments?${params.toString()}`, { signal })
}

export async function cancelInstallment(installmentId: number): Promise<Installment> {
  return apiRequest<Installment>(`/installments/${installmentId}/cancel`, { method: 'POST' })
}

export async function payInstallment(installmentId: number, input: { account_id: number; paid_at: string; idempotency_key: string }): Promise<Installment> {
  return apiRequest<Installment>(`/installments/${installmentId}/pay`, { method: 'POST', body: JSON.stringify(input) })
}

export async function reverseInstallmentPayment(installmentId: number, idempotencyKey: string): Promise<Installment> {
  return apiRequest<Installment>(`/installments/${installmentId}/reverse-payment`, {
    method: 'POST',
    body: JSON.stringify({ idempotency_key: idempotencyKey }),
  })
}
