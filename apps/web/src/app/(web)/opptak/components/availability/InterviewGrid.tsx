import type { CommitteeApplicationInterviewAvailability as Interval } from "@dotkomonline/rpc/committee-application"
import { Button, Text, cn } from "@dotkomonline/ui"
import { differenceInMinutes, format } from "date-fns"
import { nb } from "date-fns/locale"
import { type RefObject, type Touch, useRef } from "react"
import {
  type InterviewDay,
  formatInterviewAvailability,
  formatInterviewTime,
  getEndMinute,
  getInterviewCalendarBounds,
  getMinuteOfDay,
} from "../../interview-availability"
import { useInterviewSelection } from "./useInterviewSelection"
import styles from "./InterviewCalendar.module.css"

const SWIPE_DISTANCE = 50

interface InterviewGridProps {
  days: InterviewDay[]
  isMobile: boolean
  onChange: (previous: Interval | null, next: Interval) => void
  onEdit: (interval: Interval) => void
  onManualEntry: (interviewWindow: Interval) => void
  onNavigate: (direction: number) => void
}

export const InterviewGrid = ({ days, isMobile, onNavigate, ...actions }: InterviewGridProps) => {
  const scrollArea = useRef<HTMLElement>(null)
  const swipeStart = useRef<Touch | null>(null)
  const { start, end } = getInterviewCalendarBounds(days)
  const hourCount = (end - start) / 60
  const hours = Array.from({ length: hourCount + 1 }, (_, index) => start / 60 + index)
  const gridTemplateColumns = `3rem repeat(${days.length}, minmax(0, 1fr))`

  return (
    <>
      <section
        ref={scrollArea}
        aria-label="Intervjukalender"
        className={cn(
          "min-h-0 overflow-x-hidden overflow-y-auto select-none [scrollbar-width:thin]",
          isMobile ? "flex-1 touch-pan-y overscroll-contain" : "max-h-[min(70dvh,46rem)]"
        )}
        onTouchStart={(event) => {
          if (isMobile && event.touches.length === 1) {
            swipeStart.current = event.touches[0]
          }
        }}
        onTouchCancel={() => {
          swipeStart.current = null
        }}
        onTouchEnd={(event) => {
          const initial = swipeStart.current
          swipeStart.current = null

          if (initial === null) {
            return
          }

          const touch = event.changedTouches[0]
          const horizontal = touch.clientX - initial.clientX
          const vertical = touch.clientY - initial.clientY

          if (Math.abs(horizontal) > SWIPE_DISTANCE && Math.abs(horizontal) > Math.abs(vertical) * 1.5) {
            onNavigate(horizontal < 0 ? 1 : -1)
          }
        }}
      >
        {!isMobile && (
          <div className="sticky top-0 z-10 grid gap-2 bg-background pb-2" style={{ gridTemplateColumns }}>
            <span />
            {days.map((day) => (
              <span key={day.date.getTime()} className="flex flex-col items-center">
                <span className="text-xs text-muted-foreground capitalize">
                  {format(day.date, "EEEE", { locale: nb })}
                </span>
                <span className="font-medium">{format(day.date, "d. MMM", { locale: nb })}</span>
              </span>
            ))}
          </div>
        )}

        <div className="grid gap-2 py-5" style={{ gridTemplateColumns }}>
          <div
            className="relative"
            style={{
              height: isMobile
                ? `${hourCount * 6}rem`
                : `clamp(${hourCount * 3.5}rem, 70dvh - 6rem, ${hourCount * 4.5}rem)`,
            }}
          >
            {hours.map((hour, index) => (
              <span
                key={hour}
                className="absolute left-0 -translate-y-1/2 text-xs tabular-nums text-muted-foreground"
                style={{ top: `${(index / hourCount) * 100}%` }}
              >
                {String(hour).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {days.map((day) => (
            <div key={day.date.getTime()} className="relative">
              {day.windows.map((interviewWindow) => {
                const unavailable = day.unavailable.filter(
                  (interval) =>
                    interval.startsAt >= interviewWindow.startsAt && interval.endsAt <= interviewWindow.endsAt
                )

                return (
                  <div
                    key={interviewWindow.startsAt.getTime()}
                    className="absolute inset-x-0 rounded-2xl bg-blue-50/60 dark:bg-stone-800/75"
                    style={{
                      top: `${((getMinuteOfDay(interviewWindow.startsAt) - start) / (end - start)) * 100}%`,
                      bottom: `${((end - getEndMinute(interviewWindow)) / (end - start)) * 100}%`,
                    }}
                  >
                    <InterviewWindow
                      {...actions}
                      interviewWindow={interviewWindow}
                      unavailable={unavailable}
                      scrollArea={scrollArea}
                      isMobile={isMobile}
                    />
                  </div>
                )
              })}
              {hours.slice(1, -1).map((hour, index) => (
                <span
                  key={hour}
                  className="pointer-events-none absolute inset-x-0 h-px bg-foreground/7"
                  style={{ top: `${((index + 1) / hourCount) * 100}%` }}
                />
              ))}
            </div>
          ))}
        </div>
      </section>
      <Text className="text-sm text-muted-foreground">
        {isMobile
          ? "Trykk for å legge til eller endre et tidsrom. Dra i prikkene for å justere."
          : "Klikk og dra for å legge til et tidsrom. Klikk på markeringen for å endre eller fjerne den."}
      </Text>
    </>
  )
}

interface InterviewWindowProps extends Omit<InterviewGridProps, "days" | "onNavigate"> {
  interviewWindow: Interval
  unavailable: Interval[]
  scrollArea: RefObject<HTMLElement | null>
}

const InterviewWindow = ({
  interviewWindow,
  unavailable,
  scrollArea,
  isMobile,
  onChange,
  onEdit,
  onManualEntry,
}: InterviewWindowProps) => {
  const { track, preview, hoverTime, showHoverTime, clearHoverTime, beginSelection } = useInterviewSelection(
    interviewWindow,
    scrollArea,
    onChange
  )
  const duration = differenceInMinutes(interviewWindow.endsAt, interviewWindow.startsAt)
  const position = (time: Date) => `${(differenceInMinutes(time, interviewWindow.startsAt) / duration) * 100}%`
  const rangeStyle = (interval: Interval) => ({
    top: position(interval.startsAt),
    height: `${(differenceInMinutes(interval.endsAt, interval.startsAt) / duration) * 100}%`,
  })

  return (
    <div ref={track} className="relative h-full">
      <Button
        type="button"
        variant="unstyled"
        className="absolute inset-0 h-full w-full cursor-crosshair rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`Legg til tidsrom ${formatInterviewAvailability(interviewWindow)}`}
        onPointerDown={(event) => beginSelection(event)}
        onPointerMove={showHoverTime}
        onPointerLeave={clearHoverTime}
        onClick={(event) => {
          if (event.detail === 0) {
            onManualEntry(interviewWindow)
          }
        }}
      />

      {unavailable.map((interval) => (
        <div
          key={interval.startsAt.getTime()}
          className="absolute inset-x-0 z-1"
          style={rangeStyle(preview?.resize?.interval === interval ? preview.interval : interval)}
        >
          <Button
            type="button"
            variant="unstyled"
            className={cn(
              styles.unavailable,
              styles.edit,
              "inset-0 h-full w-full focus-visible:outline-2 focus-visible:outline-ring"
            )}
            aria-label={`Endre ${formatInterviewAvailability(interval)}`}
            onClick={() => onEdit(interval)}
          >
            {preview?.resize?.interval !== interval && (
              <span className={styles.label}>{formatInterviewTime(interval)}</span>
            )}
          </Button>
          {isMobile &&
            (["start", "end"] as const).map((edge) => (
              <Button
                key={edge}
                type="button"
                variant="unstyled"
                className={cn(
                  "absolute flex size-11 touch-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring",
                  edge === "start" ? "top-0 left-1 -translate-y-1/2" : "right-1 bottom-0 translate-y-1/2"
                )}
                aria-label={edge === "start" ? "Endre starttid" : "Endre sluttid"}
                onTouchStart={(event) => event.stopPropagation()}
                onPointerDown={(event) => beginSelection(event, { interval, edge })}
                onClick={(event) => {
                  if (event.detail === 0) {
                    onEdit(interval)
                  }
                }}
              >
                <span className="size-4 rounded-full bg-rose-600 shadow-sm ring-2 ring-background dark:bg-rose-400" />
              </Button>
            ))}
        </div>
      ))}

      {preview !== null && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 z-2 flex flex-col items-center rounded-lg",
            preview.resize === undefined && "bg-rose-300/80 dark:bg-rose-800/90",
            !preview.isUpward && "justify-end"
          )}
          style={rangeStyle(preview.interval)}
        >
          <span
            className={cn(
              styles.feedback,
              "sticky top-16 bottom-3 shrink-0",
              preview.isUpward ? "-translate-y-1/2" : "translate-y-1/2"
            )}
          >
            {formatInterviewTime(preview.interval)}
          </span>
        </div>
      )}

      {hoverTime !== null && preview === null && (
        <span
          className="pointer-events-none absolute inset-x-0 z-2 h-0.5 bg-muted-foreground"
          style={{ top: position(hoverTime) }}
        >
          <span className={cn(styles.feedback, "absolute left-1/2 -translate-1/2")}>{format(hoverTime, "HH:mm")}</span>
        </span>
      )}
    </div>
  )
}
