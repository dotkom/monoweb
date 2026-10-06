import type { CommitteeApplicationInterviewAvailability as Interval } from "@dotkomonline/rpc/committee-application"
import { addMinutes, differenceInMinutes, max, min } from "date-fns"
import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef, useState } from "react"

const SNAP_MINUTES = 10
const SCROLL_EDGE = 36
const TAP_DISTANCE = 8

interface Resize {
  interval: Interval
  edge: "start" | "end"
}

interface Preview {
  interval: Interval
  resize?: Resize
  isUpward: boolean
}

export function useInterviewSelection(
  interviewWindow: Interval,
  scrollArea: RefObject<HTMLElement | null>,
  onChange: (previous: Interval | null, next: Interval) => void
) {
  const track = useRef<HTMLDivElement>(null)
  const cancelSelection = useRef<(() => void) | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [hoverTime, setHoverTime] = useState<Date | null>(null)
  const duration = differenceInMinutes(interviewWindow.endsAt, interviewWindow.startsAt)

  useEffect(() => () => cancelSelection.current?.(), [])

  const timeAt = (clientY: number) => {
    const bounds = track.current?.getBoundingClientRect()

    if (bounds === undefined || bounds.height === 0) {
      return interviewWindow.startsAt
    }

    const minutes = ((clientY - bounds.top) / bounds.height) * duration
    const snapped = Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES
    const offset = minutes >= duration ? duration : Math.max(0, Math.min(duration, snapped))

    return addMinutes(interviewWindow.startsAt, offset)
  }

  const showHoverTime = (event: ReactPointerEvent) => {
    if (event.pointerType === "mouse" && event.buttons === 0) {
      setHoverTime(timeAt(event.clientY))
    }
  }

  const beginSelection = (event: ReactPointerEvent<HTMLButtonElement>, resize?: Resize) => {
    const container = scrollArea.current

    if (event.button !== 0 || !event.isPrimary || container === null) {
      return
    }

    const target = event.currentTarget
    const controller = new AbortController()
    const { signal } = controller
    const isTouchTap = event.pointerType === "touch" && resize === undefined
    const anchor = timeAt(event.clientY)
    const start = max([interviewWindow.startsAt, min([anchor, addMinutes(interviewWindow.endsAt, -SNAP_MINUTES)])])
    const handleOffset =
      resize === undefined ? 0 : target.getBoundingClientRect().top + target.offsetHeight / 2 - event.clientY
    let selection = resize?.interval ?? {
      startsAt: start,
      endsAt: min([addMinutes(start, 60), interviewWindow.endsAt]),
    }
    let hasMoved = false
    let pointerY = event.clientY
    let animationFrame = 0

    target.setPointerCapture(event.pointerId)
    setHoverTime(null)

    if (!isTouchTap) {
      setPreview({ interval: selection, resize, isUpward: true })
    }

    const update = () => {
      const time = timeAt(pointerY + handleOffset)
      const fixedEnd = resize?.interval.endsAt ?? anchor
      const fixedStart = resize?.interval.startsAt ?? start
      const isUpward = resize === undefined ? time < anchor : resize.edge === "start"

      if (isUpward) {
        const latestStart = max([interviewWindow.startsAt, addMinutes(fixedEnd, -SNAP_MINUTES)])
        selection = {
          startsAt: min([time, latestStart]),
          endsAt: fixedEnd,
        }
      } else {
        const earliestEnd = min([interviewWindow.endsAt, addMinutes(fixedStart, SNAP_MINUTES)])
        selection = {
          startsAt: fixedStart,
          endsAt: max([time, earliestEnd]),
        }
      }

      setPreview({ interval: selection, resize, isUpward })
    }

    const scroll = () => {
      const bounds = container.getBoundingClientRect()
      const previousTop = container.scrollTop

      if (pointerY < bounds.top + SCROLL_EDGE) {
        container.scrollTop -= 8
      } else if (pointerY > bounds.bottom - SCROLL_EDGE) {
        container.scrollTop += 8
      }

      if (container.scrollTop !== previousTop) {
        update()
        animationFrame = requestAnimationFrame(scroll)
      }
    }

    const cancel = () => {
      controller.abort()
      cancelAnimationFrame(animationFrame)
      cancelSelection.current = null
      setPreview(null)
    }

    cancelSelection.current = cancel

    const move = (pointer: PointerEvent) => {
      // A swipe on the timeline should scroll or change days. Only the handles resize on touch.
      if (isTouchTap) {
        if (Math.hypot(pointer.clientX - event.clientX, pointer.clientY - event.clientY) > TAP_DISTANCE) {
          cancel()
        }

        return
      }

      pointerY = pointer.clientY

      if (!hasMoved && Math.abs(pointerY - event.clientY) < 3) {
        return
      }

      hasMoved = true
      update()
      cancelAnimationFrame(animationFrame)
      animationFrame = requestAnimationFrame(scroll)
    }

    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) {
        return
      }

      cancel()
      onChange(resize?.interval ?? null, selection)
    }

    const cancelOnEscape = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === "Escape") {
        keyboardEvent.stopPropagation()
        cancel()
      }
    }

    target.addEventListener("pointermove", move, { signal })
    target.addEventListener("pointerup", finish, { signal })
    target.addEventListener("pointercancel", cancel, { signal })
    target.addEventListener("lostpointercapture", cancel, { signal })
    document.addEventListener("keydown", cancelOnEscape, { signal, capture: true })
  }

  return { track, preview, hoverTime, showHoverTime, clearHoverTime: () => setHoverTime(null), beginSelection }
}
