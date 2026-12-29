"use client"

import {
  COMMITTEE_APPLICATION_TIME_ZONE,
  type CommitteeApplicationInterviewPeriod,
  getInterviewDays,
} from "@dotkomonline/rpc/committee-application"
import { Button, cn, Text, Title } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils/text"
import type { CalendarOptions } from "@fullcalendar/core"
import nbLocale from "@fullcalendar/core/locales/nb"
import FullCalendar from "@fullcalendar/react"
import timeGridPlugin from "@fullcalendar/timegrid"
import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react"
import { differenceInCalendarDays, formatDate, isBefore, isSameDay, subDays } from "date-fns"
import { nb } from "date-fns/locale"
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"
import "./calendar-theme.css"
import { dateFnsTimeZonePlugin } from "./date-fns-time-zone-plugin"
import { tz } from "@date-fns/tz"
import { GRID_ROW_MINUTES } from "./slot-layout"
import { useCalendarDragClamp } from "./use-calendar-drag-clamp"

const TIME_FORMAT = { hour: "2-digit", minute: "2-digit", hour12: false } as const
const TIME_RANGE_SEPARATOR = "-"
const DATE_FORMAT_OPTIONS = {
  locale: nb,
  in: tz(COMMITTEE_APPLICATION_TIME_ZONE),
}
const NAVIGATION_BUTTON_CLASSES =
  "size-11 rounded-full hover:bg-gray-200 dark:hover:bg-stone-700 disabled:text-foreground/25"
const ACTIVE_SLOT_SELECTOR = "[data-slot-active='true']"
const TIME_AXIS_WIDTH = 64
const MINIMUM_DAY_WIDTH = 200
const MAXIMUM_DAY_COLUMNS = 5

export const SLOT_LANE_CLASSES = cn(
  "[&_.fc-timegrid-event-harness]:right-0! [&_.fc-timegrid-event-harness]:mr-0!",
  "[&_.fc-timegrid-event-harness:has([data-slot-level='0'])]:left-0!",
  "[&_.fc-timegrid-event-harness:has([data-slot-level='1'])]:left-[9%]!",
  "[&_.fc-timegrid-event-harness:has([data-slot-level='2'])]:left-[18%]!",
  "[&_.fc-timegrid-event-harness:has([data-slot-level='3'])]:left-[27%]!",
  "[&_.fc-timegrid-event-harness:has([data-slot-level='4'])]:left-[36%]!"
)

export const ACTIVE_SLOT_CLASSES = cn(
  "[&_.fc-timegrid-event-harness:has(.slot-active)]:z-30!",
  "[&_.fc-timegrid-event-harness:has(.slot-active)]:overflow-visible!",
  "[&_.fc-timegrid-event:has(.slot-active)]:overflow-visible!",
  "[&_.fc-timegrid-event_.fc-event-main]:relative!"
)

export const LANE_TRANSITION_CLASSES =
  "[&_.fc-timegrid-event-harness]:transition-[left]! [&_.fc-timegrid-event-harness]:duration-150! [&_.fc-timegrid-event-harness]:ease-out!"

const CALENDAR_VARIABLES = {
  "--fc-today-bg-color": "transparent",
  "--fc-event-selected-overlay-color": "transparent",
  "--fc-page-bg-color": "var(--background)",
  "--fc-border-color": "transparent",
  "--fc-neutral-bg-color": "var(--muted)",
  "--fc-neutral-text-color": "var(--muted-foreground)",
  "--fc-highlight-color": "color-mix(in oklab, var(--ring) 20%, transparent)",
} as CSSProperties

const matches = (target: EventTarget | null, selector: string) =>
  target instanceof Element && target.closest(selector) !== null

export const SlotRemoveButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Button
    variant="unstyled"
    aria-label={label}
    title={label}
    className="-my-1 -mr-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-60 transition-[opacity,background-color] hover:bg-current/10 hover:opacity-100"
    onPointerDown={(event) => event.stopPropagation()}
    onMouseDown={(event) => event.stopPropagation()}
    onClick={onClick}
  >
    <IconX className="size-3.5" />
  </Button>
)

export const CalendarSlot = ({
  isActive,
  level,
  className,
  style,
  children,
}: {
  isActive: boolean
  level?: number
  className?: string
  style?: CSSProperties
  children: ReactNode
}) => (
  <div
    data-slot-active={isActive || undefined}
    data-slot-level={level}
    className={cn("rounded-md tabular-nums", className, isActive && "slot-active")}
    style={style}
  >
    {children}
  </div>
)

