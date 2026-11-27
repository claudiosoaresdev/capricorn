const DAY_MS = 86_400_000

/** O mês dos limites de gasto: `[start, end)` no fuso da empresa. */
export interface MonthWindow {
  /** Dia 1 às 00h00 no fuso. */
  readonly start: Date
  /** Dia 1 do mês seguinte às 00h00 no fuso (quando o limite renova). */
  readonly end: Date
  /** `'2026-11'`. */
  readonly label: string
  /** Dias até `end`, arredondados para cima (o último dia conta 1). */
  readonly daysLeft: number
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

/** A data e a hora de parede de `at` no fuso. */
function wallClock(at: Date, timeZone: string) {
  const parts: Record<string, number> = {}
  for (const { type, value } of formatterFor(timeZone).formatToParts(at)) {
    parts[type] = Number(value)
  }
  return parts as Record<
    'year' | 'month' | 'day' | 'hour' | 'minute' | 'second',
    number
  >
}

/** Quanto o fuso está adiantado em relação ao UTC no instante `at` (ms). */
function offsetAt(at: number, timeZone: string): number {
  const p = wallClock(new Date(at), timeZone)
  return (
    Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) -
    Math.floor(at / 1000) * 1000
  )
}

/** O instante da meia-noite do dia 1 de `month` (1–12) no fuso. */
function startOfMonth(year: number, month: number, timeZone: string): Date {
  const wall = Date.UTC(year, month - 1, 1)
  // duas passadas: a segunda acerta quando o horário de verão muda entre o palpite e o resultado
  const guess = wall - offsetAt(wall, timeZone)
  return new Date(wall - offsetAt(guess, timeZone))
}

/** O mês de `now` no fuso da empresa (só `Intl`, sem biblioteca de datas). */
export function monthWindow(now: Date, timeZone: string): MonthWindow {
  const { year, month } = wallClock(now, timeZone)
  const start = startOfMonth(year, month, timeZone)
  const end =
    month === 12
      ? startOfMonth(year + 1, 1, timeZone)
      : startOfMonth(year, month + 1, timeZone)
  return {
    start,
    end,
    label: `${year}-${String(month).padStart(2, '0')}`,
    daysLeft: Math.ceil((end.getTime() - now.getTime()) / DAY_MS),
  }
}
