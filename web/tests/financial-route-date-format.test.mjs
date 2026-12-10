import assert from 'node:assert/strict'
import test from 'node:test'
import { formatFullDate, formatInvoicePeriod } from '../src/features/financial-route/projection.ts'

test('formata datas de vencimento ISO sem duplicar o segmento de hora', () => {
  assert.equal(formatFullDate('2027-02-05'), 'sexta-feira, 5 de fevereiro de 2027')
  assert.equal(formatFullDate('2027-02-05T00:00:00.000000Z'), 'sexta-feira, 5 de fevereiro de 2027')
})

test('não quebra os detalhes da Rota Financeira com uma data inválida', () => {
  assert.equal(formatFullDate('not-a-date'), 'Data indisponível')
  assert.equal(formatFullDate('2027-02-30'), 'Data indisponível')
  assert.equal(formatFullDate(null), 'Data indisponível')
})

test('identifica a fatura pelo mês e ano do fim do ciclo, sem texto redundante', () => {
  assert.equal(formatInvoicePeriod('2027-02-25'), 'Fev/2027')
  assert.equal(formatInvoicePeriod('2026-01-25T00:00:00Z'), 'Jan/2026')
  assert.equal(formatInvoicePeriod('invalid'), 'Período indisponível')
})
