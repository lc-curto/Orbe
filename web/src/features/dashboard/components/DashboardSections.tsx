import { Button, Card, Text, Row, Stack } from '../../../design-system/primitives'
import type { Card as FinancialCard, CardInvoice, Operation } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { formatCurrency } from '../../currency/formatCurrency'
import type { CurrencySymbol } from '../../currency/types'
import { dashboardRecentOperations, groupOperationsByDate, purchaseAllocationForMonthExact, purchaseInstallmentLabelForMonthExact } from '../../movements/utils'

type DashboardCategory = { name: string; amount: string; percentage: number }

type DashboardSectionsProps = {
  periodLabel: string
  periodMonth: string
  categories: DashboardCategory[]
  loading: boolean
  card?: FinancialCard
  invoice?: CardInvoice
  currencySymbol: CurrencySymbol
  movements: Operation[]
  onViewReport: () => void
  setActiveKey: (value: string) => void
}

const border = { borderWidth: 1, borderColor: 'var(--orbe-border)' as const }

function dashboardInvoiceLabel(invoice: CardInvoice): string {
  const state = invoice.cycle_state.toUpperCase()
  if (state.includes('CANCEL')) return 'Fatura cancelada'
  if (state.includes('PLANNED') || state.includes('FORECAST') || state.includes('PREV')) return 'Fatura prevista'
  if (state.includes('CLOSED') || state.includes('PAID') || state.includes('FECH') || state.includes('PAGA')) {
    return Number(invoice.summary.open_amount) > 0 ? 'Fatura fechada · por pagar' : 'Fatura paga'
  }
  return 'Fatura em aberto'
}

 export function DashboardSections({
  periodLabel,
  periodMonth,
  categories,
  loading,
  card,
  invoice,
  currencySymbol,
  movements,
  onViewReport,
  setActiveKey,
}: DashboardSectionsProps) {
  const rawCardName = invoice?.card?.name ?? card?.name
  const cardName = rawCardName === 'QA — Cartão Crédito' ? 'Cartão de crédito' : rawCardName
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const recentMovements = dashboardRecentOperations(movements, periodMonth, todayKey)
  // Recent dashboard activity is grouped by the real transaction date; invoice-cycle dates belong to Movimentos/Faturas.
  const recentMovementGroups = groupOperationsByDate(recentMovements)

  return (
    <>
      <Card className="dashboard-shared-card dashboard-categories-card" {...border} backgroundColor="var(--orbe-surface)">
        <Row className="dashboard-card-header" style={{ alignItems: 'center', justifyContent: 'space-between' }} gap={12}>
          <Stack gap={3} minWidth={0}>
            <Text className="dashboard-shared-card-title" fontWeight="700">Gastos por categoria</Text>
            <Text className="dashboard-shared-card-subtitle" color="var(--orbe-muted)">Distribuição dos gastos em {periodLabel}</Text>
          </Stack>
          <Button className="dashboard-card-view-all" onPress={onViewReport} borderWidth={0} backgroundColor="transparent" padding={0} marginLeft="auto" flexShrink={0} color="var(--orbe-teal)" fontWeight="700">Ver relatório</Button>
        </Row>
        {loading ? (
          <Text className="dashboard-shared-state" color="var(--orbe-muted)">A carregar despesas por categoria…</Text>
        ) : categories.length === 0 ? (
          <Text className="dashboard-shared-state" color="var(--orbe-muted)">Sem despesas realizadas neste mês.</Text>
        ) : (
          <div className="dashboard-category-grid">
            {categories.map((category) => (
              <div className="dashboard-category-item" key={category.name}>
                <Row className="dashboard-card-header" style={{ alignItems: 'baseline', justifyContent: 'space-between' }} gap={8}>
                  <Text className="dashboard-category-name" color="var(--orbe-text)">{category.name}</Text>
                  <Text className="dashboard-category-amount" color="var(--orbe-text)" fontWeight="700">{category.amount}</Text>
                </Row>
                <div className="dashboard-category-track" aria-label={category.name}>
                  <span style={{ width: String(category.percentage) + '%' }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="dashboard-shared-card dashboard-cards-card" {...border} backgroundColor="var(--orbe-surface)">
        <Row className="dashboard-card-header" style={{ alignItems: 'center', justifyContent: 'space-between' }} gap={12}>
          <Text className="dashboard-shared-card-title" fontWeight="700">Cartões</Text>
          <Button className="dashboard-card-view-all" onPress={() => setActiveKey('Cartões')} borderWidth={0} backgroundColor="transparent" padding={0} marginLeft="auto" flexShrink={0} color="var(--orbe-teal)" fontWeight="700">Ver todos</Button>
        </Row>
        {invoice ? (
          <Row className="dashboard-card-preview" style={{ alignItems: 'center', justifyContent: 'space-between' }} gap={16}>
            <Stack gap={6} minWidth={0} flex={1}>
              <Text className="dashboard-card-preview-name" color="var(--orbe-text)" fontWeight="700">{cardName ?? 'Cartão de crédito'}</Text>
              <Text className="dashboard-card-preview-meta" color="var(--orbe-muted)">{dashboardInvoiceLabel(invoice)}</Text>
            </Stack>
            <Stack gap={3} alignItems="flex-end" flexShrink={0}>
              <Text className="dashboard-card-preview-amount" fontWeight="800">{formatCurrency(invoice.summary.open_amount, currencySymbol)}</Text>
              <Text className="dashboard-card-preview-meta" color="var(--orbe-muted)">Saldo da fatura</Text>
            </Stack>
          </Row>
        ) : card ? (
          <Text className="dashboard-shared-state" color="var(--orbe-muted)">{card.name} · sem faturas disponíveis.</Text>
        ) : (
          <Text className="dashboard-shared-state" color="var(--orbe-muted)">Sem cartões disponíveis.</Text>
        )}
      </Card>

      <Card className="dashboard-shared-card dashboard-recent-card" {...border} backgroundColor="var(--orbe-surface)">
        <Row className="dashboard-card-header" style={{ alignItems: 'center', justifyContent: 'space-between' }} gap={12}>
          <Text className="dashboard-shared-card-title" fontWeight="700">Últimos movimentos</Text>
          <Button className="dashboard-card-view-all" onPress={() => setActiveKey('Movimentos')} borderWidth={0} backgroundColor="transparent" padding={0} marginLeft="auto" flexShrink={0} color="var(--orbe-teal)" fontWeight="700">Ver todos</Button>
        </Row>
        {recentMovements.length === 0 ? (
          <Text className="dashboard-shared-state" color="var(--orbe-muted)">Sem movimentos disponíveis.</Text>
        ) : (
          <Stack className="dashboard-recent-list movement-list">
            {recentMovementGroups.map((group) => (
              <Stack key={group.key} className="movement-day-group dashboard-movement-day-group" gap={0}>
                <div className="movement-day-heading dashboard-movement-day-heading">
                  <time className="movement-day-title" dateTime={group.key === 'undated' ? undefined : group.key}>{group.label}</time>
                  <span className="movement-day-count">{group.operations.length} {group.operations.length === 1 ? 'movimento' : 'movimentos'}</span>
                </div>
                <div className="movement-day-items">
                  {group.operations.map((operation) => (
                    <MovementRow key={operation.id} operation={operation} amountOverride={operation.operation_type === 'PURCHASE' ? purchaseAllocationForMonthExact(operation, periodMonth) : undefined} installmentLabel={operation.operation_type === 'PURCHASE' ? purchaseInstallmentLabelForMonthExact(operation, periodMonth) : undefined} showMoreActions={false} showDate={false} />
                  ))}
                </div>
              </Stack>
            ))}
          </Stack>
        )}
      </Card>
    </>
  )
}
