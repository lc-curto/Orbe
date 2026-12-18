export type DemoMovementType =
  | 'expense'
  | 'income'
  | 'transfer'
  | 'cardPurchase'
  | 'accountInstallment'
  | 'invoicePayment'
  | 'refund'
  | 'openingBalance'

export type DemoMovementStatus = 'pending' | 'realized' | 'partial' | 'cancelled'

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
    planId?: string
    dueDay?: number
    schedule?: Array<{
      sequence: number
      amount: number
      dueDate: string
      state: 'pending' | 'realized' | 'cancelled'
    }>
  }
  recurring?: {
    frequency: 'Semanal' | 'Mensal' | 'Anual'
    scope: 'Série mensal' | 'Série semanal' | 'Série anual'
    seriesId?: string
  }
  originDescription?: string
  notes?: string
  history: DemoHistoryEvent[]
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
    date: '2026-12-20', category: 'Habitação', recurring: { frequency: 'Mensal', scope: 'Série mensal', seriesId: 'series-rent' },
    history: [event('h-03', 'Ocorrência criada', 'Esta ocorrência pertence a uma série mensal.', '01 dez 2026')],
  },
  {
    id: 'm-04', type: 'accountInstallment', title: 'Computador · prestação 5/12', amount: 129.9,
    status: 'pending', date: '2026-12-20', dueDate: '2026-12-20', category: 'Equipamento', account: 'A selecionar',
    installment: {
      sequence: 5, count: 12, total: 1558.8, paid: 519.6, remaining: 1039.2,
      planId: 'plan-computador', dueDay: 20,
      schedule: [
        { sequence: 1, amount: 129.9, dueDate: '2026-08-20', state: 'realized' },
        { sequence: 2, amount: 129.9, dueDate: '2026-09-20', state: 'realized' },
        { sequence: 3, amount: 129.9, dueDate: '2026-10-20', state: 'realized' },
        { sequence: 4, amount: 129.9, dueDate: '2026-11-20', state: 'realized' },
        { sequence: 5, amount: 129.9, dueDate: '2026-12-20', state: 'pending' },
        { sequence: 6, amount: 129.9, dueDate: '2027-01-20', state: 'pending' },
        { sequence: 7, amount: 129.9, dueDate: '2027-02-20', state: 'pending' },
        { sequence: 8, amount: 129.9, dueDate: '2027-03-20', state: 'pending' },
        { sequence: 9, amount: 129.9, dueDate: '2027-04-20', state: 'pending' },
        { sequence: 10, amount: 129.9, dueDate: '2027-05-20', state: 'pending' },
        { sequence: 11, amount: 129.9, dueDate: '2027-06-20', state: 'pending' },
        { sequence: 12, amount: 129.9, dueDate: '2027-07-20', state: 'pending' },
      ],
    },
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
    date: '2026-12-19', category: 'Comunicações', recurring: { frequency: 'Mensal', scope: 'Série mensal', seriesId: 'series-internet' },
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
  {
    id: 'm-13', type: 'expense', title: 'Reparação de bicicleta', amount: 48, status: 'realized',
    date: '2026-12-14', category: 'Transporte', account: 'Conta principal',
    history: [event('h-13a', 'Gasto registado', 'Pagamento confirmado.', '12 dez 2026', 'success')],
  },
  {
    id: 'm-14', type: 'income', title: 'Anulação de despesa — Reparação de bicicleta', amount: 48, status: 'realized',
    date: '2026-12-16', category: 'Outros rendimentos', account: 'Conta principal',
    history: [event('h-14', 'Rendimento registado', 'Este rendimento anula o pagamento da despesa «Reparação de bicicleta».', '16 dez 2026', 'success')],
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
  | 'reverseMovement'
  | 'deleteMovement'
  | 'view'

export function typeLabel(type: DemoMovementType): string {
  const labels: Record<DemoMovementType, string> = {
    expense: 'Gasto',
    income: 'Rendimento',
    transfer: 'Transferência',
    cardPurchase: 'Compra no cartão',
    accountInstallment: 'Prestação por conta',
    invoicePayment: 'Liquidação de fatura',
    refund: 'Devolução de compra',
    openingBalance: 'Saldo inicial',
  }
  return labels[type]
}

export function statusLabel(status: DemoMovementStatus): string {
  const labels: Record<DemoMovementStatus, string> = {
    pending: 'Pendente',
    realized: 'Realizado',
    partial: 'Parcial',
    cancelled: 'Cancelado',
  }
  return labels[status]
}

export function movementStatusLabel(movement: DemoMovement): string {
  if (movement.status === 'cancelled') return 'Cancelado'
  if (movement.status === 'pending') {
    if (movement.type === 'income') return 'Por receber'
    if (movement.type === 'expense' || movement.type === 'accountInstallment') return 'Por pagar'
    return 'Pendente'
  }
  if (movement.status === 'partial') {
    if (movement.type === 'income') return 'Parcialmente recebido'
    if (movement.type === 'expense' || movement.type === 'accountInstallment') return 'Parcialmente pago'
    return 'Parcial'
  }
  switch (movement.type) {
    case 'income': return 'Recebido'
    case 'expense':
    case 'accountInstallment': return 'Pago'
    case 'transfer': return 'Realizada'
    case 'cardPurchase': return 'Compra realizada'
    case 'invoicePayment': return 'Fatura liquidada'
    case 'refund': return 'Crédito registado'
    case 'openingBalance': return 'Saldo inicial'
  }
  return 'Estado não identificado'
}

export function getDemoActions(movement: DemoMovement): DemoAction[] {
  if (movement.type === 'openingBalance' || movement.status === 'cancelled') return ['view']

  // Cart purchases remain visible in Movements, but their specialist actions belong to Cards/Invoices.
  if (movement.type === 'cardPurchase') return ['viewInvoice']
  if (movement.type === 'refund' || movement.type === 'invoicePayment') return ['view']

  if (movement.type === 'transfer') {
    return movement.status === 'realized' ? ['view', 'cancelTransfer'] : ['view']
  }

  if (movement.type === 'accountInstallment') {
    if (movement.status === 'pending') return ['view', 'payInstallment', 'adjustPlan']
    if (movement.status === 'realized') return ['view', 'reverse', 'adjustPlan']
    return ['view']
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

export function actionLabel(action: DemoAction, movement?: DemoMovement): string {
  if (action === 'settle') return movement?.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento'
  if (action === 'reverseMovement') return movement?.type === 'income' ? 'Anular recebimento' : 'Anular pagamento'
  const labels: Record<Exclude<DemoAction, 'settle' | 'reverseMovement'>, string> = {
    edit: 'Editar movimento',
    reverse: 'Reverter pagamento da prestação',
    cancelTransfer: 'Cancelar transferência',
    viewInvoice: 'Ver fatura',
    payInstallment: 'Pagar prestação',
    adjustPlan: 'Alterar prestações futuras',
    editOccurrence: 'Editar esta ocorrência',
    editFollowing: 'Editar esta e as seguintes',
    cancelOccurrence: 'Cancelar esta ocorrência',
    cancelFollowing: 'Cancelar esta e as seguintes',
    deleteMovement: 'Eliminar movimento pendente',
    view: 'Ver detalhes',
  }
  return labels[action]
}

