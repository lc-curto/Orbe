export type ApiEnvelope<T> = {
  data: T
}

export type ApiErrorPayload = {
  message?: string
  errors?: Record<string, string[]>
}

export type AuthUser = {
  id: number
  name: string
  email: string
  email_verified_at?: string | null
}

export type AuthSession = {
  user: AuthUser
  token: string
}

export type Account = {
  id: number
  user_id: number
  name: string
  account_type: 'BANK' | 'CASH' | 'WALLET'
  status: string
  current_balance?: string | null
}

export type Category = {
  id: number
  user_id: number
  name: string
  nature: 'EXPENSE' | 'INCOME'
  classification: 'FIXED' | 'VARIABLE' | null
  is_system: boolean
  status: string
  operations_count?: number
  recurrence_schedules_count?: number
  recurrence_occurrences_count?: number
  installment_plans_count?: number
  usage_count?: number
}

export type Operation = {
  id: number
  operation_type: 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'PURCHASE' | 'CARD_OPENING_BALANCE' | 'ACCOUNT_OPENING_BALANCE' | string
  state: 'REALIZED' | 'PENDING' | 'CANCELLED' | 'PARTIAL' | string
  amount: string
  description?: string | null
  notes?: string | null
  installments_count?: number | null
  is_opening_balance_reconstruction?: boolean
  installment_number?: number
  purchase_amount?: string
  card_name?: string | null
  invoice_id?: number
  invoice_period?: string
  effective_at?: string | null
  planned_at?: string | null
  transaction_at?: string | null
  purchased_at?: string | null
  source_operation_id?: number | null
  has_purchase_reversal?: boolean
  refunded_amount?: string | null
  plan_adjustment?: { action: 'KEEP' | 'REDUCED' | 'CANCELLED'; refund_amount: string } | null
  source?: Operation | null
  category?: Category | null
  account?: Account | null
  account_id?: number | null
  planned_account_id?: number | null
  planned_account?: Account | null
  entries?: FinancialEntry[]
  purchase_allocations?: Array<{
    id: number
    invoice_id: number
    amount: string
    adjusted_amount?: string
    plan_adjustment_discount?: string
    plan_adjustment_action?: 'REDUCED' | 'CANCELLED' | null
    refund_adjustable?: boolean
    invoice?: CardInvoice | null
    plan_adjustment_items?: Array<{
      difference_amount: string
      cancelled: boolean
      adjustment?: { action: 'REDUCED' | 'CANCELLED'; refund?: { state: string } | null } | null
    }>
  }>
  transfer_legs?: TransferLeg[]
  installment?: Installment
  recurrence_occurrence?: {
    id: number
    scheduled_at: string
    schedule?: Pick<RecurrenceSchedule, 'frequency'> | null
  } | null
}

export type ReconstructedMovement = {
  id: number
  operation_type: 'OPENING_BALANCE_RECONSTRUCTION'
  state: 'REALIZED'
  amount: string
  description: string
  transaction_at: string
  effective_at: string
  is_opening_balance_reconstruction: true
  installment_number: number
  installments_count: number
  purchase_amount: string
  card_name: string | null
  invoice_id: number
  invoice_period: string
}

export type OperationPage = {
  items: Operation[]
  reconstructed_items?: ReconstructedMovement[]
  meta: {
    current_page: number
    last_page: number
    per_page: number
    total: number
    from: number | null
    to: number | null
  }
}

export type DashboardReadModel = {
  income: string
  expenses: string
  categories: Array<{ name: string; amount: string; percentage: number }>
  recent_operations: Operation[]
}

export type TransferLeg = {
  id: number
  account_id: number
  direction: 'OUT' | 'IN'
  state: 'REALIZED' | 'PENDING' | 'CANCELLED' | string
  amount: string
  effective_at?: string | null
  planned_at?: string | null
  account?: Account | null
}

export type FinancialEntry = {
  id: number
  amount: string
  effect: 'INCREASE' | 'DECREASE'
  state: string
  effective_at?: string | null
  account_id?: number | null
  invoice_id?: number | null
  account?: Account | null
  invoice?: CardInvoice | null
}

export type RecurrenceSchedule = {
  id: number
  nature: 'EXPENSE' | 'INCOME'
  amount: string
  account_id: number | null
  category_id: number
  description?: string | null
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'
  first_occurrence_at: string
  status: 'ACTIVE' | 'PAUSED' | 'ENDED' | string
  end_at?: string | null
  account?: Account | null
  category?: Category | null
}

export type RecurrenceOccurrence = {
  id: number
  recurrence_schedule_id: number
  scheduled_at: string
  amount: string
  state: 'PENDING' | 'REALIZED' | 'CANCELLED' | string
  operation_id?: number | null
  account_id: number | null
  category_id: number
  description?: string | null
  effective_at?: string | null
  account?: Account | null
  category?: Category | null
  schedule?: Pick<RecurrenceSchedule, 'nature' | 'frequency'> | null
}

