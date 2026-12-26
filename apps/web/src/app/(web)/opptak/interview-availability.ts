import { tz } from "@date-fns/tz"
import {
  COMMITTEE_APPLICATION_TIME_ZONE,
  getInterviewWindow,
  type CommitteeApplicationInterviewAvailability,
  type CommitteeApplicationOpenPeriod,
} from "@dotkomonline/rpc/committee-application"
import { addDays, format, parseISO, startOfDay, isSameDay, startOfISOWeek } from "date-fns"
import { nb } from "date-fns/locale"

const MINUTES_PER_DAY = 24 * 60
const UTC_TIME_CONTEXT = { in: tz("UTC") }
const NORWEGIAN_TIME_CONTEXT = { in: tz(COMMITTEE_APPLICATION_TIME_ZONE) }

export function getInterviewDateRange(applicationPeriod: CommitteeApplicationOpenPeriod) {
  // Prisma date-only fields represent calendar dates at midnight UTC.
  return {
    start: format(applicationPeriod.interviewsStartDate, "yyyy-MM-dd", UTC_TIME_CONTEXT),
    lastDay: format(applicationPeriod.interviewsEndDate, "yyyy-MM-dd", UTC_TIME_CONTEXT),
    end: format(addDays(applicationPeriod.interviewsEndDate, 1, UTC_TIME_CONTEXT), "yyyy-MM-dd", UTC_TIME_CONTEXT),
  }
}

export function parseInterviewAvailability(date: string, startsAt: string, endsAt: string) {
  return {
    startsAt: new Date(parseISO(`${date}T${startsAt}`, NORWEGIAN_TIME_CONTEXT)),
    endsAt: new Date(parseISO(`${date}T${endsAt}`, NORWEGIAN_TIME_CONTEXT)),
  }
}

export function getApplicationInterviewWindows(applicationPeriod: CommitteeApplicationOpenPeriod) {
  const dateRange = getInterviewDateRange(applicationPeriod)
  const end = parseISO(dateRange.end, UTC_TIME_CONTEXT)
  const windows: CommitteeApplicationInterviewAvailability[] = []
  let date = parseISO(dateRange.start, UTC_TIME_CONTEXT)

  while (date < end) {
    const calendarDate = format(date, "yyyy-MM-dd", UTC_TIME_CONTEXT)
    windows.push(
      parseInterviewAvailability(
        calendarDate,
        applicationPeriod.interviewsStartTime,
        applicationPeriod.interviewsEndTime
      )
    )
    date = addDays(date, 1, UTC_TIME_CONTEXT)
  }

  return windows
}

export function mergeInterviewAvailability(
  currentAvailability: CommitteeApplicationInterviewAvailability[],
  addedAvailability: CommitteeApplicationInterviewAvailability
) {
  return mergeIntervals([...currentAvailability, addedAvailability])
}

function mergeIntervals(intervals: CommitteeApplicationInterviewAvailability[]) {
  const sortedAvailability = intervals.toSorted((first, second) => first.startsAt.getTime() - second.startsAt.getTime())
  const mergedAvailability: CommitteeApplicationInterviewAvailability[] = []

  for (const availability of sortedAvailability) {
    const previousAvailability = mergedAvailability.at(-1)

    if (previousAvailability !== undefined && availability.startsAt <= previousAvailability.endsAt) {
      previousAvailability.endsAt = new Date(
        Math.max(previousAvailability.endsAt.getTime(), availability.endsAt.getTime())
      )
    } else {
      mergedAvailability.push({ ...availability })
    }
  }

  return mergedAvailability
}

export function formatInterviewAvailability(availability: CommitteeApplicationInterviewAvailability) {
  const startsAt = format(availability.startsAt, "EEEE d. MMMM, 'kl.' HH:mm", { locale: nb })
  const endsAt = format(
    availability.endsAt,
    isSameDay(availability.startsAt, availability.endsAt) ? "HH:mm" : "EEEE d. MMMM, 'kl.' HH:mm",
    { locale: nb }
  )

  return `${startsAt}–${endsAt}`
}

function normalizeInterviewIntervals(intervals: CommitteeApplicationInterviewAvailability[]) {
  return splitAtMidnight(mergeIntervals(intervals), (date) => getInterviewWindow(date).endsAt)
}

function splitAtMidnight(intervals: CommitteeApplicationInterviewAvailability[], nextMidnight: (date: Date) => Date) {
  return intervals.flatMap((interval) => {
    const days: CommitteeApplicationInterviewAvailability[] = []
    let startsAt = interval.startsAt

    while (startsAt < interval.endsAt) {
      const dayEnd = nextMidnight(startsAt)
      const endsAt = new Date(Math.min(dayEnd.getTime(), interval.endsAt.getTime()))
      days.push({ startsAt, endsAt })
      startsAt = endsAt
    }

    return days
  })
}

