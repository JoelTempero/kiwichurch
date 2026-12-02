import type { EventRecurrence, MonthlyBy } from '@/types'

export interface RecurrenceLabel {
  value: EventRecurrence
  label: string
  description: string
}

export const RECURRENCE_OPTIONS: RecurrenceLabel[] = [
  { value: 'none', label: 'Does not repeat', description: 'A one-off event' },
  { value: 'weekly', label: 'Every week', description: 'Same day each week' },
  { value: 'fortnightly', label: 'Every 2 weeks', description: 'Same day every fortnight' },
  { value: 'monthly', label: 'Every month', description: 'Same date or weekday each month' },
]

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th']

export function recurrenceLabel(value?: EventRecurrence): string {
  const opt = RECURRENCE_OPTIONS.find((o) => o.value === value)
  return opt ? opt.label : 'Does not repeat'
}

// Short label for a series, e.g. "Every week", "Monthly on the 1st Sunday", "Monthly on day 7".
// `date` is any occurrence's date: for weekday rules the weekday and week are read from it.
export function describeRecurrence(value: EventRecurrence | undefined, monthlyBy: MonthlyBy | undefined, date: string): string {
  if (value !== 'monthly') return recurrenceLabel(value)
  const d = parseISODate(date)
  if (!d) return recurrenceLabel(value)
  if (monthlyBy === 'weekday') return `Monthly on the ${ORDINALS[weekOfMonth(d) - 1]} ${WEEKDAYS[d.getDay()]}`
  if (monthlyBy === 'lastWeekday') return `Monthly on the last ${WEEKDAYS[d.getDay()]}`
  return `Monthly on day ${d.getDate()}`
}

export interface MonthlyOption {
  value: MonthlyBy
  label: string
}

// The ways a monthly series can follow from its first date: the same date, the same nth weekday
// (1st-5th; a 5th weekday series only runs in months that have one), and "last weekday" when the
// date is in the final 7 days of its month.
export function monthlyOptions(startDate: string): MonthlyOption[] {
  const d = parseISODate(startDate)
  if (!d) return [{ value: 'date', label: 'On the same date each month' }]
  const day = d.getDate()
  const weekday = WEEKDAYS[d.getDay()]
  const opts: MonthlyOption[] = [{ value: 'date', label: `On day ${day} of each month` }]
  const week = weekOfMonth(d)
  opts.push({
    value: 'weekday',
    label: week === 5
      ? `On the 5th ${weekday}, in months that have one`
      : `On the ${ORDINALS[week - 1]} ${weekday} of each month`,
  })
  if (day + 7 > daysInMonth(d.getFullYear(), d.getMonth())) {
    opts.push({ value: 'lastWeekday', label: `On the last ${weekday} of each month` })
  }
  return opts
}

// Returns YYYY-MM-DD for each occurrence in the series, starting with `startDate`.
// `count` is total occurrences in the series (including the start).
//
// Date arithmetic uses setDate(+N) on a cloned Date rather than millisecond
// addition. Millisecond addition silently drifts an hour across a daylight-
// saving boundary (NZ shifts at 2am last Sun Sep / first Sun Apr) and the
// resulting Date's `getDate()` lands on the previous day. setDate avoids that
// because the calendar field is what we advance, not the wall-clock offset.
export function generateRecurrenceDates(
  startDate: string,
  recurrence: EventRecurrence,
  count: number,
  monthlyBy: MonthlyBy = 'date',
): string[] {
  if (recurrence === 'none' || count < 2) return [startDate]
  const start = parseISODate(startDate)
  if (!start) return [startDate]

  const result: string[] = []
  const week = weekOfMonth(start)
  if (recurrence === 'weekly' || recurrence === 'fortnightly') {
    for (let i = 0; i < count; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate())
      d.setDate(d.getDate() + i * (recurrence === 'weekly' ? 7 : 14))
      result.push(toISODate(d))
    }
    return result
  }
  // monthly: work out the year and month first, then the day within it. A 5th-weekday series
  // skips months without a 5th one, so walk months until we have `count` dates (capped at 20 years).
  for (let i = 0; result.length < count && i < 240; i++) {
    const y = start.getFullYear() + Math.floor((start.getMonth() + i) / 12)
    const m = (start.getMonth() + i) % 12
    const last = daysInMonth(y, m)
    let day: number
    if (monthlyBy === 'weekday') {
      day = nthWeekday(y, m, start.getDay(), week)
      if (day > last) continue // no 5th <weekday> this month
    } else if (monthlyBy === 'lastWeekday') {
      // last <weekday> of the month: step back from the month's final day
      const lastDow = new Date(y, m, last).getDay()
      day = last - ((lastDow - start.getDay() + 7) % 7)
    } else {
      // same date; a month without it (e.g. 31st in April) uses its last day
      day = Math.min(start.getDate(), last)
    }
    result.push(toISODate(new Date(y, m, day)))
  }
  return result
}

// Which occurrence of its weekday a date is within its month: 1 for days 1-7, 2 for 8-14, ...
function weekOfMonth(d: Date): number {
  return Math.ceil(d.getDate() / 7)
}

function nthWeekday(y: number, m: number, dow: number, n: number): number {
  const firstDow = new Date(y, m, 1).getDay()
  return 1 + ((dow - firstDow + 7) % 7) + (n - 1) * 7
}

function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate()
}

function parseISODate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function makeSeriesId(): string {
  return `series_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}
