import { Button, Card, Text, Row, Stack } from '../../../design-system/primitives'
import type { Account, Card as FinancialCard, CardInvoice, Operation } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { formatCurrency } from '../../currency/formatCurrency'
import type { CurrencySymbol } from '../../currency/types'
import { groupOperationsByDate, movementDate, purchaseAllocationForMonthExact, purchaseInstallmentDateForMonth, purchaseInstallmentLabelForMonthExact } from '../../movements/utils'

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
  accounts: Account[]
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onViewReport: () => void
  setActiveKey: (value: string) => void
}

const border = { borderWidth: 1, borderColor: 'var(--orbe-border)' as const }

 export function DashboardSections({
  periodLabel,
  periodMonth,
  categories,
  loading,
  card,
  invoice,
  currencySymbol,
  movements,
  accounts,
  onConfirmOperation,
  onViewReport,
  setActiveKey,
}: DashboardSectionsProps) {
  const cardName = invoice?.card?.name ?? card?.name
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const movementDateForDashboard = (operation: Operation) => operation.operation_type === 'PURCHASE'
    ? purchaseInstallmentDateForMonth(operation, periodMonth) ?? movementDate(operation)
    : movementDate(operation)
  const recentMovements = movements
    .filter((operation) => operation.operation_type !== 'PURCHASE' || purchaseAllocationForMonthExact(operation, periodMonth) !== null)
    .filter((operation) => {
      const date = movementDateForDashboard(operation)
      return !date || date.slice(0, 10) <= todayKey
    })
    .sort((left, right) => {
      const leftDate = movementDateForDashboard(left)?.slice(0, 10) ?? ''
      const rightDate = movementDateForDashboard(right)?.slice(0, 10) ?? ''
      return rightDate.localeCompare(leftDate) || right.id - left.id
    })
    .slice(0, 4)
  const recentMovementGroups = groupOperationsByDate(recentMovements, periodMonth)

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
          <Row className="dashboard-card-preview" style={{ alignItems: 'center', justifyContent: 'space-between' }} gap={12}>
            <Stack gap={4} minWidth={0}>
              <Text className="dashboard-card-preview-name" color="var(--orbe-muted)">{cardName ?? 'Fatura do cartão'}</Text>
              <Text className="dashboard-card-preview-amount" fontWeight="800">{formatCurrency(invoice.summary.open_amount, currencySymbol)}</Text>
              <Text className="dashboard-card-preview-meta" color="var(--orbe-muted)">Em aberto · {invoice.cycle_state}</Text>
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
                    <MovementRow key={operation.id} operation={operation} amountOverride={operation.operation_type === 'PURCHASE' ? purchaseAllocationForMonthExact(operation, periodMonth) : undefined} installmentLabel={operation.operation_type === 'PURCHASE' ? purchaseInstallmentLabelForMonthExact(operation, periodMonth) : undefined} accounts={accounts} onConfirm={onConfirmOperation} showMoreActions={false} showDate={false} />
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
