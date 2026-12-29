import type { Event } from "@dotkomonline/rpc/event"
import { cn } from "@dotkomonline/ui"
import type { CSSProperties, PropsWithChildren } from "react"
import { EventBackdrop } from "./EventBackdrop"
import eventStyles from "./EventColors.module.css"

function getEventPaletteStyle(event: Event | null): CSSProperties | undefined {
  if (event?.colorPalette == null || event.imageUrl === null || event.imageUrl === "") {
    return undefined
  }

  const { vibrant, darkVibrant, lightVibrant, muted, darkMuted, lightMuted } = event.colorPalette
  const accent = vibrant ?? darkVibrant ?? lightVibrant ?? muted ?? darkMuted ?? lightMuted

  if (accent === null) {
    return undefined
  }

  return {
    "--event-accent": accent,
    "--event-highlight": lightVibrant ?? lightMuted ?? accent,
    "--event-shade": darkMuted ?? darkVibrant ?? accent,
  } as CSSProperties
}

interface EventPaletteProps {
  event: Event | null
  variant: "page" | "preview"
}

export function EventPalette({ event, variant, children }: PropsWithChildren<EventPaletteProps>) {
  const paletteStyle = getEventPaletteStyle(event)
  const hasPalette = paletteStyle !== undefined

  return (
    <div
      className={cn(
        "flex flex-col",
        variant === "page" ? "gap-8" : "min-h-0 flex-1 bg-(color:--event-paper) bg-(image:--event-backdrop)",
        eventStyles.colors,
        hasPalette && eventStyles.imagePalette
      )}
      style={paletteStyle}
    >
      {hasPalette && variant === "page" && <EventBackdrop paletteStyle={paletteStyle} />}
      {children}
    </div>
  )
}
