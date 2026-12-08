import { businessDateLabel, parseBusinessDate } from '../utils/dateRange.js'

const numbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
export function normalizeIntentLanguage(value) {
  return String(value || '').trim().replace(/\s+/g, ' ')
    .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](one|two|three|four|five|six|seven|eight|nine)(?=\s+(?:units?|days?)\b)/gi,
      (_, tens, ones) => String(numbers[tens.toLowerCase()] + numbers[ones.toLowerCase()]))
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?=\s+(?:units?|days?)\b)/gi, (word) => String(numbers[word.toLowerCase()]))
    .replace(/\b(?:requiring|needing) replenishment\b/gi, 'requiring restocking')
    .replace(/\banalyse\b/gi, 'analyze')
    .replace(/\bpast (\d+) days\b/gi, 'last $1 days')
    .replace(/\bmonth[- ]to[- ]date\b/gi, 'this month')
}

// Canonical inclusive date labels; services convert these to half-open Kolkata intervals.
export function resolveTemporalExpression(text, referenceTime = new Date()) {
  const today = businessDateLabel(referenceTime)
  const calendar = new Date(today + 'T00:00:00Z')
  const date = (year, month, day) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
  const custom = (startDate, endDate) => {
    parseBusinessDate(startDate); parseBusinessDate(endDate)
    if (startDate > endDate) throw new RangeError('Start date must precede end date.')
    return { range: 'custom', startDate, endDate }
  }
  const explicit = text.match(/\b(?:between|from) (\d{4}-\d{2}-\d{2}) (?:and|to) (\d{4}-\d{2}-\d{2})\b/i)
  if (explicit) return custom(explicit[1], explicit[2])
  const since = text.match(/\b(?:since|after|before) (\d{4}-\d{2}-\d{2})\b/i)
  if (since) {
    parseBusinessDate(since[1])
    const day = new Date(since[1] + 'T00:00:00Z')
    const shifted = (n) => date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + n)
    return /^before/i.test(since[0]) ? custom('1970-01-01', shifted(-1)) : custom(/^after/i.test(since[0]) ? shifted(1) : since[1], today)
  }
  const year = calendar.getUTCFullYear(), month = calendar.getUTCMonth()
  if (/\b(?:this week|(?:last|previous)(?: calendar)? week)\b/i.test(text)) {
    const monday = calendar.getUTCDate() - (calendar.getUTCDay() + 6) % 7
    return /\bthis week\b/i.test(text) ? custom(date(year, month, monday), today) : custom(date(year, month, monday - 7), date(year, month, monday - 1))
  }
  if (/\b(?:this|previous|last) quarter\b/i.test(text)) {
    const quarter = Math.floor(month / 3) * 3
    return /\bthis quarter\b/i.test(text) ? custom(date(year, quarter, 1), today) : custom(date(year, quarter - 3, 1), date(year, quarter, 0))
  }
  if (/\byear[- ]to[- ]date\b/i.test(text)) return custom(date(year, 0, 1), today)
  return null
}
