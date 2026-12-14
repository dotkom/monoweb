import { useIsMobile } from "@/utils/use-is-mobile"
import type { CommitteeApplicationInterviewAvailability as Interval } from "@dotkomonline/rpc/committee-application"
import { Button, Dialog, DialogClose, DialogContent, DialogTitle, Text, Title, cn } from "@dotkomonline/ui"
import { IconChevronLeft, IconChevronRight, IconPlus } from "@tabler/icons-react"
import { addHours, getISOWeek, isSameDay, min } from "date-fns"
import { useState } from "react"
import { getInterviewWeeks, type InterviewDay } from "../../interview-availability"
import { InterviewGrid } from "./InterviewGrid"
import { ManualEntryDialog } from "./ManualEntryDialog"
import { getDayLabel, MobileDayList, MobileDayPicker } from "./MobileInterviewDays"
import { WeekOverview } from "./WeekOverview"

const DAYS_PER_WEEK = 7

interface InterviewCalendarProps {
  days: InterviewDay[]
  getError: (interval: Interval) => string | null
  onChange: (previous: Interval | null, next: Interval | null) => void
}

export const InterviewCalendar = ({ days, getError, onChange }: InterviewCalendarProps) => {
  const isMobile = useIsMobile()
  const [openDayIndex, setOpenDayIndex] = useState<number | null>(null)
  const [entry, setEntry] = useState<{ interval: Interval; isEditing: boolean } | null>(null)

  const hasMultipleWeeks = days.length > DAYS_PER_WEEK
  const weeks = hasMultipleWeeks ? getInterviewWeeks(days) : [days]

  const selectedIndex = openDayIndex ?? 0
  const selectedDay = days[selectedIndex]
  const weekIndex = weeks.findIndex((week) => week.includes(selectedDay))
  const week = weeks[weekIndex]
  const visibleDays = isMobile ? [selectedDay] : week
  const isInline = !isMobile && !hasMultipleWeeks

  const selectDay = (day: InterviewDay) => setOpenDayIndex(days.indexOf(day))

  const navigate = (direction: number) => {
    const day = isMobile ? days[selectedIndex + direction] : weeks[weekIndex + direction]?.[0]

    if (day !== undefined) {
      selectDay(day)
    }
  }

  const openManualEntry = (interviewWindow: Interval) => {
    const interval = {
      startsAt: interviewWindow.startsAt,
      endsAt: min([addHours(interviewWindow.startsAt, 1), interviewWindow.endsAt]),
    }

    setEntry({ interval, isEditing: false })
  }

  const saveEntry = (interval: Interval | null) => {
    if (entry === null) {
      return
    }

    onChange(entry.isEditing ? entry.interval : null, interval)
    setEntry(null)

    if (openDayIndex !== null && interval !== null) {
      const editedDay = days.find((day) => isSameDay(day.date, interval.startsAt))

      if (editedDay !== undefined) {
        selectDay(editedDay)
      }
    }
  }

  const manualEntry = (
    <>
      <Button
        variant="ghost"
        className="h-11 gap-2 self-center"
        onClick={() => openManualEntry(visibleDays[0].windows[0])}
      >
        <IconPlus aria-hidden />
        Legg til tidspunkt manuelt
      </Button>
      {entry !== null && (
        <ManualEntryDialog
          initial={entry.interval}
          isEditing={entry.isEditing}
          firstDay={days[0].date}
          lastDay={days[days.length - 1].date}
          getError={getError}
          onSave={saveEntry}
          onClose={() => setEntry(null)}
        />
      )}
    </>
  )

  const grid = (
    <InterviewGrid
      days={visibleDays}
      isMobile={isMobile}
      onChange={onChange}
      onEdit={(interval) => setEntry({ interval, isEditing: true })}
      onManualEntry={openManualEntry}
      onNavigate={navigate}
    />
  )

  if (isInline) {
    return (
      <div className="flex flex-col gap-3">
        {grid}
        {manualEntry}
      </div>
    )
  }

  const currentIndex = isMobile ? selectedIndex : weekIndex
  const lastIndex = (isMobile ? days.length : weeks.length) - 1
  const navigationUnit = isMobile ? "dag" : "uke"

  return (
    <div className="flex flex-col gap-5">
      {weeks.map((group) => (
        <div key={group[0].date.getTime()} className="flex flex-col gap-2">
          {isMobile ? (
            <>
              {hasMultipleWeeks && <Text className="font-medium">Uke {getISOWeek(group[0].date)}</Text>}
              <MobileDayList days={group} onSelect={selectDay} />
            </>
          ) : (
            <WeekOverview days={group} onOpen={() => selectDay(group[0])} />
          )}
        </div>
      ))}

      {openDayIndex === null && manualEntry}

      <Dialog
        open={openDayIndex !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setOpenDayIndex(null)
          }
        }}
      >
        <DialogContent
          size="2xl"
          className={cn(
            "gap-3 ring-0 data-[size=2xl]:max-w-4xl",
            isMobile &&
              "h-dvh max-h-dvh w-full rounded-none px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
          )}
        >
          <Title size="md" className="font-medium mb-2">
            Marker når du ikke kan møte til intervju
          </Title>

          <div className="flex items-center justify-between bg-muted rounded-full mb-3">
            <Button
              type="button"
              variant="ghost"
              className="size-11 rounded-full hover:bg-gray-200 dark:hover:bg-stone-700 disabled:text-foreground/25 dark:disabled:text-foreground/25"
              aria-label={`Forrige ${navigationUnit}`}
              disabled={currentIndex === 0}
              onClick={() => navigate(-1)}
            >
              <IconChevronLeft className="size-6" />
            </Button>
            <DialogTitle aria-live="polite">
              {isMobile ? getDayLabel(selectedDay) : `Uke ${getISOWeek(week[0].date)}`}
            </DialogTitle>
            <Button
              type="button"
              variant="ghost"
              className="size-11 rounded-full hover:bg-gray-200 dark:hover:bg-stone-700 disabled:text-foreground/25 dark:disabled:text-foreground/25"
              aria-label={`Neste ${navigationUnit}`}
              disabled={currentIndex === lastIndex}
              onClick={() => navigate(1)}
            >
              <IconChevronRight className="size-6" />
            </Button>
          </div>

          {isMobile && <MobileDayPicker days={week} selectedDay={selectedDay} onSelect={selectDay} />}

          {grid}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {openDayIndex !== null && manualEntry}
            <DialogClose type="button" variant="default" size="xl" className="h-12 min-w-24 grow sm:grow-0">
              Ferdig
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