export function subtractInterviewIntervals(
  windows: CommitteeApplicationInterviewAvailability[],
  exclusions: CommitteeApplicationInterviewAvailability[]
) {
  let remaining = normalizeInterviewIntervals(windows)

  for (const exclusion of normalizeInterviewIntervals(exclusions)) {
    remaining = remaining.flatMap((interval) => {
      if (exclusion.endsAt <= interval.startsAt || exclusion.startsAt >= interval.endsAt) {
        return [interval]
      }

      const pieces: CommitteeApplicationInterviewAvailability[] = []

      if (exclusion.startsAt > interval.startsAt) {
        pieces.push({ startsAt: interval.startsAt, endsAt: exclusion.startsAt })
      }

      if (exclusion.endsAt < interval.endsAt) {
        pieces.push({ startsAt: exclusion.endsAt, endsAt: interval.endsAt })
      }

      return pieces
    })
  }

  return remaining
}

export function getAvailableInterviewHours(intervals: CommitteeApplicationInterviewAvailability[]) {
  const milliseconds = normalizeInterviewIntervals(intervals).reduce((total, interval) => {
    return total + interval.endsAt.getTime() - interval.startsAt.getTime()
  }, 0)

  return milliseconds / 3_600_000
}

export interface InterviewDay {
  date: Date
  windows: CommitteeApplicationInterviewAvailability[]
  unavailable: CommitteeApplicationInterviewAvailability[]
}

export function getLocalInterviewDays(
  windows: CommitteeApplicationInterviewAvailability[],
  unavailability: CommitteeApplicationInterviewAvailability[]
): InterviewDay[] {
  const localDate = (interval: CommitteeApplicationInterviewAvailability) => format(interval.startsAt, "yyyy-MM-dd")
  const windowsByDate = Map.groupBy(getLocalInterviewWindows(windows), localDate)
  const unavailableByDate = Map.groupBy(getLocalInterviewWindows(unavailability), localDate)

  return Array.from(windowsByDate, ([date, dayWindows]) => ({
    date: parseISO(date),
    windows: dayWindows,
    unavailable: unavailableByDate.get(date) ?? [],
  }))
}

export function getDaySummary(day: InterviewDay) {
  if (day.unavailable.length === 0) {
    return "Kan møte hele dagen"
  }

  const remaining = subtractInterviewIntervals(day.windows, day.unavailable)

  if (remaining.length === 0) {
    return "Kan ikke møte denne dagen"
  }

  return `Kan ikke møte ${day.unavailable.map(formatInterviewTime).join(", ")}`
}

export function getInterviewWeeks(days: InterviewDay[]) {
  const weeks = Map.groupBy(days, (day) => startOfISOWeek(day.date).getTime())

  return Array.from(weeks.values())
}

export function getMinuteOfDay(date: Date) {
  return date.getHours() * 60 + date.getMinutes()
}

export function getEndMinute(interval: CommitteeApplicationInterviewAvailability) {
  return isSameDay(interval.startsAt, interval.endsAt) ? getMinuteOfDay(interval.endsAt) : MINUTES_PER_DAY
}

export function getInterviewCalendarBounds(days: InterviewDay[]) {
  const windows = days.flatMap((day) => day.windows)
  const firstMinute = Math.min(...windows.map((interval) => getMinuteOfDay(interval.startsAt)))
  const lastMinute = Math.max(...windows.map(getEndMinute))

  return {
    start: Math.floor(firstMinute / 60) * 60,
    end: Math.ceil(lastMinute / 60) * 60,
  }
}

export function areInterviewIntervalsEqual(
  first: CommitteeApplicationInterviewAvailability[],
  second: CommitteeApplicationInterviewAvailability[]
) {
  if (first.length !== second.length) {
    return false
  }

  const serialize = (intervals: CommitteeApplicationInterviewAvailability[]) =>
    intervals
      .map((interval) => `${interval.startsAt.getTime()}-${interval.endsAt.getTime()}`)
      .toSorted()
      .join()

  return serialize(first) === serialize(second)
}

export function formatInterviewTime(interval: CommitteeApplicationInterviewAvailability) {
  const start = format(interval.startsAt, "HH:mm")
  const end = getEndMinute(interval) === MINUTES_PER_DAY ? "24:00" : format(interval.endsAt, "HH:mm")

  return `${start}–${end}`
}

// An Oslo interview window can span two dates in the applicant’s time zone.
function getLocalInterviewWindows(windows: CommitteeApplicationInterviewAvailability[]) {
  return splitAtMidnight(windows, (date) => addDays(startOfDay(date), 1))
}

export function parseLocalInterviewAvailability(date: string, startsAt: string, endsAt: string) {
  return {
    startsAt: parseISO(`${date}T${startsAt}`),
    endsAt: parseISO(`${date}T${endsAt === "00:00" ? "24:00" : endsAt}`),
  }
}
