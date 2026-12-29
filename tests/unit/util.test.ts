import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clock, dayName, dayOf, daysSince, initials, num, parseLines, pcs, shift, sum, when } from '../../src/util'

// The tests run on a New York clock on purpose: the site must show Dhaka days whatever the computer is set to.
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-29T19:30:00Z')) })   // 1:30 AM on 30 December in Dhaka
afterEach(() => { vi.useRealTimers() })

describe('days follow Dhaka time', () => {
  it('starts a new day at midnight in Dhaka', () => {
    expect(dayOf('2026-12-29T17:59:59Z')).toBe('2026-12-29')
    expect(dayOf('2026-12-29T18:00:00Z')).toBe('2026-12-30')
    expect(dayOf()).toBe('2026-12-30')
  })
  it('moves across months, years and leap days', () => {
    expect(shift('2026-12-31', 1)).toBe('2027-01-01')
    expect(shift('2028-03-01', -1)).toBe('2028-02-29')
    expect(shift('2026-12-30', -29)).toBe('2026-12-01')
  })
  it('names days', () => {
    expect(daysSince('2026-12-28')).toBe(2)
    expect(dayName('2026-12-30')).toBe('Today')
    expect(dayName('2026-12-29')).toBe('Yesterday')
    expect(dayName('2026-12-24')).toMatch(/^Thu,? 24 Dec$/)
    expect(dayName('2025-12-24')).toContain('2025')
  })
  it('shows a time today and a day before that', () => {
    expect(clock('2026-12-29T19:05:00Z').replace(/\s/g, ' ')).toBe('1:05 AM')
    expect(when('2026-12-29T19:05:00Z')).toContain('1:05')
    expect(when('2026-12-29T10:00:00Z')).toBe('Yesterday')
  })
})

describe('numbers and names', () => {
  it('formats and adds pieces', () => { expect(num(1234567)).toBe('1,234,567'); expect(pcs(1200)).toBe('1,200 pcs'); expect(sum([{ pieces: 5 }, { pieces: 7 }])).toBe(12); expect(sum([])).toBe(0) })
  it('makes initials', () => { expect(initials('Rahim Uddin Khan')).toBe('RK'); expect(initials('  rahim ')).toBe('R'); expect(initials('')).toBe('?') })
})

describe('typing several orders at once', () => {
  it('reads commas, new lines and pcs', () => {
    expect(parseLines('Riverside School 100 pcs, Hilltop Club 150pcs\nTeam A: 20 pieces;Rahim - 5')).toEqual({ lines: [{ customer: 'Riverside School', pieces: 100 }, { customer: 'Hilltop Club', pieces: 150 }, { customer: 'Team A', pieces: 20 }, { customer: 'Rahim', pieces: 5 }] })
  })
  it('reads thousands and Bangla', () => {
    expect(parseLines('Dhaka Runners 1,200').lines).toEqual([{ customer: 'Dhaka Runners', pieces: 1200 }])
    expect(parseLines('রহিম 50 পিস').lines).toEqual([{ customer: 'রহিম', pieces: 50 }])
  })
  it('keeps numbers that are part of a name', () => { expect(parseLines('Class of 2027 90').lines).toEqual([{ customer: 'Class of 2027', pieces: 90 }]) })
  it('says which customer has no pieces', () => { expect(parseLines('Riverside 100, Hilltop').bad).toBe('Hilltop'); expect(parseLines('Riverside 0').bad).toBe('Riverside'); expect(parseLines('').lines).toEqual([]) })
})
