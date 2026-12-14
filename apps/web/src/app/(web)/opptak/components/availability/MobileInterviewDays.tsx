import { Button, cn } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils"
import { IconChevronRight } from "@tabler/icons-react"
import { format } from "date-fns"
import { nb } from "date-fns/locale"
import { type InterviewDay, getDaySummary } from "../../interview-availability"

const DAY_CLASS =
  "flex min-h-18 w-full items-center gap-3 rounded-2xl bg-blue-50/65 px-4 py-3 text-left whitespace-normal dark:bg-stone-800"

interface MobileDayListProps {
  days: InterviewDay[]
  onSelect?: (day: InterviewDay) => void
}

export function getDayLabel(day: InterviewDay) {
  return capitalizeFirstLetter(format(day.date, "EEEE d. MMMM", { locale: nb }))
}

export const MobileDayList = ({ days, onSelect }: MobileDayListProps) => (
  <>
    {days.map((day) => {
      const summary = (
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium">{getDayLabel(day)}</span>
          <span
            className={cn(
              "text-sm tabular-nums text-muted-foreground",
              day.unavailable.length > 0 && "text-rose-700 dark:text-rose-300"
            )}
          >
            {getDaySummary(day)}
          </span>
        </span>
      )

      if (onSelect === undefined) {
        return (
          <div key={day.date.getTime()} className={DAY_CLASS}>
            {summary}
          </div>
        )
      }

      return (
        <Button
          key={day.date.getTime()}
          type="button"
          variant="unstyled"
          onClick={() => onSelect(day)}
          className={cn(
            DAY_CLASS,
            "focus-visible:outline-2 focus-visible:outline-ring transition-colors hover:bg-muted"
          )}
        >
          {summary}
          <IconChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Button>
      )
    })}
  </>
)

interface MobileDayPickerProps {
  days: InterviewDay[]
  onSelect: (day: InterviewDay) => void
  selectedDay: InterviewDay
}

export const MobileDayPicker = ({ days, selectedDay, onSelect }: MobileDayPickerProps) => (
  <div className="flex justify-center gap-1">
    {days.map((day) => (
      <Button
        key={day.date.getTime()}
        type="button"
        variant="unstyled"
        aria-label={getDayLabel(day)}
        aria-pressed={day === selectedDay}
        onClick={() => onSelect(day)}
        className={cn(
          "flex min-w-0 max-w-16 flex-1 flex-col items-center rounded-2xl py-1.5 focus-visible:outline-2 focus-visible:outline-ring",
          day === selectedDay
            ? "bg-violet-200 text-violet-950 dark:bg-violet-900 dark:text-violet-50"
            : "hover:bg-muted"
        )}
      >
        <span className="text-xs capitalize">{format(day.date, "EEE", { locale: nb })}</span>
        <span className="text-lg font-medium">{format(day.date, "d")}</span>
        <span className={cn("mt-0.5 size-1.5 rounded-full", day.unavailable.length > 0 && "bg-rose-500")} />
      </Button>
    ))}
  </div>
)
