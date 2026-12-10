import assert from 'node:assert/strict'
import test from 'node:test'
import { formatFullDate } from '../src/features/financial-route/projection.ts'

test('formata datas de vencimento ISO sem duplicar o segmento de hora', () => {
  assert.equal(formatFullDate('2027-02-05'), 'sexta-feira, 5 de fevereiro de 2027')
  assert.equal(formatFullDate('2027-02-05T00:00:00.000000Z'), 'sexta-feira, 5 de fevereiro de 2027')
})

test('não quebra os detalhes da Rota Financeira com uma data inválida', () => {
  assert.equal(formatFullDate('not-a-date'), 'Data indisponível')
  assert.equal(formatFullDate('2027-02-30'), 'Data indisponível')
  assert.equal(formatFullDate(null), 'Data indisponível')
})
