"use client"

import { Button, cn, Title } from "@dotkomonline/ui"
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"
import { addWeeks, getISOWeek, getISOWeekYear } from "date-fns"
import { useBrowserTimeZone } from "@/utils/use-browser-time-zone"
import { getEventWeekStart } from "../../../utils/event-date"
import type { FC } from "react"

interface WeekNavigationProps {
  year: number
  weekNumber: number
  onNavigate: (year: number, weekNumber: number) => void
  className?: string
}

export const CalendarWeekNavigation: FC<WeekNavigationProps> = ({ year, weekNumber, onNavigate, className }) => {
  const weekStart = getEventWeekStart(year, weekNumber, useBrowserTimeZone())

  const navigateByWeeks = (offset: number) => {
    const date = addWeeks(weekStart, offset)

    onNavigate(getISOWeekYear(date), getISOWeek(date))
  }

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Title className="text-lg font-medium max-sm:order-2 max-md:grow max-sm:text-center sm:mr-3">
        Uke {weekNumber}, {year}
      </Title>
      <Button
        size="icon-xl"
        variant="outline"
        onClick={() => navigateByWeeks(-1)}
        aria-label="Forrige uke"
        className="max-sm:order-1"
      >
        <IconChevronLeft />
      </Button>
      <Button
        size="icon-xl"
        variant="outline"
        onClick={() => navigateByWeeks(1)}
        aria-label="Neste uke"
        className="max-sm:order-3"
      >
        <IconChevronRight />
      </Button>
    </div>
  )
}
