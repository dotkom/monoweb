import type { EventWithAttendanceSummary } from "@dotkomonline/rpc/event"
import type { EventCategoryKey } from "./eventTypeConfig"

export interface EventDisplayProps {
  startCol: number
  span: number
  leftEdge: boolean
  rightEdge: boolean
  type?: EventCategoryKey
}

export interface Week {
  dates: Date[]
  eventDetails: (EventWithAttendanceSummary & { eventDisplayProps: EventDisplayProps })[][]
}
