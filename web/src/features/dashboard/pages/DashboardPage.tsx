import { PageHeader } from '../../../shared/components/PageHeader'
import { Card, Text, Row, Stack } from '../../../design-system/primitives'
import type { CurrencySymbol } from '../../currency/types'
import type { Card as FinancialCard, CardInvoice, Operation } from '../../../api/types'
import { DashboardSections } from '../components/DashboardSections'


type DashboardPageProps = {
  period: { label: string; date: string }
  userName: string
  availableBalance: string | null
  displayPeriod: { label: string; income: string; expenses: string }
  month: string
  currencySymbol: CurrencySymbol
  movements: Operation[]
  onViewReport: () => void
  cards: FinancialCard[]
  invoices: CardInvoice[]
  setActiveKey: (value: string) => void
  categories: Array<{ name: string; amount: string; percentage: number }>
  loading: boolean
  authError: string | null
  logoutError: string | null
  onHelpClick: () => void
}

const border = { borderWidth: 1, borderColor: '#e4e7ec' as const }

function SummaryCard({ label, amount, detail, tone }: { label: string; amount: string; detail: string; tone?: string }) {
  return (
    <Card {...border} borderRadius={16} padding={20} flex={1} minWidth={0} backgroundColor="#ffffff">
      <Stack gap={8}>
        <Text color="#667085" fontSize={16}>{label}</Text>
        <Text color={tone ?? '#101828'} fontSize={28} fontWeight="800">{amount}</Text>
        <Text color="#667085" fontSize={14}>{detail}</Text>
      </Stack>
    </Card>
  )
}



export function DashboardPage({ period, userName, availableBalance, displayPeriod, month, currencySymbol, movements, onViewReport, categories, loading, cards, invoices, setActiveKey, authError, logoutError, onHelpClick }: DashboardPageProps) {
  return <>
<PageHeader title={`Bom dia, ${userName.split(' ')[0]}`} className="desktop-dashboard-header" onHelpClick={onHelpClick} helpLabel="Ajuda sobre o Dashboard" />

            {authError || logoutError ? <Text className="auth-inline-error" color="#c2415d" fontSize={13} role="alert">{logoutError ?? authError}</Text> : null}

            <Row className="dashboard-kpi-row" flexWrap="nowrap" gap={16}>
              <Card className="orbe-financial-highlight-card" borderWidth={1} borderColor="var(--orbe-financial-highlight-border)" flex={1} minWidth={0}>
                <Stack gap={8}>
                  <Text color="#dbeafe" fontSize={16}>Saldo disponível</Text>
                  <Text color="#ffffff" fontSize={30} fontWeight="800">{availableBalance ?? 'Indisponível'}</Text>
                  {availableBalance === null ? <Text color="#dbeafe" fontSize={13}>Não foi possível calcular o saldo das contas ativas.</Text> : <Text color="#dbeafe" fontSize={13}>Saldo atual das contas ativas.</Text>}
                </Stack>
              </Card>
              <SummaryCard label="Ganhos" amount={displayPeriod.income} detail={`Realizadas em ${period.label}`} tone="#16805b" />
              <SummaryCard label="Gastos" amount={displayPeriod.expenses} detail={`Realizadas em ${period.label}`} tone="#c2415d" />
            </Row>

            <DashboardSections periodLabel={period.label} periodMonth={month} categories={categories} loading={loading} cards={cards} invoices={invoices} currencySymbol={currencySymbol} movements={movements} onViewReport={onViewReport} setActiveKey={setActiveKey} />

  </>
}
