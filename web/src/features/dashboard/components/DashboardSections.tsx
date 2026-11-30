import { Button, Card, Text, Row, Stack } from '../../../design-system/primitives'
import type { Account, Card as FinancialCard, CardInvoice, Operation } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { formatCurrency } from '../../currency/formatCurrency'
import type { CurrencySymbol } from '../../currency/types'

type DashboardCategory = { name: string; amount: string; percentage: number }

type DashboardSectionsProps = {
  periodLabel: string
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

function movementGroupDate(operation: Operation) {
  const value = operation.transaction_at ?? operation.effective_at ?? operation.planned_at ?? null
  if (!value) return { key: 'undated', label: 'Sem data' }
  const date = value.slice(0, 10)
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) return { key: 'undated', label: 'Sem data' }
  return {
    key: date,
    label: new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })
      .format(new Date(year, month - 1, day))
      .replace(/ de /g, ' '),
  }
}

export function DashboardSections({
  periodLabel,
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
        {movements.length === 0 ? (
          <Text className="dashboard-shared-state" color="var(--orbe-muted)">Sem movimentos disponíveis.</Text>
        ) : (
          <Stack className="dashboard-recent-list movement-list">
            {Array.from(
              movements.reduce((groups, operation) => {
                const group = movementGroupDate(operation)
                const items = groups.get(group.key) ?? { label: group.label, operations: [] as Operation[] }
                items.operations.push(operation)
                groups.set(group.key, items)
                return groups
              }, new Map<string, { label: string; operations: Operation[] }>()),
            ).map(([key, group]) => (
              <Stack key={key} className="dashboard-movement-day-group" gap={0}>
                <div className="movement-date-row dashboard-movement-day-heading">
                  <time className="movement-date" dateTime={key === 'undated' ? undefined : key}>{group.label}</time>
                </div>
                {group.operations.map((operation) => (
                  <MovementRow key={operation.id} operation={operation} accounts={accounts} onConfirm={onConfirmOperation} showMoreActions={false} showDate={false} />
                ))}
              </Stack>
            ))}
          </Stack>
        )}
      </Card>
    </>
  )
}
