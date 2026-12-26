import { type RefObject, useEffect } from "react"

// This matches the grid created by `fullcalendar` that wraps the entire calendar
const GRID_SELECTOR = ".fc-timegrid-body"

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function setMousePosition(event: MouseEvent, clientX: number, clientY: number) {
  Object.defineProperties(event, {
    clientX: { configurable: true, get: () => clientX },
    clientY: { configurable: true, get: () => clientY },
    pageX: { configurable: true, get: () => clientX + window.scrollX },
    pageY: { configurable: true, get: () => clientY + window.scrollY },
  })
}

function getGrid(container: HTMLElement | null) {
  const grid = container?.querySelector(GRID_SELECTOR)

  return grid instanceof HTMLElement ? grid : null
}

function getVisibleGridRect(grid: HTMLElement) {
  const gridRect = grid.getBoundingClientRect()
  const scrollParent = grid.closest("main")
  const clipRect =
    scrollParent instanceof HTMLElement
      ? scrollParent.getBoundingClientRect()
      : { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight }

  return {
    left: Math.max(gridRect.left, clipRect.left),
    right: Math.min(gridRect.right, clipRect.right),
    top: Math.max(gridRect.top, clipRect.top),
    bottom: Math.min(gridRect.bottom, clipRect.bottom),
  }
}

export function useCalendarDragClamp(containerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    let isDragging = false

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) {
        return
      }

      const grid = getGrid(containerRef.current)
      isDragging = grid !== null && event.target instanceof Node && grid.contains(event.target)
    }

    const handlePointerUp = () => {
      isDragging = false
    }

    const handleMouseMove = (event: MouseEvent) => {
      if (!isDragging) {
        return
      }

      const grid = getGrid(containerRef.current)

      if (grid === null) {
        return
      }

      const rect = getVisibleGridRect(grid)
      const clientX = clamp(event.clientX, rect.left + 1, rect.right - 1)
      const clientY = clamp(event.clientY, rect.top + 1, rect.bottom - 1)

      if (clientX !== event.clientX || clientY !== event.clientY) {
        setMousePosition(event, clientX, clientY)
      }
    }

    document.addEventListener("pointerdown", handlePointerDown)
    window.addEventListener("pointerup", handlePointerUp)
    window.addEventListener("pointercancel", handlePointerUp)
    document.addEventListener("mousemove", handleMouseMove, true)

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      window.removeEventListener("pointerup", handlePointerUp)
      window.removeEventListener("pointercancel", handlePointerUp)
      document.removeEventListener("mousemove", handleMouseMove, true)
    }
  }, [containerRef])
}
