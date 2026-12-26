"use client"

import { Text, cn } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils"
import { IconArrowRight, IconCalendarEvent } from "@tabler/icons-react"
import { differenceInDays, isPast } from "date-fns"
import { formatNorwegianDate } from "@/utils/format-date"
import { getEventDates } from "@/app/arrangementer/utils/event-date"
import { useBrowserTimeZone } from "@/utils/use-browser-time-zone"
import type { FC } from "react"

interface EventListItemDateAndTimeProps {
  start: Date
  end: Date
  compact?: boolean
  stackAt?: "md" | false
}

export const DateAndTime: FC<EventListItemDateAndTimeProps> = ({ compact = false, stackAt = "md", ...event }) => {
  const { start, end, isSingleDay, showYear } = getEventDates(event, useBrowserTimeZone())

  const withinAWeek = Math.abs(differenceInDays(start, new Date())) < 7
  const past = isPast(end)
  const showTime = withinAWeek && !past
  const ongoing = isPast(start) && !past

  const startDate = formatNorwegianDate(start, showYear ? "dd.MM.yyyy" : "dd. MMM")
  const endDate = formatNorwegianDate(end, showYear ? "dd.MM.yyyy" : "dd. MMM")
  const startTime = formatNorwegianDate(start, "HH:mm")
  const endTime = formatNorwegianDate(end, "HH:mm")

  const startDateWithWeekday = capitalizeFirstLetter(
    formatNorwegianDate(start, showYear ? "dd.MM.yyyy" : "EEE dd. MMM")
  )

  const pastClassName = past
    ? "text-muted-foreground group-hover:text-gray-800 dark:group-hover:text-stone-400"
    : undefined
  const calendarIconClassName = cn("shrink-0", !past && "text-gray-800 dark:text-stone-400")
  const arrowIconClassName = cn("shrink-0", !past && "text-gray-800 dark:text-stone-400")

  if (compact) {
    let compactLabel = startDate

    if (ongoing) {
      compactLabel = "Pågår nå"
    } else if (isSingleDay && showTime) {
      compactLabel = `${startDate} ${startTime} - ${endTime}`
    } else if (isSingleDay) {
      compactLabel = startDate
    } else if (showTime) {
      compactLabel = `${startDate} kl. ${startTime} – ${endDate} kl. ${endTime}`
    } else {
      compactLabel = `${startDate} – ${endDate}`
    }

    return (
      <div className={cn("flex min-w-0 flex-row items-center gap-2 text-xs", pastClassName)}>
        <IconCalendarEvent className={cn("size-3.5", calendarIconClassName)} />
        <Text className="min-w-0 truncate">{compactLabel}</Text>
      </div>
    )
  }

  if (isSingleDay || ongoing) {
    return (
      <div className={cn("flex flex-row items-center gap-2 text-xs md:text-sm", pastClassName)}>
        <IconCalendarEvent width={16} height={16} className={calendarIconClassName} />

        {ongoing ? (
          <Text>Pågår nå</Text>
        ) : (
          <div className={cn(stackAt === false ? "flex flex-row gap-1" : "flex flex-col md:flex-row md:gap-1")}>
            <Text>{startDateWithWeekday}</Text>

            {showTime && (
              <Text>
                {startTime} - {endTime}
              </Text>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={cn("flex flex-row items-center gap-2 text-xs md:text-sm", pastClassName)}>
      <IconCalendarEvent width={16} height={16} className={calendarIconClassName} />

      <div className={cn(stackAt === false ? "flex flex-row gap-1" : "flex flex-col md:flex-row md:gap-1")}>
        <Text>{startDate}</Text>
        {showTime && <Text> kl. {startTime}</Text>}
      </div>

      <IconArrowRight width={16} height={16} className={arrowIconClassName} />

      <div className={cn(stackAt === false ? "flex flex-row gap-1" : "flex flex-col md:flex-row md:gap-1")}>
        <Text>{endDate}</Text>
        {showTime && <Text>kl. {endTime}</Text>}
      </div>
    </div>
  )
}
