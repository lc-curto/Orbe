export type DemoMovementType =
  | 'expense'
  | 'income'
  | 'transfer'
  | 'cardPurchase'
  | 'accountInstallment'
  | 'invoicePayment'
  | 'paymentReversal'
  | 'operationReversal'
  | 'refund'
  | 'openingBalance'
  | 'cardOpeningBalance'
  | 'openingBalanceReconstruction'

export type DemoMovementStatus = 'pending' | 'realized' | 'partial' | 'cancelled' | 'reversed'

export type DemoHistoryEvent = {
  id: string
  title: string
  description: string
  date: string
  tone?: 'success' | 'warning' | 'neutral' | 'danger'
}

export type DemoMovement = {
  id: string
  type: DemoMovementType
  title: string
  amount: number
  status: DemoMovementStatus
  date: string
  category: string
  account?: string
  sourceAccount?: string
  destinationAccount?: string
  card?: string
  invoice?: string
  dueDate?: string
  installment?: {
    sequence: number
    count: number
    total: number
    paid: number
    remaining: number
  }
  recurring?: {
    frequency: 'Semanal' | 'Mensal' | 'Anual'
    scope: 'Série mensal' | 'Série semanal' | 'Série anual'
  }
  originDescription?: string
  notes?: string
  history: DemoHistoryEvent[]
  refundedAmount?: number
  hasPurchaseReversal?: boolean
  purchaseCancellationEligible?: boolean
  sourceMovementId?: string
  reversible?: boolean
  refundDestination?: 'invoice' | 'account'
  openingBalanceKind?: 'residual' | 'reconstruction'
  reversalOfType?: 'expense' | 'income' | 'accountInstallment' | 'invoicePayment'
}

const event = (id: string, title: string, description: string, date: string, tone: DemoHistoryEvent['tone'] = 'neutral'): DemoHistoryEvent => ({
  id, title, description, date, tone,
})

export const initialDemoMovements: DemoMovement[] = [
  {
    id: 'm-01', type: 'expense', title: 'Supermercado', amount: 186.4, status: 'realized',
    date: '2026-12-18', category: 'Alimentação', account: 'Conta principal',
    history: [event('h-01', 'Gasto registado', 'Pagamento confirmado na Conta principal.', '18 dez 2026', 'success')],
  },
  {
    id: 'm-02', type: 'income', title: 'Salário', amount: 2350, status: 'realized',
    date: '2026-12-15', category: 'Rendimento', account: 'Conta principal',
    history: [event('h-02', 'Recebimento confirmado', 'Valor recebido na Conta principal.', '15 dez 2026', 'success')],
  },
  {
    id: 'm-03', type: 'expense', title: 'Renda', amount: 950, status: 'pending',
    date: '2026-12-20', category: 'Habitação', recurring: { frequency: 'Mensal', scope: 'Série mensal' },
    history: [event('h-03', 'Ocorrência criada', 'Esta ocorrência pertence a uma série mensal.', '01 dez 2026')],
  },
  {
    id: 'm-04', type: 'accountInstallment', title: 'Computador · prestação 5/12', amount: 129.9,
    status: 'pending', date: '2026-12-20', category: 'Equipamento', account: 'A selecionar',
    installment: { sequence: 5, count: 12, total: 1558.8, paid: 519.6, remaining: 1039.2 },
    history: [event('h-04', 'Prestação criada', 'A quinta prestação está pendente.', '20 ago 2026')],
  },
  {
    id: 'm-05', type: 'cardPurchase', title: 'Portátil', amount: 104, status: 'realized',
    date: '2026-12-12', category: 'Equipamento', card: 'Visa Infinite', invoice: 'Janeiro 2027',
    installment: { sequence: 4, count: 12, total: 1248, paid: 312, remaining: 936 },
    history: [event('h-05', 'Compra registada', 'Compra original associada ao cartão.', '12 dez 2026', 'success')],
  },
  {
    id: 'm-06', type: 'invoicePayment', title: 'Pagamento de fatura', amount: 600, status: 'realized',
    date: '2026-12-10', category: 'Liquidação', account: 'Conta principal',
    card: 'Visa Infinite', invoice: 'Dezembro 2026',
    history: [event('h-06', 'Pagamento registado', 'Liquidação aplicada à fatura de dezembro.', '10 dez 2026', 'success')],
  },
  {
    id: 'm-07', type: 'transfer', title: 'Transferência entre contas', amount: 350, status: 'realized',
    date: '2026-12-09', category: 'Transferência',
    sourceAccount: 'Conta principal', destinationAccount: 'Poupança',
    history: [event('h-07', 'Transferência realizada', 'Saída e entrada associadas foram registadas.', '09 dez 2026', 'success')],
  },
  {
    id: 'm-08', type: 'expense', title: 'Internet', amount: 39.99, status: 'pending',
    date: '2026-12-19', category: 'Comunicações', recurring: { frequency: 'Mensal', scope: 'Série mensal' },
    history: [event('h-08', 'Ocorrência criada', 'Próxima ocorrência da programação.', '19 nov 2026')],
  },
  {
    id: 'm-09', type: 'refund', title: 'Devolução de compra', amount: 72.5, status: 'realized',
    date: '2026-12-08', category: 'Crédito de compra', card: 'Visa Infinite', invoice: 'Dezembro 2026',
    originDescription: 'Acessórios de informática',
    history: [event('h-09', 'Devolução registada', 'Crédito aplicado à fatura de destino.', '08 dez 2026', 'success')],
  },
  {
    id: 'm-10', type: 'income', title: 'Projeto freelance', amount: 450, status: 'pending',
    date: '2026-12-22', category: 'Serviços',
    history: [event('h-10', 'Rendimento criado', 'Recebimento ainda não confirmado.', '05 dez 2026', 'warning')],
  },
  {
    id: 'm-11', type: 'openingBalance', title: 'Saldo inicial', amount: 520, status: 'realized',
    date: '2026-12-01', category: 'Abertura de conta', account: 'Conta principal',
    history: [event('h-11', 'Posição inicial reconhecida', 'Não representa receita nem despesa.', '01 dez 2026')],
  },
  {
    id: 'm-12', type: 'expense', title: 'Condomínio', amount: 280, status: 'partial',
    date: '2026-12-05', category: 'Habitação', account: 'Conta principal',
    history: [
      event('h-12a', 'Gasto registado', 'Valor original de 280,00 €.', '01 dez 2026'),
      event('h-12b', 'Pagamento parcial', 'Exemplo de liquidação parcial de 100,00 €.', '05 dez 2026', 'success'),
    ],
  },
]

