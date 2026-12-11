export function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function projectionMonthEnd(firstMonth: string, monthCount = 24): string {
  if (!Number.isInteger(monthCount) || monthCount < 1) throw new RangeError('monthCount must be a positive integer')
  const [year, month] = firstMonth.split('-').map(Number)
  const date = new Date(year, month - 1 + monthCount - 1, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

const MONEY_SCALE = 10_000n

export function parseMoneyUnits(value: string | number): bigint | null {
  const text = String(value).trim()
  const match = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(text)
  if (!match) return null
  const fraction = (match[3] ?? '').padEnd(4, '0')
  const units = BigInt(match[2]) * MONEY_SCALE + BigInt(fraction)
  return match[1] === '-' ? -units : units
}

export function formatMoneyUnits(value: bigint): string {
  const absolute = value < 0n ? -value : value
  const cents = (absolute + 50n) / 100n
  const whole = cents / 100n
  const fraction = String(cents % 100n).padStart(2, '0')
  const grouped = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 0 }).format(whole)
  return (value < 0n && cents > 0n ? '−' : '') + grouped + ',' + fraction
}

export function isDisplayedNegative(value: bigint): boolean {
  if (value >= 0n) return false
  return ((-value + 50n) / 100n) > 0n
}

export function formatFullDate(value: string | null | undefined): string {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim()) : null
  if (!match) return 'Data indisponível'
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day, 12)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return 'Data indisponível'
  return new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}

export function formatInvoicePeriod(value: string | null | undefined): string {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})/.exec(value.trim()) : null
  if (!match) return 'Período indisponível'
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) return 'Período indisponível'
  const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
  return `${names[month - 1]}/${year}`
}
