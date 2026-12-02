import { describe, it, expect } from 'vitest'
import { generateRecurrenceDates, monthlyOptions, describeRecurrence } from './recurrence'

describe('generateRecurrenceDates', () => {
  it('weekly and fortnightly step by 7 and 14 days, across the NZ DST change', () => {
    expect(generateRecurrenceDates('2026-09-22', 'weekly', 3)).toEqual(['2026-09-22', '2026-09-29', '2026-10-06'])
    expect(generateRecurrenceDates('2026-12-02', 'fortnightly', 3)).toEqual(['2026-12-02', '2026-12-16', '2026-12-30'])
  })

  it('monthly by date keeps the day of the month and rolls into the next year', () => {
    expect(generateRecurrenceDates('2026-11-07', 'monthly', 3)).toEqual(['2026-11-07', '2026-12-07', '2027-01-07'])
  })

  it('monthly by date uses the last day when a month is shorter (31st never slides into the next month)', () => {
    expect(generateRecurrenceDates('2027-01-31', 'monthly', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })

  it('monthly by weekday: 1st Sunday of each month', () => {
    // 6 Dec 2026 is the first Sunday of December
    expect(generateRecurrenceDates('2026-12-06', 'monthly', 4, 'weekday')).toEqual(['2026-12-06', '2027-01-03', '2027-02-07', '2027-03-07'])
  })

  it('monthly by weekday: 2nd Tuesday of each month', () => {
    expect(generateRecurrenceDates('2026-12-08', 'monthly', 3, 'weekday')).toEqual(['2026-12-08', '2027-01-12', '2027-02-09'])
  })

  it('monthly on the last weekday', () => {
    // 27 Dec 2026 is the last Sunday of December
    expect(generateRecurrenceDates('2026-12-27', 'monthly', 3, 'lastWeekday')).toEqual(['2026-12-27', '2027-01-31', '2027-02-28'])
  })

  it('a 5th-weekday series only lands in months that have a 5th one', () => {
    // 29 Dec 2026 is the 5th Tuesday; Jan and Feb 2027 have none
    expect(generateRecurrenceDates('2026-12-29', 'monthly', 3, 'weekday')).toEqual(['2026-12-29', '2027-03-30', '2027-06-29'])
    // Outdoors Church: 5th Sundays from 31 Jan 2027
    expect(generateRecurrenceDates('2027-01-31', 'monthly', 3, 'weekday')).toEqual(['2027-01-31', '2027-05-30', '2027-08-29'])
  })

  it('one occurrence or no repeat gives only the start date', () => {
    expect(generateRecurrenceDates('2026-12-02', 'none', 5)).toEqual(['2026-12-02'])
    expect(generateRecurrenceDates('2026-12-02', 'weekly', 1)).toEqual(['2026-12-02'])
  })
})

describe('monthlyOptions', () => {
  it('offers date and nth weekday early in the month', () => {
    expect(monthlyOptions('2026-12-06').map((o) => o.label)).toEqual([
      'On day 6 of each month',
      'On the 1st Sunday of each month',
    ])
  })

  it('offers the 5th weekday and the last weekday in the final week', () => {
    expect(monthlyOptions('2026-12-29').map((o) => o.label)).toEqual([
      'On day 29 of each month',
      'On the 5th Tuesday, in months that have one',
      'On the last Tuesday of each month',
    ])
    expect(monthlyOptions('2026-12-27').map((o) => o.value)).toEqual(['date', 'weekday', 'lastWeekday'])
  })
})

describe('describeRecurrence', () => {
  it('names monthly rules in words', () => {
    expect(describeRecurrence('monthly', 'weekday', '2026-12-06')).toBe('Monthly on the 1st Sunday')
    expect(describeRecurrence('monthly', 'lastWeekday', '2026-12-27')).toBe('Monthly on the last Sunday')
    expect(describeRecurrence('monthly', 'weekday', '2027-01-31')).toBe('Monthly on the 5th Sunday')
    expect(describeRecurrence('monthly', undefined, '2026-12-07')).toBe('Monthly on day 7')
    expect(describeRecurrence('weekly', undefined, '2026-12-07')).toBe('Every week')
  })
})
