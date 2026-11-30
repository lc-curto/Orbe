import { PageHeader } from '../../../shared/components/PageHeader'
import { Card as UiCard, Separator, Text, Row, Stack } from '../../../design-system/primitives'
import { MonthSelector } from '../../../shared/components/MonthSelector'
import { DashboardSections } from './DashboardSections'
import type { Account, Card as FinancialCard, CardInvoice, Operation } from '../../../api/types'
import type { CurrencySymbol } from '../../currency/types'


export function MobileDashboard({ period, availableBalance, month, onMonthChange, card, invoice, setActiveKey, userName, currencySymbol, movements, accounts, onConfirmOperation, onViewReport, categories, loading, authError, logoutError }: {
  period: { label: string; shortLabel: string; date: string; income: string; expenses: string }
  availableBalance: string | null
  month: string
  onMonthChange: (month: string) => void
  card?: FinancialCard
  invoice?: CardInvoice
  setActiveKey: (value: string) => void
  categories: Array<{ name: string; amount: string; percentage: number }>
  loading: boolean
  authError: string | null
  logoutError: string | null
  userName: string
  currencySymbol: CurrencySymbol
  movements: Operation[]
  accounts: Account[]
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onViewReport: () => void
}) {

  return (
    <Stack className="mobile-dashboard" minHeight="100vh">
      <Stack className="mobile-dashboard-content" gap="var(--orbe-page-section-gap)">
        <PageHeader
          title={`Bom dia, ${userName.split(' ')[0]}`}
          className="mobile-dashboard-header"
          period={<MonthSelector month={month} onMonthChange={onMonthChange} className="dashboard-month-selector" />}
        />
        {authError || logoutError ? <Text className="auth-inline-error" color="#c2415d" fontSize={13} role="alert">{logoutError ?? authError}</Text> : null}
        <UiCard
          className="mobile-balance-card orbe-financial-highlight-card"
          borderWidth={1}
          borderColor="var(--orbe-financial-highlight-border)"
        >
          <Stack gap={12}>
            <Text color="#dbeafe" fontSize={11} fontWeight="800" letterSpacing={1}>SALDO DISPONÍVEL</Text>
            <Text color="#ffffff" fontSize={28} fontWeight="800">{availableBalance ?? 'Indisponível'}</Text>
            <Text color="#dbeafe" fontSize={12}>{availableBalance === null ? 'Não foi possível calcular o saldo das contas ativas.' : 'Saldo atual das contas ativas.'}</Text>
            <Separator borderColor="rgba(255,255,255,0.24)" />
            <Row className="dashboard-card-header" width="100%" style={{ justifyContent: 'space-between' }}>{[['Ganhos', period.income], ['Gastos', period.expenses]].map(([label, value]) => <Stack key={label} gap={3} flex={1}><Text color="#dbeafe" fontSize={11}>{label}</Text><Text color="#ffffff" fontSize={13} fontWeight="800">{value}</Text></Stack>)}</Row>
          </Stack>
        </UiCard>
        <DashboardSections periodLabel={period.label} periodMonth={month} categories={categories} loading={loading} card={card} invoice={invoice} currencySymbol={currencySymbol} movements={movements} accounts={accounts} onConfirmOperation={onConfirmOperation} onViewReport={onViewReport} setActiveKey={setActiveKey} />
      </Stack>
    </Stack>
  )
}
