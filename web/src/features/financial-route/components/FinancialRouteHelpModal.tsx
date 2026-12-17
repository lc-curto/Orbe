import { Dialog, DialogTitle, DialogContent, IconButton } from '@mui/material'

const coverageStates = [
  { color: 'risk', title: 'Risco', description: 'Saldo negativo ou obrigações sem cobertura.' },
  { color: 'attention', title: 'Atenção', description: 'Saldo positivo, mas ainda insuficiente para cobrir os gastos fixos pendentes.' },
  { color: 'protected', title: 'Protegido', description: 'Gastos fixos cobertos; gastos variáveis estimados ainda não totalmente cobertos.' },
  { color: 'comfortable', title: 'Confortável', description: 'Gastos fixos e variáveis estimados cobertos.' },
] as const

export function FinancialRouteHelpModal({ onClose }: { onClose: () => void }) {
  return <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="route-help-dialog-title" aria-modal="true"
    onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <DialogTitle id="route-help-dialog-title" className="route-help-dialog-header">Rota Financeira</DialogTitle>
    <DialogContent className="route-help-content">
      <div className="route-help-content-heading">
        <h3>Como funciona a Rota</h3>
        <IconButton className="route-help-close-x" aria-label="Fechar ajuda" onClick={onClose}>×</IconButton>
      </div>
      <p className="route-help-intro">A Rota Financeira apresenta a evolução diária do saldo, considerando os movimentos e a cobertura dos gastos fixos e variáveis previstos para o mês.</p>
      <div className="route-help-divider" />
      <h3 className="route-help-legend-title">Como interpretar as cores do saldo (coluna Saldo)</h3>
      <ul className="route-help-coverage-list">
        {coverageStates.map((state) => <li key={state.color} className="route-help-coverage-item">
          <span className={`route-help-coverage-dot route-help-coverage-dot--${state.color}`} aria-hidden="true" />
          <div><h4>{state.title}</h4><p>{state.description}</p></div>
        </li>)}
      </ul>
      <div className="route-help-divider route-help-divider--footer" />
      <p className="route-help-footnote">As cores indicam a cobertura financeira e aplicam-se somente ao número na coluna Saldo. Não alteram o fundo da célula nem a zebra da tabela.</p>
    </DialogContent>
  </Dialog>
}
