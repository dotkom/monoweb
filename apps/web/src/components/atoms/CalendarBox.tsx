"use client"

import { Text, cn } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils"
import { IconArrowRight } from "@tabler/icons-react"
import { isSameMonth } from "date-fns"
import { formatNorwegianDate } from "@/utils/format-date"
import { getEventDates } from "@/app/arrangementer/utils/event-date"
import { useBrowserTimeZone } from "@/utils/use-browser-time-zone"

interface CalendarBoxProps {
  start: Date
  end: Date
  className?: string
  titleClassName?: string
  titleTextClassName?: string
  dayClassName?: string
  dayTextClassName?: string
  weekdayTextClassName?: string
  arrowClassName?: string
  includeWeekday?: boolean
}

function monthLabel(date: Date, showYear: boolean) {
  const month = formatNorwegianDate(date, "MMM").replace(".", "").slice(0, 3)

  return showYear ? `${month} ${formatNorwegianDate(date, "yy")}` : month
}

export const CalendarBox = ({
  className,
  titleClassName,
  titleTextClassName,
  dayClassName,
  dayTextClassName,
  weekdayTextClassName,
  arrowClassName,
  includeWeekday,
  ...event
}: CalendarBoxProps) => {
  const { start, end, isSingleDay, showYear } = getEventDates(event, useBrowserTimeZone())
  const hasEndMonth = !isSameMonth(start, end)

  return (
    <div
      className={cn(
        "flex min-h-11 h-fit min-w-11 flex-col items-center rounded-md border border-gray-200 dark:border-stone-800",
        !isSingleDay && "grid w-16 grid-cols-[1fr_auto_1fr] grid-rows-[auto_1fr] items-stretch",
        hasEndMonth && showYear && "w-22.5",
        className
      )}
    >
      <div
        className={cn(
          "flex w-full flex-row justify-center rounded-t-sm bg-gray-200 py-px dark:bg-stone-800",
          !isSingleDay && "col-span-3 px-1.5",
          hasEndMonth && "grid grid-cols-subgrid items-center",
          titleClassName
        )}
      >
        <Text
          className={cn(
            "text-center text-[0.625rem] font-mono [word-spacing:-0.25em] font-medium uppercase tracking-tight text-muted-foreground",
            hasEndMonth && "whitespace-nowrap",
            titleTextClassName
          )}
        >
          {monthLabel(start, showYear)}
        </Text>
        {hasEndMonth && (
          <Text
            className={cn(
              "col-start-3 whitespace-nowrap text-center text-[0.625rem] font-mono [word-spacing:-0.25em] font-medium uppercase tracking-tight text-muted-foreground",
              titleTextClassName
            )}
          >
            {monthLabel(end, showYear)}
          </Text>
        )}
      </div>

      <div
        className={cn(
          "my-auto flex flex-row items-baseline px-1 py-0.5",
          !isSingleDay && "col-span-3 grid grid-cols-subgrid px-1.5",
          dayClassName
        )}
      >
        <div className="flex flex-col items-center">
          <Text className={cn("text-base/4 font-mono", dayTextClassName)}>{formatNorwegianDate(start, "dd")}</Text>
          {includeWeekday && (
            <Text className={cn("text-[9px]/2 font-mono uppercase text-muted-foreground", weekdayTextClassName)}>
              {capitalizeFirstLetter(formatNorwegianDate(start, "EEE"))}
            </Text>
          )}
        </div>

        {!isSingleDay && (
          <>
            <IconArrowRight className={cn("size-3 text-muted-foreground", arrowClassName)} />
            <div className="flex flex-col items-center">
              <Text className={cn("text-base/4 font-mono", dayTextClassName)}>{formatNorwegianDate(end, "dd")}</Text>
              {includeWeekday && (
                <Text className={cn("text-[9px]/2 font-mono uppercase text-muted-foreground", weekdayTextClassName)}>
                  {capitalizeFirstLetter(formatNorwegianDate(end, "EEE"))}
                </Text>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
