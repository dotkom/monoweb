import type { EventWithAttendanceSummary } from "@dotkomonline/rpc/event"
import { addDays, compareAsc, eachDayOfInterval } from "date-fns"
import type { Week } from "./types"

export function getCalendarWeek(weekStart: Date, events: EventWithAttendanceSummary[]): Week {
  const nextMonday = addDays(weekStart, 7)
  const dates = eachDayOfInterval({ start: weekStart, end: addDays(weekStart, 6) })
  const eventsThisWeek = events
    .filter(({ event }) => event.start < nextMonday && event.end >= weekStart)
    .sort((first, second) => compareAsc(first.event.start, second.event.start))

  const rows: Week["eventDetails"] = []

  for (const detail of eventsThisWeek) {
    const { start, end } = detail.event
    const startCol = Math.max(
      0,
      dates.findLastIndex((day) => day <= start)
    )
    const lastCol = dates.findLastIndex((day) => day <= end)
    const eventDisplayProps = {
      startCol,
      span: lastCol - startCol + 1,
      leftEdge: start >= weekStart,
      rightEdge: end < nextMonday,
    }

    // Events arrive in start order, so only the last event in each row can overlap.
    const availableRow = rows.find((row) => {
      const previous = row[row.length - 1].eventDisplayProps

      return previous.startCol + previous.span <= startCol
    })
    const item = { ...detail, eventDisplayProps }

    if (availableRow === undefined) {
      rows.push([item])
    } else {
      availableRow.push(item)
    }
  }

  return { dates, eventDetails: rows }
}
