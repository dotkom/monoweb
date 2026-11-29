"use client"

import type { Event } from "@dotkomonline/rpc/event"
import { Text } from "@dotkomonline/ui"
import { IconArrowNarrowRight } from "@tabler/icons-react"
import { formatNorwegianDate } from "@/utils/format-date"
import { getEventDates } from "../../utils/event-date"
import { useBrowserTimeZone } from "@/utils/use-browser-time-zone"
import type { FC } from "react"
import { CalendarBox } from "@/components/atoms/CalendarBox"
import { capitalizeFirstLetter } from "@dotkomonline/utils"

interface TimeBoxProps {
  event: Event
}

export const TimeBox: FC<TimeBoxProps> = ({ event }) => {
  const { start, end, isSingleDay, showYear } = getEventDates(event, useBrowserTimeZone())

  const longDate = (date: Date) =>
    capitalizeFirstLetter(formatNorwegianDate(date, showYear ? "dd.MM.yyyy" : "EEEE dd. MMMM"))

  return (
    <section className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
      <CalendarBox start={start} end={end} className="shrink-0 bg-background dark:border-stone-700" />

      {isSingleDay ? (
        <div className="flex min-w-0 flex-col">
          <Text className="wrap-break-word">{longDate(start)}</Text>
          <Text>
            kl. {formatNorwegianDate(start, "HH:mm")} - {formatNorwegianDate(end, "HH:mm")}
          </Text>
        </div>
      ) : (
        <div className="flex min-w-0 flex-row flex-wrap items-center gap-1">
          <div className="flex min-w-0 flex-col">
            <Text className="wrap-break-word">{capitalizeFirstLetter(formatNorwegianDate(start, "EEEE"))}</Text>
            <Text>kl. {formatNorwegianDate(start, "HH:mm")}</Text>
          </div>

          <IconArrowNarrowRight className="size-5 shrink-0 text-muted-foreground" />

          <div className="flex min-w-0 flex-col">
            <Text className="wrap-break-word">{capitalizeFirstLetter(formatNorwegianDate(end, "EEEE"))}</Text>
            <Text>kl. {formatNorwegianDate(end, "HH:mm")}</Text>
          </div>
        </div>
      )}
    </section>
  )
}
