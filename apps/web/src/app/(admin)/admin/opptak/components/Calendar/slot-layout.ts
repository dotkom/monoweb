import { tz } from "@date-fns/tz"
import { COMMITTEE_APPLICATION_TIME_ZONE } from "@dotkomonline/rpc/committee-application"
import { differenceInMinutes, parse } from "date-fns"

export const GRID_ROW_MINUTES = 10

// The room picker and its validation message need about 96px at the desktop row height.
const MINIMUM_EDITOR_MINUTES = 80

export type SlotColors = {
  background: string
  surface: string
  text: string
}

function slotColors(name: string): SlotColors {
  return {
    background: `var(--opptak-slot-${name}-background)`,
    surface: `var(--opptak-slot-${name}-surface)`,
    text: `var(--opptak-slot-${name}-text)`,
  }
}

const SLOT_COLORS = [
  slotColors("green"),
  slotColors("blue"),
  slotColors("yellow"),
  slotColors("red"),
] as const satisfies readonly SlotColors[]

const SLOT_COLOR_COUNT = SLOT_COLORS.length

export const INTERVIEW_SLOT_COLORS = slotColors("blue")

export function getSlotColors(colorIndex: number): SlotColors {
  return SLOT_COLORS[Math.min(colorIndex, SLOT_COLOR_COUNT - 1)]
}

export function toSlotEventColors(colors: SlotColors) {
  return { backgroundColor: colors.surface, borderColor: colors.surface, textColor: colors.text }
}

export type SlotInterval = {
  id: string
  start: string
  end: string
}

export function shouldExpandSlotUpward(slot: SlotInterval, interviewsEndTime: string) {
  const startsAt = new Date(slot.start)
  const calendarEnd = parse(interviewsEndTime, "HH:mm", startsAt, {
    in: tz(COMMITTEE_APPLICATION_TIME_ZONE),
  })

  return differenceInMinutes(calendarEnd, startsAt) < MINIMUM_EDITOR_MINUTES
}

function overlaps(first: { start: string; end: string }, second: { start: string; end: string }): boolean {
  return first.start < second.end && second.start < first.end
}

function orderByStart<T extends SlotInterval>(slots: T[]): T[] {
  return [...slots].sort(
    (first, second) => first.start.localeCompare(second.start) || first.id.localeCompare(second.id)
  )
}

function findTakenValues<T extends SlotInterval>(
  ordered: T[],
  slot: T,
  valueBySlotId: Map<string, number>
): Set<number | undefined> {
  return new Set(
    ordered.filter((other) => other.id !== slot.id && overlaps(slot, other)).map((other) => valueBySlotId.get(other.id))
  )
}

function hashSlotIdToColorIndex(slotId: string): number {
  let hash = 0

  for (const character of slotId) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  }

  return hash % SLOT_COLOR_COUNT
}

function pickColorIndex(preferredColorIndex: number, takenColorIndexes: Set<number | undefined>): number {
  const offset = Array.from({ length: SLOT_COLOR_COUNT }, (_, step) => step).find(
    (step) => !takenColorIndexes.has((preferredColorIndex + step) % SLOT_COLOR_COUNT)
  )

  return (preferredColorIndex + (offset ?? 0)) % SLOT_COLOR_COUNT
}

export function findSlotColorIndexes(slots: SlotInterval[]): Map<string, number> {
  const ordered = orderByStart(slots)
  const colorIndexBySlotId = new Map<string, number>()

  for (const slot of ordered) {
    const takenColorIndexes = findTakenValues(ordered, slot, colorIndexBySlotId)

    colorIndexBySlotId.set(slot.id, pickColorIndex(hashSlotIdToColorIndex(slot.id), takenColorIndexes))
  }

  return colorIndexBySlotId
}

export function findSlotLanes(slots: SlotInterval[]): Map<string, number> {
  const ordered = orderByStart(slots)
  const laneBySlotId = new Map<string, number>()

  for (const slot of ordered) {
    const takenLanes = findTakenValues(ordered, slot, laneBySlotId)
    let lane = 0

    while (takenLanes.has(lane)) {
      lane += 1
    }

    laneBySlotId.set(slot.id, lane)
  }

  return laneBySlotId
}

export function findIntervalColorIndex(slots: SlotInterval[], candidate: SlotInterval): number {
  return findSlotColorIndexes([...slots.filter((slot) => slot.id !== candidate.id), candidate]).get(candidate.id) ?? 0
}

export function exceedsLaneLimit(slots: SlotInterval[], candidate: SlotInterval, laneLimit: number): boolean {
  const overlapping = [candidate, ...slots.filter((slot) => slot.id !== candidate.id && overlaps(slot, candidate))]

  return overlapping.some((slot) => {
    const time = slot.start > candidate.start ? slot.start : candidate.start

    return overlapping.filter((other) => other.start <= time && time < other.end).length > laneLimit
  })
}
