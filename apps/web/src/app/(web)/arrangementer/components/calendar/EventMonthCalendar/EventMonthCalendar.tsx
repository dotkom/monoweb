"use client"

import { useEventAllSummariesQuery } from "@/app/arrangementer/components/queries"
import { useBrowserTimeZone } from "@/utils/use-browser-time-zone"
import { TZDate } from "@date-fns/tz"
import { useUser } from "@auth0/nextjs-auth0/client"
import type { EventWithAttendanceSummary } from "@dotkomonline/rpc/event"
import { cn } from "@dotkomonline/ui"
import { IconLoader2 } from "@tabler/icons-react"
import { eachWeekOfInterval, endOfMonth, endOfWeek, getISOWeek, isThisISOWeek, startOfDay, subDays } from "date-fns"
import type { FC } from "react"
import { EventCalendarItem } from "../EventCalendarItem"
import { eventCategories } from "../eventTypeConfig"
import { getCalendarWeek } from "../getCalendarWeek"

function getEventTypeGuide(events: EventWithAttendanceSummary[]) {
  const presentTypes = new Set(events.map((event) => event.event.type))

  return Array.from(presentTypes)
    .filter((type) => eventCategories[type])
    .map((type) => ({
      type,
      ...eventCategories[type],
    }))
}

interface CalendarProps {
  year: number
  month: number
}

export const EventMonthCalendar: FC<CalendarProps> = ({ year, month }) => {
  const { user } = useUser()

  const timeZone = useBrowserTimeZone()
  const monthStart = new TZDate(year, month, 1, timeZone)
  const lastDayOfMonth = endOfMonth(monthStart)
  const calendarEnd = endOfWeek(lastDayOfMonth, { weekStartsOn: 1 })

  const { eventDetails, isLoading } = useEventAllSummariesQuery({
    filter: {
      byStartDate: {
        min: subDays(monthStart, 10),
        max: calendarEnd,
      },
      orderBy: "asc",
    },
    page: {
      take: 1000,
    },
  })

  const userId = user?.sub

  const weekStarts = eachWeekOfInterval({ start: monthStart, end: lastDayOfMonth }, { weekStartsOn: 1 })
  const weeks = weekStarts.map((weekStart) => getCalendarWeek(weekStart, eventDetails))
  const eventTypeGuideItems = getEventTypeGuide(eventDetails)

  const weekdays = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"]

  const nowDate = startOfDay(TZDate.tz(timeZone))

  return (
    <div className="relative">
      {isLoading && (
        <div className="z-50 absolute flex justify-center w-full h-full">
          <IconLoader2
            className="text-gray-200 dark:text-stone-700 animate-spin absolute top-40"
            width={40}
            height={40}
          />
        </div>
      )}
      <div className="grid grid-cols-7 sm:grid-cols-[auto_1fr_1fr_1fr_1fr_1fr_1fr_1fr]">
        <div className="hidden sm:block w-6 pr-2 text-gray-600 dark:text-stone-400 text-xs leading-5">Uke</div>
        {weekdays.map((day) => (
          <div
            key={day}
            className={`text-center sm:text-end sm:pr-3 leading-5
              ${
                (nowDate.getDay() === 0 ? 6 : nowDate.getDay() - 1) === weekdays.indexOf(day)
                  ? "font-semibold text-sm"
                  : "text-gray-600 dark:text-stone-400 text-xs"
              }`}
          >
            <span className="sm:hidden">{day[0]}</span>
            <span className="hidden sm:block">{day}</span>
          </div>
        ))}
      </div>

      {weeks.map((week, weekIndex) => (
        <div className="relative min-h-24 sm:min-h-28" key={week.dates[0].getTime()}>
          <div className="grid grid-cols-7 sm:grid-cols-[auto_1fr_1fr_1fr_1fr_1fr_1fr_1fr] bottom-0 top-0 absolute w-full h-full">
            <div
              className={cn(
                "hidden sm:flex w-6 pr-2 items-center justify-center",
                isThisISOWeek(week.dates[1]) ? "font-semibold text-sm" : "text-gray-600 dark:text-stone-400 text-xs"
              )}
            >
              {getISOWeek(week.dates[1])}
            </div>
            {week.dates.map((day) => (
              <div
                key={day.toISOString()}
                className={cn(
                  "py-1 pr-1 relative flex flex-col items-center sm:items-end border-gray-200 dark:border-stone-700 border-t ",
                  week.dates.indexOf(day) % 7 === 0 ? "pl-1 sm:p-l-[5px]" : "pl-1 sm:border-l",
                  weekIndex > 0 ? "" : "sm:border-t-0"
                )}
              >
                <span
                  className={cn(
                    "text-sm w-7 h-7 leading-7 text-center",
                    "text-gray-600 dark:text-stone-400",
                    day.getTime() === nowDate.getTime()
                      ? "font-semibold rounded-full bg-red-600 text-white dark:text-white"
                      : ""
                  )}
                >
                  {day.getDate()}
                </span>
              </div>
            ))}
          </div>

          <div className="relative pt-10 pb-1 sm:pl-6">
            {week.eventDetails.map((row, rowIndex) => (
              <div
                className="grid grid-cols-[1fr_1fr_1fr_1fr_1fr_1fr_1fr]"
                // biome-ignore lint/suspicious/noArrayIndexKey: rows won't change order
                key={`week-${getISOWeek(week.dates[1])}-row-${rowIndex}-${year}-${month}`}
              >
                {row.map(({ event, attendance, eventDisplayProps }) => {
                  return (
                    <EventCalendarItem
                      key={event.id}
                      eventDetail={{ event, attendance }}
                      eventDisplayProps={eventDisplayProps}
                      userId={userId}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      ))}

      {eventTypeGuideItems.length > 0 && (
        <div className="flex gap-y-2 gap-x-4 text-sm p-2 sm:pl-6 flex-wrap">
          {eventTypeGuideItems.map(({ type, classes, displayName }) => (
            <span key={type} className="flex items-center">
              <span className={cn("size-3 rounded-full mr-1", classes.guide)} />
              {displayName}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
