export const BUSINESS_TIMEZONE = 'Asia/Kolkata'
export const INDIA_OFFSET_MS = 5 * 60 * 60 * 1000 + 30 * 60 * 1000

function ymd(date) {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth(),
    day: date.getUTCDate(),
  }
}

export function getBusinessCalendarNow(referenceTime = new Date()) {
  const shifted = new Date(referenceTime.getTime() + INDIA_OFFSET_MS)
  return ymd(shifted)
}

export function businessDateToUtc(dateParts) {
  const { year, month, day } = dateParts
  const validation = new Date(Date.UTC(year, month, day))
  if (validation.getUTCFullYear() !== year || validation.getUTCMonth() !== month || validation.getUTCDate() !== day) {
    throw new RangeError('Invalid calendar date')
  }
  return new Date(Date.UTC(year, month, day) - INDIA_OFFSET_MS)
}

export function parseBusinessDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) throw new RangeError('Date must use YYYY-MM-DD format')
  const [year, month, day] = value.split('-').map(Number)
  const utc = businessDateToUtc({ year, month: month - 1, day })
  return { parts: { year, month: month - 1, day }, start: utc }
}

export function businessDateLabel(referenceTime) {
  return new Date(new Date(referenceTime).getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10)
}

export function isAvailableBusinessDate(value) {
  try {
    parseBusinessDate(value)
    return value <= businessDateLabel(new Date())
  } catch {
    return false
  }
}

export function addCalendarDays(parts, days) {
  return ymd(new Date(Date.UTC(parts.year, parts.month, parts.day + days)))
}

export function startOfBusinessMonth(parts) {
  return { year: parts.year, month: parts.month, day: 1 }
}

export function startOfPreviousBusinessMonth(parts) {
  return ymd(new Date(Date.UTC(parts.year, parts.month - 1, 1)))
}

export function endExclusiveAfterBusinessDate(parts) {
  return businessDateToUtc(addCalendarDays(parts, 1))
}

function displayLabel(preset) {
  const labels = {
    today: 'Today', yesterday: 'Yesterday', last_7_days: 'Last 7 days',
    last_30_days: 'Last 30 days', last_90_days: 'Last 90 days',
    this_month: 'This month', last_month: 'Last month', all_time: 'All time', custom: 'Custom range',
  }
  return labels[preset]
}

export function compareRangeFor(start, end, calendarDayCount) {
  if (!Number.isInteger(calendarDayCount) || calendarDayCount < 1) return null
  const startUtc = new Date(start)
  const parts = ymd(new Date(startUtc.getTime() + INDIA_OFFSET_MS))
  const previousStartParts = addCalendarDays(parts, -calendarDayCount)
  return {
    preset: 'previous_period',
    start: businessDateToUtc(previousStartParts),
    end: startUtc,
  }
}

export function buildDateRange(query = {}, referenceTime = new Date()) {
  if (query.asOf) {
    if (!isAvailableBusinessDate(query.asOf)) throw new RangeError('Invalid reporting date')
    referenceTime = parseBusinessDate(query.asOf).start
  }
  const preset = query.range || 'last_30_days'
  const nowParts = getBusinessCalendarNow(referenceTime)
  const todayStart = businessDateToUtc(nowParts)
  const endExclusiveToday = endExclusiveAfterBusinessDate(nowParts)
  const referenceEnd = referenceTime.getTime() < endExclusiveToday.getTime() ? referenceTime : endExclusiveToday

  let start
  let end = referenceEnd
  let calendarDayCount = null

  if (preset === 'today') {
    start = todayStart
    end = endExclusiveToday
    calendarDayCount = 1
  } else if (preset === 'yesterday') {
    const yesterday = addCalendarDays(nowParts, -1)
    start = businessDateToUtc(yesterday)
    end = todayStart
    calendarDayCount = 1
  } else if (preset === 'last_7_days' || preset === 'last_30_days' || preset === 'last_90_days') {
    calendarDayCount = preset === 'last_7_days' ? 7 : preset === 'last_30_days' ? 30 : 90
    start = businessDateToUtc(addCalendarDays(nowParts, -(calendarDayCount - 1)))
    end = endExclusiveToday
  } else if (preset === 'this_month') {
    const monthStart = startOfBusinessMonth(nowParts)
    start = businessDateToUtc(monthStart)
    end = endExclusiveToday
    calendarDayCount = Math.round((businessDateToUtc(addCalendarDays(nowParts, 1)).getTime() - start.getTime()) / 86400000)
  } else if (preset === 'last_month') {
    const previousMonthStart = startOfPreviousBusinessMonth(nowParts)
    const currentMonthStart = startOfBusinessMonth(nowParts)
    start = businessDateToUtc(previousMonthStart)
    end = businessDateToUtc(currentMonthStart)
    calendarDayCount = Math.round((end.getTime() - start.getTime()) / 86400000)
  } else if (preset === 'all_time') {
    start = new Date(0)
    end = endExclusiveToday
  } else if (preset === 'custom') {
    if (!query.startDate || !query.endDate) throw new RangeError('Custom ranges require startDate and endDate')
    const startParsed = parseBusinessDate(query.startDate)
    const endParsed = parseBusinessDate(query.endDate)
    if (endParsed.start.getTime() < startParsed.start.getTime()) throw new RangeError('End date cannot precede start date')
    const startIsFuture = startParsed.parts.year > nowParts.year || (startParsed.parts.year === nowParts.year && (startParsed.parts.month > nowParts.month || (startParsed.parts.month === nowParts.month && startParsed.parts.day > nowParts.day)))
    const endIsFuture = endParsed.parts.year > nowParts.year || (endParsed.parts.year === nowParts.year && (endParsed.parts.month > nowParts.month || (endParsed.parts.month === nowParts.month && endParsed.parts.day > nowParts.day)))
    if (startIsFuture || endIsFuture) throw new RangeError('Custom date selection cannot be in the future')
    const startParts = startParsed.parts
    const endParts = endParsed.parts
    const startTime = startParsed.start
    const endTime = endExclusiveAfterBusinessDate(endParts)
    calendarDayCount = Math.round((endTime.getTime() - startTime.getTime()) / 86400000)
    if (calendarDayCount > 366) throw new RangeError('Custom date range cannot exceed 366 calendar days')
    start = startTime
    end = endTime
  } else {
    throw new RangeError('Unsupported date range')
  }

  if (start > referenceTime) start = referenceTime
  if (end > endExclusiveToday) end = endExclusiveToday

  const range = {
    preset,
    start: start.toISOString(),
    end: end.toISOString(),
    timezone: BUSINESS_TIMEZONE,
    label: displayLabel(preset),
    hasPreviousPeriod: preset !== 'all_time' && calendarDayCount !== null,
  }

  let comparisonRange = null
  if (range.hasPreviousPeriod) {
    const previous = compareRangeFor(start, end, calendarDayCount)
    comparisonRange = {
      preset: 'previous_period',
      start: previous.start.toISOString(),
      end: previous.end.toISOString(),
      timezone: BUSINESS_TIMEZONE,
      label: 'Previous comparable period',
    }
  }
  return { range, comparisonRange }
}

export function percentageChange(current, previous) {
  if (!Number.isFinite(previous) || previous === 0) return null
  if (!Number.isFinite(current)) return null
  return ((current - previous) / previous) * 100
}