export type CardInvoice = {
  id: number
  card_id: number
  period_start: string
  period_end: string
  due_date: string
  cycle_state: string
  summary: {
    obligation_amount: string
    paid_amount: string
    open_amount: string
  }
  opening_balance_summary?: {
    distributed_amount: string
    identified_amount?: string
    unidentified_amount: string
  }
  opening_balance_reconstructions?: Array<{
    id: number
    description: string
    purchase_amount: string
    installments_count: number
    current_installment_number: number
    current_amount: string
    first_installment_month: string
    installment_schedule: Array<{ number: number; amount: string }>
    can_edit_future_schedule?: boolean
  }>
  card?: Card | null
}

export type CardOpeningBalanceDistribution = {
  invoice_id: number
  invoice_month: string | null
  amount: string
  current_amount: string
  obligation_amount: string
  paid_amount: string
  identified_amount: string
  open_amount: string
}

export type CardOpeningBalance = {
  id: number
  declared_amount: string
  current_amount: string
  distributions: CardOpeningBalanceDistribution[]
}

export type Card = {
  id: number
  name: string
  credit_limit: string
  closing_day?: number | null
  due_day?: number | null
  status: string
  summary: {
    used_amount: string
    available_amount: string
    over_limit_amount?: string
  }
  opening_balance?: CardOpeningBalance | null
  can_change_closing_day?: boolean
  invoices?: CardInvoice[]
}

export type PurchaseInstallment = {
  id: number
  purchase_operation_id: number
  invoice_id: number
  installment_number: number
  amount: string
  adjusted_amount?: string
  plan_adjustment_discount?: string
  plan_adjustment_action?: 'REDUCED' | 'CANCELLED' | null
  operation?: Operation | null
  invoice?: CardInvoice | null
}

export type PurchaseInstallmentsPage = {
  items: PurchaseInstallment[]
  meta: {
    current_page: number
    last_page: number
    per_page: number
    total: number
    from: number | null
    to: number | null
    total_items: number
    total_amount: string
  }
}

export type FinancialRouteDayReadModel = {
  date: string
  income: string
  expenses: string
  balance: string | null
  operation_ids: number[]
  invoice_ids: number[]
  occurrence_ids: number[]
}

export type FinancialRouteMonthReadModel = {
  month: string
  days: FinancialRouteDayReadModel[]
  totals: { income: string; expenses: string }
  opening_balance: string | null
  ending_balance: string | null
}

export type FinancialRouteOverdueItem = {
  id: string
  type: 'operation' | 'invoice' | 'occurrence'
  operation_id: number | null
  invoice_id: number | null
  occurrence_id?: number | null
  date: string | null
  label: string
  amount: string
  nature: 'INCOME' | 'EXPENSE'
}

export type FinancialRouteReadModel = {
  reference_date: string
  reference_balance: string | null
  months: FinancialRouteMonthReadModel[]
  operations: Operation[]
  invoices: CardInvoice[]
  occurrences: RecurrenceOccurrence[]
  overdue_items: FinancialRouteOverdueItem[]
  overdue_total: string
}


export type InstallmentPlan = {
  id: number
  category_id: number
  description?: string | null
  total_amount: string
  installments_count: number
  first_due_at: string
  due_day?: number | null
  incurred_at: string | null
  frequency: 'MONTHLY'
  state: 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | string
  paid_installments_count?: number
  pending_installments_count?: number
  cancelled_installments_count?: number
  paid_installments_amount?: string | null
  pending_installments_amount?: string | null
  generated_installments_count?: number
  category?: Category | null
  changes?: InstallmentPlanChange[]
}

export type InstallmentPlanChange = {
  id: number
  old_total_amount: string
  new_total_amount: string
  remaining_amount: string
  next_due_at: string
  items?: InstallmentPlanChangeItem[]
}

export type InstallmentPlanChangeItem = {
  id: number
  installment_id: number
  old_amount: string
  new_amount: string
  old_due_at: string
  new_due_at: string
}

export type Installment = {
  id: number
  installment_plan_id: number
  operation_id: number
  sequence: number
  amount: string
  due_at: string
  state: 'PENDING' | 'PAID' | 'CANCELLED' | string
  plan?: InstallmentPlan
  operation?: Operation
}

export type InstallmentPlanPage = {
  items: InstallmentPlan[]
  meta: {
    current_page: number
    last_page: number
    per_page: number
    total: number
  }
}

export type InstallmentPage = {
  items: Installment[]
  meta: {
    current_page: number
    last_page: number
    per_page: number
    total: number
  }
}
