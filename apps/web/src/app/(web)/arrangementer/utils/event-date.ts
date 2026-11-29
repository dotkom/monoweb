import { TZDate, tz } from "@date-fns/tz"
import { addWeeks, endOfDay, format, isSameDay, isThisYear, parseISO, startOfISOWeek } from "date-fns"

export function getEventDateKey(date: Date, timeZone: string) {
  return format(date, "yyyy-MM-dd", { in: tz(timeZone) })
}

export function getEventDateRange(date: string, timeZone: string) {
  const min = parseISO(date, { in: tz(timeZone) })

  return { min, max: endOfDay(min) }
}

export function getEventDates(event: { start: Date; end: Date }, timeZone: string) {
  const start = new TZDate(event.start, timeZone)
  const end = new TZDate(event.end, timeZone)

  return {
    start,
    end,
    isSingleDay: isSameDay(start, end),
    showYear: !isThisYear(start) || !isThisYear(end),
  }
}

export function getEventWeekStart(year: number, week: number, timeZone: string) {
  // January 4 is always in ISO week 1.
  const firstMonday = startOfISOWeek(new TZDate(year, 0, 4, timeZone))

  return addWeeks(firstMonday, week - 1)
}
