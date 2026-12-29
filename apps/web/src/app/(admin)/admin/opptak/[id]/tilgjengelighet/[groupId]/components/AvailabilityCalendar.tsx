"use client"

import {
  ACTIVE_SLOT_CLASSES,
  CalendarSlot,
  LANE_TRANSITION_CLASSES,
  SlotCalendar,
  SLOT_LANE_CLASSES,
  SlotRemoveButton,
  SlotTime,
} from "../../../../components/Calendar/Calendar"
import {
  exceedsLaneLimit,
  findIntervalColorIndex,
  findSlotColorIndexes,
  findSlotLanes,
  getSlotColors,
  GRID_ROW_MINUTES,
  shouldExpandSlotUpward,
  type SlotColors,
  type SlotInterval,
  toSlotEventColors,
} from "../../../../components/Calendar/slot-layout"
import { notifyInterviewBlockTooShort, notifyTooManyOverlappingInterviewBlocks } from "../../../../mutations"
import {
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES,
  type CommitteeApplicationInterviewDuration,
  type CommitteeApplicationInterviewPeriod,
  isInterviewAvailabilityValid,
} from "@dotkomonline/rpc/committee-application"
import { hasValidMazemapRoom } from "@dotkomonline/rpc/mazemap"
import { cn, Text, Tooltip, TooltipContent, TooltipTrigger } from "@dotkomonline/ui"
import interactionPlugin from "@fullcalendar/interaction"
import { IconAlertTriangle, IconLock } from "@tabler/icons-react"
import { compareAsc, differenceInMinutes } from "date-fns"
import { type CSSProperties, type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react"
import { MazemapRoom } from "../../../../components/mazemap/MazemapRoom"

export type AvailabilitySlot = SlotInterval & {
  room: string
  link: string
}

const MAXIMUM_OVERLAPPING_SLOTS = 3
const DEFAULT_COLORS = getSlotColors(0)
const SLOT_FIELD_SELECTOR = "input, label, button, .slot-popup, [data-slot='mazemap-room']"
const MIRROR = "[&_.fc-event-mirror:not(.fc-event-dragging):not(.fc-event-resizing)]"

const SELECTION_CLASSES = cn(
  `${MIRROR}:border-(--slot-mirror-background)! ${MIRROR}:bg-(--slot-mirror-background)!`,
  `${MIRROR}:text-(--slot-mirror-text)!`,
  SLOT_LANE_CLASSES,
  LANE_TRANSITION_CLASSES,
  ACTIVE_SLOT_CLASSES,
  "[&_.fc-timegrid-event]:transition-shadow! [&_.fc-timegrid-event-harness:has(.slot-active)]:mr-0!"
)

const mirrorVariables = (colors: SlotColors) => ({
  "--slot-mirror-background": colors.surface,
  "--slot-mirror-text": colors.text,
})

function SlotSummary({ slot }: { slot: AvailabilitySlot }) {
  if (slot.room === "" && slot.link === "") {
    return (
      <Text element="span" className="max-w-full truncate italic opacity-70">
        Velg rom
      </Text>
    )
  }

  if (!hasValidMazemapRoom(slot.room, slot.link)) {
    return (
      <Text element="span" className="flex min-w-0 max-w-full items-center gap-1 text-destructive">
        <IconAlertTriangle className="size-3.5 shrink-0" stroke={2} />
        <span className="truncate">Ugyldig rom</span>
      </Text>
    )
  }

  return (
    <Text element="span" className="max-w-full truncate font-medium">
      {slot.room}
    </Text>
  )
}

function isSlotMissingRoom(slot: AvailabilitySlot) {
  return !hasValidMazemapRoom(slot.room, slot.link)
}

function findSlotsMissingRoom(slots: AvailabilitySlot[], laneBySlotId: Map<string, number>) {
  return slots.filter(isSlotMissingRoom).toSorted((first, second) => {
    const startOrder = compareAsc(new Date(first.start), new Date(second.start))
    if (startOrder !== 0) {
      return startOrder
    }

    const laneOrder = (laneBySlotId.get(first.id) ?? 0) - (laneBySlotId.get(second.id) ?? 0)
    if (laneOrder !== 0) {
      return laneOrder
    }

    return first.id.localeCompare(second.id)
  })
}

type SlotSelectionProps = {
  slot: AvailabilitySlot
  interviewsEndTime: string
  timeText: string
  isActive: boolean
  laneIndex: number
  colorIndex: number
  shouldAutoFocusRoom: boolean
  onUpdate: (patch: Partial<AvailabilitySlot>) => void
  onRoomSelect: () => void
  onRemove: () => void
}

function SlotSelection({
  slot,
  interviewsEndTime,
  timeText,
  isActive,
  laneIndex,
  colorIndex,
  shouldAutoFocusRoom,
  onUpdate,
  onRoomSelect,
  onRemove,
}: SlotSelectionProps) {
  const colors = getSlotColors(colorIndex)
  const expandsUpward = isActive && shouldExpandSlotUpward(slot, interviewsEndTime)

  return (
    <CalendarSlot
      isActive={isActive}
      level={isActive ? 0 : laneIndex}
      className={cn(
        "flex flex-col gap-1 overflow-hidden px-1.5 text-xs leading-none transition-shadow",
        isActive
          ? cn(
              "absolute -inset-x-px z-30 min-h-[calc(100%+2px)] py-1.5 shadow-lg",
              expandsUpward ? "-bottom-px" : "-top-px"
            )
          : "relative h-full w-full [container-type:size]"
      )}
      style={isActive ? { backgroundColor: colors.background } : undefined}
    >
      <div
        className={cn(
          "@container flex shrink-0 items-center",
          isActive ? "justify-between gap-1" : "slot-summary gap-2 pt-1"
        )}
      >
        <SlotTime timeText={timeText} />
        {isActive ? <SlotRemoveButton label="Fjern intervjutid" onClick={onRemove} /> : <SlotSummary slot={slot} />}
      </div>

      {isActive && (
        <MazemapRoom
          room={slot.room}
          link={slot.link}
          isCompact
          shouldAutoFocus={shouldAutoFocusRoom}
          onSelect={(room, link) => {
            onUpdate({ room, link })
            onRoomSelect()
          }}
          onRoomChange={(room) => onUpdate({ room, link: "" })}
        />
      )}
    </CalendarSlot>
  )
}

type AvailabilityCalendarProps = {
  period: CommitteeApplicationInterviewPeriod
  interviewDuration: CommitteeApplicationInterviewDuration
  selected: AvailabilitySlot[]
  readOnlyReason?: string
  fillRoomsRef?: RefObject<(() => void) | null>
  onChange: (selected: AvailabilitySlot[]) => void
}

export function AvailabilityCalendar({
  period,
  interviewDuration,
  selected,
  readOnlyReason,
  fillRoomsRef,
  onChange,
}: AvailabilityCalendarProps) {
  const isReadOnly = readOnlyReason !== undefined
  const sectionRef = useRef<HTMLElement>(null)
  const pendingSlotIdRef = useRef<string | null>(null)
  const [requestedExpandedId, setRequestedExpandedId] = useState<string | null>(null)
  const [isFillingRooms, setIsFillingRooms] = useState(false)
  const [focusDate, setFocusDate] = useState<Date>()

  const slotLanes = useMemo(() => findSlotLanes(selected), [selected])
  const slotColorIndexes = useMemo(() => findSlotColorIndexes(selected), [selected])

  const events = useMemo(
    () =>
      selected.map((slot) => ({
        id: slot.id,
        start: slot.start,
        end: slot.end,
        ...toSlotEventColors(getSlotColors(slotColorIndexes.get(slot.id) ?? 0)),
      })),
    [selected, slotColorIndexes]
  )

  const toInterval = (id: string, start: Date, end: Date) => ({
    id,
    start: start.toISOString(),
    end: end.toISOString(),
  })

  const fitsLanes = (interval: SlotInterval) => {
    if (!exceedsLaneLimit(selected, interval, MAXIMUM_OVERLAPPING_SLOTS)) {
      return true
    }

    notifyTooManyOverlappingInterviewBlocks(MAXIMUM_OVERLAPPING_SLOTS)
    return false
  }

  const updateSlot = (id: string, patch: Partial<AvailabilitySlot>) =>
    onChange(selected.map((slot) => (slot.id === id ? { ...slot, ...patch } : slot)))

  const focusSlotForRoom = (slot: AvailabilitySlot) => {
    setRequestedExpandedId(slot.id)
    setFocusDate(new Date(slot.start))
  }

  const startFillingRooms = () => {
    const firstMissingRoomSlot = findSlotsMissingRoom(selected, slotLanes)[0]

    if (firstMissingRoomSlot === undefined) {
      return
    }

    setIsFillingRooms(true)
    focusSlotForRoom(firstMissingRoomSlot)
  }

  const focusNextMissingRoom = (slots: AvailabilitySlot[], filledSlotId: string) => {
    const nextMissingRoomSlot = findSlotsMissingRoom(slots, findSlotLanes(slots)).find(
      (slot) => slot.id !== filledSlotId
    )

    if (nextMissingRoomSlot === undefined) {
      setIsFillingRooms(false)
      return false
    }

    focusSlotForRoom(nextMissingRoomSlot)
    return true
  }

  useLayoutEffect(() => {
    if (fillRoomsRef === undefined) {
      return
    }

    fillRoomsRef.current = startFillingRooms

    return () => {
      fillRoomsRef.current = null
    }
  })

  const calendar = (
    <SlotCalendar
      heading="Intervjutider"
      period={period}
      sectionRef={sectionRef}
      className={SELECTION_CLASSES}
      style={{ ...mirrorVariables(DEFAULT_COLORS), "--fc-highlight-color": "transparent" } as CSSProperties}
      plugins={[interactionPlugin]}
      focusDate={focusDate}
      snapDuration={{ minutes: GRID_ROW_MINUTES }}
      selectAllow={({ start, end }) => {
        if (!isInterviewAvailabilityValid({ startsAt: start, endsAt: end }, period)) {
          return false
        }

        pendingSlotIdRef.current ??= crypto.randomUUID()
        const colors = getSlotColors(findIntervalColorIndex(selected, toInterval(pendingSlotIdRef.current, start, end)))

        for (const [name, value] of Object.entries(mirrorVariables(colors))) {
          sectionRef.current?.style.setProperty(name, value)
        }

        return true
      }}
      slotEventOverlap
      selectable={!isReadOnly}
      selectMirror
      editable={!isReadOnly}
      eventResizableFromStart
      eventBackgroundColor={DEFAULT_COLORS.surface}
      eventBorderColor={DEFAULT_COLORS.surface}
      eventTextColor={DEFAULT_COLORS.text}
      events={events}
      select={({ start, end, view }) => {
        view.calendar.unselect()

        if (differenceInMinutes(end, start) < COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[interviewDuration]) {
          notifyInterviewBlockTooShort()
          return
        }

        const interval = toInterval(pendingSlotIdRef.current ?? crypto.randomUUID(), start, end)

        if (fitsLanes(interval)) {
          pendingSlotIdRef.current = null
          setIsFillingRooms(false)
          setRequestedExpandedId(interval.id)
          onChange([...selected, { ...interval, room: "", link: "" }])
        }
      }}
      eventChange={({ event, revert }) => {
        if (
          event.start === null ||
          event.end === null ||
          !isInterviewAvailabilityValid({ startsAt: event.start, endsAt: event.end }, period)
        ) {
          revert()
          return
        }

        if (
          differenceInMinutes(event.end, event.start) <
          COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[interviewDuration]
        ) {
          notifyInterviewBlockTooShort()
          revert()
          return
        }

        const { id, start, end } = toInterval(event.id, event.start, event.end)

        if (fitsLanes({ id, start, end })) {
          updateSlot(id, { start, end })
        } else {
          revert()
        }
      }}
      slots={selected}
      getSlotId={(slot) => slot.id}
      fieldSelector={SLOT_FIELD_SELECTOR}
      requestedExpandedId={requestedExpandedId}
      onExpandedIdChange={(expandedId) => {
        if (expandedId === null) {
          setIsFillingRooms(false)
          setRequestedExpandedId(null)
        }
      }}
      renderSlot={(slot, { timeText, isActive, collapse }) => (
        <SlotSelection
          slot={slot}
          interviewsEndTime={period.interviewsEndTime}
          timeText={timeText}
          isActive={isActive && !isReadOnly}
          shouldAutoFocusRoom={slot.id === requestedExpandedId}
          laneIndex={slotLanes.get(slot.id) ?? 0}
          colorIndex={slotColorIndexes.get(slot.id) ?? 0}
          onUpdate={(patch) => updateSlot(slot.id, patch)}
          onRoomSelect={() => {
            if (!isFillingRooms || !focusNextMissingRoom(selected, slot.id)) {
              collapse()
            }
          }}
          onRemove={() => {
            const remainingSlots = selected.filter((item) => item.id !== slot.id)

            onChange(remainingSlots)

            if (isFillingRooms) {
              focusNextMissingRoom(remainingSlots, slot.id)
            }
          }}
        />
      )}
    />
  )

  if (!isReadOnly) {
    return calendar
  }

  return (
    <Tooltip trackCursorAxis="both">
      <TooltipTrigger asChild>
        <div className="[&_.fc]:cursor-not-allowed [&_.fc_*]:cursor-not-allowed! [&_.fc_.fc-timegrid-event]:cursor-not-allowed!">
          {calendar}
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <span className="flex items-center gap-1.5">
          <IconLock className="size-3.5 shrink-0" />
          {readOnlyReason}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
