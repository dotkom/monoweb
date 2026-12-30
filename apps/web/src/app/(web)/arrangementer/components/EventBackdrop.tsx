"use client"

import { cn } from "@dotkomonline/ui"

const BACKDROP_CLASSES = "pointer-events-none fixed inset-0 -z-1"

function fadeOutOnUnmount(backdrop: HTMLDivElement | null) {
  if (backdrop === null) {
    return
  }

  return () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return
    }

    const { backgroundImage, backgroundColor, opacity } = getComputedStyle(backdrop)

    if (backgroundImage === "none" || opacity === "0") {
      return
    }

    // React removes the page immediately, so we let just the gradient finish fading on its own.
    const outgoing = document.createElement("div")
    outgoing.className = BACKDROP_CLASSES
    Object.assign(outgoing.style, { backgroundImage, backgroundColor })
    document.body.append(outgoing)

    const fade = outgoing.animate([{ opacity }, { opacity: 0 }], {
      duration: 480,
      easing: "ease-out",
    })

    const removeBackdrop = () => outgoing.remove()
    fade.finished.then(removeBackdrop, removeBackdrop)
  }
}

export function EventBackdrop() {
  return (
    <div
      ref={fadeOutOnUnmount}
      className={cn(
        BACKDROP_CLASSES,
        "bg-(color:--event-paper) bg-(image:--event-backdrop)",
        "motion-safe:starting:opacity-0 motion-safe:transition-opacity duration-400 ease-out"
      )}
      aria-hidden="true"
    />
  )
}