export type DemoAction =
  | 'edit'
  | 'settle'
  | 'reverse'
  | 'cancelTransfer'
  | 'viewInvoice'
  | 'payInstallment'
  | 'adjustPlan'
  | 'editOccurrence'
  | 'editFollowing'
  | 'cancelOccurrence'
  | 'cancelFollowing'
  | 'refundPurchase'
  | 'cancelPurchase'
  | 'cancelRefund'
  | 'reverseInvoicePayment'
  | 'reverseMovement'
  | 'deleteMovement'
  | 'identifyOpeningBalance'
  | 'cancelOpeningReconstruction'
  | 'view'

export function typeLabel(type: DemoMovementType): string {
  const labels: Record<DemoMovementType, string> = {
    expense: 'Gasto',
    income: 'Rendimento',
    transfer: 'Transferência',
    cardPurchase: 'Compra no cartão',
    accountInstallment: 'Prestação por conta',
    invoicePayment: 'Liquidação de fatura',
    paymentReversal: 'Reversão de pagamento',
    operationReversal: 'Movimento compensatório',
    refund: 'Devolução de compra',
    openingBalance: 'Saldo inicial',
    cardOpeningBalance: 'Saldo inicial do cartão',
    openingBalanceReconstruction: 'Identificação de saldo inicial',
  }
  return labels[type]
}

export function statusLabel(status: DemoMovementStatus): string {
  const labels: Record<DemoMovementStatus, string> = {
    pending: 'Pendente',
    realized: 'Realizado',
    partial: 'Parcial',
    cancelled: 'Cancelado',
    reversed: 'Estornado',
  }
  return labels[status]
}

export type DemoActionContext = 'movements' | 'invoice'

export function getDemoActions(movement: DemoMovement, context: DemoActionContext = 'movements'): DemoAction[] {
  if (context === 'invoice') {
    if (movement.status === 'cancelled' || movement.status === 'reversed') return ['view']
    if (movement.type === 'cardPurchase') {
      if (movement.status !== 'realized' || movement.hasPurchaseReversal) return ['view']
      const actions: DemoAction[] = ['view']
      const total = movement.installment?.total ?? movement.amount
      if (total - (movement.refundedAmount ?? 0) > 0) actions.push('refundPurchase')
      if (movement.purchaseCancellationEligible && !(movement.refundedAmount ?? 0)) actions.push('cancelPurchase')
      return actions
    }
    if (movement.type === 'refund') return movement.status === 'realized' && movement.reversible ? ['view', 'cancelRefund'] : ['view']
    if (movement.type === 'invoicePayment') return movement.status === 'realized' && movement.reversible ? ['view', 'reverseInvoicePayment'] : ['view']
    if (movement.type === 'paymentReversal' || movement.type === 'operationReversal') return ['view']
    if (movement.type === 'cardOpeningBalance' && movement.openingBalanceKind === 'residual') return ['view', 'identifyOpeningBalance']
    if (movement.type === 'openingBalanceReconstruction') return movement.status === 'realized' && movement.reversible ? ['view', 'cancelOpeningReconstruction'] : ['view']
    return ['view']
  }

  if (movement.type === 'openingBalance' || movement.status === 'cancelled' || movement.status === 'reversed') return ['view']

  if (movement.type === 'cardPurchase') return ['viewInvoice']
  if (movement.type === 'refund' || movement.type === 'invoicePayment' || movement.type === 'paymentReversal' || movement.type === 'operationReversal' || movement.type === 'cardOpeningBalance' || movement.type === 'openingBalanceReconstruction') return ['view']

  if (movement.type === 'transfer') {
    return movement.status === 'realized' ? ['view', 'cancelTransfer'] : ['view']
  }

  if (movement.type === 'accountInstallment') {
    return movement.status === 'pending'
      ? ['view', 'payInstallment', 'adjustPlan']
      : ['view', 'reverse', 'adjustPlan']
  }

  if (movement.recurring) {
    return movement.status === 'pending'
      ? ['view', 'settle', 'editOccurrence', 'editFollowing', 'cancelOccurrence', 'cancelFollowing']
      : ['view']
  }

  if (movement.status === 'pending') return ['view', 'edit', 'settle', 'deleteMovement']
  if (movement.status === 'partial') return ['view']
  if (movement.status === 'realized') return ['view', 'edit', 'reverseMovement']
  return ['view']
}

