import type { CommitteeApplicationInterviewAvailability as Interval } from "@dotkomonline/rpc/committee-application"
import { Button } from "@dotkomonline/ui"
import { IconHandClick } from "@tabler/icons-react"
import { format, getISOWeek } from "date-fns"
import { nb } from "date-fns/locale"
import {
  type InterviewDay,
  getDaySummary,
  getEndMinute,
  getInterviewCalendarBounds,
  getMinuteOfDay,
} from "../../interview-availability"
import styles from "./InterviewCalendar.module.css"

const OVERVIEW_CLASS = "flex w-full flex-col gap-5 rounded-2xl bg-blue-50/70 p-5 text-left dark:bg-stone-800"

interface WeekOverviewProps {
  days: InterviewDay[]
  onOpen?: () => void
}

export const WeekOverview = ({ days, onOpen }: WeekOverviewProps) => {
  const { start, end } = getInterviewCalendarBounds(days)
  const firstDate = days[0].date

  const getPosition = (interval: Interval) => ({
    left: `${((getMinuteOfDay(interval.startsAt) - start) / (end - start)) * 100}%`,
    right: `${((end - getEndMinute(interval)) / (end - start)) * 100}%`,
  })

  const content = (
    <>
      <span className="flex w-full items-center gap-3 justify-between">
        <span className="font-medium">Uke {getISOWeek(firstDate)}</span>

        {onOpen !== undefined && (
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <IconHandClick className="size-4" aria-hidden /> Trykk
          </span>
        )}
      </span>

      <span className="grid w-full grid-cols-7 gap-3">
        {days.map((day) => (
          <span key={day.date.getTime()} className="flex flex-col gap-2">
            <span className="text-sm capitalize">{format(day.date, "EEE d.", { locale: nb })}</span>
            <span className="sr-only">{getDaySummary(day)}</span>
            <span className="relative h-3 overflow-hidden rounded-full bg-foreground/8">
              {day.windows.map((interval) => (
                <span
                  key={interval.startsAt.getTime()}
                  className="absolute inset-y-0 bg-emerald-200 dark:bg-emerald-800"
                  style={getPosition(interval)}
                />
              ))}
              {day.unavailable.map((interval) => (
                <span key={interval.startsAt.getTime()} className={styles.unavailable} style={getPosition(interval)} />
              ))}
            </span>
          </span>
        ))}
      </span>
    </>
  )

  if (onOpen === undefined) {
    return <div className={OVERVIEW_CLASS}>{content}</div>
  }

  return (
    <Button
      type="button"
      variant="unstyled"
      onClick={onOpen}
      className={`${OVERVIEW_CLASS} transition-colors hover:bg-blue-100/70 focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-stone-700`}
    >
      {content}
    </Button>
  )
}
