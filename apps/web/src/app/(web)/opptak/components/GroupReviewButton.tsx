import { Button, cn } from "@dotkomonline/ui"
import { IconArrowDown } from "@tabler/icons-react"
import styles from "./ScrollHint.module.css"

const scrollDown = () => {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

  document.getElementById("page-scroll")?.scrollBy({
    top: window.innerHeight / 3,
    behavior: prefersReducedMotion ? "instant" : "smooth",
  })
}

export const GroupReviewButton = () => {
  return (
    <>
      <div
        id="application-scroll-hint"
        role="status"
        className={cn(
          styles.scrollHint,
          "pointer-events-none absolute bottom-full right-1/2 mb-3 translate-x-1/2",
          "grid size-10 place-items-center rounded-full border shadow-sm",
          "border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300"
        )}
      >
        <IconArrowDown className="size-5 shrink-0" aria-hidden="true" />
        <span className="sr-only">Bla ned og se alle gruppene før du går videre.</span>
      </div>
      <Button
        type="button"
        variant="default"
        size="xl"
        aria-describedby="application-scroll-hint"
        onClick={scrollDown}
        className="h-16 flex-1"
      >
        Bla ned
        <IconArrowDown className="size-5" aria-hidden />
      </Button>
    </>
  )
}