export function primaryAction(movement: DemoMovement): DemoAction | null {
  if (movement.status === 'pending' && movement.type === 'income') return 'settle'
  if (movement.status === 'pending' && movement.type === 'expense') return 'settle'
  if (movement.status === 'pending' && movement.type === 'accountInstallment') return 'payInstallment'
  return null
}

export function actionLabel(action: DemoAction): string {
  const labels: Record<DemoAction, string> = {
    edit: 'Editar movimento',
    settle: 'Registar pagamento/recebimento',
    reverse: 'Estornar movimento',
    cancelTransfer: 'Cancelar transferência',
    viewInvoice: 'Ver fatura',
    payInstallment: 'Pagar prestação',
    adjustPlan: 'Alterar prestações futuras',
    editOccurrence: 'Editar esta ocorrência',
    editFollowing: 'Editar esta e as seguintes',
    cancelOccurrence: 'Cancelar esta ocorrência',
    cancelFollowing: 'Cancelar esta e as seguintes',
    refundPurchase: 'Devolver compra',
    cancelPurchase: 'Anular compra',
    cancelRefund: 'Anular devolução',
    reverseInvoicePayment: 'Reverter pagamento',
    reverseMovement: 'Reverter pagamento/recebimento',
    deleteMovement: 'Excluir movimento',
    identifyOpeningBalance: 'Identificar valor',
    cancelOpeningReconstruction: 'Eliminar identificação',
    view: 'Ver detalhes',
  }
  return labels[action]
}


export const initialDemoInvoiceItems: DemoMovement[] = [
  {
    id: 'invoice-purchase-01',
    type: 'cardPurchase',
    title: 'Portátil',
    amount: 104,
    status: 'realized',
    date: '2026-12-12',
    category: 'Equipamento',
    card: 'Visa Infinite',
    invoice: 'Dezembro 2026',
    installment: { sequence: 4, count: 12, total: 1248, paid: 312, remaining: 936 },
    refundedAmount: 0,
    hasPurchaseReversal: false,
    purchaseCancellationEligible: true,
    history: [event('invoice-h-01', 'Compra incluída na fatura', 'Prestação 4 de 12.', '12 dez 2026', 'success')],
  },
  {
    id: 'invoice-refund-01',
    type: 'refund',
    title: 'Devolução · Acessórios',
    amount: 72.5,
    status: 'realized',
    date: '2026-12-08',
    category: 'Crédito de compra',
    card: 'Visa Infinite',
    invoice: 'Dezembro 2026',
    sourceMovementId: 'invoice-purchase-01',
    refundDestination: 'account',
    reversible: true,
    account: 'Conta principal',
    history: [event('invoice-h-02', 'Devolução recebida', 'Valor recebido numa conta.', '08 dez 2026', 'success')],
  },
  {
    id: 'invoice-payment-01',
    type: 'invoicePayment',
    title: 'Pagamento de fatura',
    amount: 600,
    status: 'realized',
    date: '2026-12-10',
    category: 'Liquidação',
    account: 'Conta principal',
    card: 'Visa Infinite',
    invoice: 'Dezembro 2026',
    reversible: true,
    history: [event('invoice-h-03', 'Pagamento registado', 'Liquidação parcial da fatura.', '10 dez 2026', 'success')],
  },
  {
    id: 'invoice-opening-residual',
    type: 'cardOpeningBalance',
    title: 'Saldo inicial por identificar',
    amount: 50,
    status: 'realized',
    date: '2026-12-01',
    category: 'Saldo inicial',
    card: 'Visa Infinite',
    invoice: 'Dezembro 2026',
    openingBalanceKind: 'residual',
    history: [event('invoice-h-04', 'Saldo inicial importado', 'Valor ainda não identificado.', '01 dez 2026')],
  },
  {
    id: 'invoice-opening-reconstruction-01',
    type: 'openingBalanceReconstruction',
    title: 'Telemóvel · compra identificada',
    amount: 75,
    status: 'realized',
    date: '2026-12-01',
    category: 'Saldo inicial',
    card: 'Visa Infinite',
    invoice: 'Dezembro 2026',
    openingBalanceKind: 'reconstruction',
    reversible: true,
    installment: { sequence: 3, count: 10, total: 750, paid: 150, remaining: 600 },
    history: [event('invoice-h-05', 'Compra identificada', 'Identificação associada ao saldo inicial.', '01 dez 2026')],
  },
]