export function SlotTime({ timeText }: { timeText: string }) {
  const [start, end] = timeText.split(TIME_RANGE_SEPARATOR)

  return (
    <Text element="span" className="shrink-0">
      {start}
      {end !== undefined && (
        <span className="hidden @min-[9rem]:inline">
          {TIME_RANGE_SEPARATOR}
          {end}
        </span>
      )}
    </Text>
  )
}

type SlotCalendarProps<TSlot> = Omit<
  CalendarOptions,
  "eventContent" | "slotMinTime" | "slotMaxTime" | "timeZone" | "height"
> & {
  heading: string
  period: CommitteeApplicationInterviewPeriod
  focusDate?: Date
  className?: string
  style?: CSSProperties
  sectionRef?: Ref<HTMLElement>
  slots: TSlot[]
  getSlotId: (slot: TSlot) => string
  fieldSelector?: string
  requestedExpandedId?: string | null
  onExpandedIdChange?: (expandedId: string | null) => void
  renderSlot: (slot: TSlot, context: { timeText: string; isActive: boolean; collapse: () => void }) => ReactNode
}

export function SlotCalendar<TSlot>({
  heading,
  period,
  focusDate,
  className,
  style,
  sectionRef,
  plugins = [],
  slots,
  getSlotId,
  fieldSelector,
  requestedExpandedId,
  onExpandedIdChange,
  renderSlot,
  ...calendarOptions
}: SlotCalendarProps<TSlot>) {
  const headingId = useId()
  const calendarRef = useRef<FullCalendar>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  useCalendarDragClamp(containerRef)
  const [columnCapacity, setColumnCapacity] = useState(1)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const onExpandedIdChangeRef = useRef(onExpandedIdChange)
  onExpandedIdChangeRef.current = onExpandedIdChange

  const setExpandedSlotId = useCallback((nextExpandedId: string | null) => {
    setExpandedId(nextExpandedId)
    onExpandedIdChangeRef.current?.(nextExpandedId)
  }, [])

  useEffect(() => {
    if (requestedExpandedId == null) {
      return
    }

    setExpandedSlotId(requestedExpandedId)
  }, [requestedExpandedId, setExpandedSlotId])
  const startTime = period.interviewsStartDate.getTime()
  const endTime = period.interviewsEndDate.getTime()
  const validRange = useMemo(() => {
    const { startsAt, endsAt } = getInterviewDays({
      interviewsStartDate: new Date(startTime),
      interviewsEndDate: new Date(endTime),
    })

    return { start: new Date(startsAt), end: new Date(endsAt) }
  }, [startTime, endTime])
  const [visibleRange, setVisibleRange] = useState(validRange)
  const periodDays = differenceInCalendarDays(validRange.end, validRange.start, DATE_FORMAT_OPTIONS)
  const dayColumns = Math.min(columnCapacity, periodDays)
  const views = useMemo(() => ({ slotDays: { type: "timeGrid", duration: { days: dayColumns } } }), [dayColumns])
  const hasPrevious = visibleRange.start > validRange.start
  const hasNext = visibleRange.end < validRange.end
  const lastVisibleDay = subDays(visibleRange.end, 1, DATE_FORMAT_OPTIONS)
  const isSingleDay = isSameDay(visibleRange.start, lastVisibleDay, DATE_FORMAT_OPTIONS)
  const dateLabel = isSingleDay
    ? capitalizeFirstLetter(formatDate(visibleRange.start, "EEEE d. MMMM", DATE_FORMAT_OPTIONS))
    : `${formatDate(visibleRange.start, "d. MMM", DATE_FORMAT_OPTIONS)} - ${formatDate(lastVisibleDay, "d. MMM", DATE_FORMAT_OPTIONS)}`

  useEffect(() => {
    if (focusDate === undefined) {
      return
    }

    const frame = requestAnimationFrame(() => {
      const calendar = calendarRef.current?.getApi()

      if (calendar === undefined) {
        return
      }

      const { currentStart, currentEnd } = calendar.view
      const isFocusDateVisible = !isBefore(focusDate, currentStart) && isBefore(focusDate, currentEnd)

      if (!isFocusDateVisible) {
        calendar.gotoDate(focusDate)
      }
    })

    return () => cancelAnimationFrame(frame)
  }, [focusDate])

  useEffect(() => {
    if (expandedId === null || fieldSelector === undefined) {
      return
    }

    const collapseOnOutsideClick = (event: PointerEvent) => {
      if (!matches(event.target, fieldSelector) && !matches(event.target, ACTIVE_SLOT_SELECTOR)) {
        setExpandedSlotId(null)
      }
    }

    document.addEventListener("pointerdown", collapseOnOutsideClick)
    return () => document.removeEventListener("pointerdown", collapseOnOutsideClick)
  }, [expandedId, fieldSelector, setExpandedSlotId])

  useEffect(() => {
    const container = containerRef.current

    if (container === null) {
      return
    }

    const observer = new ResizeObserver(([entry]) => {
      const availableWidth = entry.contentRect.width - TIME_AXIS_WIDTH
      const columns = Math.floor(availableWidth / MINIMUM_DAY_WIDTH)

      setColumnCapacity(Math.max(1, Math.min(columns, MAXIMUM_DAY_COLUMNS)))
    })

    observer.observe(container)

    return () => observer.disconnect()
  }, [])

  const hasNavigation = hasPrevious || hasNext

  return (
    <section
      ref={sectionRef}
      aria-labelledby={headingId}
      className={cn("opptak-admin-calendar", className)}
      style={{ ...CALENDAR_VARIABLES, ...style }}
    >
      <Title element="h2" id={headingId} className="sr-only">
        {heading}
      </Title>

      <div ref={containerRef} className={hasNavigation ? "[--calendar-navigation-height:3.5rem]" : undefined}>
        {hasNavigation && (
          <div className="sticky top-(--resource-detail-header-bottom) z-20 h-(--calendar-navigation-height) bg-background">
            <div className="flex items-center justify-between rounded-full bg-muted">
              <Button
                variant="ghost"
                className={NAVIGATION_BUTTON_CLASSES}
                aria-label="Forrige"
                icon={<IconChevronLeft className="size-6" />}
                disabled={!hasPrevious}
                onClick={() => calendarRef.current?.getApi().prev()}
              />
              <Text element="span" aria-live="polite" className="text-center font-medium leading-tight">
                {dateLabel}
              </Text>
              <Button
                variant="ghost"
                className={NAVIGATION_BUTTON_CLASSES}
                aria-label="Neste"
                icon={<IconChevronRight className="size-6" />}
                disabled={!hasNext}
                onClick={() => calendarRef.current?.getApi().next()}
              />
            </div>
          </div>
        )}

        <FullCalendar
          key={dayColumns}
          ref={calendarRef}
          plugins={[timeGridPlugin, dateFnsTimeZonePlugin, ...plugins]}
          views={views}
          initialView="slotDays"
          initialDate={visibleRange.start}
          validRange={validRange}
          datesSet={({ start, end }) => setVisibleRange({ start, end })}
          locale={nbLocale}
          headerToolbar={false}
          allDaySlot={false}
          slotDuration="00:30:00"
          snapDuration={{ minutes: GRID_ROW_MINUTES }}
          slotLabelInterval="01:00"
          slotLabelFormat={TIME_FORMAT}
          eventTimeFormat={TIME_FORMAT}
          defaultRangeSeparator={TIME_RANGE_SEPARATOR}
          dayHeaders={!hasNavigation || dayColumns > 1}
          dayHeaderContent={({ date }) => (
            <div className="flex flex-col items-center pb-2 font-normal">
              <Text element="span" className="text-xs text-muted-foreground">
                {capitalizeFirstLetter(formatDate(date, "EEEE", DATE_FORMAT_OPTIONS))}
              </Text>
              <Text element="span" className="font-medium text-foreground">
                {formatDate(date, "d. MMM", DATE_FORMAT_OPTIONS)}
              </Text>
            </div>
          )}
          eventClick={({ jsEvent, event }) => {
            if (fieldSelector !== undefined && !matches(jsEvent.target, fieldSelector)) {
              setExpandedSlotId(expandedId === event.id ? null : event.id)
            }
          }}
          {...calendarOptions}
          timeZone={COMMITTEE_APPLICATION_TIME_ZONE}
          slotMinTime={period.interviewsStartTime}
          slotMaxTime={period.interviewsEndTime}
          height="auto"
          stickyHeaderDates
          eventContent={({ event, timeText }) => {
            const slot = slots.find((candidate) => getSlotId(candidate) === event.id)

            return slot === undefined
              ? null
              : renderSlot(slot, {
                  timeText,
                  isActive: event.id === expandedId,
                  collapse: () => setExpandedSlotId(null),
                })
          }}
        />
      </div>
    </section>
  )
}
